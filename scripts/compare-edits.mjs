// Makes the same random edits with the code of another commit and with the working tree, and compares all that must not change:
// every pixel, the history and its size, what undo and redo give back, and whether the drawing counts as saved.
// node scripts/compare-edits.mjs <commit> [--documents 400] [--steps 40] [--seed 1] [--large 12] [--background]
// One document in --large has up to a million pixels, so that its surfaces are read in more than one part.
// With --background the working tree draws its whole-picture edits on a worker, as the editor does for a large picture.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { root, takeOption } from './brush-tools.mjs';

const args = process.argv.slice(2).filter(arg => arg !== '--background'), background = process.argv.includes('--background'), [documents, steps, seed, large] = [['--documents', 400], ['--steps', 40], ['--seed', 1], ['--large', 12]].map(([name, fallback]) => Number(takeOption(args, name) ?? fallback));
if (args.length !== 1) throw new Error('Usage: node scripts/compare-edits.mjs <commit> [--documents n] [--steps n] [--seed n] [--large n] [--background]');
const commit = execFileSync('git', ['rev-parse', '--short', `${args[0]}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), folder = path.join(root, 'output', 'compare-edits', commit);
await fs.mkdir(folder, { recursive: true });
execFileSync('git', ['archive', '-o', path.join(folder, 'src.tar'), commit, 'src'], { cwd: root });
execFileSync('tar', ['-xf', 'src.tar'], { cwd: folder });

/** Runs in the page. Returns the first difference of each document that has one, as text. */
async function compare({ old, from, to, steps, large, background }) {
  const engines = [await import(`${old}/engine.js`), await import('/src/engine.js')];
  const { EDITS, seeded } = await import('/scripts/verify-large-edits.mjs'), { differingRect, imageSurface } = await import('/src/surface-diff.js'), { createCanvas } = engines[1];
  const transforms = {
    turn(d, pick) { d.rotate([90, 180, 270, 17, 45, 359.5, 90.5][pick(7)]); },
    flip(d, pick) { d.flip(pick(2) === 0); },
    scale(d, pick) { const size = [12 + pick(60), 10 + pick(60)]; d.resize(...size, { scale: true, smooth: pick(4) > 0, target: ['document', 'selection-or-document'][pick(2)] }); },
    skew(d, pick) { d.resize(d.width, d.height, { scale: pick(2) === 0, skewX: pick(41) - 20, skewY: pick(3) ? 0 : pick(41) - 20, target: 'document' }); },
    shift(d, pick) { d.translateSelection(pick(40) / 8 - 2, pick(40) / 8 - 2); },
    turnSelection(d, pick) { if (d.selection) d.rotate(pick(360)); },
    sizeSelection(d, pick) { if (d.selection) d.resizeSelection(1 + pick(50), 1 + pick(50)); },
    specks(d, pick) {
      d.begin('Specks', { paint: true }); const c = d.paintCanvas.getContext('2d'); c.fillStyle = `rgb(${pick(256)} 9 9)`;
      for (let left = 1 + pick(7); left; left--) c.fillRect(pick(d.width), pick(d.height), 1, 1);
      d.commit();
    },
    maskWork(d, pick) {
      d.addLayerMask(d.activeLayerId, { fromSelection: pick(3) === 0, hide: pick(3) === 0 }); if (d.activeLayer.mask) d.maskEditing = true;
      for (let left = pick(3); left; left--) EDITS.stroke(d, pick);
      const steps = pick(3); for (let left = steps; left; left--) d.undo(); for (let left = steps; left; left--) d.redo();
      if (pick(2)) d.invertLayerMask(); if (pick(2)) d.removeLayerMask(d.activeLayerId, { apply: true });
    },
    filter(d, pick) {
      if (d.maskEditing || !d.layerShown(d.activeLayer)) return;
      const image = d.editableImage(), was = imageSurface(new ImageData(image.data.slice(), image.width, image.height)), count = pick(image.data.length / 4);
      for (let i = count * 4; i < Math.min(image.data.length, count * 4 + pick(400)); i++) image.data[i] = pick(256);
      // As the filter dialog does. The other commit may take less.
      const changed = pick(4) ? differingRect(was, imageSurface(image)) : undefined, pixels = changed && pick(3) ? was.read(changed.x, changed.y, changed.width, changed.height) : undefined;
      let made; if (pick(2)) { made = createCanvas(image.width, image.height); made.getContext('2d').putImageData(image, 0, 0); }
      d.applyEffect(d.captureEditTarget(), 'Filter', image, pick(5) === 0 && !d.selection && d.layers.length < 5, { changed, pixels, made });
    },
  };
  const edits = { ...EDITS, ...transforms }, names = [...Object.keys(edits), ...Object.keys(transforms)];
  /** A number that stands for the size and every value of an array. */
  const sum = values => { let a = 1, b = values.length; for (let i = 0; i < values.length; i++) { a = Math.imul(a ^ values[i], 0x01000193); b = Math.imul(b, 31) + values[i] | 0; } return [values.length, a, b]; };
  const words = canvas => canvas && sum(new Uint32Array(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.buffer));
  /** Everything there is to know about a document. Ids are random, so they stay out. */
  const state = d => ({
    size: [d.width, d.height, d.background, d.resolution.xDpi, d.resolution.yDpi], active: d.layers.indexOf(d.activeLayer), maskEditing: d.maskEditing,
    groups: d.groups.map(({ id, ...group }) => group), layers: d.layers.map(({ id, group, canvas, mask, ...layer }) => ({ ...layer, group: d.groups.findIndex(item => item.id === group), canvas: words(canvas), mask: words(mask) })),
    selection: d.selection && { transform: d.selection.transform, outlined: d.selection.outlined, layer: d.layers.findIndex(layer => layer.id === d.selection.layerId), size: [d.selection.canvas.width, d.selection.canvas.height], canvas: words(d.selection.canvas), mask: d.selection.mask && sum(d.selection.mask) },
    // Which steps count as the same picture and which as the saved one, whatever number each got.
    revisions: (all => all.map(value => all.indexOf(value)))([d._savedRevision, ...d._undo.map(item => item.revision), d.revision, d._selectionSession?.before.revision, ...d._redo.map(item => item.revision)]),
    history: d.history, bytes: d._retainedSnapshotBytes().history, dirty: d.dirty, session: d.hasSelectionSession, undo: [d.canUndo, d.canRedo],
  });
  /** The places where two states differ, or null. */
  const differences = (a, b) => {
    const [one, two] = [a, b].map(value => Object.entries(value).flatMap(([key, part]) => key === 'layers' ? part.flatMap((layer, index) => Object.entries(layer).map(([name, item]) => [`layer ${index} ${name}`, JSON.stringify(item)])) : [[key, JSON.stringify(part)]]));
    const other = new Map(two), found = one.filter(([key, text]) => other.get(key) !== text).map(([key, text]) => `${key}: ${text?.slice(0, 120)} became ${other.get(key)?.slice(0, 120)}`);
    return found.length || one.length !== two.length ? found.join('; ') || 'another number of layers' : null;
  };
  const { redrawInBackground } = background ? await import('/src/redraw-job.js') : {};
  /** Wait for the edits that are drawn on a worker. */
  const waiting = new Set(), settled = async () => { const edits = [...waiting]; waiting.clear(); await Promise.all(edits); };
  const inBackground = d => {
    for (const [name, count] of [['rotate', 1], ['flip', 1], ['invertColors', 0], ['resize', 2]]) d[name] = (...given) => {
      const options = { ...given[count], draw: redrawInBackground }, edit = Object.getPrototypeOf(d)[name].call(d, ...given.slice(0, count), options);
      if (edit) waiting.add(edit);
    };
  };
  const wrong = [];
  for (let seed = from; seed < to; seed++) {
    const sizes = seeded(seed * 7919), log = [];
    const most = seed % large ? 90 : 1100, size = [8 + Math.floor(sizes() * most), 8 + Math.floor(sizes() * most)];
    const documents = engines.map(({ PaintDocument }) => { const d = new PaintDocument(...size), random = seeded(seed); return { d, pick: n => Math.floor(random() * n) }; });
    if (background) inBackground(documents[1].d);
    const choose = seeded(seed + 0x5eed);
    let problem = null;
    for (let step = 0; step < steps && !problem; step++) {
      const name = names[Math.floor(choose() * names.length)]; log.push(name);
      const results = [];
      for (const { d, pick } of documents) { let error = null; try { edits[name](d, pick); await settled(); } catch (caught) { error = caught.message; } results.push({ ...state(d), error }); }
      problem = differences(...results);
      if (!problem) continue;
      wrong.push(`seed ${seed}, ${size.join(' x ')}, step ${step}, ${log.slice(-5).join(' > ')}: ${problem}`);
    }
    // Back to the first picture and forward again, one step at a time.
    for (const way of ['undo', 'redo']) for (let left = 60; left && !problem && documents[0].d[way === 'undo' ? 'canUndo' : 'canRedo']; left--) {
      const [before, after] = documents.map(({ d }) => { d[way](); return state(d); });
      if ((problem = differences(before, after))) wrong.push(`seed ${seed}, ${way} at the end, ${log.slice(-5).join(' > ')}: ${problem}`);
    }
    if (wrong.length > 5) break;
  }
  return wrong;
}

const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--disable-gpu'],
    ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: process.env.PAINT_CHROME_CHANNEL || 'chrome' }) });
  const address = `http://127.0.0.1:${server.httpServer.address().port}/compare`, workers = 4, share = Math.ceil(documents / workers);
  const results = await Promise.all(Array.from({ length: workers }, async (_, at) => {
    // An empty page, because the editor's own page reloads when the development server asks for it.
    const page = await (await browser.newContext()).newPage();
    await page.route(address, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(address);
    return page.evaluate(compare, { old: `/output/compare-edits/${commit}/src`, from: seed + at * share, to: seed + (at + 1) * share, steps, large, background });
  }));
  const wrong = results.flat();
  for (const text of wrong) console.log(text);
  console.log(`${share * workers} documents with ${steps} random edits compared with ${commit}. ${wrong.length} differ.`);
  if (wrong.length) process.exitCode = 1;
} finally { await browser?.close(); await server.close(); }
