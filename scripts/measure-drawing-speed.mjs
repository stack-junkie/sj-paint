// Times pen down, every frame of a stroke and pen up in the real editor, headless.
// node scripts/measure-drawing-speed.mjs [--size 2560x1440] [--layers 10] [--brushes pencil,sj:smudge] [--brush-size 120] [--cpu]
// A name is the id of a Paint brush, eraser, pixel-pen or gradient, or sj: and the id of an SJ brush.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const option = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const [width, height] = option('size', '2560x1440').split('x').map(Number), layers = Number(option('layers', 10));
const size = Number(option('brush-size',120));
if (!Number.isFinite(size) || size<1 || size>500) throw new Error('Brush size must be 1 to 500.');
const brushes = option('brushes', 'pencil,sj:ink-pen,sj:cracked-paint,sj:smudge').split(',');
const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
await server.listen();
const browser = await chromium.launch({ headless: true, args: process.argv.includes('--cpu') ? ['--disable-gpu', '--disable-accelerated-2d-canvas'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
  ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: 'chrome' }) });
try {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  page.on('pageerror', error => console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
  await page.locator('#overlay').waitFor();
  console.log(await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl'), info = gl?.getExtension('WEBGL_debug_renderer_info'); return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'no WebGL'; }));
  const unknown = await page.evaluate(async names => {
    const { BRUSHES } = await import('/src/brushes.js'), { SJ_BRUSHES } = await import('/src/sj-brushes.js');
    const known = new Set([...BRUSHES.map(b => b.id), 'eraser', 'pixel-pen', 'gradient', ...SJ_BRUSHES.map(b => `sj:${b.id}`)]);
    return names.filter(name => !known.has(name));
  }, brushes);
  if (unknown.length) throw new Error(`Unknown brush: ${unknown.join(', ')}. Use a Paint brush id such as pencil, or sj: and an SJ brush id such as sj:ink-pen.`);
  const rows = await page.evaluate(async ({ width, height, layers, brushes, size }) => {
    const { doc, state } = paintApp, overlay = document.querySelector('#overlay');
    overlay.setPointerCapture = overlay.releasePointerCapture = () => {}; overlay.hasPointerCapture = () => false;
    doc.newDocument(width, height);
    while (doc.layers.length < layers) doc.addLayer();
    for (const [i, layer] of doc.layers.entries()) {
      const c = layer.canvas.getContext('2d');
      for (let n = 0; n < 40; n++) { c.fillStyle = `hsl(${(i * 40 + n * 9) % 360} 50% 40% / .7)`; c.beginPath(); c.arc((n * 733 + i * 91) % width, (n * 397 + i * 53) % height, 90, 0, 7); c.fill(); }
    }
    if (!state.layers) document.querySelector('[data-action="layers"]')?.click();
    const frame = () => new Promise(requestAnimationFrame), rows = [];
    const send = (type, x, y) => { const r = overlay.getBoundingClientRect(); overlay.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x * state.zoom, clientY: r.top + y * state.zoom })); };
    for (const name of brushes) {
      state.size = size; if (name.startsWith('sj:')) state.sjBrush = name.slice(3); state.tool = name.startsWith('sj:') ? 'sj-brush' : name;
      await frame(); await frame();
      let at = performance.now(); send('pointerdown', 200, 300); const down = performance.now() - at; await frame(); await frame();
      const times = [], work = [];
      for (let i = 0, last = performance.now(); i < 60; i++) {
        const began = performance.now();
        // A 250 Hz pen or mouse reports about four points per frame.
        for (let n = 0; n < 4; n++) { const t = (i * 4 + n) / 240; send('pointermove', 200 + t * (width - 400), height / 2 + Math.sin(t * 9) * height / 3); }
        work.push(performance.now() - began);
        await frame(); const now = performance.now(); times.push(now - last); last = now;
      }
      at = performance.now(); send('pointerup', width - 200, height / 2); const up = performance.now() - at;
      times.sort((a, b) => a - b); work.sort((a, b) => a - b);
      rows.push({ brush: name, penDown: Math.round(down), frameMedian: +times[30].toFixed(1), frameP95: +times[56].toFixed(1), moveWork: +work[30].toFixed(1), penUp: Math.round(up) });
    }
    return rows;
  }, { width, height, layers, brushes, size });
  console.log(`${width} x ${height}, ${layers} layers, times in ms`); console.table(rows);
  const budget = Number(option('max-frame', 0)), slow = budget ? rows.filter(row => row.frameMedian > budget) : [];
  if (slow.length) { console.error(`Slower than ${budget} ms per frame: ${slow.map(row => row.brush).join(', ')}`); process.exitCode = 1; }
} finally { await browser.close(); await server.close(); }
