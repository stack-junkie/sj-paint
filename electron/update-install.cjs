'use strict';
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { FOLDER_PREFIX } = require('./update-download.cjs');

// electron-builder's NSIS templates define both flags (NsisTarget.js registers "updated" and
// "force-run"). --updated marks the run as an update, so setup keeps shortcuts and waits for the
// closing app instead of killing it. --force-run makes the one-click setup open the new version
// when it is done (installSection.nsh starts the app when not silent or when force-run is set).
const SETUP_ARGUMENTS = Object.freeze(['--updated', '--force-run']);
// The relaunched app gets this one argument when the setup program could not be started.
const FAILED_ARGUMENT = '--update-failed';
const SETUP_SUFFIX = '-windows-x64-setup.exe';

function setupPackage(packages) {
  return packages.find(item => typeof item?.name === 'string' && /^sj-paint-\d+\.\d+\.\d+/.test(item.name) && item.name.endsWith(SETUP_SUFFIX));
}

// NSIS writes "Uninstall <product file name>.exe" beside the program (templates/nsis/common.nsh
// UNINSTALL_FILENAME, include/installer.nsh). The portable ZIP has no such file.
function uninstallerPath(execPath) {
  const win = path.win32;
  return win.join(win.dirname(execPath), `Uninstall ${win.basename(execPath, '.exe')}.exe`);
}

async function matches(file, expected) {
  const info = await fs.stat(file);
  if (!info.isFile() || info.size !== expected.size) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex') === expected.digest;
}

/**
 * Owns the install of a downloaded setup program. The window, the download, the process start and
 * the relaunch are passed in. Nothing starts unless an install was asked for, the window it asked to
 * close has really closed, and the file still matches the release.
 */
function createUpdateInstaller({ platform, arch, isPackaged, storeManaged, execPath, updatesDir, exists, download, spawn, relaunch, closeWindow }) {
  let support = null;
  // The one install in progress, from the click until the setup starts or the install ends.
  let active = null;

  function supported() {
    return support ??= (async () => {
      if (platform !== 'win32' || arch !== 'x64' || !isPackaged || storeManaged) return false;
      try { return Boolean(await exists(uninstallerPath(execPath))); } catch { return false; }
    })();
  }

  const discard = file => fs.rm(path.dirname(file), { recursive: true, force: true }).catch(() => {});
  const end = (run, result) => { if (active === run) active = null; return result; };

  async function install({ packages, progress, signal }) {
    const item = setupPackage(packages);
    if (active || !item) return 'failed';
    const run = active = { item, file: null, canceled: false, armed: false, closed: false, resolve: null };
    try {
      if (!await supported()) return end(run, 'failed');
      await fs.mkdir(updatesDir, { recursive: true });
      run.file = await download(item, { downloads: updatesDir, signal, progress });
      signal.throwIfAborted();
      if (!run.canceled && !await matches(run.file, item)) throw new Error('Update verification failed.');
    } catch {
      if (run.file) await discard(run.file);
      return end(run, run.canceled || signal.aborted ? 'canceled' : 'failed');
    }
    // A crash, reload, sign-out or closed window may have ended the install while it was busy.
    if (run.canceled) { await discard(run.file); return end(run, 'canceled'); }
    return new Promise(resolve => {
      run.resolve = resolve; run.armed = true;
      try { closeWindow(); } catch { void discard(run.file); resolve(end(run, 'failed')); }
    });
  }

  return {
    supported,
    install,
    // Stops the install at any point before the window has closed: while downloading, while
    // checking, or at the unsaved question. The downloaded setup is deleted with it.
    cancel() {
      const run = active;
      if (!run || run.closed) return Promise.resolve();
      run.canceled = true;
      if (!run.armed) return Promise.resolve();
      end(run, null);
      run.resolve('canceled');
      return discard(run.file);
    },
    // The window has closed. An install that had not asked for that close never goes on.
    windowClosed() {
      if (!active) return;
      if (active.armed) active.closed = true;
      else active.canceled = true;
    },
    // Last step before the app exits.
    async launch() {
      const run = active;
      if (!run?.armed || !run.closed) return 'idle';
      active = null;
      try {
        if (!await matches(run.file, run.item)) throw new Error('Update verification failed.');
        const child = spawn(run.file, SETUP_ARGUMENTS, { detached: true, stdio: 'ignore', shell: false, cwd: path.dirname(run.file) });
        await new Promise((resolve, reject) => { child.once('error', reject); child.once('spawn', resolve); });
        child.unref();
        return 'started';
      } catch {
        await discard(run.file);
        relaunch({ args: [FAILED_ARGUMENT] });
        return 'failed';
      }
    },
    // At the next start: remove the folders earlier downloads made here, and nothing else.
    async cleanup() {
      let entries;
      try { entries = await fs.readdir(updatesDir, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.isSymbolicLink() && entry.name.startsWith(FOLDER_PREFIX)) {
          await fs.rm(path.join(updatesDir, entry.name), { recursive: true, force: true }).catch(() => {});
        }
      }
    },
  };
}

module.exports = { createUpdateInstaller, setupPackage, uninstallerPath, SETUP_ARGUMENTS, FAILED_ARGUMENT };
