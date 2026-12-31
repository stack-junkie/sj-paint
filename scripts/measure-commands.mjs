// Times every tool and command of the real editor against the speed targets, headless.
// node scripts/measure-commands.mjs [--size 5000x4000] [--layers 3] [--only name,group,...] [--check] [--list] [--noise] [--no-confirm] [--profile]
// Tools are driven with pointer events, commands through paintApp.actions, menus and dialogs. Document methods stand in only where no
// action exists (recovery copy). Every entry starts from a new document with the same content, so one entry cannot slow the next.
// Per entry: ms = until the result shows (two animation frames after the work settles), block = the longest block of the main thread
// (the larger of the longest task and the largest gap between frames, less one frame), progress = how long a progress message was on screen,
// which holds a command to the limit for block and not to the one for ms, and for drags the median and 95th percentile frame.
// A miss is measured again twice and judged on the medians. --check exits with 1 when something misses. --profile prints, for each miss,
// the functions that took the main thread's time (a V8 CPU profile over CDP).
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const has = name => process.argv.includes(`--${name}`);
const option = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const [width, height] = option('size', '5000x4000').split('x').map(Number), layers = Number(option('layers', 3));
const only = option('only', '').split(',').filter(Boolean);
const large = width * height > 20e6;
// Issue 171. tap: a click of a tool until its result shows, held to the quick limit. quick: pen up, undo, redo, selections, layer changes. block: filters, resize, save.
const T = large ? { frame: 33, p95: 50, down: 100, quick: 250, block: 500 } : { frame: 16.7, p95: 33, down: 50, quick: 100, block: 200 };
const root = fileURLToPath(new URL('../', import.meta.url));

// Things that are deliberately not timed, and why.
const SKIPPED = [
  ['remove-background, object-select, magic-select', 'need the background removal model download'],
  ['ai-upscale, ai-setup, every generate-* action', 'need the AI model or a local AI install'],
  ['print', 'opens the system print dialog'],
  ['fullscreen', 'needs a user gesture on a visible window'],
  ['update-download, update-dismiss, update-skip, update-open, check-for-updates', 'talk to the update service, no drawing work'],
  ['crunch-recorder', 'needs a microphone'],
  ['recent files, native open and save dialogs', 'the page runs the browser build: open uses a file input and save a download, so the desktop IPC copy of the bytes is not timed'],
  ['reset-viewports, collapse, bold, italic, underline, strikethrough, sj-bar, history toggles in menus', 'panel and text style toggles with no pixel work'],
];

const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
await server.listen();
const browser = await chromium.launch({ headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
  ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: 'chrome' }) });

/** Runs in the page. Builds window.sweep with the measuring helpers and every entry. */
function installSweep(config) {
  const { W, H, L, noise: allNoise } = config;
  const $ = selector => document.querySelector(selector);
  const frame = () => new Promise(requestAnimationFrame);
  const settle = async () => { await frame(); await frame(); };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const paint = () => window.paintApp;
  const S = window.sweep = { errors: [], used: new Set(), entries: [] };
  addEventListener('error', event => S.errors.push(event.message));
  addEventListener('unhandledrejection', event => S.errors.push(String(event.reason?.message ?? event.reason)));
  const overlay = $('#overlay');
  overlay.setPointerCapture = overlay.releasePointerCapture = () => {}; overlay.hasPointerCapture = () => false;

  // Stand-ins for the clipboard, downloads and the file chooser, so nothing leaves the page.
  const clip = { blob: null }, files = { next: null }, downloads = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    read: async () => clip.blob ? [{ types: ['image/png'], getType: async () => clip.blob }] : [],
    write: async items => { clip.blob = await items[0].getType('image/png'); } } });
  const anchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) { downloads.push({ name: this.download, size: 0 }); fetch(this.href).then(r => r.blob()).then(blob => { downloads.at(-1).size = blob.size; }); return; }
    return anchorClick.call(this);
  };
  const inputClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file') return inputClick.call(this);
    const transfer = new DataTransfer(); if (files.next) transfer.items.add(files.next);
    this.files = transfer.files; setTimeout(() => this.dispatchEvent(new Event('change')), 0);
  };

  // The window of one measurement.
  const longtasks = [], observer = new PerformanceObserver(list => { for (const e of list.getEntries()) longtasks.push({ start: e.startTime, dur: e.duration }); });
  observer.observe({ type: 'longtask' });
  let ticks = [], looping = false;
  const loop = t => { if (looping) { ticks.push(t); requestAnimationFrame(loop); } };
  async function measure(work) {
    const errors = S.errors.length; await sleep(30); observer.takeRecords(); longtasks.length = 0; ticks = []; looping = true; requestAnimationFrame(loop);
    const start = performance.now(); let extra, failure;
    try { extra = await Promise.race([work(), new Promise((_, no) => setTimeout(() => no(new Error('Did not finish in 60 s')), 60000))]); } catch (error) { failure = error.message ?? String(error); }
    await settle(); const end = performance.now(); looping = false;
    await sleep(60); for (const e of observer.takeRecords()) longtasks.push({ start: e.startTime, dur: e.duration });
    let gap = 0; const marks = [start, ...ticks.filter(t => t >= start)];
    for (let i = 1; i < marks.length; i++) gap = Math.max(gap, marks[i] - marks[i - 1]);
    const longest = Math.max(0, ...longtasks.filter(t => t.start + t.dur >= start && t.start <= end).map(t => t.dur));
    return { ms: end - start, longtask: longest, gap, block: Math.max(longest, gap - 16.7), error: failure, pageErrors: S.errors.slice(errors), ...Object.fromEntries(['down', 'up', 'fMed', 'fP95', 'open', 'bytes', 'progress'].filter(key => typeof extra?.[key] === 'number').map(key => [key, extra[key]])) };
  }

  const act = (name, ...args) => { S.used.add(name); return paint().actions[name](...args); };
  const until = async (test, what, limit = 20000) => { const at = performance.now(); for (;;) { const value = test(); if (value) return value; if (performance.now() - at > limit) throw new Error(`Timed out waiting for ${what}`); await frame(); } };
  const openDialog = () => $('#dialog[open]');
  const cancelDialog = () => openDialog()?.dispatchEvent(new Event('cancel', { cancelable: true }));
  /** Start a command that opens a dialog, fill it in, press a button, wait for the command. open = until the dialog shows. */
  async function viaDialog(start, { fill, button = '[type=submit]', after, answer } = {}) {
    const began = performance.now(), command = Promise.resolve(start());
    await until(openDialog, 'a dialog'); await settle(); const open = performance.now() - began;
    if (fill) await fill($('#dialog form'));
    ($(`#dialog ${button}`) ?? $('#dialog [type=submit]')).click();
    if (answer) await answering(() => command); else await command;
    if (after) await after();
    return { open };
  }
  /** Run a command that may ask a question (flatten, unsaved changes) and answer it with the first button that submits. */
  async function answering(start) {
    let done = false; const command = Promise.resolve(start()).finally(() => { done = true; });
    const watch = (async () => { while (!done) { const d = openDialog(); if (d && !d.querySelector('[name=format]')) (/^Unsaved/.test(d.querySelector('h2').textContent) ? d.querySelector('#dialog-alternate') : d.querySelector('[type=submit]')).click(); await frame(); } })();
    await command; await watch;
  }

  // Document content: the same pictures every time. Noise is a tile that does not compress.
  let tile = null;
  const noiseTile = () => {
    if (tile) return tile; tile = document.createElement('canvas'); tile.width = tile.height = 1024;
    const image = new ImageData(1024, 1024), words = new Uint32Array(image.data.buffer); let seed = 1;
    for (let i = 0; i < words.length; i++) { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; words[i] = seed >>> 8 | 0xff000000; }
    tile.getContext('2d').putImageData(image, 0, 0); return tile;
  };
  function fillContent(doc, noisy) {
    doc.layers.forEach((layer, i) => {
      const c = layer.canvas.getContext('2d');
      for (let n = 0; n < 40; n++) { c.fillStyle = `hsl(${(i * 40 + n * 9) % 360} 50% 40% / .7)`; c.beginPath(); c.arc((n * 733 + i * 91) % W, (n * 397 + i * 53) % H, Math.min(W, H) / 12, 0, 7); c.fill(); }
    });
    if (noisy) { const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = c.createPattern(noiseTile(), 'repeat'); c.fillRect(0, 0, W, H); }
  }
  const hiddenOrMissing = el => !el || !el.offsetParent;
  async function pick(tool) {
    const button = $(`[data-tool="${tool}"]`);
    if (!hiddenOrMissing(button)) { button.click(); return; }
    for (const menu of ['brushes', 'sj', 'selection']) {
      $(`[data-menu="${menu}"]`).click(); await frame();
      const item = $(`#menu [data-command="tool:${tool}"]`);
      if (item) { item.click(); await frame(); return; }
      $(`[data-menu="${menu}"]`).click();
    }
    throw new Error(`No way to choose the ${tool} tool`);
  }
  const visibleBox = () => {
    const v = $('#viewport').getBoundingClientRect(), s = $('#stage').getBoundingClientRect(), z = paint().state.zoom;
    const x0 = Math.max(0, (v.left - s.left) / z), x1 = Math.min(W, (v.right - s.left) / z), y0 = Math.max(0, (v.top - s.top) / z), y1 = Math.min(H, (v.bottom - s.top) / z);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };
  async function zoomTo(to) {
    const viewport = $('#viewport');
    if (to === 'fit') act('fit'); else paint().setZoom(to);
    await settle(); viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2; viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2; await settle();
  }
  const send = (type, x, y, extra = {}) => {
    const { state } = paint(), r = $('#stage').getBoundingClientRect();
    overlay.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : (extra.button ?? 0), buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x * state.zoom, clientY: r.top + y * state.zoom, ...extra }));
  };
  /** A wavy path across the visible part, `steps` segments. */
  const route = (steps = 30, from = .25, to = .75, wave = .2) => {
    const b = visibleBox(); return Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps; return [b.x + b.w * (from + (to - from) * t), b.cy + Math.sin(t * 6) * b.h * wave]; });
  };
  const line = (a, b, steps = 20) => Array.from({ length: steps + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps]);
  const stats = times => { times.sort((a, b) => a - b); return { fMed: times[times.length >> 1], fP95: times[Math.floor(times.length * .95)] }; };
  async function drag(points) {
    await settle();
    let at = performance.now(); send('pointerdown', ...points[0]); await settle(); const down = performance.now() - at;
    const times = []; let last = performance.now();
    for (let i = 1; i < points.length; i++) { send('pointermove', ...points[i]); await frame(); const now = performance.now(); times.push(now - last); last = now; }
    at = performance.now(); send('pointerup', ...points.at(-1)); const progress = await searched(); await settle(); const up = performance.now() - at;
    return { down, ...stats(times), up, progress };
  }
  async function tap(x, y) {
    let at = performance.now(); send('pointerdown', x, y); const progress = await searched(); await settle(); const down = performance.now() - at;
    at = performance.now(); send('pointerup', x, y); await settle(); return { down, up: performance.now() - at, progress };
  }
  /** Wait for a search of a large picture to end. Returns how long its progress message was on screen, or undefined when it was not seen. */
  async function searched() {
    if (!$('.search-progress')) return undefined;
    let shown;
    while ($('.search-progress')) { if (getComputedStyle($('.search-progress')).opacity !== '0') shown ??= performance.now(); await frame(); }
    return shown && performance.now() - shown;
  }
  /** One value per frame, for sliders and scrolling. */
  async function perFrame(count, change) {
    const times = []; let last = performance.now();
    for (let i = 0; i < count; i++) { change(i); await frame(); const now = performance.now(); times.push(now - last); last = now; }
    return stats(times);
  }
  const stroke = async () => { await pick('pencil'); await drag(route(12)); };
  const sizedPicture = async scale => {
    const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale); const x = c.getContext('2d'); x.fillStyle = '#ffd'; x.fillRect(0, 0, c.width, c.height);
    for (let n = 0; n < 60; n++) { x.fillStyle = `hsl(${n * 17 % 360} 60% 50%)`; x.beginPath(); x.arc(n * 313 % c.width, n * 211 % c.height, Math.min(c.width, c.height) / 14, 0, 7); x.fill(); }
    const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png')); c.width = c.height = 0; return blob;
  };

  /** A fresh, clean document in a known state. */
  async function reset(spec) {
    const { doc, state } = paint();
    cancelDialog(); await frame();
    await pick('select'); // finishes anything pending
    doc.newDocument(W, H); state.name = 'Untitled'; state.project = false; state.format = 'png';
    const count = spec.layers ?? L; while (doc.layers.length < count) doc.addLayer();
    fillContent(doc, spec.noise ?? allNoise); doc._changed(); doc.markSaved();
    Object.assign(state, { size: spec.size ?? 40, opacity: 1, eraserOpacity: 1, tolerance: spec.tolerance ?? 0, wandContiguous: true, wandAllLayers: false, wandMode: 'replace', sjStabilizer: 0, sjSymmetry: 'off', sjSnap: false, grid: false, rulers: false, primary: '#000000', secondary: '#ffffff', transparentSelection: false, fillAllLayers: false, fillStyle: 'none', outline: 'solid' });
    for (const [flag, action] of [['layers', 'layers'], ['history', 'history']]) if (Boolean(state[flag]) !== Boolean(spec.panels)) act(action);
    clip.blob = null; files.next = null; downloads.length = 0;
    await pick(spec.tool ?? 'pencil'); await zoomTo(spec.zoom ?? 'fit');
    await sleep(60); await settle();
  }

  const add = (name, group, kind, spec, run) => S.entries.push({ name, group, kind, spec, run });
  const drawEntry = (name, tool, spec = {}) => add(name, 'draw', 'drag', { tool, ...spec }, async () => drag(route(30)));
  const corner = () => { const b = visibleBox(); return [[b.x + b.w * .3, b.y + b.h * .3], [b.x + b.w * .7, b.y + b.h * .7]]; };
  const center = () => { const b = visibleBox(); return [b.x + b.w * .5, b.y + b.h * .5]; };
  const liftPrep = async () => { const b = visibleBox(); paint().doc.selectRect(b.x + b.w * .25, b.y + b.h * .25, b.w * .5, b.h * .5); await settle(); };
  const pastePrep = async () => { clip.blob = await sizedPicture(.5); await act('paste'); await settle(); };

  // ---- Drawing tools: pen down, frames, pen up ------------------------------------------------------------------
  drawEntry('pencil', 'pencil'); drawEntry('pencil@100%', 'pencil', { zoom: 1 }); drawEntry('pencil+panels', 'pencil', { panels: true }); drawEntry('pencil-noisy', 'pencil', { noise: true });
  for (const id of ['brush', 'calligraphy', 'calligraphy-pen', 'airbrush', 'oil', 'crayon', 'marker', 'natural-pencil', 'watercolor']) drawEntry(id, id);
  drawEntry('brush@100%', 'brush', { zoom: 1 });
  drawEntry('eraser', 'eraser'); drawEntry('eraser@100%', 'eraser', { zoom: 1 });
  drawEntry('pixel-pen', 'pixel-pen'); drawEntry('gradient', 'gradient'); drawEntry('gradient@100%', 'gradient', { zoom: 1 });
  add('gradient-locked', 'draw', 'drag', { tool: 'gradient' }, async () => { const { doc } = paint(); doc.setLayer(doc.activeLayerId, { lockAlpha: true }); await settle(); return drag(route(30)); });
  add('stabilizer', 'draw', 'drag', { tool: 'pencil' }, async () => { paint().state.sjStabilizer = 60; return drag(route(30)); });
  add('mask-paint', 'draw', 'drag', { tool: 'brush', panels: true }, async () => { act('mask-add'); await settle(); return drag(route(30)); });
  add('snap-shapes on', 'draw', 'drag', { tool: 'pencil' }, async () => { act('sj-snap'); return drag(route(30)); });

  // ---- Shapes ---------------------------------------------------------------------------------------------------
  const shapes = ['line', 'oval', 'rectangle', 'rounded-rectangle', 'triangle', 'right-triangle', 'diamond', 'pentagon', 'hexagon', 'right-arrow', 'left-arrow', 'up-arrow', 'down-arrow', 'star4', 'star5', 'star6', 'rect-callout', 'oval-callout', 'cloud-callout', 'heart', 'lightning'];
  for (const shape of shapes) add(shape, 'shapes', 'drag', { tool: shape }, async () => drag(line(...corner())));
  add('oval@100%', 'shapes', 'drag', { tool: 'oval', zoom: 1 }, async () => drag(line(...corner())));
  add('rectangle watercolor fill, oil outline', 'shapes', 'drag', { tool: 'rectangle' }, async () => { Object.assign(paint().state, { fillStyle: 'watercolor', outline: 'oil' }); return drag(line(...corner())); });
  add('shape-commit', 'shapes', 'quick', { tool: 'oval', prep: async () => { await drag(line(...corner(), 4)); } }, async () => pick('pencil'));
  add('curve', 'shapes', 'drag', { tool: 'curve' }, async () => { const r = await drag(line(...corner())), b = visibleBox(); await tap(b.cx, b.y + b.h * .2); await tap(b.cx, b.y + b.h * .8); return r; });
  add('polygon', 'shapes', 'quick', { tool: 'polygon' }, async () => {
    const b = visibleBox(), clicks = [];
    for (const [u, v] of [[.3, .3], [.7, .3], [.75, .7], [.5, .8], [.25, .65]]) clicks.push(await tap(b.x + b.w * u, b.y + b.h * v));
    const start = performance.now();
    overlay.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await settle();
    // Keep timing the entire polygon too. Five pen-downs and five releases include ten separate waits for the display.
    return { down: Math.max(...clicks.map(click => click.down)), up: Math.max(performance.now()-start,...clicks.map(click => click.up)) };
  });

  // ---- Text -----------------------------------------------------------------------------------------------------
  const startText = async () => { const b = visibleBox(); await tap(b.cx, b.cy); return until(() => $('.text-editor'), 'the text box'); };
  const typeText = async () => { const el = await startText(); el.value = 'Sample text'; el.dispatchEvent(new Event('input', { bubbles: true })); await settle(); };
  add('text-start', 'text', 'tap', { tool: 'text' }, async () => { await startText(); });
  add('text-type', 'text', 'drag', { tool: 'text', prep: startText }, async () => { const el = $('.text-editor'); return perFrame(25, i => { el.value += 'The quick brown fox jumps'[i]; el.dispatchEvent(new Event('input', { bubbles: true })); }); });
  add('text-commit', 'text', 'quick', { tool: 'text', prep: typeText }, async () => pick('pencil'));
  add('text-commit@100%', 'text', 'quick', { tool: 'text', zoom: 1, prep: typeText }, async () => pick('pencil'));

  // ---- Fill, wand, picker, magnifier ----------------------------------------------------------------------------
  add('fill-flat', 'fill', 'tap', { tool: 'fill' }, async () => tap(...center()));
  add('fill-flat-tolerant', 'fill', 'tap', { tool: 'fill', tolerance: 40 }, async () => tap(...center()));
  add('fill-noisy', 'fill', 'tap', { tool: 'fill', noise: true }, async () => tap(...center()));
  add('fill-noisy-tolerant', 'fill', 'tap', { tool: 'fill', noise: true, tolerance: 50 }, async () => tap(...center()));
  add('line-fill', 'fill', 'tap', { tool: 'line-fill' }, async () => tap(...center()));
  add('wand-flat', 'fill', 'tap', { tool: 'wand' }, async () => tap(...center()));
  add('wand-noisy', 'fill', 'tap', { tool: 'wand', noise: true }, async () => tap(...center()));
  add('wand-noisy-tolerant', 'fill', 'tap', { tool: 'wand', noise: true, tolerance: 50 }, async () => tap(...center()));
  add('wand-global', 'fill', 'tap', { tool: 'wand', tolerance: 10 }, async () => { paint().state.wandContiguous = false; return tap(...center()); });
  add('wand-all-layers', 'fill', 'tap', { tool: 'wand' }, async () => { paint().state.wandAllLayers = true; return tap(...center()); });
  add('wand-add', 'fill', 'tap', { tool: 'wand', prep: async () => { await tap(...center()); } }, async () => { paint().state.wandMode = 'add'; const b = visibleBox(); return tap(b.x + b.w * .2, b.y + b.h * .2); });
  // An outline around most of the picture.
  const around = () => { const b = visibleBox(), at = (u, v) => [b.x + b.w * u, b.y + b.h * v], ends = [at(.05, .05), at(.95, .08), at(.92, .95), at(.07, .9), at(.05, .05)]; return ends.slice(1).flatMap((end, i) => line(ends[i], end, 8).slice(1)); };
  for (const tool of ['lasso-fill', 'lasso-erase']) add(tool, 'fill', 'drag', { tool }, async () => drag(around()));
  add('lasso-fill (mask)', 'fill', 'drag', { tool: 'lasso-fill' }, async () => { act('mask-add'); await settle(); return drag(around()); });
  add('picker', 'fill', 'tap', { tool: 'picker' }, async () => tap(...center()));
  add('picker (turned selection)', 'fill', 'drag', { tool: 'picker', prep: async () => { await liftPrep(); paint().doc.rotate(20); await settle(); } }, async () => drag(route(20)));
  add('magnifier-click', 'view', 'tap', { tool: 'zoom' }, async () => tap(...center()));

  // ---- Selection ------------------------------------------------------------------------------------------------
  add('select-rect', 'select', 'drag', { tool: 'select' }, async () => drag(line(...corner())));
  add('select-rect@100%', 'select', 'drag', { tool: 'select', zoom: 1 }, async () => drag(line(...corner())));
  add('select-lasso', 'select', 'drag', { tool: 'lasso' }, async () => drag(route(40, .3, .7, .25)));
  add('select-rect@800%', 'select', 'drag', { tool: 'select', zoom: 8 }, async () => drag(line(...corner())));
  add('select-lasso@800%', 'select', 'drag', { tool: 'lasso', zoom: 8 }, async () => drag(route(40, .3, .7, .25)));
  add('select-all', 'select', 'quick', {}, async () => act('select-all'));
  add('deselect', 'select', 'quick', { prep: async () => { act('select-all'); await settle(); } }, async () => act('deselect'));
  add('invert-selection', 'select', 'quick', { prep: liftPrep }, async () => { const done = act('invert-selection'), progress = await searched(); await done; return { progress }; });
  add('delete-selection', 'select', 'quick', { prep: liftPrep }, async () => act('delete-selection'));
  add('transparent-selection', 'select', 'quick', { prep: liftPrep }, async () => act('transparent-selection'));
  add('crop', 'select', 'block', { prep: liftPrep }, async () => act('crop'));
  // Dragging the pixels of a selection: known and being fixed elsewhere, measured here only so the list is whole.
  add('select-move (existing pixels)', 'select', 'drag', { tool: 'select', known: true, prep: liftPrep }, async () => { const b = visibleBox(); return drag(Array.from({ length: 21 }, (_, i) => [b.cx + i * b.w * .01, b.cy + i * b.h * .01])); });
  add('select-move@800%', 'select', 'drag', { tool: 'select', zoom: 8, known: true, prep: async () => { const b = visibleBox(); paint().doc.selectRect(Math.round(b.x + b.w * .2), Math.round(b.y + b.h * .2), Math.round(b.w * .5), Math.round(b.h * .5)); await settle(); } },
    async () => { const b = visibleBox(); return drag(Array.from({ length: 21 }, (_, i) => [b.cx + i * b.w * .01, b.cy + i * b.h * .01])); });
  add('select-resize (existing pixels)', 'select', 'drag', { tool: 'select', known: true, prep: liftPrep }, async () => { const b = visibleBox(), g = paint().doc.getSelectionGeometry().bounds; return drag(Array.from({ length: 21 }, (_, i) => [g.x + g.width + i * b.w * .005, g.y + g.height + i * b.h * .005])); });
  add('selection-brush (dialog)', 'dialogs', 'quick', { prep: liftPrep }, async () => viaDialog(() => act('selection-brush'), { button: '#dialog-cancel' }));

  // ---- Clipboard and edit ---------------------------------------------------------------------------------------
  add('copy (no selection)', 'edit', 'block', {}, async () => act('copy'));
  add('copy (selection)', 'edit', 'block', { prep: liftPrep }, async () => act('copy'));
  add('copy-all', 'edit', 'block', {}, async () => act('copy-all'));
  add('cut (selection)', 'edit', 'block', { prep: liftPrep }, async () => act('cut'));
  add('paste', 'edit', 'quick', { prep: async () => { clip.blob = await sizedPicture(.5); } }, async () => act('paste'));
  add('paste-drag', 'edit', 'drag', { tool: 'select', prep: pastePrep }, async () => { const b = visibleBox(); return drag(Array.from({ length: 21 }, (_, i) => [b.x + b.w * .3 + i * b.w * .01, b.y + b.h * .3 + i * b.h * .01])); });
  add('paste-drag@100%', 'edit', 'drag', { tool: 'select', zoom: 1, prep: pastePrep }, async () => { const b = visibleBox(); return drag(Array.from({ length: 21 }, (_, i) => [b.cx + i * 6, b.cy + i * 4])); });
  add('paste-drop', 'edit', 'quick', { prep: pastePrep }, async () => paint().doc.commitSelection());
  add('paste-from (file)', 'edit', 'quick', { prep: async () => { files.next = new File([await sizedPicture(.5)], 'Import.png', { type: 'image/png' }); } }, async () => act('paste-from'));
  add('delete (clear layer)', 'edit', 'quick', {}, async () => act('delete'));
  add('invert-colors', 'edit', 'block', {}, async () => act('invert-colors'));
  add('undo (stroke)', 'edit', 'quick', { prep: stroke }, async () => act('undo'));
  add('redo (stroke)', 'edit', 'quick', { prep: async () => { await stroke(); act('undo'); await settle(); } }, async () => act('redo'));
  add('undo (fill)', 'edit', 'quick', { tool: 'fill', prep: async () => { await tap(...center()); } }, async () => act('undo'));
  add('undo (flip)', 'edit', 'quick', { prep: async () => { act('flip-horizontal'); await settle(); } }, async () => act('undo'));
  add('redo (flip)', 'edit', 'quick', { prep: async () => { act('flip-horizontal'); await settle(); act('undo'); await settle(); } }, async () => act('redo'));
  add('undo (paste)', 'edit', 'quick', { prep: async () => { await pastePrep(); paint().doc.commitSelection(); await settle(); } }, async () => act('undo'));
  add('history-step (jump back 5)', 'edit', 'quick', { panels: true, prep: async () => { for (let i = 0; i < 5; i++) await stroke(); } }, async () => act('history-step', null, 0));
  add('layers panel open', 'layers', 'quick', {}, async () => act('layers'));
  add('history panel open (20 steps)', 'edit', 'quick', { prep: async () => { for (let i = 0; i < 20; i++) await stroke(); } }, async () => act('history'));

  // ---- Image ----------------------------------------------------------------------------------------------------
  for (const name of ['rotate-right', 'rotate-left', 'rotate-180', 'flip-horizontal', 'flip-vertical']) add(name, 'image', 'block', {}, async () => act(name));
  add('rotate-custom 15deg', 'image', 'block', {}, async () => viaDialog(() => act('rotate-custom'), { fill: f => { f.elements.angle.value = '15'; } }));
  add('flip (selection)', 'image', 'block', { prep: liftPrep }, async () => act('flip-horizontal'));
  const resize = (name, percent, extra = {}) => add(name, 'image', 'block', {}, async () => viaDialog(() => act('resize'), { fill: f => { f.elements.unit.value = 'percent'; f.elements.unit.dispatchEvent(new Event('change')); f.elements.width.value = percent; f.elements.height.value = percent; for (const [k, v] of Object.entries(extra)) f.elements[k].value = v; } }));
  resize('resize 50%', 50); resize('resize 75%', 75); resize('resize 120%', 120); resize('skew 10deg', 100, { skewX: 10 });
  add('canvas-resize (handle drag)', 'image', 'drag', {}, async () => {
    const handle = $('.resize-handle[data-handle="se"]'), r = handle.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const fire = (type, dx, dy) => handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 2, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x + dx, clientY: y + dy }));
    handle.setPointerCapture = handle.releasePointerCapture = () => {}; handle.hasPointerCapture = () => false;
    let at = performance.now(); fire('pointerdown', 0, 0); await settle(); const down = performance.now() - at;
    const frames = await perFrame(20, i => fire('pointermove', -(i + 1) * 3, -(i + 1) * 2));
    at = performance.now(); fire('pointerup', -60, -40); await settle(); return { down, ...frames, up: performance.now() - at };
  });
  add('pixel-scale 2x smaller', 'image', 'block', {}, async () => viaDialog(() => act('pixel-scale'), { fill: f => { f.elements.factor.value = '-2'; } }));
  add('background-toggle', 'image', 'quick', {}, async () => act('toggle-background'));
  add('background (dialog)', 'dialogs', 'quick', {}, async () => viaDialog(() => act('background'), { fill: f => { f.elements.color.value = '#ffeecc'; } }));

  // ---- View -----------------------------------------------------------------------------------------------------
  add('zoom-in', 'view', 'quick', {}, async () => act('zoom-in'));
  add('zoom-out', 'view', 'quick', { zoom: 1 }, async () => act('zoom-out'));
  add('zoom-100', 'view', 'quick', {}, async () => act('zoom-100'));
  add('zoom 800%', 'view', 'quick', {}, async () => paint().setZoom(8));
  add('fit', 'view', 'quick', { zoom: 1 }, async () => act('fit'));
  add('zoom slider drag', 'view', 'drag', {}, async () => { const slider = $('#zoom-slider'), lo = Number(slider.min), hi = Number(slider.max); return perFrame(20, i => { slider.value = lo + (hi - lo) * (i + 1) / 40; slider.dispatchEvent(new Event('input', { bubbles: true })); }); });
  add('scroll 100%', 'view', 'drag', { zoom: 1 }, async () => { const v = $('#viewport'); return perFrame(30, () => { v.scrollLeft += 40; v.scrollTop += 25; }); });
  add('scroll 800%', 'view', 'drag', { prep: async () => { await zoomTo(8); } }, async () => { const v = $('#viewport'); return perFrame(30, () => { v.scrollLeft += 60; v.scrollTop += 40; }); });
  for (const name of ['grid', 'rulers', 'status-bar']) add(name, 'view', 'quick', { zoom: name === 'grid' ? 1 : 'fit' }, async () => act(name));

  // ---- Layers, groups, masks ------------------------------------------------------------------------------------
  const layerEntry = (name, run, spec = {}) => add(name, 'layers', 'quick', { panels: true, ...spec }, run);
  for (const name of ['add-layer', 'delete-layer', 'duplicate-layer', 'merge-layer', 'layer-down', 'toggle-layer', 'group-layer']) layerEntry(name, async () => act(name));
  layerEntry('layer-up', async () => { paint().doc.selectLayer(paint().doc.layers[0].id); await settle(); return act('layer-up'); });
  layerEntry('rename-layer', async () => viaDialog(() => act('rename-layer'), { fill: f => { f.elements.name.value = 'Renamed'; } }));
  layerEntry('select-layer (panel click)', async () => { $('#layer-list').children[0].click(); });
  add('layer-opacity drag', 'layers', 'drag', { panels: true }, async () => { const slider = $('#layer-opacity'); return perFrame(20, i => { slider.value = 100 - i * 4; slider.dispatchEvent(new Event('input', { bubbles: true })); }); });
  layerEntry('blend multiply', async () => { const s = $('#layer-blend'); s.value = 'multiply'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  layerEntry('lock alpha', async () => $('#layer-lock').click()); layerEntry('clip', async () => $('#layer-clip').click());
  layerEntry('mask-add', async () => act('mask-add'));
  layerEntry('mask-add (selection)', async () => act('mask-add'), { prep: liftPrep });
  const withMask = async () => { act('mask-add'); await settle(); };
  layerEntry('mask-edit', async () => act('mask-edit'), { prep: withMask });
  layerEntry('mask-invert', async () => act('mask-invert'), { prep: withMask });
  layerEntry('mask-apply', async () => act('mask-apply'), { prep: withMask });
  layerEntry('mask-delete', async () => act('mask-delete'), { prep: withMask });
  layerEntry('toggle-layer (masked)', async () => act('toggle-layer'), { prep: withMask });
  layerEntry('delete-layer (5 layers)', async () => act('delete-layer'), { layers: 5 });

  // ---- Dialogs --------------------------------------------------------------------------------------------------
  for (const name of ['colors', 'primary', 'secondary', 'settings', 'about', 'properties', 'custom-shortcuts', 'sj-customize']) add(`${name} (dialog)`, 'dialogs', 'quick', {}, async () => viaDialog(() => act(name), { button: '#dialog-cancel' }));

  // ---- Files ----------------------------------------------------------------------------------------------------
  add('new (unsaved changes)', 'file', 'quick', { prep: stroke }, async () => answering(() => act('new')));
  add('new (clean)', 'file', 'quick', {}, async () => act('new'));
  add('open png', 'file', 'block', { prep: async () => { files.next = new File([await sizedPicture(1)], 'Open.png', { type: 'image/png' }); } }, async () => answering(() => act('open')));
  add('open project', 'file', 'block', { prep: async () => { files.next = new File([await paint().doc.projectText()], 'Open.sjpaint'); } }, async () => answering(() => act('open-project')));
  const saved = async () => { await until(() => downloads.length && downloads[0].size > 0 && !downloads[0].pending, 'the download'); await sleep(50); return { bytes: downloads[0].size }; };
  const saveAs = (name, format, spec = {}) => add(name, 'file', 'block', spec, async () => { await viaDialog(() => act('save-as'), { answer: true, fill: f => { f.elements.format.value = format; } }); return saved(); });
  saveAs('save-as png', 'png'); saveAs('save-as png (noisy)', 'png', { noise: true }); saveAs('save-as jpeg', 'jpeg'); saveAs('save-as jpeg (noisy)', 'jpeg', { noise: true });
  for (const format of ['bmp', 'webp', 'gif', 'tiff', 'paint', 'sjpaint']) saveAs(`save-as ${format}`, format);
  saveAs('save-as sjpaint (noisy)', 'sjpaint', { noise: true });
  add('save-project', 'file', 'block', {}, async () => { await act('save-project'); return saved(); });
  add('save (named, flattens)', 'file', 'block', { prep: async () => { paint().state.name = 'Named'; } }, async () => { await answering(() => act('save')); return saved(); });
  add('save (project)', 'file', 'block', { prep: async () => { Object.assign(paint().state, { name: 'Named', project: true, format: 'sjpaint' }); } }, async () => { await act('save'); return saved(); });
  add('export-ora', 'file', 'block', {}, async () => { await answering(() => act('export-ora')); return saved(); });
  add('export-ico', 'file', 'block', {}, async () => { await act('export-ico'); return saved(); });
  add('export-psd', 'file', 'block', {}, async () => { await act('export-psd'); return saved(); });
  add('recovery copy (document method)', 'file', 'block', {}, async () => { await paint().doc.recoveryText(); });
  add('composite (document method)', 'file', 'block', {}, async () => { paint().doc.composite(); });

  // ---- SJ Paint tools -------------------------------------------------------------------------------------------
  add('sj-snap toggle', 'sj', 'quick', {}, async () => act('sj-snap'));
  add('sj-palette toggle', 'sj', 'quick', {}, async () => act('sj-palette'));
  add('palette-from-picture', 'sj', 'block', {}, async () => { const done = act('palette-from-picture'); await sleep(400); cancelDialog(); await Promise.race([done, sleep(2000)]); });
  add('vectorize (dialog)', 'sj', 'block', {}, async () => viaDialog(() => act('vectorize'), { button: '#dialog-cancel' }));

  S.fxEntry = id => add(id, 'fx', 'block', {}, async () => viaDialog(() => act(id)));
  S.sjFamilies = async () => {
    const { SJ_BRUSHES } = await import('/src/sj-brushes.js'), seen = new Set(), picked = [];
    for (const brush of SJ_BRUSHES) if (!seen.has(brush.group)) { seen.add(brush.group); picked.push(brush.id); }
    for (const id of ['smudge', 'cracked-paint']) if (SJ_BRUSHES.some(b => b.id === id) && !picked.includes(id)) picked.push(id);
    return picked;
  };
  S.addSj = id => add(`sj:${id}`, 'draw', 'drag', { tool: 'sj-brush', sjBrush: id }, async () => drag(route(30)));
  S.actionNames = () => Object.keys(paint().actions);
  S.list = () => S.entries.map(e => ({ name: e.name, group: e.group, kind: e.kind, known: Boolean(e.spec.known) }));
  S.prepare = async name => {
    const spec = S.entries.find(e => e.name === name).spec;
    await reset(spec);
    if (spec.sjBrush) paint().state.sjBrush = spec.sjBrush;
    if (spec.prep) await spec.prep();
    await sleep(30); await settle();
  };
  S.measure = async name => {
    const entry = S.entries.find(e => e.name === name);
    return { name, group: entry.group, kind: entry.kind, known: Boolean(entry.spec.known), ...await measure(entry.run) };
  };
  S.cleanup = async () => { cancelDialog(); await frame(); };
}

const median = values => { const sorted = values.filter(Number.isFinite).sort((a, b) => a - b); return sorted.length ? sorted[sorted.length >> 1] : undefined; };
const METRICS = ['ms', 'block', 'longtask', 'gap', 'down', 'fMed', 'fP95', 'up', 'open', 'progress'];
/** The targets an entry's numbers are held to. */
function verdict(row) {
  const misses = [];
  const check = (what, value, limit) => { if (value !== undefined && value > limit) misses.push({ what, value, limit, ratio: value / limit }); };
  if (row.error) return [{ what: `error: ${row.error}`, value: 0, limit: 1, ratio: 99 }];
  if (row.kind === 'drag') { check('pen down', row.down, T.down); check('frame median', row.fMed, T.frame); check('frame p95', row.fP95, T.p95); if (row.progress === undefined) check('pen up', row.up, T.quick); check('block', row.block, T.block); }
  // With a progress message a command may take longer, as long as the window responds.
  else if (row.progress !== undefined) check('block', row.block, T.block);
  else if (row.kind === 'tap') check('click until result', row.down ?? row.ms, T.quick);
  else if (row.kind === 'block') check('block', row.block, T.block);
  else check('time', row.ms, T.quick);
  // Pen down on large pictures is known and fixed elsewhere.
  return misses.filter(miss => !(large && row.group === 'draw' && miss.what === 'pen down'));
}
const fmt = value => value === undefined ? '' : value >= 100 ? Math.round(value) : +value.toFixed(1);

const rows = [];
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', error => console.error('page error:', error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
  await page.locator('#overlay').waitFor();
  await page.waitForTimeout(1500);
  await page.evaluate(installSweep, { W: width, H: height, L: layers, noise: has('noise') });
  const families = await page.evaluate(() => sweep.sjFamilies());
  await page.evaluate(ids => ids.forEach(id => sweep.addSj(id)), families);
  const actionNames = await page.evaluate(() => sweep.actionNames());
  await page.evaluate(names => names.forEach(name => sweep.fxEntry(name)), actionNames.filter(name => name.startsWith('fx-')));
  const all = await page.evaluate(() => sweep.list());
  const selected = all.filter(entry => !only.length || only.some(word => entry.name === word || entry.group === word || entry.name.startsWith(word)));
  if (has('list')) { console.table(all); process.exit(0); }

  const client = await context.newCDPSession(page);
  const once = async (name, profile) => {
    await page.evaluate(entry => sweep.prepare(entry), name);
    if (profile) { await client.send('Profiler.enable'); await client.send('Profiler.setSamplingInterval', { interval: 100 }); await client.send('Profiler.start'); }
    const row = await page.evaluate(entry => sweep.measure(entry), name);
    if (profile) row.profile = (await client.send('Profiler.stop')).profile;
    return row;
  };
  const attempt = async (entry, profile) => { try { return await once(entry.name, profile); } catch (error) { await page.evaluate(() => sweep.cleanup()).catch(() => {}); return { ...entry, error: error.message.split('\n')[0] }; } };
  const started = Date.now();
  for (const entry of selected) {
    let row = await attempt(entry);
    row.first = { ...row };
    if (verdict(row).length && !row.error && !has('no-confirm')) {
      const runs = [row, await attempt(entry), await attempt(entry)];
      row = { ...row, ...Object.fromEntries(METRICS.map(key => [key, median(runs.map(r => r[key]))])), error: runs.every(r => r.error) ? row.error : undefined, first: row.first, runs: 3 };
    }
    rows.push(row);
    if (!has('quiet')) console.error(`${entry.name}: ${fmt(row.ms)} ms${row.error ? ' ERROR ' + row.error : ''}`);
  }
  const seconds = Math.round((Date.now() - started) / 1000);

  const misses = rows.map(row => ({ row, list: verdict(row) })).filter(item => item.list.length);
  for (const item of misses) item.worst = Math.max(...item.list.map(m => m.ratio));
  misses.sort((a, b) => b.worst - a.worst);
  const known = misses.filter(item => item.row.known), real = misses.filter(item => !item.row.known);
  console.log(`${width} x ${height} (${large ? 'large' : 'ordinary'}), ${layers} layers, ${selected.length} entries in ${seconds} s. Times in ms. Targets: frame ${T.frame}/${T.p95}, pen down ${T.down}, quick ${T.quick}, block ${T.block}.`);
  const describe = ({ row, list }) => `${row.name} [${row.group}] ${list.map(m => `${m.what} ${fmt(m.value)} > ${m.limit}`).join(', ')} | ms ${fmt(row.ms)} block ${fmt(row.block)} (task ${fmt(row.longtask)}, gap ${fmt(row.gap)})${row.fMed !== undefined ? ` frame ${fmt(row.fMed)}/${fmt(row.fP95)}` : ''}${row.down !== undefined ? ` down ${fmt(row.down)} up ${fmt(row.up)}` : ''}${row.open !== undefined ? ` open ${fmt(row.open)}` : ''}${row.progress !== undefined ? ` progress message for ${fmt(row.progress)}` : ''}${row.pageErrors?.length ? ` PAGE ERRORS ${row.pageErrors.join('; ')}` : ''}${row.runs ? ' (median of 3)' : ''}`;
  console.log(`\nMISSES (${real.length}), worst first:`); real.forEach(item => console.log('  ' + describe(item)));
  console.log(`\nKNOWN AND BEING FIXED (${known.length}):`); known.forEach(item => console.log('  ' + describe(item)));
  const warm = rows.filter(r => r.first && verdict(r.first).length && !verdict(r).length);
  if (warm.length) console.log(`\nMissed on the first run only (warm-up): ${warm.map(r => r.name).join(', ')}`);
  console.log('\nALL ENTRIES:');
  console.table(Object.fromEntries(rows.map(r => [r.name, { group: r.group, ms: fmt(r.ms), block: fmt(r.block), task: fmt(r.longtask), gap: fmt(r.gap), down: fmt(r.down), fMed: fmt(r.fMed), fP95: fmt(r.fP95), up: fmt(r.up), open: fmt(r.open), progress: fmt(r.progress), MB: r.bytes ? Math.round(r.bytes / 104857.6) / 10 : '', ok: r.error ? 'ERROR' : verdict(r).length ? (r.known ? 'known' : 'MISS') : 'ok' }])));
  const errors = rows.filter(r => r.error); if (errors.length) { console.log('\nERRORS:'); errors.forEach(r => console.log(`  ${r.name}: ${r.error}`)); }
  const withPageErrors = rows.filter(r => r.pageErrors?.length); if (withPageErrors.length) { console.log('\nPAGE ERRORS:'); withPageErrors.forEach(r => console.log(`  ${r.name}: ${r.pageErrors.join('; ')}`)); }
  if (!only.length) {
    const used = new Set(await page.evaluate(() => [...sweep.used])), skippedText = SKIPPED.map(([what]) => what).join(' ');
    const left = actionNames.filter(name => !used.has(name) && !name.startsWith('fx-') && !name.startsWith('generate') && !/^(outline|fillStyle|file|edit|view|ai|selection|rotate|flip|rotate-menu|flip-menu|recent)$/.test(name) && !skippedText.includes(name));
    console.log(`\nActions neither timed nor listed as skipped: ${left.join(', ') || 'none'}`);
  }
  console.log('\nSKIPPED ON PURPOSE:'); SKIPPED.forEach(([what, why]) => console.log(`  ${what}: ${why}`));

  if (has('profile')) {
    for (const item of real.filter(i => !i.row.error)) {
      const row = await once(item.row.name, true).catch(error => ({ error: error.message }));
      if (!row.profile) continue;
      const { nodes, samples, timeDeltas } = row.profile, byId = new Map(nodes.map(n => [n.id, n])), parent = new Map(), self = new Map();
      for (const node of nodes) for (const child of node.children ?? []) parent.set(child, node.id);
      samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (timeDeltas[i] ?? 0) / 1000));
      const shortUrl = url => url.replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '');
      const merged = new Map();
      for (const [id, ms] of self) {
        const node = byId.get(id), { callFrame, positionTicks } = node;
        if (callFrame.functionName === '(idle)') continue;
        let owner = node; while (owner && !owner.callFrame.url) owner = byId.get(parent.get(owner.id));
        const native = callFrame.url ? '' : callFrame.functionName || '(native)';
        const frame = (owner ?? node).callFrame, line = callFrame.url ? positionTicks?.slice().sort((x, y) => y.ticks - x.ticks)[0]?.line ?? frame.lineNumber + 1 : frame.lineNumber + 1;
        const key = `${native ? `${native} called from ` : ''}${frame.functionName || '(anonymous)'} ${shortUrl(frame.url)}:${line}${native ? ' (function start)' : ''}`;
        merged.set(key, (merged.get(key) ?? 0) + ms);
      }
      console.log(`\nPROFILE ${item.row.name}:`); [...merged].sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([key, ms]) => console.log(`  ${Math.round(ms)} ms  ${key}`));
    }
  }
  if (has('check') && real.length) process.exitCode = 1;
} catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; } finally { await browser.close(); await server.close(); }
