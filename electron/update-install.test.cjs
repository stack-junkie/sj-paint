const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createHash } = require('node:crypto');
const { createUpdateInstaller, SETUP_ARGUMENTS, FAILED_ARGUMENT, setupPackage } = require('./update-install.cjs');
const { FOLDER_PREFIX } = require('./update-download.cjs');

const EXEC = 'C:\\Users\\a\\AppData\\Local\\Programs\\Stack Junkie Paint\\Stack Junkie Paint.exe';
const UNINSTALLER = 'C:\\Users\\a\\AppData\\Local\\Programs\\Stack Junkie Paint\\Uninstall Stack Junkie Paint.exe';
const BYTES = Buffer.from('pretend setup program');
const asset = (overrides = {}) => ({ label: 'Windows setup', name: 'sj-paint-0.23.0-windows-x64-setup.exe', url: 'https://example.invalid/x', size: BYTES.length,
  digest: createHash('sha256').update(BYTES).digest('hex'), ...overrides });
const zip = { label: 'Portable ZIP', name: 'sj-paint-0.23.0-windows-x64.zip', url: 'https://example.invalid/z', size: 3, digest: 'a'.repeat(64) };

async function setup(options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sj-update-install-'));
  const updatesDir = path.join(root, 'updates');
  const log = { downloads: [], spawns: [], relaunches: [], closes: 0, unref: 0 };
  const child = () => { const c = new EventEmitter(); c.unref = () => { log.unref++; }; return c; };
  const installer = createUpdateInstaller({
    platform: 'win32', arch: 'x64', isPackaged: true, storeManaged: false, execPath: EXEC, updatesDir,
    exists: async file => file === UNINSTALLER,
    async download(item, { downloads, progress, signal }) {
      log.downloads.push({ item, downloads });
      progress(50);
      if (options.abortDuringDownload) { options.abortDuringDownload.abort(); signal.throwIfAborted(); }
      const folder = await fs.mkdtemp(path.join(downloads, FOLDER_PREFIX));
      const file = path.join(folder, item.name);
      await fs.writeFile(file, BYTES);
      return file;
    },
    spawn(...args) { log.spawns.push(args); const c = child(); queueMicrotask(() => options.spawnError ? c.emit('error', new Error('blocked')) : c.emit('spawn')); return c; },
    relaunch: request => { log.relaunches.push(request); },
    closeWindow: () => { log.closes++; if (options.closeThrows) throw new Error('no window'); },
    ...options.overrides,
  });
  return { root, updatesDir, log, installer, done: () => fs.rm(root, { recursive: true, force: true }) };
}
const downloadedFile = async updatesDir => { const [folder] = await fs.readdir(updatesDir); return path.join(updatesDir, folder, asset().name); };
const until = async (condition) => { for (let i = 0; i < 500 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 5)); assert.ok(condition(), 'timed out'); };

test('only the Windows setup program installed by its own setup can install an update', async () => {
  const cases = [
    ['installed', {}, true],
    ['portable ZIP (no uninstaller beside the program)', { exists: async () => false }, false],
    ['store install', { storeManaged: true }, false],
    ['Linux', { platform: 'linux' }, false],
    ['arm64', { arch: 'arm64' }, false],
    ['unpackaged', { isPackaged: false }, false],
  ];
  for (const [name, overrides, expected] of cases) {
    const { installer, done } = await setup({ overrides });
    assert.equal(await installer.supported(), expected, name);
    await done();
  }
});

test('the setup package is the only one chosen, by its exact release name', () => {
  assert.equal(setupPackage([zip, asset()]).name, 'sj-paint-0.23.0-windows-x64-setup.exe');
  assert.equal(setupPackage([zip]), undefined);
  assert.equal(setupPackage([asset({ name: 'sj-paint-0.23.0-linux-amd64.deb' })]), undefined);
});

test('an update that cannot be installed here downloads and closes nothing', async () => {
  const { installer, log, done } = await setup({ overrides: { exists: async () => false } });
  assert.equal(await installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal }), 'failed');
  assert.equal(log.downloads.length + log.closes, 0);
  await done();
});

test('a release without the setup package is not installed', async () => {
  const { installer, log, done } = await setup();
  assert.equal(await installer.install({ packages: [zip], progress() {}, signal: new AbortController().signal }), 'failed');
  assert.equal(log.downloads.length + log.closes, 0);
  await done();
});

test('the setup program is downloaded into its own folder under the updates folder, with progress', async () => {
  const { installer, log, updatesDir, done } = await setup();
  const progress = [];
  void installer.install({ packages: [zip, asset()], progress: value => progress.push(value), signal: new AbortController().signal });
  await until(() => log.closes > 0);
  assert.equal(log.downloads[0].downloads, updatesDir);
  assert.equal(log.downloads[0].item.name, asset().name);
  assert.deepEqual(progress, [50]);
  assert.equal(log.closes, 1);
  await done();
});

test('canceling the download leaves nothing pending and closes nothing', async () => {
  const controller = new AbortController();
  const { installer, log, done } = await setup({ abortDuringDownload: controller });
  assert.equal(await installer.install({ packages: [asset()], progress() {}, signal: controller.signal }), 'canceled');
  assert.equal(log.closes, 0);
  await installer.windowClosed(); assert.equal(await installer.launch(), 'idle');
  assert.equal(log.spawns.length, 0);
  await done();
});

test('a package that changed after the download is refused before the window is asked to close', async () => {
  const { installer, log, updatesDir, done } = await setup({ overrides: {
    async download(item, { downloads }) { const folder = await fs.mkdtemp(path.join(downloads, FOLDER_PREFIX)); const file = path.join(folder, item.name); await fs.writeFile(file, 'tampered bytes'); return file; } } });
  assert.equal(await installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal }), 'failed');
  assert.equal(log.closes, 0);
  void updatesDir;
  await done();
});

test('the window is asked to close through the normal path, and nothing starts until it has closed', async () => {
  const { installer, log, done } = await setup();
  void installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await until(() => log.closes > 0);
  assert.equal(log.closes, 1);
  assert.equal(await installer.launch(), 'idle', 'the window is still open');
  assert.equal(log.spawns.length, 0);
  await done();
});

test('canceling at the unsaved question or a failed save drops the install; a later ordinary close never installs', async () => {
  const { installer, log, updatesDir, done } = await setup();
  const result = installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await until(() => log.closes > 0);
  await installer.cancel();
  assert.equal(await result, 'canceled');
  assert.deepEqual(await fs.readdir(updatesDir), [], 'the downloaded setup is deleted');
  installer.windowClosed();
  assert.equal(await installer.launch(), 'idle');
  assert.equal(log.spawns.length + log.relaunches.length, 0);
  // The button stays: a new install can start again.
  const again = installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await until(() => log.closes > 1);
  assert.equal(log.closes, 2);
  installer.cancel(); assert.equal(await again, 'canceled');
  await done();
});

test('an ordinary close with no install pending starts nothing and relaunches nothing', async () => {
  const { installer, log, done } = await setup();
  installer.windowClosed();
  assert.equal(await installer.launch(), 'idle');
  assert.equal(log.spawns.length + log.relaunches.length, 0);
  await done();
});

test('once the window has closed the package is checked again, then started detached with a fixed argument list', async () => {
  const { installer, log, updatesDir, done } = await setup();
  void installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await until(() => log.closes > 0);
  installer.windowClosed();
  assert.equal(await installer.launch(), 'started');
  const file = await downloadedFile(updatesDir);
  assert.equal(log.spawns.length, 1);
  const [program, args, options] = log.spawns[0];
  assert.equal(program, file);
  assert.deepEqual(args, ['--updated', '--force-run']);
  assert.deepEqual(args, [...SETUP_ARGUMENTS]);
  assert.equal(options.detached, true);
  assert.equal(options.shell, false);
  assert.equal(options.stdio, 'ignore');
  assert.equal(log.unref, 1);
  assert.equal(log.relaunches.length, 0);
  assert.equal(await installer.launch(), 'idle', 'it cannot start twice');
  await done();
});

test('a package changed after the window closed is not started, and the app is reopened with a failure flag', async () => {
  const { installer, log, updatesDir, done } = await setup();
  void installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await until(() => log.closes > 0);
  installer.windowClosed();
  await fs.appendFile(await downloadedFile(updatesDir), 'x');
  assert.equal(await installer.launch(), 'failed');
  assert.equal(log.spawns.length, 0);
  assert.deepEqual(log.relaunches, [{ args: [FAILED_ARGUMENT] }]);
  assert.deepEqual(await fs.readdir(updatesDir), [], 'the changed file is deleted');
  await done();
});

test('a setup program that cannot be started reopens the app with the failure flag', async () => {
  for (const options of [{ spawnError: true }, { overrides: { spawn() { throw new Error('EACCES'); } } }]) {
    const { installer, log, done } = await setup(options);
    void installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
    await until(() => log.closes > 0);
    installer.windowClosed();
    assert.equal(await installer.launch(), 'failed');
    assert.deepEqual(log.relaunches, [{ args: [FAILED_ARGUMENT] }]);
    await done();
  }
});

test('a window that refuses to close fails the install', async () => {
  const { installer, done } = await setup({ closeThrows: true });
  assert.equal(await installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal }), 'failed');
  await done();
});

test('only one install runs at a time', async () => {
  const { installer, log, done } = await setup();
  const first = installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  assert.equal(await installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal }), 'failed');
  await until(() => log.closes > 0);
  installer.cancel(); await first;
  await done();
});

test('cleanup removes only the folders this feature made', async () => {
  const { installer, updatesDir, done } = await setup();
  await fs.mkdir(path.join(updatesDir, `${FOLDER_PREFIX}old`), { recursive: true });
  await fs.writeFile(path.join(updatesDir, `${FOLDER_PREFIX}old`, 'setup.exe'), 'x');
  await fs.mkdir(path.join(updatesDir, 'mine'));
  await fs.writeFile(path.join(updatesDir, 'notes.txt'), 'keep');
  await fs.writeFile(path.join(updatesDir, `${FOLDER_PREFIX}file`), 'a file, not a folder');
  await installer.cleanup();
  assert.deepEqual((await fs.readdir(updatesDir)).sort(), [`${FOLDER_PREFIX}file`, 'mine', 'notes.txt']);
  await done();
});

test('cleanup with no updates folder does nothing', async () => {
  const { installer, done } = await setup();
  await installer.cleanup();
  await done();
});

// A download that waits, so a cancel can arrive while the install is busy but not yet asking the window to close.
const gated = () => { let open; const gate = new Promise(resolve => { open = resolve; }); return { gate, open }; };
const slowDownload = gate => async (item, { downloads }) => {
  await gate;
  const folder = await fs.mkdtemp(path.join(downloads, FOLDER_PREFIX));
  const file = path.join(folder, item.name);
  await fs.writeFile(file, BYTES);
  return file;
};

test('a crash, reload or sign-out while the download is still running stops the install before it asks the window to close', async () => {
  const { gate, open } = gated();
  const { installer, log, updatesDir, done } = await setup({ overrides: { download: slowDownload(gate) } });
  const result = installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await installer.cancel();
  open();
  assert.equal(await result, 'canceled');
  assert.equal(log.closes, 0);
  assert.deepEqual(await fs.readdir(updatesDir), [], 'the downloaded setup is deleted');
  installer.windowClosed();
  assert.equal(await installer.launch(), 'idle');
  assert.equal(log.spawns.length + log.relaunches.length, 0);
  await done();
});

test('a window that closes while the download is still running never starts an install', async () => {
  const { gate, open } = gated();
  const { installer, log, done } = await setup({ overrides: { download: slowDownload(gate) } });
  const result = installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  installer.windowClosed();
  open();
  assert.equal(await result, 'canceled');
  assert.equal(await installer.launch(), 'idle');
  assert.equal(log.closes + log.spawns.length, 0);
  await done();
});

test('after a canceled install a new one can start', async () => {
  const { gate, open } = gated();
  const { installer, log, done } = await setup({ overrides: { download: slowDownload(gate) } });
  const first = installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await installer.cancel(); open();
  assert.equal(await first, 'canceled');
  const second = installer.install({ packages: [asset()], progress() {}, signal: new AbortController().signal });
  await until(() => log.closes > 0);
  await installer.cancel();
  assert.equal(await second, 'canceled');
  await done();
});
