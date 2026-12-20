const { app, BrowserWindow, dialog, ipcMain, session, screen, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { createFileSaver } = require('./save-file.cjs');
const { createRecoveryStore } = require('./recovery-store.cjs');
const { createRecentFiles } = require('./recent-files.cjs');
const { FileTargets } = require('./file-targets.cjs');
const { createFontCatalog } = require('./font-catalog.cjs');
const { createDisplayMetrics } = require('./display-metrics.cjs');
const { createAiController } = require('./ai-controller.cjs');
const { suggestedName } = require('./suggested-name.cjs');
const { createQuitCoordinator } = require('./quit-coordinator.cjs');
const { createUpdateCheck, isStoreManaged } = require('./update-check.cjs');
const { downloadPackage } = require('./update-download.cjs');
const { createUpdateInstaller, FAILED_ARGUMENT } = require('./update-install.cjs');
const PROJECT = require('../src/project-format.json');

app.setName(PROJECT.productName);
const updateCheck = createUpdateCheck({ fetch: (...args) => fetch(...args), currentVersion: app.getVersion(), storeManaged: isStoreManaged(), canInstall: () => updateInstaller.supported() });
const ownsInstance = app.requestSingleInstanceLock();
if (!ownsInstance) app.quit();

// These match PAINT_LIMITS.maxFileBytes and maxEncodedProjectBytes in src/engine.js. A test checks that they do.
// Image files, .paint files and exports share the file limit; a project's JSON text and a recovery copy have the project limit.
const MAX_FILE_BYTES = 1024 ** 3;
const MAX_PROJECT_BYTES = 500 * 1024 * 1024;
// SVG and palette exports are plain text and keep a smaller limit of their own.
const MAX_TEXT_BYTES = 64 * 1024 * 1024;
const size = bytes => bytes >= 1024 ** 3 ? `${+(bytes / 1024 ** 3).toFixed(2)} GiB` : `${+(bytes / 1024 ** 2).toFixed(2)} MiB`;
const recovery = createRecoveryStore(app.getPath('userData'), MAX_PROJECT_BYTES);
// Setup programs for in-app updates live in their own folder under the app's data, never in Downloads.
const updateInstaller = createUpdateInstaller({
  platform: process.platform, arch: process.arch, isPackaged: app.isPackaged, storeManaged: isStoreManaged(), execPath: process.execPath,
  updatesDir: path.join(app.getPath('userData'), 'updates'),
  exists: file => fs.access(file).then(() => true, () => false),
  download: (asset, options) => downloadPackage(asset, { fetch: (...args) => fetch(...args), ...options }),
  spawn: (...args) => require('node:child_process').spawn(...args),
  // Keep the flags this copy was started with (profile, hidden), and add the failure flag.
  relaunch: options => app.relaunch({ args: [...process.argv.slice(1).filter(arg => arg !== FAILED_ARGUMENT), ...options.args] }),
  closeWindow() { if (!mainWindow || mainWindow.isDestroyed()) throw new Error('No window to close.'); mainWindow.close(); },
});
const entry = path.resolve(__dirname, '../dist/index.html');
const entryUrl = pathToFileURL(entry).href;
const hidden = process.argv.includes('--hidden');
let mainWindow;
let dialogBusy = false;
let updateDownload = null;
let installFailureReported = false;
let closeRequest = null;
const fileTargets = new FileTargets();
const recent = createRecentFiles(app.getPath('userData'));
const saveFile = createFileSaver({ getWindow: () => mainWindow, dialog, fileTargets, onSaved: destination => recent.record(destination) });
const fontCatalog = createFontCatalog();
const displayMetrics = createDisplayMetrics({ getPrimaryDisplay: () => screen.getPrimaryDisplay() });
let aiQuit;
const localAi = createAiController({ userDataPath: app.getPath('userData'), onOwnershipReleased() { aiQuit?.ownershipReleased(); }, onProgress(value) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('paint:local-ai-progress', value);
} });

function authorized(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents ||
      event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== entryUrl) {
    throw new Error('Untrusted desktop request.');
  }
}

function handle(name, callback) {
  ipcMain.handle(`paint:${name}`, async (event, ...args) => {
    authorized(event);
    if (args.length > 1) throw new Error('Invalid desktop request.');
    return callback(...args);
  });
}

// The bytes themselves, not a copy of them.
const bufferOf = bytes => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

async function withDialog(callback) {
  if (dialogBusy) throw new Error('Finish the current dialog first.');
  dialogBusy = true;
  try { return await callback(); } finally { dialogBusy = false; }
}

async function readBounded(filePath) {
  const file = await fs.open(filePath, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error(`Choose a regular file of at most ${size(MAX_FILE_BYTES)}.`);
    // Never pooled, so the buffer's own memory holds the file and nothing else.
    const bytes = Buffer.allocUnsafeSlow(stat.size);
    let total = 0;
    while (total < bytes.length) {
      const result = await file.read(bytes, total, bytes.length - total, total);
      if (!result.bytesRead) break;
      total += result.bytesRead;
    }
    if (total !== stat.size || (await file.read(Buffer.alloc(1), 0, 1, stat.size)).bytesRead) throw new Error('The file changed while being opened. Try again.');
    return bytes;
  } finally { await file.close(); }
}

async function openedFile(filePath, owner, { remember = false } = {}) {
  const buffer = await readBounded(filePath), bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (!owner || mainWindow !== owner || owner.isDestroyed()) return null;
  if (remember) await recent.record(filePath);
  const name = path.basename(filePath), format = fileTargets.formatForName(name);
  return { bytes, name, ...(format ? { target: fileTargets.grant(filePath, format), targetFormat: format } : {}) };
}

function registerHandlers() {
  for (const operation of ['list', 'read', 'write', 'discard']) {
    handle(`${operation}-recovery`, async request => {
      try { return await recovery[operation](request); }
      catch {
        // Paths and parse errors can include private profile and drawing data.
        throw new Error(operation === 'read' ? 'Could not read this recovery copy.' : 'Could not update recovery files.');
      }
    });
  }
  handle('primary-display-metrics', request => {
    if (request !== undefined) throw new Error('Invalid display request.');
    return displayMetrics.load();
  });
  handle('list-fonts', request => {
    if (request !== undefined) throw new Error('Invalid font request.');
    return fontCatalog.load();
  });
  handle('local-ai-status', () => localAi.status());
  handle('local-ai-probe', request => localAi.probe(request));
  handle('local-ai-run', request => localAi.run(request));
  handle('local-ai-upscale', request => localAi.upscale(request));
  handle('local-ai-cancel', request => localAi.cancel(request));
  handle('local-ai-setup-plan', request => localAi.plan(request));
  handle('local-ai-setup', request => localAi.install(request));
  handle('local-ai-setup-cancel', request => localAi.cancelSetup(request));
  handle('local-ai-prepare-selection', request => localAi.prepareSelection(request));
  handle('local-ai-select-object', request => localAi.selectObject(request));
  handle('local-ai-release-selection', request => localAi.releaseSelection(request));
  handle('local-ai-generate', request => localAi.generate(request));
  handle('local-ai-release-generation', request => localAi.releaseGeneration(request));
  handle('local-ai-release', () => localAi.releaseOwned());
  handle('open-image', (request) => withDialog(async () => {
    const owner = mainWindow;
    if (request !== undefined && (!request || typeof request.allowProjects !== 'boolean' || typeof request.remember !== 'boolean')) throw new Error('Invalid open request.');
    const extensions = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tif', 'tiff', 'ico', 'psd'];
    if (request?.allowProjects) extensions.push('paint', ...PROJECT.readableExtensions);
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open image', properties: ['openFile'],
      filters: [{ name: request?.allowProjects ? 'Images and layered projects' : 'Images', extensions }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    // Recent lists what was opened as the drawing. An imported picture and a reference picture stay out of it.
    return openedFile(result.filePaths[0], owner, { remember: Boolean(request?.remember) });
  }));
  handle('save-image', (request) => withDialog(async () => {
    if (!request || !['png', 'jpeg', 'webp', 'bmp', 'gif', 'tiff'].includes(request.format) ||
        !(request.bytes instanceof Uint8Array) || request.bytes.length === 0 || request.bytes.length > MAX_FILE_BYTES) {
      throw new Error(`Invalid image data or unsupported format. Maximum encoded size is ${size(MAX_FILE_BYTES)}.`);
    }
    const extension = request.format === 'jpeg' ? 'jpg' : request.format;
    return saveFile(request, request.format, {
      title: 'Save image', defaultPath: suggestedName(request.suggestedName, extension),
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
    }, bufferOf(request.bytes));
  }));
  handle('export-svg', (request) => withDialog(async () => {
    if (!request || typeof request.text !== 'string' || Buffer.byteLength(request.text) > MAX_TEXT_BYTES ||
        !/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(request.text) || !request.text.endsWith('</svg>') || /<script|<foreignObject|\son\w+=|href=/i.test(request.text)) {
      throw new Error(`Invalid SVG data. Maximum size is ${size(MAX_TEXT_BYTES)}.`);
    }
    return saveFile({}, 'svg', {
      title: 'Save SVG', defaultPath: suggestedName(request.suggestedName, 'svg'),
      filters: [{ name: 'SVG', extensions: ['svg'] }],
    }, request.text, { reusable: false });
  }));
  handle('export-palette', (request) => withDialog(async () => {
    if (typeof request?.text !== 'string' || Buffer.byteLength(request.text) > MAX_TEXT_BYTES) {
      throw new Error(`Choose a smaller palette. Maximum export size is ${size(MAX_TEXT_BYTES)}.`);
    }
    const data = JSON.parse(request.text);
    if (data?.format !== 'sj-palette' || data.version !== 1 || !Array.isArray(data.rows)) throw new Error('Invalid palette.');
    return saveFile({}, 'json', {
      title: 'Export SJ palette', defaultPath: suggestedName(request.suggestedName, 'json'),
      filters: [{ name: 'SJ palette', extensions: ['json'] }],
    }, request.text, { reusable: false });
  }));
  handle('export-file', (request) => withDialog(async () => {
    const magic = { ico: [0, 0, 1, 0], psd: [0x38, 0x42, 0x50, 0x53, 0, 1], wav: [0x52, 0x49, 0x46, 0x46] }[request?.format];
    if (!request || !magic || !(request.bytes instanceof Uint8Array) || request.bytes.length < 22 || request.bytes.length > MAX_FILE_BYTES ||
        !magic.every((value, index) => request.bytes[index] === value)) {
      throw new Error(`Invalid export data or unsupported format. Maximum size is ${size(MAX_FILE_BYTES)}.`);
    }
    return saveFile({}, request.format, {
      title: { ico: 'Export icon', wav: 'Save audio' }[request.format] ?? 'Export Photoshop file', defaultPath: suggestedName(request.suggestedName, request.format),
      filters: [{ name: request.format.toUpperCase(), extensions: [request.format] }],
    }, bufferOf(request.bytes), { reusable: false });
  }));
  handle('open-project', () => withDialog(async () => {
    const owner = mainWindow;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open layered project', properties: ['openFile'],
      filters: [{ name: 'Layered projects', extensions: ['paint', ...PROJECT.readableExtensions] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return openedFile(result.filePaths[0], owner, { remember: true });
  }));
  handle('list-recent', request => {
    if (request !== undefined) throw new Error('Invalid recent files request.');
    return recent.list();
  });
  handle('open-recent', id => withDialog(async () => {
    const owner = mainWindow;
    if (typeof id !== 'string' || id.length > 64) throw new Error('Invalid recent file request.');
    const filePath = await recent.pathFor(id);
    if (!filePath) return { missing: true };
    try { return await openedFile(filePath, owner, { remember: true }); }
    catch (error) {
      // Only a file that is really gone leaves the list. Other failures keep it.
      if (error.code === 'ENOENT') { await recent.forget(id); return { missing: true, name: path.basename(filePath) }; }
      // Errors from the file system name the full path. Ours are safe to show.
      throw error.code ? new Error('Could not open this recent file.') : error;
    }
  }));
  handle('save-project', (request) => withDialog(async () => {
    if (!request || typeof request.text !== 'string' || Buffer.byteLength(request.text) > MAX_PROJECT_BYTES) {
      throw new Error(`Invalid project data. Maximum project size is ${size(MAX_PROJECT_BYTES)}.`);
    }
    const data = JSON.parse(request.text);
    if (!PROJECT.readableFormats.includes(data?.format) || data.version !== PROJECT.schemaVersion || !Array.isArray(data.layers)) {
      throw new Error('Unsupported project format.');
    }
    return saveFile(request, PROJECT.extension, {
      title: 'Save layered project', defaultPath: suggestedName(request.suggestedName, PROJECT.extension),
      filters: [{ name: `${PROJECT.productName} project`, extensions: [PROJECT.extension] }],
    // The editor already writes the current format, so its text is saved as it came. Holding a second copy of a very large project is avoided.
    }, data.format === PROJECT.format ? request.text : JSON.stringify({ ...data, format: PROJECT.format, version: PROJECT.schemaVersion }));
  }));
  handle('check-for-update', () => updateCheck.check());
  handle('update-managed-by-store', () => updateCheck.storeManaged);
  handle('cancel-update', () => { updateDownload?.abort(); });
  // The renderer only asks. The release, the file, the folder and the process are all chosen here.
  handle('install-update', async (...args) => {
    if (args.length || updateCheck.storeManaged || updateDownload) return 'failed';
    const controller = updateDownload = new AbortController(), owner = mainWindow;
    try {
      return await updateInstaller.install({
        packages: updateCheck.packages(),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60 * 1000)]),
        progress(percent) { if (!owner.isDestroyed()) owner.webContents.send('paint:update-progress', percent); },
      });
    } finally {
      updateDownload = null;
    }
  });
  // True once, when this copy was started again because the setup program could not be started.
  // A reload of the window asks again and gets false.
  handle('update-install-failed', () => {
    const failed = process.argv.includes(FAILED_ARGUMENT) && !installFailureReported;
    installFailureReported = true;
    return failed;
  });
  handle('download-update', async () => {
    const choices = updateCheck.packages(), owner = mainWindow;
    if (updateCheck.storeManaged || updateDownload || !choices.length) return 'failed';
    // Only a native choice can start a download. Keep paths and URLs out of IPC.
    const { response } = await withDialog(() => dialog.showMessageBox(owner, {
      type: 'question', title: 'Download SJ Paint', message: 'Choose an update package',
      detail: 'SJ Paint will verify the file and show it in Downloads. Save your work and close SJ Paint before installing.',
      buttons: [...choices.map(asset => asset.label), 'Cancel'], cancelId: choices.length, defaultId: 0,
    }));
    if (!choices[response] || owner.isDestroyed()) return 'canceled';
    const controller = updateDownload = new AbortController();
    try {
      const file = await downloadPackage(choices[response], {
        fetch, downloads: app.getPath('downloads'),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60 * 1000)]),
        progress(percent) {
          if (!owner.isDestroyed()) owner.webContents.send('paint:update-progress', percent);
        },
      });
      if (!owner.isDestroyed()) shell.showItemInFolder(file);
      return 'saved';
    } catch {
      return controller.signal.aborted ? 'canceled' : 'failed';
    } finally {
      updateDownload = null;
    }
  });
  handle('set-title', (title) => {
    if (typeof title !== 'string' || title.length > 500 || /[\u0000-\u001f]/.test(title)) throw new Error('Invalid title.');
    mainWindow.setTitle(title);
  });
  handle('save-paint', (request) => withDialog(async () => {
    if (!request || !(request.bytes instanceof Uint8Array) || !request.bytes.length || request.bytes.length > MAX_FILE_BYTES) {
      throw new Error(`Invalid .paint bytes. Maximum project size is ${size(MAX_FILE_BYTES)}.`);
    }
    return saveFile(request, 'paint', {
      title: 'Save Paint project', defaultPath: suggestedName(request.suggestedName, 'paint'),
      filters: [{ name: 'Paint project', extensions: ['paint'] }],
    }, bufferOf(request.bytes));
  }));
  handle('print', () => withDialog(() => new Promise((resolve, reject) => {
    mainWindow.webContents.print({ silent: false, printBackground: true }, (success, reason) => {
      if (success) resolve(true);
      else if (/cancel/i.test(reason || '')) resolve(false);
      else reject(new Error(reason || 'Printing failed.'));
    });
  })));
  handle('confirm-save-changes', () => withDialog(async () => {
    const result = await dialog.showMessageBox(mainWindow, {
      type: 'warning', title: 'Unsaved changes', message: 'Do you want to save your changes?',
      buttons: ['Save', "Don't save", 'Cancel'], defaultId: 0, cancelId: 2, noLink: true,
    });
    return result.response === 0 ? 'save' : result.response === 1 ? 'discard' : 'cancel';
  }));
  handle('finish-close', (request) => {
    if (!request || typeof request !== 'object' || Array.isArray(request) ||
        Object.keys(request).length !== 2 || typeof request.requestId !== 'string' || typeof request.allow !== 'boolean' ||
        !closeRequest || closeRequest.owner !== mainWindow || closeRequest.requestId !== request.requestId || closeRequest.finalizing) {
      throw new Error('Invalid or expired close request.');
    }
    if (!request.allow) { closeRequest = null; updateInstaller.cancel(); return false; }
    const pending = closeRequest;
    pending.finalizing = true;
    // Retry normal close. The renderer must independently allow beforeunload
    // for the exact document state it approved; main never overrides that gate.
    try { pending.owner.close(); }
    catch (error) { if (closeRequest === pending) closeRequest = null; throw error; }
    return true;
  });
}

function createWindow() {
  fileTargets.clear();
  closeRequest = null;
  mainWindow = new BrowserWindow({
    width: 1440, height: 940, minWidth: 800, minHeight: 600, title: PROJECT.productName, show: !hidden,
    backgroundColor: '#f3f3f3', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !hidden },
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());
  const owner = mainWindow;
  // A reload or navigation ends an install that has not finished, and so does a sign-out or shutdown.
  owner.webContents.on('did-start-navigation', details => {
    if (details.isMainFrame && !details.isSameDocument) void updateInstaller.cancel();
  });
  for (const name of ['query-session-end', 'session-end']) owner.on(name, () => { void updateInstaller.cancel(); });
  owner.webContents.on('did-navigate', () => {
    if (owner === mainWindow) recovery.startSession();
  });
  owner.webContents.on('render-process-gone', () => {
    if (owner !== mainWindow) return;
    void updateInstaller.cancel();
    void localAi.releaseOwned();
  });
  let closeIntent = false;
  owner.on('close', () => { closeIntent = true; });
  owner.webContents.on('will-prevent-unload', () => {
    if (owner !== mainWindow) return;
    // Reload also emits will-prevent-unload. Only a real window-close attempt
    // may start a workflow that eventually closes the window.
    const requestedClose = closeIntent;
    closeIntent = false;
    if (!requestedClose) return;
    // A newer edit can veto the final retry. Retire its nonce without starting
    // another prompt; the user may request close again for the newer document.
    // A close that cannot ask its question, or is vetoed again, never installs.
    if (closeRequest?.finalizing) { closeRequest = null; updateInstaller.cancel(); return; }
    if (dialogBusy || closeRequest) { updateInstaller.cancel(); return; }
    closeRequest = { owner, requestId: randomUUID(), finalizing: false };
    owner.webContents.send('paint:close-requested', closeRequest.requestId);
  });
  owner.on('closed', () => {
    updateInstaller.windowClosed();
    updateDownload?.abort();
    void fontCatalog.cancel();
    void displayMetrics.cancel();
    void localAi.releaseOwned();
    fileTargets.clear(); closeRequest = null; mainWindow = null;
  });
  mainWindow.loadFile(entry);
}

app.whenReady().then(() => {
  if (!ownsInstance) return;
  const allowClipboard = (contents, permission) => Boolean(mainWindow &&
    contents === mainWindow.webContents && contents.getURL() === entryUrl &&
    ['clipboard-read', 'clipboard-sanitized-write'].includes(permission));
  // The Crunch recorder records the microphone. Only audio capture from the editor window is allowed, never video.
  const ownWindow = contents => Boolean(mainWindow && contents === mainWindow.webContents && contents.getURL() === entryUrl);
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) => allowClipboard(contents, permission) ||
    (permission === 'media' && ownWindow(contents) && details?.mediaType === 'audio'));
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => callback(allowClipboard(contents, permission) ||
    (permission === 'media' && ownWindow(contents) && Array.isArray(details?.mediaTypes) && details.mediaTypes.length > 0 && details.mediaTypes.every(type => type === 'audio'))));
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({ responseHeaders: {
      ...details.responseHeaders,
      'Content-Security-Policy': ["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; font-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'"],
    } });
  });
  registerHandlers();
  void updateInstaller.cleanup();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
let queryExitCancellation = null;
app.on('before-quit', event => {
  if (!fontCatalog.active && !displayMetrics.active) return;
  event.preventDefault();
  if (!queryExitCancellation) queryExitCancellation = Promise.all([fontCatalog.cancel(), displayMetrics.cancel()]).then(() => {
    queryExitCancellation = null;
    setImmediate(() => app.quit());
  });
});
// A dirty renderer can still veto app.quit after before-quit. Retire the AI
// owners only after every window accepted closure; Cancel must leave them usable.
// The setup program starts only after the window has closed and the local AI is shut down, as the last step before exit.
aiQuit = createQuitCoordinator({ shutdown: async () => {
  const result = await localAi.shutdown();
  if (result?.ok) await updateInstaller.launch();
  return result;
}, requestQuit: () => app.quit(),
  reportFailure: result => console.error('Local worker cleanup is unresolved; application exit remains blocked.', result?.error) });
app.on('will-quit', aiQuit.willQuit);
app.once('quit', () => { app.removeListener('will-quit', aiQuit.willQuit); aiQuit.dispose(); });
