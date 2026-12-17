// End-to-end check of the in-app update on a disposable GitHub-hosted Windows runner.
// It INSTALLS the built setup program, so it refuses to run anywhere else.
//
// The shipped app has no test switch. This script starts the installed program with the same
// inspector flags the other desktop checks use, replaces fetch and the unsaved-changes question
// inside the running main process, and watches the real processes and files.
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted' || process.env.SJ_PAINT_TEST_INSTALL !== '1') {
  console.error('Refusing to run: this check installs software. It only runs on a GitHub-hosted runner with SJ_PAINT_TEST_INSTALL=1.');
  process.exit(2);
}
if (process.platform !== 'win32') { console.error('Refusing to run: Windows only.'); process.exit(2); }

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'output');
const version = (await fs.readFile(path.join(root, 'VERSION'), 'utf8')).trim();
const setupFile = path.join(root, 'release', `sj-paint-${version}-windows-x64-setup.exe`);
const work = path.join(process.env.RUNNER_TEMP || process.env.TEMP, 'sj-update-e2e');
// /D= takes the rest of the command line unquoted, so the folder must have no spaces.
if (/\s/.test(work)) throw new Error(`The work folder must not contain spaces: ${work}`);
const installDir = path.join(work, 'app');
const profile = path.join(work, 'profile');
const updatesDir = path.join(profile, 'updates');
// NSIS names: the program is <productFilename>.exe and the uninstaller "Uninstall <productFilename>.exe"
// beside it (templates/nsis/common.nsh UNINSTALL_FILENAME). /D= sets $INSTDIR (multiUser.nsh GetDParameter).
const exe = path.join(installDir, 'Stack Junkie Paint.exe');
const uninstaller = path.join(installDir, 'Uninstall Stack Junkie Paint.exe');
const markerFile = path.join(installDir, 'LICENSE.electron.txt');
const FAKE = { name: 'sj-paint-99.0.0-windows-x64-setup.exe' };

const started = Date.now();
const stamp = () => Date.now() - started;
const checks = [];
const timeline = [];
const logs = {};
const record = (name, ok, detail) => { checks.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) console.log('     ', JSON.stringify(detail)?.slice(0, 800)); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const sha256 = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');
const inside = (file, dir) => typeof file === 'string' && file.toLowerCase().startsWith(dir.toLowerCase() + path.sep);
const run = (file, args) => new Promise(resolve => execFile(file, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => resolve({ error, stdout, stderr })));

async function waitFor(label, read, ms) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { last = await read(); if (last) return last; } catch (error) { last = error.message; }
    await sleep(500);
  }
  throw new Error(`Timed out after ${ms} ms waiting for: ${label} (last: ${JSON.stringify(last)})`);
}

// Processes that belong to this run: the installed program and helpers, and any setup under the updates folder.
async function ownProcesses() {
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath | ConvertTo-Json -Compress']);
  let list = [];
  try { list = JSON.parse(stdout || '[]'); } catch { /* an empty answer means no list this time */ }
  if (!Array.isArray(list)) list = [list];
  return list.filter(p => inside(p.ExecutablePath, installDir) || inside(p.ExecutablePath, updatesDir))
    .map(p => ({ pid: p.ProcessId, parent: p.ParentProcessId, name: p.Name, exe: p.ExecutablePath, setup: inside(p.ExecutablePath, updatesDir) || /^sj-paint-.*-setup\.exe$/i.test(p.Name) }));
}
let sampling = true, lastKey = '';
const sampler = (async () => {
  while (sampling) {
    try {
      const list = await ownProcesses();
      const key = list.map(p => `${p.pid}:${p.name}`).sort().join(',');
      if (key !== lastKey) { lastKey = key; timeline.push({ at: stamp(), processes: list }); }
    } catch (error) { timeline.push({ at: stamp(), error: error.message }); }
    await sleep(500);
  }
})();
const setupSeenSince = index => timeline.slice(index).some(entry => entry.processes?.some(p => p.setup));
const killAll = async () => {
  for (const p of await ownProcesses()) await run('taskkill.exe', ['/F', '/T', '/PID', String(p.pid)]);
  await waitFor('no process of this run left', async () => (await ownProcesses()).length === 0, 30000).catch(() => {});
};

// Main-process access through the inspector, as the other desktop checks do.
async function main(expression) {
  const targets = await fetch('http://127.0.0.1:9231/json/list', { signal: AbortSignal.timeout(3000) }).then(r => r.json());
  const socket = new WebSocket(targets[0].webSocketDebuggerUrl);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Main-process request timed out.')), 20000);
      socket.onerror = () => { clearTimeout(timer); reject(new Error('Inspector connection failed.')); };
      socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
      socket.onmessage = event => {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        clearTimeout(timer);
        if (message.result?.exceptionDetails) reject(new Error(JSON.stringify(message.result.exceptionDetails)));
        else resolve(message.result?.result?.value);
      };
    });
  } finally { socket.close(); }
}

function launch(label) {
  const child = spawn(exe, ['--hidden', '--disable-frame-rate-limit', `--user-data-dir=${profile}`, '--inspect=127.0.0.1:9231', '--remote-debugging-port=9229'],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  logs[label] = '';
  const add = data => { logs[label] = (logs[label] + data).slice(-50000); };
  child.stdout.on('data', add); child.stderr.on('data', add);
  const exited = new Promise(resolve => child.once('exit', code => resolve(code)));
  let done = false; void exited.then(() => { done = true; });
  return { child, pid: child.pid, exited, hasExited: () => done };
}
async function ready(app) {
  await waitFor('the app to open its inspector and page', async () => {
    if (app.hasExited()) throw new Error('The app exited early. ' + (logs.last ?? ''));
    const [pages, inspector] = await Promise.all([9229, 9231].map(port => fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(800) }).then(r => r.json())));
    return pages.some(p => p.type === 'page') && inspector.length > 0;
  }, 90000);
}
async function connect() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
  const page = browser.contexts().flatMap(context => context.pages())[0];
  // Electron owns beforeunload; do not let Playwright answer it.
  page.on('dialog', () => {});
  await page.waitForFunction(() => document.querySelector('#update-notice') && document.querySelector('.menubar'), null, { timeout: 60000 });
  return { browser, page };
}

// A release tagged v99.0.0 whose only asset is the setup that was just built, with its true size and SHA-256.
async function fixtures({ answer, flipByte = false, size, digest }) {
  await main(`(() => {
    const electron = process.mainModule.require('electron'), fs = process.mainModule.require('node:fs'), path = process.mainModule.require('node:path');
    const bytes = fs.readFileSync(${JSON.stringify(setupFile)});
    const name = ${JSON.stringify(FAKE.name)}, base = 'https://github.com/stack-junkie/sj-paint/releases';
    const q = globalThis.__sjUpdateE2E = { confirms: 0, answer: ${answer}, fetches: [] };
    globalThis.fetch = async (url) => {
      url = String(url); q.fetches.push(url);
      if (url === 'https://api.github.com/repos/stack-junkie/sj-paint/releases/latest') return new Response(JSON.stringify({ tag_name: 'v99.0.0', draft: false, prerelease: false,
        html_url: base + '/tag/v99.0.0', assets: [{ name, state: 'uploaded', browser_download_url: base + '/download/v99.0.0/' + name, size: ${size}, digest: 'sha256:${digest}' }] }));
      if (url === base + '/download/v99.0.0/' + name) return Response.redirect('https://release-assets.githubusercontent.com/e2e/' + name, 302);
      if (url.startsWith('https://release-assets.githubusercontent.com/e2e/')) return new Response(bytes);
      throw new Error('Unexpected request: ' + url);
    };
    electron.dialog.showMessageBox = async (_window, options) => {
      q.confirms++; q.lastButtons = options.buttons;
      if (${flipByte}) {
        // The unsaved question is open: change one byte of the downloaded setup.
        const dir = ${JSON.stringify(updatesDir)};
        const folder = fs.readdirSync(dir).find(item => item.startsWith('SJ Paint Update-'));
        const fd = fs.openSync(path.join(dir, folder, name), 'r+'), one = Buffer.alloc(1);
        fs.readSync(fd, one, 0, 1, 4096); one[0] ^= 0xff; fs.writeSync(fd, one, 0, 1, 4096); fs.closeSync(fd);
        q.flipped = true;
      }
      return { response: q.answer };
    };
    return true;
  })()`);
}

const canvasData = page => page.locator('#canvas').evaluate(canvas => canvas.toDataURL());
async function draw(page) {
  await page.getByRole('button', { name: 'Pencil', exact: true }).click();
  const box = await page.locator('#overlay').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 50, { steps: 6 }); await page.mouse.up();
  await page.waitForFunction(() => document.title.includes('•'), null, { timeout: 10000 });
}
async function chooseUpdateAndRestart(page) {
  await page.locator('[data-menu="file"]').click();
  await page.locator('[data-command="check-for-updates"]').click();
  await page.locator('#dialog[open] .update-prompt').waitFor({ timeout: 30000 });
  const label = await page.locator('#dialog button[type="submit"]').textContent();
  if (label !== 'Update and restart') throw new Error(`The dialog offers "${label}", not Update and restart.`);
  await page.locator('#dialog button[type="submit"]').click();
}
const updateFolders = async () => (await fs.readdir(updatesDir).catch(() => [])).filter(n => n.startsWith('SJ Paint Update-'));

async function caseA(fx) {
  const app = launch('caseA'); await ready(app);
  const { browser, page } = await connect();
  try {
    await fixtures({ ...fx, answer: 2 }); // Cancel
    await draw(page);
    const pixels = await canvasData(page), mark = timeline.length;
    await chooseUpdateAndRestart(page);
    await waitFor('the unsaved question', async () => await main('__sjUpdateE2E.confirms') > 0, 180000);
    await waitFor('the canceled notice', () => page.evaluate(() => /canceled/.test(document.querySelector('#update-text').textContent)), 30000);
    record('A: the app is still open with the same drawing after Cancel', !page.isClosed() && !app.hasExited() && (await page.title()).includes('•') && await canvasData(page) === pixels);
    record('A: the Update available button is still there', await page.evaluate(() => !document.querySelector('#update-available').hidden));
    record('A: no setup process started and the marker is unchanged', !setupSeenSince(mark) && await sha256(markerFile) === state.markerHash, { setup: setupSeenSince(mark) });
    record('A: the downloaded setup was deleted', (await updateFolders()).length === 0, await updateFolders());
    // An ordinary close afterwards must not install.
    await main('(() => { __sjUpdateE2E.answer = 1; setTimeout(() => process.mainModule.require("electron").BrowserWindow.getAllWindows()[0].close(), 50); return true; })()');
    await Promise.race([app.exited, sleep(60000)]);
    await sleep(8000);
    record('A: a normal close afterwards ends the app and starts no setup', app.hasExited() && !setupSeenSince(mark) && await sha256(markerFile) === state.markerHash, { exited: app.hasExited() });
  } finally { await browser.close().catch(() => {}); await killAll(); }
}

async function caseB(fx) {
  const app = launch('caseB'); await ready(app);
  const { browser, page } = await connect();
  const oldPid = app.pid, mark = timeline.length;
  try {
    await fixtures({ ...fx, answer: 1 });
    record('B: the marker is in place before the update', await sha256(markerFile) === state.markerHash);
    await chooseUpdateAndRestart(page); // a clean drawing: no question
    await waitFor('the old app to end', () => app.hasExited(), 180000);
    await waitFor('the setup to run', () => setupSeenSince(mark), 60000).catch(() => {});
    const restored = await waitFor('the marker file to be replaced by the reinstall', async () => await sha256(markerFile) === state.originalHash, 300000).catch(error => error.message);
    const fresh = await waitFor('a new SJ Paint process from the installed path', async () => (await ownProcesses()).find(p => !p.setup && p.exe.toLowerCase() === exe.toLowerCase() && p.pid !== oldPid), 180000).catch(error => error.message);
    record('B: the old process ended, the setup ran, the marker was replaced and a new SJ Paint is running from the installed path',
      app.hasExited() && setupSeenSince(mark) && restored === true && typeof fresh === 'object', { setup: setupSeenSince(mark), restored, fresh });
  } finally { await browser.close().catch(() => {}); await killAll(); }
}

async function caseC(fx) {
  const app = launch('caseC'); await ready(app);
  const { browser, page } = await connect();
  const oldPid = app.pid, mark = timeline.length;
  let second;
  try {
    await fixtures({ ...fx, answer: 1, flipByte: true }); // Don't save, after one byte of the setup changed
    await draw(page);
    await chooseUpdateAndRestart(page);
    await waitFor('the old app to end', () => app.hasExited(), 180000);
    await browser.close().catch(() => {});
    // The app reopens with the same flags, so the inspector comes back.
    await sleep(2000);
    await waitFor('the reopened app', async () => (await fetch('http://127.0.0.1:9229/json/list', { signal: AbortSignal.timeout(800) }).then(r => r.json())).some(p => p.type === 'page'), 120000);
    second = await connect();
    const text = await waitFor('the failure notice', () => second.page.evaluate(() => { const n = document.querySelector('#update-notice'); return !n.hidden && /could not start the update/.test(n.textContent) ? n.textContent : ''; }), 60000);
    const reopened = (await ownProcesses()).find(p => !p.setup && p.pid !== oldPid);
    record('C: after one byte changed the setup did not run and the app opened again saying so', !setupSeenSince(mark) && Boolean(reopened) && /could not start the update/.test(text) &&
      await sha256(markerFile) === state.originalHash, { text, setup: setupSeenSince(mark), reopened: Boolean(reopened) });
  } finally { await second?.browser.close().catch(() => {}); await browser.close().catch(() => {}); await killAll(); }
}

const state = {};
let fatal = null;
try {
  const info = await fs.stat(setupFile);
  const digest = await sha256(setupFile);
  const fx = { size: info.size, digest };
  await fs.rm(work, { recursive: true, force: true });
  await fs.mkdir(profile, { recursive: true });
  // Install silently for the current user into the work folder.
  const install = spawn(setupFile, ['/S', '/currentuser', `/D=${installDir}`], { windowsHide: true, stdio: 'ignore' });
  const code = await new Promise((resolve, reject) => { install.once('error', reject); install.once('exit', resolve); setTimeout(() => reject(new Error('The first install timed out.')), 300000); });
  await waitFor('the installed program and uninstaller', async () => (await fs.stat(exe).then(() => true, () => false)) && (await fs.stat(uninstaller).then(() => true, () => false)), 60000);
  record('The setup installed the program and its uninstaller', code === 0, { code });
  // A marker only a real reinstall changes: a bundled license file the app does not read to start.
  state.originalHash = await sha256(markerFile);
  await fs.writeFile(markerFile, 'sj-paint update check marker\n');
  state.markerHash = await sha256(markerFile);
  record('The marker differs from the shipped file', state.markerHash !== state.originalHash);
  for (const [name, run] of [['A', caseA], ['B', caseB], ['C', caseC]]) {
    try { await run(fx); } catch (error) { record(`${name}: finished without an error`, false, { error: error.message, log: (logs[`case${name}`] ?? '').slice(-2000) }); }
  }
} catch (error) { fatal = error.message; record('The check ran to its end', false, { error: fatal }); }
finally {
  sampling = false; await sampler.catch(() => {});
  await killAll().catch(() => {});
  // Always uninstall (QuietUninstallString: <uninstaller> /currentuser /S).
  let uninstall = 'not installed';
  if (await fs.stat(uninstaller).then(() => true, () => false)) {
    await run(uninstaller, ['/currentuser', '/S']);
    uninstall = await waitFor('the uninstall to finish', async () => !(await fs.stat(exe).then(() => true, () => false)), 90000).then(() => 'uninstalled', error => error.message);
  }
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(path.join(output, 'windows-update.json'), JSON.stringify({ version, checks, uninstall, fatal }, null, 2));
  await fs.writeFile(path.join(output, 'windows-update-timeline.json'), JSON.stringify(timeline, null, 2));
  await fs.writeFile(path.join(output, 'windows-update-app.log'), Object.entries(logs).map(([name, text]) => `== ${name}\n${text}`).join('\n'));
  console.log(`Uninstall: ${uninstall}`);
}
process.exit(checks.length && checks.every(c => c.ok) ? 0 : 1);
