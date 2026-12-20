// Times pen down, every frame, pen up and undo of SJ Paint brushes in the real editor against the speed targets, headless.
// node scripts/measure-brushes.mjs [--size 5000x4000] [--layers 3] [--brush-size 40] [--brushes ids|all] [--symmetry kaleidoscope] [--part 1/8] [--out file.json] [--check]
// Every brush paints the same wave across the visible picture at the zoom that fits it, 30 frames long, as measure-commands.mjs does.
// All brushes share one document. A brush that misses is timed twice more and judged on the medians, and a stroke that has taken
// 5 s is ended early.
import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { root, takeFlag, takeOption } from './brush-tools.mjs';
import { SJ_BRUSHES } from '../src/sj-brushes.js';

const args = process.argv.slice(2), [width, height] = (takeOption(args, '--size') ?? '5000x4000').split('x').map(Number), layers = Number(takeOption(args, '--layers') ?? 3), size = Number(takeOption(args, '--brush-size') ?? 40), symmetry = takeOption(args, '--symmetry') ?? 'off';
const named = takeOption(args, '--brushes') ?? 'all', [part, parts] = (takeOption(args, '--part') ?? '1/1').split('/').map(Number), out = takeOption(args, '--out'), strict = takeFlag(args, '--check');
if (args.length) throw new Error(`Unknown arguments: ${args.join(' ')}`);
const every = SJ_BRUSHES.map(({ id }) => id), wanted = named === 'all' ? every : named.split(','), unknown = wanted.filter(id => !every.includes(id));
if (unknown.length) throw new Error(`Unknown brushes: ${unknown.join(', ')}`);
// Every `parts`th brush, so each part has some of every type.
const ids = wanted.filter((_, at) => at % parts === part - 1), large = width * height > 20e6;
const limits = large ? { down: 100, frame: 33, p95: 50, up: 250, undo: 250 } : { down: 50, frame: 16.7, p95: 33, up: 100, undo: 100 };

const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
await server.listen();
const browser = await chromium.launch({ headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
  ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: 'chrome' }) });
try {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
  await page.locator('#overlay').waitFor();
  await page.evaluate(async ({ width, height, layers, size, symmetry }) => {
    const { doc, state, actions } = paintApp, overlay = document.querySelector('#overlay'), stage = document.querySelector('#stage'), viewport = document.querySelector('#viewport');
    overlay.setPointerCapture = overlay.releasePointerCapture = () => {}; overlay.hasPointerCapture = () => false;
    const frame = () => new Promise(requestAnimationFrame), settle = async () => { await frame(); await frame(); };
    doc.newDocument(width, height); while (doc.layers.length < layers) doc.addLayer();
    doc.layers.forEach((layer, i) => { const c = layer.canvas.getContext('2d');
      for (let n = 0; n < 40; n++) { c.fillStyle = `hsl(${(i * 40 + n * 9) % 360} 50% 40% / .7)`; c.beginPath(); c.arc((n * 733 + i * 91) % width, (n * 397 + i * 53) % height, Math.min(width, height) / 12, 0, 7); c.fill(); } });
    doc._changed(); doc.markSaved(); Object.assign(state, { opacity: 1, sjStabilizer: 0, sjSymmetry: symmetry, sjSnap: false, primary: '#000000', secondary: '#ffffff' });
    document.querySelector('[data-tool="pencil"]').click(); actions.fit(); await settle();
    const send = (type, [x, y]) => { const r = stage.getBoundingClientRect(); overlay.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x * state.zoom, clientY: r.top + y * state.zoom })); };
    const points = Array.from({ length: 31 }, (_, i) => [width * (.25 + i / 60), height * (.5 + Math.sin(i / 5) * .2)]);
    window.timeBrush = async id => {
      Object.assign(state, { tool: 'sj-brush', sjBrush: id, size }); await settle();
      const began = performance.now(), took = async work => { const at = performance.now(); work(); await settle(); return performance.now() - at; };
      const down = await took(() => send('pointerdown', points[0])), times = []; let last = performance.now();
      for (const point of points.slice(1)) { send('pointermove', point); await frame(); const now = performance.now(); times.push(now - last); last = now; if (now - began > 5000) break; }
      const up = await took(() => send('pointerup', points.at(-1))), undo = await took(() => doc.undo()); times.sort((a, b) => a - b);
      return { down, frame: times[times.length >> 1], p95: times[Math.floor(times.length * .95)], up, undo };
    };
    await timeBrush('ink-pen'); await timeBrush('thick-bristle');
  }, { width, height, layers, size, symmetry });
  const missed = row => Object.entries(limits).filter(([name, limit]) => row[name] > limit).map(([name]) => name), middle = values => values.sort((a, b) => a - b)[values.length >> 1], rows = [];
  for (const id of ids) {
    const time = () => page.evaluate(brush => timeBrush(brush), id); let row = await time();
    if (missed(row).length) { const runs = [row, await time(), await time()]; row = Object.fromEntries(Object.keys(limits).map(name => [name, middle(runs.map(run => run[name]))])); }
    rows.push({ brush: id, ...Object.fromEntries(Object.entries(row).map(([name, ms]) => [name, +ms.toFixed(1)])), misses: missed(row).join(' ') });
  }
  if (out) await fs.writeFile(out, JSON.stringify(rows));
  const misses = rows.filter(row => row.misses);
  console.log(`${width} x ${height}, ${layers} layers, brush size ${size}, ${rows.length} brushes, times in ms. Limits: ${JSON.stringify(limits)}`);
  console.log(`Medians of all brushes: ${JSON.stringify(Object.fromEntries(Object.keys(limits).map(name => [name, middle(rows.map(row => row[name]))])))}`);
  if (misses.length) console.table(misses); else console.log('Every brush meets the targets.');
  if (errors.length) throw new Error(`The page reported errors:\n${errors.join('\n')}`);
  if (strict && misses.length) process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
