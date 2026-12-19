// Random edit sequences that mix document commands with real pointer and keyboard input, checked for what must always hold.
// In the suite a short run goes through verifyRandomEdits. A long run: node scripts/verify-random-edits.mjs seed=1 count=500 steps=30 size=97x61
// Other options: replay=<file with {size, steps}> to run a printed failure again, shrink=0 to skip shrinking, quiet=1.
import { seeded } from './verify-large-edits.mjs';

// [name, weight, how it runs]: "doc" calls the document in the page, "ui" drives the mouse and keyboard from here.
const OPS = [
  ['fill', 3, 'doc'], ['selectRect', 3, 'doc'], ['selectAll', 1, 'doc'], ['selectPolygon', 1, 'doc'], ['wand', 1, 'doc'], ['invertSelection', 1, 'doc'],
  ['translate', 2, 'doc'], ['rotate', 1, 'doc'], ['flip', 1, 'doc'], ['deselect', 1, 'doc'], ['deleteSelection', 1, 'doc'], ['invertColors', 1, 'doc'],
  ['paste', 2, 'doc'], ['clear', 1, 'doc'], ['addLayer', 2, 'doc'], ['duplicateLayer', 1, 'doc'], ['deleteLayer', 1, 'doc'], ['mergeDown', 1, 'doc'],
  ['moveLayer', 1, 'doc'], ['selectLayer', 2, 'doc'], ['setLayer', 3, 'doc'], ['addMask', 1.5, 'doc'], ['editMask', 2.5, 'doc'], ['removeMask', 1, 'doc'],
  ['invertMask', 1, 'doc'], ['groupLayer', 1, 'doc'], ['ungroup', 1, 'doc'], ['setGroup', 1, 'doc'], ['placeLayer', 1, 'doc'], ['resizeCanvas', 1, 'doc'],
  ['scale', 1, 'doc'], ['crop', 1, 'doc'], ['background', 1, 'doc'], ['undo', 3, 'doc'], ['redo', 2, 'doc'], ['jump', 1, 'doc'], ['save', 1, 'doc'], ['commitSelection', 1, 'doc'],
  ['tool', 6, 'ui'], ['style', 3, 'ui'], ['drag', 24, 'ui'], ['dragIn', 5, 'ui'], ['regrab', 5, 'ui'], ['click', 8, 'ui'], ['key', 7, 'ui'], ['zoom', 2, 'ui'],
  ['scroll', 2, 'ui'], ['text', 1, 'ui'], ['layerRow', 3, 'ui'],
];
// What costs too much on a picture of many megapixels.
const HEAVY = new Set(['rotate', 'scale', 'resizeCanvas', 'wand', 'invertColors', 'text']);
const KEYS = ['Escape', 'Escape', 'Control+z', 'Control+z', 'Control+y', 'Control+Shift+z', 'Enter', 'Delete', 'Control+a', 'Control+i', 'Control+Shift+i', 'Control+Space',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Shift+ArrowDown', 'Control+c', 'Control+x', 'Control+v', 'Control+v', 'Control+Shift+n', 'Control+Shift+Delete',
  'Control+h', 'Control+Shift+PageUp', 'Control+Shift+PageDown', 'Control+Shift+x', 'Control+PageUp', 'Control+PageDown'];
const TOOLS = ['pencil', 'brush', 'calligraphy', 'airbrush', 'oil', 'crayon', 'marker', 'natural-pencil', 'watercolor', 'eraser', 'fill', 'select', 'select', 'lasso', 'wand',
  'picker', 'gradient', 'pixel-pen', 'sj-brush', 'line-fill', 'curve', 'polygon', 'line', 'rectangle', 'oval', 'rounded-rectangle', 'triangle', 'star5', 'heart', 'right-arrow', 'text', 'zoom'];

const round = value => Math.floor(value * 1e4) / 1e4;
/** The steps of one sequence. Each holds the raw random numbers it needs, so it still means something when others are removed. */
export function generate(seed, count, { big = false } = {}) {
  const random = seeded(seed * 7919 + 17), ops = OPS.filter(([name]) => !(big && HEAVY.has(name))), total = ops.reduce((sum, [, weight]) => sum + weight, 0);
  const steps = [];
  for (let at = 0; at < count; at++) {
    let roll = random() * total, op = ops[0];
    for (const entry of ops) { roll -= entry[1]; if (roll < 0) { op = entry; break; } }
    steps.push({ op: op[0], n: Array.from({ length: 8 }, () => round(random())), v: Math.floor(random() * 1000), s: Math.floor(random() * 4294967296) });
  }
  return steps;
}

/** Runs inside the page and defines window.__fuzz. */
function runtime() {
  if (window.__fuzz) return;
  const F = window.__fuzz = { errors: [], missing: {}, seen: {}, refusals: 0, lossy: 0, places: [], flags: { travel: false } };
  const doc = () => paintApp.doc, $ = selector => document.querySelector(selector);
  const frames = count => new Promise(resolve => { let seen = 0; const tick = () => ++seen >= count ? resolve() : requestAnimationFrame(tick); requestAnimationFrame(tick); });
  const mulberry = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#000000', '#ff8800', '#00000000', '#ff000080', '#336699'];
  const HEX = ['#ff0000', '#00ff00', '#0000ff', '#000000', '#ff8800', '#336699'], ZOOMS = [0.25, 0.5, 1, 1, 2, 3, 4, 8];
  // Two hashes of the pixels. The exact one covers every byte. The other ignores the colour of a pixel that is partly transparent, which
  // a canvas keeps multiplied by its alpha, so reading it back and writing it again can move it a step.
  const hashOf = canvas => {
    const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
    const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >> 2);
    let a = 2166136261, b = 5381, c = 2166136261, e = 5381;
    for (let i = 0; i < words.length; i++) {
      const x = words[i], alpha = x >>> 24, y = alpha === 255 ? x : alpha << 24;
      a = Math.imul(a ^ x, 16777619); b = Math.imul(b, 33) ^ x; c = Math.imul(c ^ y, 16777619); e = Math.imul(e, 33) ^ y;
    }
    return { exact: `${a >>> 0}.${b >>> 0}`, loose: `${c >>> 0}.${e >>> 0}` };
  };
  /** Everything a saved file holds, with a floating selection drawn into its layer. `n` ignores faint colour, `e` ignores nothing. */
  const digest = d => {
    const layers = d.layers.map(layer => {
      let canvas = layer.canvas;
      if (d.selection?.layerId === layer.id) {
        canvas = document.createElement('canvas'); canvas.width = d.width; canvas.height = d.height;
        const c = canvas.getContext('2d', { willReadFrequently: true }); c.drawImage(layer.canvas, 0, 0);
        c.transform(...d.selection.transform); c.imageSmoothingQuality = 'low'; c.drawImage(d.selection.canvas, 0, 0);
      }
      const { id, name, visible, opacity, blend, lockAlpha, clip, group } = layer, px = hashOf(canvas), mask = layer.mask && hashOf(layer.mask);
      return { id, name, visible, opacity, blend, lockAlpha, clip, group, px, mask };
    });
    const part = key => JSON.stringify({ size: [d.width, d.height, d.background], groups: d.groups, layers: layers.map(layer => ({ ...layer, px: layer.px[key], mask: layer.mask && layer.mask[key] })) });
    return { n: part('loose'), e: part('exact') };
  };
  /** Whether two digests are the same picture. A difference only in faint colour is counted, not failed. */
  const agree = (was, now) => { if (was.n !== now.n) return false; if (was.e !== now.e) F.lossy++; return true; };
  /** What differs between two digests, briefly. */
  const differ = (was, now) => {
    const a = JSON.parse(was), b = JSON.parse(now), same = (x, y) => JSON.stringify(x) === JSON.stringify(y), found = [];
    if (!same(a.size, b.size)) found.push(`size ${a.size} then ${b.size}`);
    if (!same(a.groups, b.groups)) found.push('groups');
    if (a.layers.length !== b.layers.length) found.push(`layers ${a.layers.length} then ${b.layers.length}`);
    else a.layers.forEach((layer, i) => { for (const key of Object.keys(layer)) if (!same(layer[key], b.layers[i][key])) found.push(`layer ${i} ${key}`); });
    return found.join(', ') || 'nothing visible';
  };
  const settled = d => !d._transaction && !d.hasSelectionSession;

  F.begin = async ({ width, height }) => {
    const engine = F.eng ??= await import('/src/engine.js'), d = doc();
    F.fine = width * height <= 2.5e6; F.big = width * height > 8e6; F.maxLayers = F.big ? 3 : 6;
    F.errors.length = 0; F.trimmed = false; F.flags.travel = false; F.places.length = 0; F.revisions = new Map(); F.refusals = 0; F.saveCheck = true; F.lossy = 0;
    if (!F.hooked) {
      F.hooked = true; F.random = Math.random;
      const report = console.error.bind(console);
      console.error = (...args) => { F.errors.push(args.map(item => item instanceof Error ? `${item.name}: ${item.message}\n${item.stack}` : String(item)).join(' ')); report(...args); };
      window.addEventListener('error', event => F.errors.push(`Error: ${event.message}`));
      window.addEventListener('unhandledrejection', event => F.errors.push(`Error: unhandled rejection ${event.reason?.stack ?? event.reason}`));
      for (const name of ['undo', 'redo', 'historyJump']) { const original = d[name].bind(d); d[name] = (...args) => { F.flags.travel = true; return original(...args); }; }
      const trim = d._trimHistory.bind(d);
      d._trimHistory = () => { const before = d._undo.length; trim(); if (d._undo.length < before) { F.trimmed = true; F.places.length = 0; } };
    }
    Object.assign(paintApp.state, { tool: 'brush', brush: 'brush', primary: '#000000', secondary: '#ffffff', size: 5, opacity: 1, tolerance: 0, outline: 'solid', fillStyle: 'none', sjSnap: false, transparentSelection: false });
    d.newDocument(width, height); d.markSaved();
    const board = document.createElement('canvas'); board.width = 24; board.height = 20;
    const c = board.getContext('2d'); c.fillStyle = '#d33'; c.fillRect(0, 0, 24, 20); c.clearRect(3, 3, 8, 8); c.fillStyle = '#3a3'; c.fillRect(12, 6, 9, 9);
    F.clip = await new Promise(resolve => board.toBlob(resolve, 'image/png'));
    F.clipCalls = 0;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: ['image/png'], getType: async () => { F.clipCalls++; return F.clip; } }],
      write: async items => { F.clip = await items[0].getType('image/png'); F.clipCalls++; } } });
    paintApp.setZoom(1);
    const view = $('#viewport'); view.scrollLeft = view.scrollTop = 0;
    await frames(2);
    F.first = digest(d); F.engine = engine;
  };
  F.save = () => ({ width: doc().width, height: doc().height, state: { ...paintApp.state }, clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard') ?? null });
  F.restore = async saved => {
    const d = doc(); d.newDocument(saved.width, saved.height); d.markSaved();
    // The Layers panel is opened by a step: put it back as it was.
    if (paintApp.state.layers !== saved.state.layers) paintApp.actions.layers();
    Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom);
    if (saved.clipboard) Object.defineProperty(navigator, 'clipboard', saved.clipboard); else delete navigator.clipboard;
    if (F.random) Math.random = F.random;
    await frames(2);
  };

  /** A point inside what is on screen of the picture, from two fractions. Client coordinates. */
  const visible = () => {
    const view = $('#viewport'), paper = $('#stage').getBoundingClientRect(), box = view.getBoundingClientRect();
    return { left: Math.max(paper.left, box.left + view.clientLeft), top: Math.max(paper.top, box.top + view.clientTop),
      right: Math.min(paper.right, box.left + view.clientLeft + view.clientWidth), bottom: Math.min(paper.bottom, box.top + view.clientTop + view.clientHeight) };
  };
  const at = (u, v) => {
    let r = visible();
    if (r.right - r.left < 4 || r.bottom - r.top < 4) {
      const view = $('#viewport'); view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2; view.scrollTop = (view.scrollHeight - view.clientHeight) / 2; r = visible();
    }
    return { x: r.left + 1 + u * Math.max(0, r.right - r.left - 2), y: r.top + 1 + v * Math.max(0, r.bottom - r.top - 2) };
  };
  F.points = (step, count) => Array.from({ length: count }, (_, i) => at(step.n[i * 2 % 8], step.n[(i * 2 + 1) % 8]));
  F.selectionPoint = () => {
    const d = doc(); if (!d.selection) return null;
    const [x, y] = d.getSelectionGeometry().center, paper = $('#stage').getBoundingClientRect(), zoom = paintApp.state.zoom, r = visible();
    const point = { x: paper.left + x * zoom, y: paper.top + y * zoom };
    return point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom ? point : null;
  };
  // A shape or tool in the ribbon has a button. A brush is chosen from the Brushes menu.
  F.tool = name => {
    let button = $(`[data-tool="${name}"]`);
    for (const menu of ['brushes', 'selection']) if (!button) { $(`[data-menu="${menu}"]`)?.click(); button = $(`#menu [data-command="tool:${name}"]`); }
    if (!button) { F.missing[name] = (F.missing[name] ?? 0) + 1; return false; }
    button.click(); return true;
  };
  F.style = step => {
    const s = paintApp.state, pick = (k, n) => Math.floor(step.n[k] * n);
    s.primary = HEX[pick(0, 6)]; s.secondary = HEX[pick(1, 6)];
    s.size = [1, 2, 3, 5, 9, 17, 33][pick(2, 7)]; s.opacity = [1, 1, .5, .2][pick(3, 4)]; s.tolerance = [0, 0, 20, 60][pick(4, 4)];
    s.outline = ['solid', 'solid', 'crayon', 'marker', 'oil', 'natural-pencil', 'watercolor'][pick(5, 7)]; s.fillStyle = ['none', 'solid', 'solid', 'crayon'][pick(6, 4)];
    s.transparentSelection = step.n[7] < .2;
  };
  // A click on a row of the Layers panel: its picture selects the layer, its eye shows or hides it.
  F.layerRow = step => {
    if (!paintApp.state.layers) paintApp.actions.layers();
    const rows = [...document.querySelectorAll('#layer-list .layer')]; if (!rows.length) return;
    const row = rows[Math.floor(step.n[0] * rows.length)];
    row.querySelector(step.v % 3 ? '.layer-select' : '.layer-eye').click();
  };
  // Copy, cut and paste finish after the key is released, once the clipboard has answered.
  F.quiet = async calls => {
    const d = doc(), sign = () => `${d.revision} ${d._undo.length} ${!!d.selection} ${d.hasSelectionSession}`;
    for (let tries = 0; F.clipCalls === calls && tries < 300; tries++) await new Promise(resolve => setTimeout(resolve, 10));
    for (let last = null, same = 0, tries = 0; same < 4 && tries < 100; tries++) { const now = sign(); same = now === last ? same + 1 : 0; last = now; await new Promise(resolve => setTimeout(resolve, 12)); }
  };
  F.zoom = step => paintApp.setZoom(ZOOMS[Math.floor(step.n[0] * ZOOMS.length)]);
  F.scroll = step => { const view = $('#viewport'); view.scrollLeft = step.n[0] * Math.max(0, view.scrollWidth - view.clientWidth); view.scrollTop = step.n[1] * Math.max(0, view.scrollHeight - view.clientHeight); };

  const DOC = {
    fill: (d, p) => d.fill(p.i(0, d.width), p.i(1, d.height), p.color(2), [0, 0, 30, 255][p.i(3, 4)]),
    selectRect: (d, p) => d.selectRect(p.i(0, d.width), p.i(1, d.height), 1 + p.i(2, Math.max(2, d.width * .6)), 1 + p.i(3, Math.max(2, d.height * .6)), { transparent: p.i(4, 4) === 0, color: p.color(5) }),
    selectAll: d => d.selectAll(),
    selectPolygon: (d, p) => d.selectPolygon([0, 1, 2, 3].map(k => [p.i(k, d.width + 1), p.i((k + 3) % 8, d.height + 1)])),
    wand: (d, p) => d.selectByColor(p.i(0, d.width), p.i(1, d.height), { tolerance: [0, 40][p.i(2, 2)], contiguous: p.i(3, 2) === 0, sampleAll: p.i(4, 2) === 0, mode: ['replace', 'add', 'subtract'][p.i(5, 3)] }),
    invertSelection: d => d.invertSelection(),
    translate: (d, p) => d.translateSelection(p.i(0, 9) - 4, p.i(1, 9) - 4),
    rotate: (d, p) => { const turns = d.selection && !F.big ? [90, 180, -90, 17] : [90, 180, -90]; d.rotate(turns[p.i(0, turns.length)]); },
    flip: (d, p) => d.flip(p.i(0, 2) === 0),
    deselect: d => d.deselect(),
    deleteSelection: d => d.deleteSelection(),
    invertColors: d => d.invertColors(),
    paste: (d, p) => {
      const c = document.createElement('canvas'); c.width = 1 + p.i(0, Math.min(40, d.width)); c.height = 1 + p.i(1, Math.min(40, d.height));
      const x = c.getContext('2d'); x.fillStyle = p.color(2); x.fillRect(0, 0, c.width, c.height); x.fillStyle = p.color(3); x.fillRect(2, 2, 5, 5); x.clearRect(0, 4, 3, 3);
      d.pasteCanvas(c, { x: p.i(4, 12) - 2, y: p.i(5, 12) - 2, growCanvas: p.i(6, 6) === 0 });
    },
    clear: d => d.clear(),
    addLayer: d => { if (d.layers.length < F.maxLayers) d.addLayer(); },
    duplicateLayer: (d, p) => { if (d.layers.length < F.maxLayers) d.duplicateLayer(p.layer(0).id); },
    deleteLayer: (d, p) => d.deleteLayer(p.layer(0).id),
    mergeDown: (d, p) => d.mergeDown(p.layer(0).id),
    moveLayer: (d, p) => d.moveLayer(p.layer(0).id, p.i(1, 2) ? 1 : -1),
    selectLayer: (d, p) => d.selectLayer(p.layer(0).id),
    setLayer: (d, p) => {
      const layer = p.layer(0), blends = F.engine.BLEND_MODES.map(([id]) => id);
      d.setLayer(layer.id, [{ name: `Name ${p.i(2, 3)}` }, { opacity: p.i(2, 11) / 10 }, { visible: !layer.visible }, { lockAlpha: !layer.lockAlpha }, { lockAlpha: !layer.lockAlpha },
        { clip: !layer.clip }, { clip: !layer.clip }, { blend: blends[p.i(2, blends.length)] }][p.i(1, 8)]);
    },
    addMask: (d, p) => d.addLayerMask(p.layer(0).id, { fromSelection: p.i(1, 2) === 0, hide: p.i(2, 3) === 0 }),
    editMask: d => { d.maskEditing = !d.maskEditing; },
    removeMask: (d, p) => d.removeLayerMask(p.layer(0).id, { apply: p.i(1, 2) === 0 }),
    invertMask: (d, p) => d.invertLayerMask(p.layer(0).id),
    groupLayer: (d, p) => d.groupLayer(p.layer(0).id),
    ungroup: (d, p) => { if (d.groups.length) d.ungroup(d.groups[p.i(0, d.groups.length)].id); },
    setGroup: (d, p) => { if (d.groups.length) d.setGroup(d.groups[p.i(0, d.groups.length)].id, p.i(1, 2) ? { visible: p.i(2, 2) === 0 } : { opacity: p.i(2, 11) / 10 }); },
    placeLayer: (d, p) => { const above = p.i(1, d.layers.length + 1); d.placeLayer(p.layer(0).id, above ? d.layers[above - 1].id : null, d.groups.length && p.i(2, 2) ? d.groups[p.i(3, d.groups.length)].id : null); },
    resizeCanvas: (d, p) => { const k = F.big ? .9 + p.n(0) * .2 : .6 + p.n(0) * .8, l = F.big ? .9 + p.n(1) * .2 : .6 + p.n(1) * .8;
      d.resizeCanvas(Math.max(8, Math.round(d.width * k)), Math.max(8, Math.round(d.height * l)), { offsetX: p.i(2, 9) - 4, offsetY: p.i(3, 9) - 4 }); },
    scale: (d, p) => d.resize(Math.max(8, Math.round(d.width * (.6 + p.n(0) * .8))), Math.max(8, Math.round(d.height * (.6 + p.n(1) * .8))), { scale: true }),
    crop: d => { if (d.selection) d.crop(); },
    background: (d, p) => d.setBackground([null, '#ffffff', '#336699'][p.i(0, 3)]),
    // These go through the app's own commands, which also end a gesture or a pending shape.
    undo: () => paintApp.actions.undo(), redo: () => paintApp.actions.redo(),
    jump: (d, p) => paintApp.actions['history-step'](null, p.i(0, d.history.labels.length + 1)),
    save: d => d.markSaved(),
    commitSelection: d => d.commitSelection(),
  };
  const params = step => ({ n: k => step.n[k], i: (k, n) => Math.max(0, Math.min(Math.ceil(n) - 1, Math.floor(step.n[k] * n))), color: k => COLORS[Math.floor(step.n[k] * COLORS.length)],
    layer: k => doc().layers[Math.floor(step.n[k] * doc().layers.length)] });

  F.pre = step => {
    const d = doc(); Math.random = mulberry(step.s);
    F.flags.travel = false;
    F.before = { rev: d.revision, history: d.history, settled: settled(d), errors: F.errors.length, digest: F.fine && settled(d) ? digest(d) : null };
  };
  /** Every check that is cheap enough to run after each edit. Returns a failure as text, or null. */
  F.post = async (step, refusal = null, isDoc = false) => {
    const d = doc(), before = F.before;
    if (step.n[7] < .5) await frames(1); else if (step.v % 11 === 0) await frames(2);
    const open = $('dialog[open]'); if (open) open.close();
    let refused = refusal !== null;
    for (const message of F.errors.slice(before.errors)) { if (/^RangeError/.test(message)) refused = true; else return `error: ${message}`; }
    if (refused) F.refusals++;
    for (const layer of d.layers) for (const surface of [layer.canvas, layer.mask]) if (surface && (surface.width !== d.width || surface.height !== d.height)) return `invariant: layer ${layer.name} is ${surface.width}x${surface.height} in a ${d.width}x${d.height} document`;
    if (!d.layers.length) return 'invariant: the document has no layer';
    if (new Set(d.layers.map(layer => layer.id)).size !== d.layers.length) return 'invariant: two layers share an id';
    if (!d.layers.some(layer => layer.id === d.activeLayerId)) return 'invariant: the active layer does not exist';
    if (d.selection && !d.layers.some(layer => layer.id === d.selection.layerId)) return 'invariant: the selection belongs to a layer that does not exist';
    for (const layer of d.layers) if (layer.group !== null && !d.groups.some(group => group.id === layer.group)) return 'invariant: a layer is in a group that does not exist';
    if (d.groups.some(group => !d.layers.some(layer => layer.group === group.id))) return 'invariant: a group has no layer';
    const { labels, index } = d.history;
    if (index < 0 || index > labels.length) return `invariant: history index ${index} is outside 0..${labels.length}`;
    if (d.maskEditing && !d.activeLayer.mask) return 'invariant: editing a mask the layer does not have';
    if (!F.fine) return refused && isDoc && before.settled && settled(d) && d.revision !== before.rev && !F.flags.travel && labels.join() === before.history.labels.join() ? 'refusal: a refused command changed the document' : null;
    const now = settled(d) ? digest(d) : null;
    if (refused && isDoc && F.mid && now !== null && !agree(F.mid, now)) return 'refusal: a refused command changed the document';
    if (before.digest !== null && now !== null && before.digest.n !== now.n && d.revision === before.rev && !F.flags.travel) return 'revision: the picture changed and its revision did not';
    F.last = { op: step.op, was: before.history.index, index, labels: labels.join(), travel: F.flags.travel, now: now === null ? 'unsettled' : 'settled', before: before.digest === null ? 'unsettled' : 'settled', places: F.places.map(x => x ? 1 : 0).join('') };
    if (now !== null) { const seen = F.revisions.get(d.revision); if (seen && seen.n !== now.n) return 'revision: one revision stands for two pictures'; F.revisions.set(d.revision, now); }
    const places = F.places, changed = labels.join() !== before.history.labels.join() || index !== before.history.index;
    if (changed && !F.flags.travel && labels.length >= before.history.labels.length) F.seen[labels[index - 1]] = (F.seen[labels[index - 1]] ?? 0) + 1;
    if (F.flags.travel && labels.join() === before.history.labels.join()) {
      if (now !== null) {
        if (places[index] !== undefined && !agree(places[index], now)) return `history: place ${index} no longer holds the picture that was there (${differ(places[index].n, now.n)})`;
        places[index] ??= now;
      }
    } else if (changed) {
      // A new edit replaces what was undone. A place that is not settled holds no picture to compare.
      places.length = Math.min(places.length, before.history.index + 1);
      if (now !== null) places[index] = now; else places.length = Math.min(places.length, index);
    } else if (now !== null && before.digest !== null) {
      if (before.digest.n !== now.n && !F.flags.travel) return `history: the picture changed without a history step at place ${index}`;
    }
    return null;
  };
  /** Document commands run here in one call: remember, run, check. */
  F.exec = async step => {
    // What a refusal must leave alone is the document after the command's own settling of the screen.
    F.mid = F.fine && settled(doc()) ? digest(doc()) : null; let refusal = null;
    try { DOC[step.op](doc(), params(step)); }
    catch (error) { if (error instanceof RangeError && error.message) refusal = error.message; else return `error: ${step.op} threw ${error.stack}`; }
    return F.post(step, refusal, true);
  };

  // What the screen shows against a fresh view that is forced to draw everything. Blending can land a step apart on another canvas, so a step or two is allowed.
  const readPixels = canvas => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
  const geometry = canvas => [canvas.width, canvas.height, canvas.style.left, canvas.style.top, canvas.style.width, canvas.style.height].join(' ');
  // Compared as the canvas holds them, colour multiplied by alpha: read back as plain colour, a faint pixel can move by more than the tolerance.
  const firstDifference = (a, b, width, tolerance = 0) => {
    if (a.length !== b.length) return `sizes ${a.length} and ${b.length}`;
    for (let i = 0; i < a.length; i += 4) {
      let off = Math.abs(a[i + 3] - b[i + 3]) > tolerance;
      for (let c = 0; c < 3 && !off; c++) off = Math.abs(a[i + c] * a[i + 3] / 255 - b[i + c] * b[i + 3] / 255) > tolerance;
      if (off) return `at ${i / 4 % width},${Math.floor(i / 4 / width)}: ${[...a.slice(i, i + 4)]} and ${[...b.slice(i, i + 4)]}`;
    }
    return null;
  };
  // A canvas keeps colour multiplied by alpha, so a faint pixel comes back from a file a step off. Alpha must match exactly.
  const sameFile = (d, e) => {
    if (d.width !== e.width || d.height !== e.height || d.background !== e.background || JSON.stringify(d.groups) !== JSON.stringify(e.groups) || d.layers.length !== e.layers.length) return 'size, background, groups or layer count';
    for (let at = 0; at < d.layers.length; at++) {
      const a = d.layers[at], b = e.layers[at];
      for (const key of ['id', 'name', 'visible', 'opacity', 'blend', 'lockAlpha', 'clip', 'group']) if (a[key] !== b[key]) return `layer ${at} ${key}`;
      if (Boolean(a.mask) !== Boolean(b.mask)) return `layer ${at} mask`;
      for (const [surface, other, name] of [[a.canvas, b.canvas, 'pixels'], [a.mask, b.mask, 'mask']]) {
        if (!surface) continue;
        const x = readPixels(surface), y = readPixels(other);
        for (let i = 0; i < x.length; i += 4) {
          if (x[i + 3] !== y[i + 3]) return `layer ${at} ${name} alpha at ${i / 4 % d.width},${Math.floor(i / 4 / d.width)}: ${x[i + 3]} and ${y[i + 3]}`;
          for (let c = 0; c < 3; c++) if (Math.abs(x[i + c] - y[i + c]) * x[i + 3] > 255) return `layer ${at} ${name} colour at ${i / 4 % d.width},${Math.floor(i / 4 / d.width)}: ${[...x.slice(i, i + 4)]} and ${[...y.slice(i, i + 4)]}`;
        }
      }
    }
    return null;
  };
  F.screen = async ({ force = true, label = 'screen' } = {}) => {
    const d = doc(), canvas = $('#canvas'); await frames(2);
    const live = readPixels(canvas).slice(), liveGeometry = geometry(canvas);
    if (force) { paintApp.setZoom(paintApp.state.zoom); await frames(2); }
    const full = readPixels(canvas), fullGeometry = geometry(canvas);
    if (liveGeometry === fullGeometry) { const found = firstDifference(live, full, canvas.width, 2); if (found) return `${label}: the screen differs from a full redraw ${found}`; }
    // Older versions drew the whole picture and have no view to compare with.
    const { createDocumentView } = F.view ??= await import('/src/document-view.js').catch(() => ({}));
    if (!createDocumentView) { const found = firstDifference(full, readPixels(d.composite()), canvas.width, 2); return found ? `${label}: the screen differs from the composite ${found}` : null; }
    const fresh = [document.createElement('canvas'), document.createElement('canvas')];
    const view = createDocumentView({ doc: d, stage: $('#stage'), viewport: $('#viewport'), canvas: fresh[0], overlay: fresh[1], zoom: () => paintApp.state.zoom });
    view.place(); view.draw();
    if (fresh[0].width !== canvas.width || fresh[0].height !== canvas.height) return `${label}: a fresh view holds ${fresh[0].width}x${fresh[0].height}, the screen ${canvas.width}x${canvas.height}`;
    let found = firstDifference(full, readPixels(fresh[0]), canvas.width, 2);
    if (found) return `${label}: the screen differs from a fresh view ${found}`;
    if (!view.partial) { found = firstDifference(full, readPixels(d.composite()), canvas.width, 2); if (found) return `${label}: the screen differs from the composite ${found} (background ${d.background}, layers ${d.layers.map(l => `${l.blend} ${l.opacity}${l.visible ? '' : ' hidden'}${l.mask ? ' masked' : ''}${l.clip ? ' clipped' : ''}${l.lockAlpha ? ' locked' : ''}`).join('; ')})`; }
    return null;
  };
  // A tool that draws a preview over the layer cannot be compared with a view that has no preview.
  F.canCompareMid = () => !['line', 'rectangle', 'oval', 'rounded-rectangle', 'triangle', 'star5', 'heart', 'right-arrow', 'curve', 'polygon', 'text', 'gradient'].includes(paintApp.state.tool) && !doc().hasSelectionSession;

  /** After the sequence, with nothing pending. */
  F.end = async () => {
    const d = doc(); if (d._transaction) return 'invariant: an edit is still open after settling';
    const places = F.places;
    let found = await F.screen({ label: 'screen' }); if (found) return found;
    if (F.saveCheck) {
      let reopened;
      try { const data = d.projectText ? JSON.parse(await d.projectText()) : d.serialize(); reopened = new F.engine.PaintDocument(1, 1); await reopened.load(data); }
      catch (error) { reopened = null; if (!(error instanceof RangeError)) return `save: ${error.stack}`; }
      if (reopened) { found = sameFile(d, reopened); if (found) return `save: a saved project does not open as the same document (${found})`; }
    }
    // A sequence can end part way through history: go to the newest step first, so undo-all and redo-all have a last picture to compare.
    const walk = (move, can, name) => {
      for (let guard = 0; can() && guard < 5000; guard++) {
        move(); const now = F.fine ? digest(d) : null, index = d.history.index;
        if (now !== null && places[index] !== undefined && !agree(places[index], now)) return `${name}: going to place ${index} does not give the picture that was there (${differ(places[index].n, now.n)})`;
      }
      return null;
    };
    const undo = () => walk(() => d.undo(), () => d.canUndo, 'undo-all'), redo = () => walk(() => d.redo(), () => d.canRedo, 'redo-all');
    if ((found = redo())) return found;
    const top = digest(d);
    if ((found = undo())) return found;
    if (!F.trimmed && !agree(F.first, digest(d))) return 'undo-all: undoing everything does not give the first picture';
    found = await F.screen({ force: false, label: 'screen after undo' }); if (found) return found;
    if ((found = redo())) return found;
    if (!agree(top, digest(d))) return 'redo-all: redoing everything does not give the last picture';
    return F.screen({ force: false, label: 'screen after redo' });
  };
}

/** Runs the whole step in the page or drives the mouse and keyboard. Returns a failure as text, or null. */
async function runStep(page, step, env) {
  const { op, n, v } = step;
  if (OPS.find(([name]) => name === op)[2] === 'doc') {
    // A command from the ribbon or a menu first settles what is open: a text box or a pending shape. Copy is a command that does only that here.
    await page.evaluate(s => __fuzz.pre(s), step);
    if (!['undo', 'redo', 'jump'].includes(op) && await page.evaluate(() => { const d = paintApp.doc; return Boolean(d._transaction || document.querySelector('.text-editor')); })) {
      await page.evaluate(() => document.querySelector('#overlay').focus()); await page.keyboard.press('Control+c');
    }
    return page.evaluate(s => __fuzz.exec(s), step);
  }
  const points = count => page.evaluate(({ s, count }) => __fuzz.points(s, count), { s: step, count });
  await page.evaluate(s => __fuzz.pre(s), step);
  const mouse = page.mouse, pick = (list, k) => list[Math.floor(n[k] * list.length)];
  try {
    switch (op) {
      case 'tool': await page.evaluate(name => __fuzz.tool(name), pick(TOOLS, 0)); break;
      case 'style': await page.evaluate(s => __fuzz.style(s), step); break;
      case 'zoom': await page.evaluate(s => __fuzz.zoom(s), step); break;
      case 'scroll': await page.evaluate(s => __fuzz.scroll(s), step); break;
      case 'layerRow': await page.evaluate(s => __fuzz.layerRow(s), step); break;
      case 'key': { const key = pick(KEYS, 0), calls = await page.evaluate(() => __fuzz.clipCalls); await page.keyboard.press(key); if (/^Control\+[cxv]$/.test(key)) await page.evaluate(calls => __fuzz.quiet(calls), calls); break; }
      case 'click': { const [a] = await points(1), button = v % 9 === 0 ? 'right' : 'left'; await mouse.move(a.x, a.y); await mouse.down({ button }); await mouse.up({ button }); env.last = [a]; break; }
      case 'text': {
        const [a, b] = await points(2); await page.evaluate(() => __fuzz.tool('text')); await mouse.click(a.x, a.y);
        await page.keyboard.type(['Ab', 'Hello world', 'x\ny'][v % 3]);
        if (v % 4 === 0) await page.keyboard.press('Escape'); else if (v % 4 === 1) await mouse.click(b.x, b.y); else if (v % 4 === 2) await page.evaluate(() => __fuzz.tool('select')); else await page.keyboard.press('Control+z');
        break;
      }
      case 'drag': case 'dragIn': case 'regrab': {
        let [a, b, c] = await points(3);
        if (op === 'dragIn') a = await page.evaluate(() => __fuzz.selectionPoint()) ?? a;
        if (op === 'regrab' && env.last?.length) a = env.last[v % env.last.length];
        const button = v % 7 === 0 ? 'right' : 'left', other = pick(TOOLS, 6);
        await mouse.move(a.x, a.y); await mouse.down({ button }); await mouse.move(b.x, b.y, { steps: 2 + v % 4 });
        const variant = v % 10;
        if (variant === 1) await page.keyboard.press('Escape');
        else if (variant === 2) await page.keyboard.press('Control+z');
        else if (variant === 3) await page.evaluate(name => __fuzz.tool(name), other);
        else if (variant === 4) await page.evaluate(s => __fuzz.zoom(s), step);
        else if (variant === 5) await page.evaluate(s => __fuzz.scroll(s), step);
        else if (variant === 6) {
          const found = await page.evaluate(async () => __fuzz.canCompareMid() ? __fuzz.screen({ force: false, label: 'screen during a drag' }) : null);
          if (found) { await mouse.up({ button }); return found; }
        }
        await mouse.move(c.x, c.y, { steps: 2 }); await mouse.up({ button }); env.last = [a, c];
        break;
      }
      default: throw new Error(`unknown step ${op}`);
    }
  } finally { await mouse.up().catch(() => {}); }
  return page.evaluate(s => __fuzz.post(s), step);
}

/** One sequence from a clean document. Returns { step, failure } for the first thing that goes wrong, or null. */
async function runSequence(page, size, steps, env) {
  const [width, height] = size;
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.mouse.up().catch(() => {});
  await page.evaluate(({ width, height, save }) => __fuzz.begin({ width, height }).then(() => { __fuzz.saveCheck = save; }), { width, height, save: env.save !== false });
  env.last = null; env.errors.length = 0;
  for (let at = 0; at < steps.length; at++) {
    let failure = null;
    try { failure = await runStep(page, steps[at], env); } catch (error) { failure = `error: ${steps[at].op} threw in the driver: ${error.message}`; }
    failure ??= env.errors.length ? `error: page error ${env.errors[0]}` : null;
    if (env.trace) console.log(at, steps[at].op, JSON.stringify(await page.evaluate(() => ({ ...paintApp.doc.history, tool: paintApp.state.tool, sel: !!paintApp.doc.selection, tx: !!paintApp.doc._transaction, layers: paintApp.doc.layers.length, rev: paintApp.doc.revision, ink: paintApp.doc.layers.map(l => { const a = l.canvas.getContext('2d').getImageData(0, 0, l.canvas.width, l.canvas.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i]) n++; return n; }), me: paintApp.doc.maskEditing, last: __fuzz.last }))), failure ?? '');
    if (failure) return { step: at, failure };
  }
  try {
    // Settling goes through the same bookkeeping as any step, because it can add a history step.
    const settle = { op: 'settle', n: [1, 1, 1, 1, 1, 1, 1, 1], v: 1, s: 1 };
    await page.evaluate(s => __fuzz.pre(s), settle);
    await page.evaluate(() => __fuzz.tool('select')); await page.keyboard.press('Enter');
    await page.evaluate(() => paintApp.doc.commitSelection());
    const failure = await page.evaluate(async s => await __fuzz.post(s) ?? await __fuzz.end(), settle);
    return failure ? { step: steps.length, failure } : env.errors.length ? { step: steps.length, failure: `error: page error ${env.errors[0]}` } : null;
  } catch (error) { return { step: steps.length, failure: `error: the end checks threw ${error.message}` }; }
}

const kindOf = failure => failure.split(':')[0];
/** The shortest list of steps that still fails the same way, found by removing chunks of steps. */
async function shrink(page, size, steps, found, env) {
  let best = steps.slice(0, Math.min(steps.length, found.step + 1)), failure = found.failure, chunks = 2, tries = 0;
  while (best.length > 1 && tries < 400) {
    const length = Math.ceil(best.length / chunks); let reduced = false;
    for (let from = 0; from < best.length && tries < 400; from += length) {
      const candidate = [...best.slice(0, from), ...best.slice(from + length)]; if (!candidate.length) continue;
      tries++;
      const result = await runSequence(page, size, candidate, env);
      if (result && kindOf(result.failure) === kindOf(failure)) { best = candidate.slice(0, Math.min(candidate.length, result.step + 1)); failure = result.failure; reduced = true; chunks = Math.max(chunks - 1, 2); break; }
    }
    if (!reduced) { if (length === 1) break; chunks = Math.min(chunks * 2, best.length); }
  }
  return { steps: best, failure, tries };
}

const describe = step => `${step.op} ${JSON.stringify({ n: step.n, v: step.v, s: step.s })}`;
/** Run sequences and stop at the first failure, shrunk. `size` is [width, height]. Returns { sequences, edits, refusals, failure }. */
export async function runRandomEdits(page, { seed = 1, count = 20, steps = 20, size = [97, 61], shrinking = true, quiet = true, log = console.log } = {}) {
  const env = { errors: [], last: null }, onError = error => env.errors.push(error.message);
  page.on('pageerror', onError);
  const big = size[0] * size[1] > 8e6;
  await page.evaluate(runtime);
  const original = await page.evaluate(() => __fuzz.save());
  const result = { sequences: 0, edits: 0, refusals: 0, lossy: 0, failure: null };
  try {
    for (let at = 0; at < count; at++) {
      const sequenceSeed = seed + at, list = generate(sequenceSeed, steps, { big });
      env.save = !big || at % 2 === 0;
      const found = await runSequence(page, size, list, env);
      result.sequences++; result.edits += found ? found.step : list.length;
      result.refusals += await page.evaluate(() => __fuzz.refusals); result.lossy += await page.evaluate(() => __fuzz.lossy);
      if (!quiet && (at + 1) % 25 === 0) log(`${at + 1}/${count} sequences, ${result.edits} edits, ${result.refusals} refusals`);
      if (found) {
        const small = shrinking ? await shrink(page, size, list, found, env) : { steps: list.slice(0, found.step + 1), failure: found.failure };
        result.failure = { seed: sequenceSeed, size, failure: small.failure, shrunkFrom: list.length, steps: small.steps, text: small.steps.map(describe) };
        break;
      }
    }
  } finally {
    page.off('pageerror', onError); await page.mouse.up().catch(() => {});
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.evaluate(saved => __fuzz.restore(saved), original);
  }
  return result;
}

/** A short run for the suite. */
export async function verifyRandomEdits(page, check) {
  const runs = [{ size: [97, 61], count: 16, steps: 16 }, { size: [300, 200], count: 3, steps: 12 }];
  let sequences = 0, edits = 0;
  for (const run of runs) {
    const result = await runRandomEdits(page, { seed: 1, ...run });
    check(`random edit sequences of ${run.size.join('x')} keep every invariant`, !result.failure, result.failure);
    sequences += result.sequences; edits += result.edits;
  }
  check('random edit sequences ran', sequences > 0 && edits > 0, { sequences, edits });
}

async function main() {
  const [{ chromium }, { createServer }, fs, path, { fileURLToPath }] = await Promise.all([import('playwright-core'), import('vite'), import('node:fs/promises'), import('node:path'), import('node:url')]);
  const args = Object.fromEntries(process.argv.slice(2).map(item => item.split('=')).map(([key, value]) => [key, value ?? '1']));
  const root = fileURLToPath(new URL('../', import.meta.url));
  let size = (args.size ?? '97x61').split('x').map(Number), list = null;
  if (args.replay) { const file = JSON.parse(await fs.readFile(args.replay, 'utf8')); size = file.size; list = file.steps; }
  const server = await createServer({ root, server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/output/**', '**/release/**', '**/dist/**'] } } });
  await server.listen();
  const browser = await chromium.launch({ headless: true, ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: process.env.PAINT_CHROME_CHANNEL || 'chrome' }) });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1364, height: 820 }, deviceScaleFactor: 1 })).newPage();
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`); await page.waitForFunction(() => window.paintApp);
    const started = Date.now();
    if (list) {
      await page.evaluate(runtime); const env = { errors: [], last: null, trace: args.trace === '1' }; page.on('pageerror', error => env.errors.push(error.message));
      const found = await runSequence(page, size, list, env);
      console.log(found ? `step ${found.step}: ${found.failure}` : 'the sequence passes'); process.exitCode = found ? 1 : 0; return;
    }
    const result = await runRandomEdits(page, { seed: Number(args.seed ?? 1), count: Number(args.count ?? 100), steps: Number(args.steps ?? 30), size, shrinking: args.shrink !== '0', quiet: args.quiet === '1' });
    const seconds = Math.round((Date.now() - started) / 1000);
    if (result.failure) {
      console.log(`FAILED seed ${result.failure.seed} size ${size.join('x')}: ${result.failure.failure}\nshrunk from ${result.failure.shrunkFrom} to ${result.failure.steps.length} steps:\n${result.failure.text.join('\n')}`);
      const file = path.join(root, 'output', `random-edits-${result.failure.seed}.json`); await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ size, steps: result.failure.steps, failure: result.failure.failure }, null, 1)); console.log(`replay with: node scripts/verify-random-edits.mjs replay=${file}`);
      process.exitCode = 1;
    }
    const seen = await page.evaluate(() => __fuzz.seen); if (args.coverage) console.log(`history labels reached: ${JSON.stringify(Object.entries(seen).sort((a, b) => b[1] - a[1]))}`);
    const missing = await page.evaluate(() => __fuzz.missing); if (Object.keys(missing).length) console.log(`tools without a button: ${JSON.stringify(missing)}`);
    if (!result.failure) console.log(`${result.sequences} sequences, ${result.edits} edits, ${result.refusals} refusals, ${result.lossy} undo or redo steps that moved a faint pixel by one, all clean (${size.join('x')}, ${seconds}s)`);
  } finally { await browser.close(); await server.close(); }
}
if (process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href) await main();
