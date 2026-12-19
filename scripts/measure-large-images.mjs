// Times pasting, moving, undoing, drawing on and saving a large picture in the real editor, headless, and reports its memory.
// node scripts/measure-large-images.mjs [--size 5000x4000] [--layers 1] [--noise]
// The picture is pasted into a new drawing that then gets the extra layers. --noise makes it a hard one to compress.
// Moving the paste is measured at fit zoom and at 100%. Then the picture is opened again, and all of its pixels are selected
// and moved, resized and rotated at both zooms, followed by a small part of them. At the end the pencil draws on
// a new picture of the same size, at both zooms. A frame is the middle time between two frames of a drag that gets one pointer
// move a frame. For the selection drags, first is the first frame, p95 is the 95th percentile and drop deselects.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const option = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const [width, height] = option('size', '5000x4000').split('x').map(Number), layers = Number(option('layers', 1)), noise = process.argv.includes('--noise');
const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
await server.listen();
const browser = await chromium.launch({ headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
  ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: 'chrome' }) });
const session = await browser.newBrowserCDPSession();
const MB = value => Math.round(value / 1048576);
/** Memory of the page's process in MB, now and at its highest, and the processor time of every browser process in seconds. */
async function usage() {
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  const pages = processInfo.filter(item => item.type === 'renderer').map(item => {
    if (process.platform === 'win32') return execFileSync('powershell', ['-NoProfile', '-Command', `$p=Get-Process -Id ${item.id}; "$($p.PrivateMemorySize64) $($p.PeakPagedMemorySize64)"`]).toString().trim().split(' ').map(Number);
    const status = fs.readFileSync(`/proc/${item.id}/status`, 'utf8');
    return ['RssAnon', 'VmHWM'].map(key => Number(status.match(new RegExp(`${key}:\\s+(\\d+)`))[1]) * 1024);
  }).sort((a, b) => b[0] - a[0])[0];
  return { now: MB(pages[0]), peak: MB(pages[1]), cpu: processInfo.reduce((sum, item) => sum + item.cpuTime, 0) };
}
try {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  page.on('pageerror', error => console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
  await page.locator('#overlay').waitFor();
  await page.waitForTimeout(1500);
  const memory = { start: await usage() };
  await page.waitForTimeout(4000);
  const idle = async from => +(((await usage()).cpu - from.cpu) / 4 * 100).toFixed(1);
  const idleEmpty = await idle(memory.start);
  await page.evaluate(async ({ width, height, noise }) => {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
    for (let n = 0; n < 400; n++) { ctx.fillStyle = `hsl(${n * 9 % 360} 50% 45%)`; ctx.beginPath(); ctx.arc(n * 733 % width, n * 397 % height, 120, 0, 7); ctx.fill(); }
    if (noise) {
      const tile = document.createElement('canvas'); tile.width = tile.height = 1024;
      const image = new ImageData(1024, 1024), words = new Uint32Array(image.data.buffer); let seed = 1;
      for (let i = 0; i < words.length; i++) { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; words[i] = seed >>> 8 | 0xff000000; }
      tile.getContext('2d').putImageData(image, 0, 0); ctx.fillStyle = ctx.createPattern(tile, 'repeat'); ctx.fillRect(0, 0, width, height);
    }
    const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png')); c.width = c.height = 0;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: ['image/png'], getType: async () => blob }], write: async items => { await items[0].getType('image/png'); } } });
    const overlay = document.querySelector('#overlay');
    overlay.setPointerCapture = overlay.releasePointerCapture = () => {}; overlay.hasPointerCapture = () => false;
    window.measure = {
      blob,
      frame: () => new Promise(requestAnimationFrame),
      async settled() { await this.frame(); await this.frame(); },
      async time(work) { const at = performance.now(); await work(); await this.settled(); return Math.round(performance.now() - at); },
      send(type, x, y, target = overlay) { const { state } = paintApp, r = document.querySelector('#stage').getBoundingClientRect(); target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x * state.zoom, clientY: r.top + y * state.zoom })); },
      async zoom(to) {
        const viewport = document.querySelector('#viewport');
        if (to === 'fit') paintApp.actions.fit(); else paintApp.setZoom(to);
        await this.settled(); viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2; viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2; await this.settled();
      },
      async drag(from, to, steps, grip) {
        await this.settled();
        const down = await this.time(() => this.send('pointerdown', ...from, grip)), frames = [];
        for (let i = 1; i <= steps; i++) frames.push(await (async () => { const at = performance.now(); this.send('pointermove', from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps); await this.frame(); return performance.now() - at; })());
        const up = await this.time(() => this.send('pointerup', ...to)), first = Math.round(frames[0]); frames.sort((a, b) => a - b);
        return { down, first, frame: Math.round(frames[steps >> 1]), p95: Math.round(frames[Math.ceil(steps * .95) - 1]), up };
      },
    };
  }, { width, height, noise });
  const result = await page.evaluate(async () => {
    const at = performance.now(); await paintApp.actions.paste(); const offered = document.querySelector('#dialog[open]')?.innerText ?? document.querySelector('#toast:not([hidden])')?.textContent;
    await measure.settled(); return { paste: Math.round(performance.now() - at), offered, size: paintApp.doc.selection && [paintApp.doc.selection.canvas.width, paintApp.doc.selection.canvas.height].join(' x ') };
  }).catch(error => ({ error: error.message }));
  memory.pasted = await usage();
  if (result.size !== `${width} x ${height}`) throw new Error(`The paste was refused: ${JSON.stringify(result)}`);
  const times = { paste: result.paste };
  Object.assign(times, await page.evaluate(async layers => {
    const out = {}, { doc } = paintApp, w = doc.width, h = doc.height;
    for (const [name, zoom] of [['Fit', 'fit'], ['100', 1]]) {
      await measure.zoom(zoom); const move = await measure.drag([w / 2, h / 2], [w / 2 + 300, h / 2 + 200], 30);
      out[`moveStart${name}`] = move.down; out[`moveFrame${name}`] = move.frame; out[`moveEnd${name}`] = move.up;
    }
    await measure.zoom('fit');
    out.drop = await measure.time(() => doc.commitSelection());
    out.undo = await measure.time(() => doc.undo()); out.redo = await measure.time(() => doc.redo());
    while (doc.layers.length < layers) doc.addLayer();
    out.selectAll = await measure.time(() => doc.selectAll()); out.deselect = await measure.time(() => doc.commitSelection());
    out.layerSetting = await measure.time(() => doc.setLayer(doc.activeLayerId, { name: 'Renamed' }));
    return out;
  }, layers));
  memory.edited = await usage();
  times.recoveryCopy = await page.evaluate(() => measure.time(() => paintApp.doc.recoveryText()));
  times.recoveryCopyAgain = await page.evaluate(() => { const { doc } = paintApp; doc.setLayer(doc.activeLayerId, { name: 'Again' }); return measure.time(() => doc.recoveryText()); });
  memory.saved = await usage();
  await page.waitForTimeout(1500);
  const from = await usage(); await page.waitForTimeout(4000); const idleFull = await idle(from);
  Object.assign(times, await page.evaluate(async ({ width, height, layers }) => {
    const out = {}, { doc, state } = paintApp; doc.newDocument(width, height); while (doc.layers.length < layers) doc.addLayer();
    state.tool = 'pencil'; state.size = 20;
    for (const [name, zoom] of [['Fit', 'fit'], ['100', 1]]) {
      await measure.zoom(zoom); const draw = await measure.drag([width / 2, height / 2], [width / 2 + 300, height / 2 + 200], 30);
      out[`penDown${name}`] = draw.down; out[`penFrame${name}`] = draw.frame; out[`penUp${name}`] = draw.up;
    }
    return out;
  }, { width, height, layers }));
  memory.drawn = await usage();
  const drags = await page.evaluate(async layers => {
    const rows = {}, { doc, state } = paintApp, image = await createImageBitmap(measure.blob), { width, height } = image;
    doc.newDocument(width, height); doc.activeLayer.canvas.getContext('2d').drawImage(image, 0, 0); image.close();
    while (doc.layers.length < layers) doc.addLayer();
    doc.selectLayer(doc.layers[0].id); state.tool = 'select';
    for (const [what, size, kinds] of [['all', [width, height], ['move', 'resize', 'rotate']], ['400 x 300', [400, 300], ['move']]]) for (const kind of kinds) for (const zoom of ['fit', 1]) {
      await measure.zoom(zoom);
      const select = await measure.time(() => doc.selectRect((width - size[0]) / 2, (height - size[1]) / 2, ...size));
      const { center, handles, rotationHandle } = doc.getSelectionGeometry({ zoom: state.zoom }), from = kind === 'move' ? center : kind === 'resize' ? handles[4] : rotationHandle;
      const drag = await measure.drag(from, [from[0] + (kind === 'resize' ? -300 : 300), from[1] + (kind === 'resize' ? -200 : 200)], 30, kind === 'rotate' ? document.querySelector('#selection-rotation') : undefined);
      const drop = await measure.time(() => doc.commitSelection()), undo = await measure.time(() => doc.undo());
      rows[`${kind} ${what}, ${zoom === 1 ? '100%' : zoom}`] = { select, ...drag, drop, undo };
    }
    return rows;
  }, layers);
  console.log(`${width} x ${height}, ${layers} layers. Times in ms, memory in MB.`);
  console.table(times);
  console.log('Dragging a selection of existing pixels'); console.table(drags);
  console.table(Object.fromEntries(Object.entries(memory).map(([key, { now, peak }]) => [key, { now, peak }])));
  console.log(`Processor use while idle, percent of one core: ${idleEmpty} empty, ${idleFull} with the picture`);
} catch (error) { console.error(error.message); process.exitCode = 1; } finally { await browser.close(); await server.close(); }
