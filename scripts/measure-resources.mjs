// Runs rounds of new, open, paste, draw, undo, redo, two filters, save to memory and open again in the real editor, headless,
// and reports what the page and graphics processes hold after each round, once garbage collection has run.
// node scripts/measure-resources.mjs [--size 4000x3000] [--rounds 30] [--csv path] [--describe] [--snapshot path] [--skip paste,draw,filters,save]
// --describe lists the canvases still alive at the end. --snapshot writes a heap snapshot at the end, to find what holds them.
// Memory is the Windows private bytes of the process (RssAnon on Linux), in MB. A canvas counts as live while the page still refers to it.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const option = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const [width, height] = option('size', '4000x3000').split('x').map(Number), rounds = Number(option('rounds', 30)), skip = option('skip', '').split(','), csv = option('csv', '');
const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
await server.listen();
const browser = await chromium.launch({ headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
  ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: 'chrome' }) });
const session = await browser.newBrowserCDPSession();
const MB = value => Math.round(value / 1048576);
function privateBytes(ids) {
  if (!ids.length) return {};
  if (process.platform === 'win32') {
    const rows = execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${ids.join(',')} | ForEach-Object { "$($_.Id) $($_.PrivateMemorySize64)" }`]).toString().trim().split(/\r?\n/);
    return Object.fromEntries(rows.map(row => row.trim().split(' ')).map(([id, bytes]) => [id, Number(bytes)]));
  }
  return Object.fromEntries(ids.map(id => [id, Number(fs.readFileSync(`/proc/${id}/status`, 'utf8').match(/RssAnon:\s+(\d+)/)[1]) * 1024]));
}
async function processes() {
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  const bytes = privateBytes(processInfo.filter(item => item.type === 'renderer' || item.type === 'GPU').map(item => item.id));
  const biggest = type => MB(Math.max(0, ...processInfo.filter(item => item.type === type).map(item => bytes[item.id] ?? 0)));
  return { page: biggest('renderer'), gpu: biggest('GPU') };
}
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } }), page = await context.newPage();
  page.on('pageerror', error => console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
  await page.locator('#overlay').waitFor();
  await page.waitForTimeout(1500);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Runtime.enable'); await cdp.send('HeapProfiler.enable');
  await page.evaluate(async ({ width, height, skip }) => {
    const { EFFECTS } = await import('/src/sj-effects.js');
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
    for (let n = 0; n < 300; n++) { ctx.fillStyle = `hsl(${n * 9 % 360} 50% 45%)`; ctx.beginPath(); ctx.arc(n * 733 % width, n * 397 % height, 90, 0, 7); ctx.fill(); }
    const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png')); c.width = c.height = 0;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: ['image/png'], getType: async () => blob }], write: async () => {} } });
    const overlay = document.querySelector('#overlay');
    overlay.setPointerCapture = overlay.releasePointerCapture = () => {}; overlay.hasPointerCapture = () => false;
    const frame = () => new Promise(requestAnimationFrame);
    const send = (type, x, y) => { const r = document.querySelector('#stage').getBoundingClientRect(), { state } = paintApp;
      overlay.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x * state.zoom, clientY: r.top + y * state.zoom })); };
    const filter = async id => {
      const { doc } = paintApp, fx = EFFECTS.find(effect => effect.id === id), target = doc.captureEditTarget(), bitmap = await createImageBitmap(target.canvas);
      await new Promise((resolve, reject) => {
        const values = Object.fromEntries(fx.params.map(p => [p.name, p.value])), worker = new Worker('/src/effect-worker.js', { type: 'module' });
        worker.onmessage = ({ data }) => { worker.terminate(); data.error ? reject(new Error(data.error)) : (doc.applyEffect(target, fx.label, data.image, false, data), resolve()); };
        worker.onerror = event => { worker.terminate(); reject(new Error(event.message)); };
        worker.postMessage({ id, bitmap, settings: { values, mix: 100, mask: null, lockAlpha: false } }, [bitmap]);
      });
    };
    window.round = async () => {
      const { doc, state, actions } = paintApp;
      doc.newDocument(width, height); await frame();
      const bitmap = await createImageBitmap(blob), picture = document.createElement('canvas'); picture.width = width; picture.height = height;
      picture.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0); bitmap.close();
      doc.loadPicture({ canvas: picture, resolution: null }); actions.fit(); await frame();
      if (!skip.includes('paste')) { await actions.paste(); await frame(); doc.commitSelection(); await frame(); }
      if (!skip.includes('draw')) {
        state.tool = 'pencil'; state.size = 20;
        send('pointerdown', width / 2, height / 2);
        for (let i = 1; i <= 20; i++) { send('pointermove', width / 2 + i * 10, height / 2 + i * 6); await frame(); }
        send('pointerup', width / 2 + 200, height / 2 + 120); await frame();
        doc.undo(); await frame(); doc.redo(); await frame();
      }
      if (!skip.includes('filters')) { await filter('blur'); await frame(); await filter('pixelate'); await frame(); }
      if (!skip.includes('save')) { const text = await doc.projectText(); await doc.load(JSON.parse(text)); await frame(); }
      doc.newDocument(); actions.fit(); await frame(); await frame();
    };
  }, { width, height, skip });
  const countOf = async prototype => {
    const proto = await cdp.send('Runtime.evaluate', { expression: `${prototype}.prototype` });
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId, objectGroup: 'count' });
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function(){return this.length}' });
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'count' });
    return result.value;
  };
  const live = async () => {
    await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage'), counters = await cdp.send('Memory.getDOMCounters');
    return { heap: MB(usedSize), canvases: await countOf('HTMLCanvasElement'), offscreen: await countOf('OffscreenCanvas'), listeners: counters.jsEventListeners, nodes: counters.nodes };
  };
  const table = [];
  for (let n = 1; n <= rounds; n++) {
    const at = Date.now(); await page.evaluate(() => window.round());
    await page.waitForTimeout(500);
    const counts = await live(); await page.waitForTimeout(300);
    table.push({ round: n, ...(await processes()), ...counts, seconds: Math.round((Date.now() - at) / 1000) });
    if (n % 5 === 0 || n <= 3) console.log(JSON.stringify(table.at(-1)));
  }
  if (option('snapshot', '')) {
    const chunks = []; cdp.on('HeapProfiler.addHeapSnapshotChunk', ({ chunk }) => chunks.push(chunk));
    await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); fs.writeFileSync(option('snapshot', ''), chunks.join(''));
  }
  if (process.argv.includes('--describe')) {
    const proto = await cdp.send('Runtime.evaluate', { expression: 'HTMLCanvasElement.prototype' });
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId });
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, returnByValue: true,
      functionDeclaration: 'function(){return this.map(c=>[c.width,c.height,c.isConnected,c.id||"",c.className||""].join(" "))}' });
    console.log('Live canvases (width height connected id class):\n' + result.value.join('\n'));
  }
  console.table(table);
  const [from, to] = [table[Math.min(2, table.length - 1)], table.at(-1)];
  const growth = key => `${from[key]} -> ${to[key]} (${from[key] ? Math.round((to[key] - from[key]) / from[key] * 100) : 0}%)`;
  console.log(`${width} x ${height}, ${rounds} rounds. Growth from round ${from.round} to ${to.round}:`);
  for (const key of ['page', 'gpu', 'heap', 'canvases', 'offscreen', 'listeners', 'nodes']) console.log(`  ${key}: ${growth(key)}`);
  if (csv) fs.writeFileSync(csv, ['round,page,gpu,heap,canvases,offscreen,listeners,nodes', ...table.map(row => [row.round, row.page, row.gpu, row.heap, row.canvases, row.offscreen, row.listeners, row.nodes].join(','))].join('\n'));
} catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; } finally { await browser.close(); await server.close(); }
