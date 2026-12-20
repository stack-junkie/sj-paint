// Paints the same strokes with the code of another commit and with the working tree, and compares every pixel.
// node scripts/compare-strokes.mjs <commit> [--gpu] [--brushes pencil,ink-pen]
// Software rendering repeats exactly, so there no value may be off by more than a rounding step. A graphics card smooths
// edges a little differently when the same shapes reach it in other portions, so --gpu only reports how far apart they are.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { root, takeFlag, takeOption } from './brush-tools.mjs';

const args = process.argv.slice(2), gpu = takeFlag(args, '--gpu'), only = takeOption(args, '--brushes')?.split(',');
if (args.length !== 1) throw new Error('Usage: node scripts/compare-strokes.mjs <commit> [--gpu] [--brushes ids]');
const commit = execFileSync('git', ['rev-parse', '--short', `${args[0]}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), folder = path.join(root, 'output', 'compare-strokes', commit);
await fs.mkdir(folder, { recursive: true });
const archive = path.join(folder, 'src.tar');
execFileSync('git', ['archive', '-o', archive, commit, 'src'], { cwd: root });
execFileSync('tar', ['-xf', 'src.tar'], { cwd: folder });

/** Runs in the page. Returns the strokes that differ, as { name, values, most }. */
async function compare({ old, only }) {
  const load = async base => ({ brushes: await import(`${base}/brushes.js`), sj: await import(`${base}/sj-brushes.js`), eraser: await import(`${base}/eraser.js`), pixel: await import(`${base}/sj-pixel.js`), media: await import(`${base}/natural-media.js`), engine: await import(`${base}/engine.js`) });
  const codes = [await load(old), await load('/src')], [{ brushes: { BRUSHES }, sj: { SJ_BRUSHES } }] = codes;
  // More than one tile of the stroke surfaces in both directions.
  const differing = [];
  let strokes = 0;
  const path = [[300, 440], [420, 505], [530, 520], [640, 480], [560, 400], [500, 530], [610, 600], [-40, 560], [30, 500]];
  const scenes = {
    plain: {}, large: { size: 330, opacity: .6, batch: true, room: [1200, 1000] }, faint: { opacity: .45, size: 23 }, batched: { batch: true }, lone: { path: [[512, 512]] }, beside: { path: [[-900, -900], [-870, -880], [40, 60]], batch: true },
    mirrored: { symmetry: 'kaleidoscope', batch: true, size: 18 }, steady: { stabilizer: 30 }, palette: { palette: [[0xff0000, 0x00aa44], [0x2244ff]] },
    // Reads a picture that the stroke before it has moved to the graphics card.
    second: { after: 'ink-pen', batch: true },
  };
  const documents = { layer: {}, mask: { mask: true }, locked: { locked: true }, 'locked mask': { mask: true, locked: true }, cancelled: { cancel: true } };
  function paint(doc, code, kind, id, scene, finish) {
    const { size = 31, opacity = 1, batch = false, stabilizer = 0, palette } = scene, context = doc.paintCanvas.getContext('2d'), still = kind === 'eraser' || kind === 'pixel' || kind === 'sj' && code.media.isMedia(code.sj.SJ_BRUSHES.find(brush => brush.id === id).effect), kept = doc.beginStroke ? doc.beginStroke('Ink', { still }) : doc.begin('Ink', { paint: true });
    const options = { kept, color: '#c03070', secondaryColor: '#20c0a0', size, opacity, seed: `${id}:1`, batch, palette, mirrors: scene.symmetry && code.sj.symmetryMatrices(scene.symmetry, doc.width, doc.height) };
    let stroke = kind === 'paint' ? code.brushes.createStroke(context, id, options)
      : kind === 'sj' ? code.sj.createSjStroke(context, code.sj.SJ_BRUSHES.find(brush => brush.id === id), options)
      : kind === 'eraser' ? code.eraser.createEraserStroke(context, { kept, size, opacity, mode: id, primary: '#30a040', secondary: '#f0e010' })
      : code.pixel.createPixelStroke(context, { kept, color: '#c0307080', size: id, opacity });
    const { flush } = stroke;
    if (stabilizer) stroke = code.sj.stabilized(stroke, stabilizer);
    let time = 0, at;
    for (const [x, y] of scene.path ?? path) {
      const from = at ?? [x, y], steps = Math.max(1, Math.round(Math.hypot(x - from[0], y - from[1]) / 13)); at = [x, y];
      for (let step = 1; step <= steps; step++) { const t = step / steps; stroke.move(from[0] + (x - from[0]) * t, from[1] + (y - from[1]) * t, .3 + .4 * t, time += 7); if (batch && step % 4 === 0) flush?.(); }
    }
    stroke.end();
    finish(doc);
  }
  const pixels = doc => doc.layers.flatMap(layer => [layer.canvas, layer.mask]).filter(Boolean).map(canvas => canvas.getContext('2d').getImageData(0, 0, doc.width, doc.height).data);
  function run(code, kind, id, scene, { mask, locked, cancel }) {
    const doc = new code.engine.PaintDocument(); doc.newDocument(...scene.room ?? [720, 640]); doc.addLayer();
    const c = doc.activeLayer.canvas.getContext('2d');
    c.fillStyle = '#30a040'; c.fillRect(350, 300, 250, 320); c.fillStyle = '#2050c070'; c.fillRect(520, 380, 300, 260); c.fillRect(0, 480, 60, 90);
    for (let n = 0; n < 60; n++) { c.fillStyle = `hsl(${n * 37} 70% 50%)`; c.fillRect(340 + n * 53 % 400, 360 + n * 91 % 300, 9, 14); }
    if (mask) { doc.addLayerMask(doc.activeLayerId); doc.maskEditing = true; }
    if (locked) doc.setLayer(doc.activeLayerId, { lockAlpha: true });
    const states = [];
    if (scene.after) paint(doc, code, 'sj', scene.after, { size: 12 }, () => doc.commit());
    paint(doc, code, kind, id, scene, () => { if (cancel) doc.cancel(); else doc.commit(); states.push(pixels(doc)); });
    if (!cancel) { doc.undo(); states.push(pixels(doc)); doc.redo(); states.push(pixels(doc)); }
    return states.flat();
  }
  function check(name, kind, id, scene, setting) {
    const [before, after] = codes.map(code => run(code, kind, id, scene, setting));
    let values = 0, most = 0; strokes++;
    if (before.length !== after.length) values = -1;
    else before.forEach((data, at) => { const now = after[at], a = new Uint32Array(data.buffer), b = new Uint32Array(now.buffer); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) for (let j = i * 4; j < i * 4 + 4; j++) if (data[j] !== now[j]) { values++; most = Math.max(most, Math.abs(data[j] - now[j])); } });
    if (values) differing.push({ name, values, most });
  }
  const picked = id => !only || only.includes(String(id));
  const all = [...BRUSHES.map(({ id }) => ['paint', id]), ...SJ_BRUSHES.map(({ id }) => ['sj', id]), ['eraser', 'erase'], ['eraser', 'replace'], ['pixel', 1], ['pixel', 7]].filter(([, id]) => picked(id));
  // Every brush gets a plain stroke and one of the other scenes in turn. The first brush of each way of painting gets all of them.
  const seen = new Set(), names = Object.keys(scenes), places = Object.keys(documents);
  for (const [at, [kind, id]] of all.entries()) {
    const brush = kind === 'sj' && SJ_BRUSHES.find(item => item.id === id);
    const way = brush ? [brush.effect, brush.tip, brush.secondTip !== 'none', brush.grain > 0 && brush.textureLock, brush.glow > 0].join() : `${kind} ${id}`, first = !seen.has(way); seen.add(way);
    for (const [n, scene] of names.entries()) if (only || first || n === 0 || n === 1 + at % (names.length - 1)) check(`${kind} ${id}, ${scene}`, kind, id, scenes[scene], documents.layer);
    for (const [n, place] of places.entries()) if (n && (only || first && n === 1 + at % (places.length - 1) || kind !== 'sj')) check(`${kind} ${id}, ${place}`, kind, id, scenes.batched, documents[place]);
    await new Promise(resolve => setTimeout(resolve));
  }
  return { strokes, differing };
}

const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: gpu ? ['--enable-gpu', '--ignore-gpu-blocklist'] : ['--disable-gpu'],
    ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: process.env.PAINT_CHROME_CHANNEL || 'chrome' }) });
  const page = await browser.newPage();
  // An empty page, because the editor's own page reloads when the development server asks for it.
  const address = `http://127.0.0.1:${server.httpServer.address().port}/compare`;
  await page.route(address, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(address);
  const { strokes, differing } = await page.evaluate(compare, { old: `/output/compare-strokes/${commit}/src`, only });
  console.table(differing.sort((a, b) => b.most - a.most).slice(0, 40));
  console.log(`${strokes} strokes compared with ${commit} on ${gpu ? 'the graphics card' : 'the processor'}. ${differing.length} differ.`);
  if (differing.some(({ values, most }) => values < 0 || most > 1) && !gpu) process.exitCode = 1;
} finally { await browser?.close(); await server.close(); }
