// Edits on a large picture: what they copy and read, what stays undoable, and that no shortcut changes a result.

/** A repeatable source of random numbers below 1. */
export function seeded(seed) {
  return () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const COLORS = ['#ff0000', '#00ff0080', '#0000ff', 'rgba(200,90,10,.3)', '#ffffff', '#000000'];
/**
 * Edits that a random sequence picks from. Each gets a document and a `pick(n)` that returns a whole number below n,
 * and returns the label its own undo step has, or nothing when it has no fixed one.
 */
export const EDITS = {
  paint(d, pick, { cancel = false } = {}) {
    // A canvas may be taken before or after the edit begins, and the mask may be the one being painted.
    const paint = pick(2) === 0, early = pick(2) === 0, at = [pick(d.width), pick(d.height), 1 + pick(9), 1 + pick(9)], color = COLORS[pick(6)], erase = pick(4) === 0;
    let canvas = d.paintCanvas;
    d.begin('Ink', { paint }); if (!early) canvas = d.paintCanvas;
    const c = canvas.getContext('2d'); c.fillStyle = color; if (erase) c.clearRect(...at); else c.fillRect(...at);
    if (cancel) { d.cancel(); return; }
    d.commit(); return 'Ink';
  },
  stroke(d, pick) {
    // A stroke says where it paints. Now and then something that does not say so joins its edit.
    const kept = d.beginStroke('Ink'), ink = (announce = true) => {
      const [x, y, width, height] = [pick(d.width), pick(d.height), 1 + pick(9), 1 + pick(9)], c = d.paintCanvas.getContext('2d'); c.fillStyle = COLORS[pick(6)];
      if (announce) kept.keep({ left: x, top: y, right: x + width, bottom: y + height });
      if (pick(4)) c.fillRect(x, y, width, height); else c.clearRect(x, y, width, height);
    };
    ink(); ink();
    const other = pick(6);
    if (other === 0) { d.begin('Ink', { paint: true }); ink(false); }
    if (other === 1) { d.setLayer(d.layers[pick(d.layers.length)].id, { opacity: .2 + pick(8) / 10 }); if (!d._transaction) return; ink(false); }
    if (pick(4)) { d.commit(); return 'Ink'; } d.cancel();
  },
  cancelledPaint(d, pick) { EDITS.paint(d, pick, { cancel: true }); },
  paintAcrossLayers(d, pick) {
    const ink = layer => { const c = layer.canvas.getContext('2d'); c.fillStyle = COLORS[pick(6)]; c.fillRect(pick(d.width), pick(d.height), 5, 4); };
    d.begin('Ink', { paint: true }); ink(d.activeLayer); d.setLayer(d.layers[pick(d.layers.length)].id, { opacity: .2 + pick(8) / 10 });
    // Settling a floating selection can end the edit.
    if (!d._transaction) return;
    ink(d.layers[pick(d.layers.length)]); ink(d.activeLayer);
    if (pick(3)) { d.commit(); return 'Ink'; } d.cancel();
  },
  paintWhileMoving(d, pick) {
    if (!d.selection) return;
    const ink = () => { const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = COLORS[pick(6)]; c.fillRect(pick(d.width), pick(d.height), 5, 4); };
    d.begin('Ink'); ink(); d.translateSelection(1 + pick(3), pick(3)); ink(); d.commit();
  },
  fill(d, pick) { d.fill(pick(d.width), pick(d.height), COLORS[pick(6)], [0, 0, 30, 255][pick(4)]); return 'Fill'; },
  outline(d, pick) {
    // Some outlines reach past the picture, cross themselves or cover most of it.
    const corners = Array.from({ length: 3 + pick(5) }, () => [pick(d.width * 8 + 33) / 8 - 2, pick(d.height * 8 + 33) / 8 - 2]), color = [null, [200, 30, 90, 255], [0, 120, 255, 90]][pick(3)];
    for (const _ of d.outlineSteps('Outline', corners, color)) { /* Each step is run at once. */ }
  },
  selectAll(d) { d.selectAll(); },
  selectRect(d, pick) { d.selectRect(pick(d.width), pick(d.height), 1 + pick(14), 1 + pick(12), { transparent: pick(3) === 0, color: COLORS[pick(6)] }); },
  selectPolygon(d, pick) { d.selectPolygon([0, 1, 2, 3].map(() => [pick(d.width + 1), pick(d.height + 1)])); },
  wand(d, pick) { d.selectByColor(pick(d.width), pick(d.height), { tolerance: [0, 40][pick(2)], contiguous: pick(2) === 0, sampleAll: pick(2) === 0, mode: ['replace', 'add', 'subtract'][pick(3)] }); },
  invertSelection(d) { d.invertSelection(); },
  move(d, pick) { d.translateSelection(pick(9) - 4, pick(9) - 4); },
  thereAndBack(d) { d.translateSelection(3, 2); d.translateSelection(-3, -2); },
  drag(d, pick) {
    if (!d.selection) return;
    const from = d.getSelectionGeometry().center, hit = [{ kind: 'move' }, { kind: 'move' }, { kind: 'resize', index: pick(8) }, { kind: 'rotate' }][pick(4)];
    d.beginSelectionTransform(hit, hit.kind === 'rotate' ? [from[0], from[1] - 9] : from);
    for (let step = pick(4); step >= 0; step--) d.updateSelectionTransform([from[0] + pick(13) - 6, from[1] + pick(13) - 6]);
    if (pick(4)) d.commit(); else d.cancel();
  },
  turn(d, pick) { if (d.selection || pick(6) === 0) d.rotate([90, 180, 17][pick(d.selection ? 3 : 2)]); },
  flip(d, pick) { if (d.selection || pick(6) === 0) d.flip(pick(2) === 0); },
  drop(d) { d.commitSelection(); },
  cancelSelection(d) { d.cancelSelection(); },
  deleteSelection(d) { d.deleteSelection(); },
  invertColors(d) { d.invertColors(); },
  paste(d, pick) {
    const c = document.createElement('canvas'); c.width = 1 + pick(16); c.height = 1 + pick(16); const x = c.getContext('2d');
    x.fillStyle = COLORS[pick(6)]; x.fillRect(0, 0, c.width, c.height); x.fillStyle = COLORS[pick(6)]; x.fillRect(2, 2, 5, 5); x.clearRect(0, 4, 3, 3);
    d.pasteCanvas(c, { x: pick(12) - 2, y: pick(12) - 2, growCanvas: pick(4) === 0 });
  },
  clear(d) { const selected = Boolean(d.selection); d.clear(); if (!selected) return 'Clear'; },
  addLayer(d) { if (d.layers.length < 5) { d.addLayer(); return 'Add layer'; } },
  duplicateLayer(d, pick) { if (d.layers.length < 5) { d.duplicateLayer(d.layers[pick(d.layers.length)].id); return 'Duplicate layer'; } },
  deleteLayer(d, pick) { d.deleteLayer(d.layers[pick(d.layers.length)].id); return 'Delete layer'; },
  mergeDown(d, pick) { d.mergeDown(d.layers[pick(d.layers.length)].id); return 'Merge layers'; },
  moveLayer(d, pick) { d.moveLayer(d.layers[pick(d.layers.length)].id, pick(2) ? 1 : -1); return 'Reorder layer'; },
  selectLayer(d, pick) { d.selectLayer(d.layers[pick(d.layers.length)].id); },
  setLayer(d, pick) {
    const layer = d.layers[pick(d.layers.length)];
    d.setLayer(layer.id, [{ name: `Name ${pick(3)}` }, { opacity: pick(11) / 10 }, { visible: !layer.visible }, { lockAlpha: !layer.lockAlpha }, { clip: !layer.clip }][pick(5)]); return 'Layer properties';
  },
  addMask(d, pick) { if (d.addLayerMask(d.layers[pick(d.layers.length)].id, { fromSelection: pick(2) === 0, hide: pick(3) === 0 })) return 'Add layer mask'; },
  editMask(d) { d.maskEditing = !d.maskEditing; },
  removeMask(d, pick) { const apply = pick(2) === 0; if (d.removeLayerMask(d.layers[pick(d.layers.length)].id, { apply })) return apply ? 'Apply layer mask' : 'Delete layer mask'; },
  invertMask(d, pick) { if (d.invertLayerMask(d.layers[pick(d.layers.length)].id)) return 'Invert layer mask'; },
  resizeCanvas(d, pick) { if (pick(4) === 0) { d.resizeCanvas(18 + pick(10), 14 + pick(8), { offsetX: pick(5) - 2, offsetY: pick(5) - 2 }); } },
  scale(d, pick) { if (pick(4) === 0) d.resize(18 + pick(10), 14 + pick(8), { scale: true }); },
  crop(d, pick) { if (d.selection && pick(4) === 0) { const { width, height } = d.getSelectionGeometry().bounds; if (width > 8 && height > 8) d.crop(); } },
  undo(d) { d.undo(); }, undoAgain(d) { d.undo(); }, redo(d) { d.redo(); }, redoAgain(d) { d.redo(); },
  jump(d, pick) { d.historyJump(pick(d.history.labels.length + 1)); },
  save(d) { d.markSaved(); },
};
const TRAVEL = ['undo', 'undoAgain', 'redo', 'redoAgain', 'jump'];
const bytes = canvas => [...canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data].join();
/** Everything a saved file holds, read pixel by pixel, with a floating selection drawn into its layer. */
export function picture(d) {
  return JSON.stringify({ size: [d.width, d.height, d.background], groups: d.groups, layers: d.layers.map(layer => {
    const canvas = document.createElement('canvas'); canvas.width = d.width; canvas.height = d.height;
    const c = canvas.getContext('2d', { willReadFrequently: true }); c.drawImage(layer.canvas, 0, 0);
    if (d.selection?.layerId === layer.id) { c.transform(...d.selection.transform); c.imageSmoothingQuality = 'low'; c.drawImage(d.selection.canvas, 0, 0); }
    return { ...layer, canvas: bytes(canvas), mask: layer.mask && bytes(layer.mask) };
  }) });
}
/**
 * Run one random sequence and compare the document after each edit with full copies this check took itself.
 * Returns the first difference as text, or null.
 */
export function randomEdits(PaintDocument, seed, steps) {
  const random = seeded(seed), pick = n => Math.floor(random() * n), names = Object.keys(EDITS), log = [];
  const d = new PaintDocument(24, 18);
  let now = picture(d), saved = d.revision;
  // The picture at each place in history, and the picture each revision stands for.
  const places = [now], revisions = new Map([[d.revision, now]]);
  for (let step = 0; step < steps; step++) {
    const name = names[pick(names.length)], before = { now, revision: d.revision, history: d.history, session: d.hasSelectionSession };
    log.push(name); const fail = reason => `seed ${seed}, step ${step}, ${log.slice(-6).join(' > ')}: ${reason}`;
    let label;
    try { label = EDITS[name](d, pick); } catch (error) { return fail(error.stack); }
    if (name === 'save') saved = d.revision;
    now = picture(d);
    const { labels, index } = d.history, travel = TRAVEL.includes(name);
    if (d._transaction) return fail('an edit is still open');
    if (d.revision === before.revision && now !== before.now) return fail('the picture changed and its revision did not');
    if (now === before.now && d.revision !== before.revision && labels.join() === before.history.labels.join() && !travel && !before.session) return fail('the revision changed and the picture did not');
    if (revisions.has(d.revision) && revisions.get(d.revision) !== now) return fail('a revision stands for two pictures');
    revisions.set(d.revision, now);
    if (d.dirty !== (d.revision !== saved)) return fail('the unsaved marker does not follow the revision');
    if (travel && !before.session) {
      if (labels.join() !== before.history.labels.join()) return fail('undo changed the history labels');
    } else if (index !== before.history.index || labels.join() !== before.history.labels.join()) {
      places.length = Math.min(places.length, before.history.index + 1);
      if (!travel && !d.hasSelectionSession && label && labels.at(-1) !== label) return fail(`the last step is ${labels.at(-1)}`);
    }
    if (d.hasSelectionSession) continue;
    if (places[index] === undefined) places[index] = now;
    else if (places[index] !== now) return fail(`history place ${index} no longer holds the picture that was there`);
  }
  return null;
}

export async function verifyLargeEdits(page, check) {
  const separated = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js');
    const results = [];
    for (const mask of [false, true]) {
      const d = new PaintDocument(1536, 1024);
      d.newDocument(1536, 1024);
      if (mask) { d.addLayerMask(d.activeLayerId, { hide: true }); d.maskEditing = true; }
      d.markSaved();
      const image = () => d.paintCanvas.toDataURL(), before = image();
      const bytes = () => d._retainedSnapshotBytes().history;
      const initial = bytes(), old = d.beginStroke('Distant marks'), ctx = d.paintCanvas.getContext('2d');
      for (const [x, y] of [[0, 0], [1020, 200], [1528, 1016]]) {
        old.keep({ left: x, top: y, right: x + 8, bottom: y + 8 });
        if (mask) ctx.clearRect(x, y, 8, 8);
        else { ctx.fillStyle = '#ed407880'; ctx.fillRect(x, y, 8, 8); }
      }
      d.commit();
      const painted = image(), added = bytes() - initial;
      // Simulate failure after earlier parts of the inverse were read.
      const read = ctx.getImageData;
      let failed = false;
      ctx.getImageData = function (x, ...rest) {
        if (x === 1024) throw new Error('Read interrupted');
        return read.call(this, x, ...rest);
      };
      try { d.undo(); } catch (e) { failed = e.message === 'Read interrupted'; }
      finally { delete ctx.getImageData; }
      const preserved = failed && image() === painted && d.dirty && bytes() - initial === added;
      d.undo();
      const undone = image() === before && !d.dirty, inverse = bytes() - initial;
      d.redo();
      results.push({ mask, preserved, changed: painted !== before, added, inverse, undone, redone: image() === painted && d.dirty });
    }
    return results;
  });
  check('Distant marks retain only touched tiles for undo and redo on layers and masks',
    separated.every(r => r.changed && r.undone && r.redone && r.preserved && r.added === 3 * 8 * 8 * 4 && r.inverse === r.added), separated);

  // The same engine with room for almost no history, so an edit larger than all of it stays small.
  const limited = url => url.pathname.endsWith('/src/engine.js') && url.searchParams.has('tiny-history');
  await page.route(limited, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/historyBytes: [^,\n]+/, 'historyBytes: 20000') });
  });
  try {
    const oversized = await page.evaluate(async () => {
      const { PaintDocument, PAINT_LIMITS } = await import('/src/engine.js?tiny-history');
      const d = new PaintDocument(100, 80), shot = () => JSON.stringify(d.serialize()), states = [shot()];
      for (const color of ['#ff0000', '#00ff00', '#0000ff']) { d.fill(1, 1, color); states.push(shot()); }
      const kept = d.history.labels.length, bytes = d._retainedSnapshotBytes().history;
      d.undo(); const undone = shot() === states[2]; d.redo(); const redone = shot() === states[3]; d.undo(); d.undo(); d.undo();
      const small = new PaintDocument(100, 80); small.begin('Ink'); const c = small.activeLayer.canvas.getContext('2d');
      c.fillRect(0, 0, 60, 40); small.commit(); small.begin('Ink'); c.clearRect(0, 0, 40, 40); small.commit(); small.begin('Ink'); c.fillRect(0, 50, 60, 20); small.commit();
      const stacked = new PaintDocument(100, 80); for (let n = 0; n < 3; n++) stacked.addLayer(`Layer ${n}`);
      for (let n = 0; n < 3; n++) stacked.undo(); const below = stacked.layers.length; for (let n = 0; n < 3; n++) stacked.redo();
      return { below, above: stacked.layers.length, limit: PAINT_LIMITS.historyBytes, kept, bytes, undone, redone, redo: d.canRedo, trimmed: small.history.labels.length, trimmedBytes: small._retainedSnapshotBytes().history };
    });
    check('the latest edit undoes and redoes when it alone is larger than the history limit', oversized.limit === 20000 && oversized.kept === 1 && oversized.bytes === 32000 && oversized.undone && oversized.redone && oversized.redo, oversized);
    check('several undos can all be redone when together they are larger than the history limit', oversized.below === 1 && oversized.above === 4, oversized);
    check('older edits still leave history at its limit', oversized.trimmed === 2 && oversized.trimmedBytes === 4800 + 6400, oversized);
  } finally { await page.unroute(limited); }

  const work = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js');
    const d = new PaintDocument(90, 70); d.addLayer('Upper'); d.addLayerMask(); d.addLayer('Painted'); d.fill(5, 5, '#ff8800'); d.addLayer('Top'); d.selectLayer(d.layers[2].id);
    const proto = CanvasRenderingContext2D.prototype, { getImageData, drawImage } = proto, { createElement } = document, found = {};
    const count = (name, edit) => {
      const others = new Set(d.layers.filter(layer => layer !== d.activeLayer).flatMap(layer => [layer.canvas, layer.mask]).filter(Boolean)), made = [];
      let touched = 0, read = 0;
      document.createElement = function (tag, ...args) { const element = createElement.call(this, tag, ...args); if (String(tag).toLowerCase() === 'canvas') made.push(element); return element; };
      proto.getImageData = function (x, y, w, h, ...args) { if (others.has(this.canvas)) touched++; read += w * h; return getImageData.call(this, x, y, w, h, ...args); };
      proto.drawImage = function (source, ...args) { if (others.has(source)) touched++; return drawImage.call(this, source, ...args); };
      try { edit(); } finally { delete document.createElement; Object.assign(proto, { getImageData, drawImage }); }
      found[name] = { copies: made.filter(canvas => canvas.width === d.width && canvas.height === d.height).length, touched, read: Math.round(read / (d.width * d.height) * 100) / 100 };
    };
    count('rename', () => d.setLayer(d.layers[0].id, { name: 'Renamed' }));
    count('reorder', () => d.moveLayer(d.layers[3].id, -1)); d.undo();
    count('fill', () => d.fill(5, 5, '#0088ff'));
    count('select all', () => d.selectAll()); count('deselect', () => d.deselect());
    count('select', () => d.selectRect(10, 10, 40, 30));
    count('pick up', () => d.beginSelectionTransform({ kind: 'move' }, [45, 35]));
    count('move', () => { for (let i = 1; i < 9; i++) d.updateSelectionTransform([45 + i, 35 + i]); });
    count('let go', () => d.commit()); count('drop', () => d.commitSelection()); count('undo', () => d.undo()); count('redo', () => d.redo());
    d.selectRect(10, 10, 40, 30); count('invert selection', () => d.invertSelection()); count('invert back', () => d.invertSelection()); count('put down', () => d.deselect());
    return found;
  });
  const drop = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js');
    const d = new PaintDocument(80, 60);
    d.fill(0, 0, '#d01010');
    d.selectAll();
    const blank = d.activeLayer.canvas, proto = CanvasRenderingContext2D.prototype, { drawImage } = proto;
    d.beginSelectionTransform({ kind: 'move' }, [40, 30]);
    d.updateSelectionTransform([44, 30]); d.commit();
    let copied = false;
    proto.drawImage = function (source, ...args) {
      if (source === blank) copied = true;
      return drawImage.call(this, source, ...args);
    };
    try { d.commitSelection(); } finally { proto.drawImage = drawImage; }
    const alpha = () => d.activeLayer.canvas.getContext('2d').getImageData(0, 0, 1, 1).data[3];
    const moved = alpha(); d.undo(); const undone = alpha(); d.redo();
    return { copied, moved, undone, redone: alpha() };
  });
  check('Dropping a whole lifted layer skips the blank copy and keeps undo and redo', !drop.copied && !drop.moved && drop.undone === 255 && !drop.redone, drop);
  const writes = ['fill', 'select all', 'invert selection', 'invert back', 'put down'];
  check('an edit on one of several layers neither copies nor reads the others', Object.values(work).every(item => item.touched === 0), work);
  check('an edit copies at most the one layer it writes to', Object.entries(work).every(([name, item]) => item.copies <= (writes.includes(name) ? 1 : 0)), work);
  check('renaming, reordering, selecting everything and deselecting compare no pixels', ['rename', 'reorder', 'select all', 'deselect'].every(name => work[name].read === 0), work);

  check('inverting a selection that was not moved, and putting it down, compare no pixels', ['invert selection', 'invert back', 'put down'].every(name => work[name].read < .1), work);

  const exact = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js');
    const turned = new PaintDocument(24, 18); turned.fill(1, 1, '#0000ff'); turned.begin('Ink'); turned.activeLayer.canvas.getContext('2d').clearRect(0, 0, 8, 18); turned.commit();
    turned.selectRect(4, 2, 14, 15); turned.rotate(17); const before = turned.revision; turned.invertSelection();
    const inked = turn => {
      const d = new PaintDocument(20, 20); turn(d); d.begin('Ink', { paint: true });
      const c = d.activeLayer.canvas.getContext('2d'); c.fillRect(0, 0, 3, 3); d.commit(); return c.getImageData(1, 1, 1, 1).data[3];
    };
    return { turned: [before, turned.revision], flipped: inked(d => d.flip(true)), rotated: inked(d => d.rotate(180)) };
  });
  check('inverting a turned selection leaves the picture unedited', exact.turned[0] === exact.turned[1], exact);
  check('ink lands where it is drawn after a flip or a rotation', exact.flipped === 255 && exact.rotated === 255, exact);

  const outlined = await page.evaluate(async () => {
    const { PaintDocument, createCanvas } = await import('/src/engine.js'), { polygonRegion, finish } = await import('/src/pixel-region.js'), { seeded } = await import('/scripts/verify-large-edits.mjs');
    const random = seeded(11), wrong = [];
    for (let round = 0; round < 60; round++) {
      const width = 1 + Math.floor(random() * 200), height = 1 + Math.floor(random() * 120), points = Array.from({ length: 3 + Math.floor(random() * 9) }, () => ({ x: random() * (width + 40) - 20, y: random() * (height + 40) - 20 }));
      if (round % 3 === 0) for (const point of points) { point.x = Math.round(point.x); point.y = Math.round(point.y); }
      const canvas = createCanvas(width, height), ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.beginPath(); points.forEach(({ x, y }, index) => ctx[index ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fill();
      const { data } = ctx.getImageData(0, 0, width, height), region = finish(polygonRegion(points, width, height, createCanvas));
      let off = 0; for (let y = 0, at = 3; y < height; y++) for (let x = 0; x < width; x++, at += 4) if (Boolean(region.bits[y * region.stride + (x >> 5)] >>> (x & 31) & 1) !== data[at] >= 128) off++;
      if (off) wrong.push({ round, width, height, off });
    }
    // Most of a picture, filled in steps. Until the last one the document stays as it is.
    const d = new PaintDocument(400, 300); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#336699'; c.fillRect(0, 0, 200, 300); d.commit();
    const shot = () => JSON.stringify([d.serialize(), d.history, d.revision]), before = shot(), bytes = d._retainedSnapshotBytes().history;
    const steps = d.outlineSteps('Outline', [[10, 10], [390, 10], [390, 290], [10, 290]], [255, 0, 0, 255]), states = [];
    for (let step = steps.next(); !step.done; step = steps.next()) states.push(shot());
    const after = shot(), added = d._retainedSnapshotBytes().history - bytes; d.undo(); const undone = shot(); d.redo();
    return { wrong, steps: states.length, early: states.filter(state => state !== before).length, changed: after !== before, added, undone: JSON.parse(undone)[0].layers[0].canvas === JSON.parse(before)[0].layers[0].canvas, redone: shot() === after };
  });
  check('an outline covers the same pixels as when all of it is read', outlined.wrong.length === 0, outlined);
  check('an outline over most of a picture changes it in its last step, and undo keeps only its area', outlined.steps > 3 && outlined.early === 0 && outlined.changed && outlined.added === 380 * 280 * 4 && outlined.redone, outlined);

  const random = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), { randomEdits } = await import('/scripts/verify-large-edits.mjs');
    const wrong = []; for (let seed = 1; seed <= 60 && wrong.length < 3; seed++) { const result = randomEdits(PaintDocument, seed, 60); if (result) wrong.push(result); }
    return wrong;
  });
  check('random edits keep the same pixels, undo steps, labels and unsaved marker as full copies', random.length === 0, random);
}
