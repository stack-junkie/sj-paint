// What happens when there is no memory for a canvas. Chromium then throws nothing: it ignores what is drawn on the canvas and
// reads it back transparent. Here the canvases a step needs fail one at a time, and nothing of the drawing may be lost.

/**
 * Runs in the page. Adds `failing`, which makes chosen canvases, pixel reads or copies fail. Chromium puts off what is drawn on a
 * canvas until that canvas is read or drawn somewhere. What it draws on a canvas needs a copy of that canvas if another one still
 * has to draw from it, and is lost when there is no memory for the copy.
 */
function installFailures() {
  const dead = new WeakSet(), seen = new WeakSet(), area = canvas => canvas.width * canvas.height;
  const plan = { kind: null, at: 0, rest: false, count: 0, least: 100, hit: false };
  // For each canvas, what it still has to draw from, what still has to draw from it, and what it held before the draws put off.
  let sources = new WeakMap(), waiting = new WeakMap(), held = new WeakMap(), made = [];
  const linked = (map, canvas) => map.get(canvas) ?? map.set(canvas, new Set()).get(canvas);
  const due = kind => {
    if (plan.kind !== kind) return false;
    plan.count++;
    const fails = plan.rest ? plan.count >= plan.at : plan.count === plan.at;
    plan.hit ||= fails;
    return fails;
  };
  // A stroke on the graphics card writes to its scratch surfaces faster than it could find out that one was not copied.
  const copied = canvas => canvas instanceof HTMLCanvasElement || canvas.getContext('2d').getContextAttributes().willReadFrequently;
  const carryOut = canvas => {
    const before = held.get(canvas), targets = linked(waiting, canvas);
    if (before && targets.size) {
      if (copied(canvas) && area(canvas) >= plan.least && due('copy')) before.put();
      else { for (const target of targets) linked(sources, target).delete(canvas); targets.clear(); }
    }
    held.delete(canvas);
    for (const source of linked(sources, canvas)) linked(waiting, source).delete(canvas);
    sources.delete(canvas);
  };
  for (const [Canvas, Context] of [[HTMLCanvasElement, CanvasRenderingContext2D], [OffscreenCanvas, OffscreenCanvasRenderingContext2D]]) {
    const getContext = Canvas.prototype.getContext, read = Context.prototype.getImageData, write = Context.prototype.putImageData;
    // A canvas that gets another size asks for memory again.
    for (const side of ['width', 'height']) {
      const { get, set } = Object.getOwnPropertyDescriptor(Canvas.prototype, side);
      Object.defineProperty(Canvas.prototype, side, { configurable: true, enumerable: true, get, set(value) { seen.delete(this); dead.delete(this); set.call(this, value); } });
    }
    Canvas.prototype.getContext = function(...args) {
      const context = getContext.apply(this, args);
      if (!seen.has(this)) { seen.add(this); if (area(this) >= plan.least) { made.push(this); if (due('canvas')) dead.add(this); } }
      return context;
    };
    for (const name of ['drawImage', 'putImageData', 'fillRect', 'clearRect', 'strokeRect', 'fill', 'stroke', 'fillText', 'strokeText']) {
      const draw = Context.prototype[name];
      Context.prototype[name] = function(...args) {
        const source = name === 'drawImage' && args[0]?.getContext && args[0] !== this.canvas ? args[0] : null;
        if (source) carryOut(source);
        if (dead.has(this.canvas)) return;
        if (plan.kind === 'copy' && !held.has(this.canvas) && linked(waiting, this.canvas).size) {
          const pixels = read.call(this, 0, 0, this.canvas.width, this.canvas.height);
          held.set(this.canvas, { put: () => write.call(this, pixels, 0, 0) });
        }
        if (source) { linked(sources, this.canvas).add(source); linked(waiting, source).add(this.canvas); }
        return draw.apply(this, args);
      };
    }
    Context.prototype.getImageData = function(x, y, width, height, ...rest) {
      if (width * height >= plan.least && due('read')) throw new RangeError("Failed to execute 'getImageData': Out of memory at ImageData creation");
      carryOut(this.canvas);
      return read.call(this, x, y, width, height, ...rest);
    };
  }
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function(done, ...args) { if (dead.has(this)) setTimeout(() => done(null)); else toBlob.call(this, done, ...args); };
  window.failing = {
    /** Let the `at`-th canvas, read or copy from now on fail, or that one and all later ones with `rest`. */
    start(kind, at, { rest = false, least = 100 } = {}) { sources = new WeakMap(); waiting = new WeakMap(); held = new WeakMap(); made = []; Object.assign(plan, { kind, at, rest, least, count: 0, hit: false }); },
    /** Whether something failed since start(). */
    stop() { plan.kind = null; return plan.hit; },
    dead: canvas => dead.has(canvas),
    /** The scratch surfaces of a stroke since start() that still hold memory. */
    get held() { return made.filter(canvas => canvas instanceof OffscreenCanvas && area(canvas) >= plan.least).length; },
  };
}

/** Runs in the page. Takes every operation through every failure and returns what went wrong. */
async function tryEverything(W, H, only) {
  const { PaintDocument, createCanvas } = await import('/src/engine.js'), { createStroke } = await import('/src/brushes.js');
  const { createSjStroke, symmetryMatrices, SJ_BRUSHES } = await import('/src/sj-brushes.js'), { createEraserStroke } = await import('/src/eraser.js'), { createPixelStroke } = await import('/src/sj-pixel.js'), { createGradientStroke } = await import('/src/sj-gradient.js'), { finish } = await import('/src/pixel-region.js'), { drawShape } = await import('/src/shapes.js');
  const bytes = canvas => { if (!canvas) return null; const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); let hash = 2166136261, filled = 0; for (let i = 0; i < data.length; i++) { hash = Math.imul(hash ^ data[i], 16777619); if (i % 4 === 3 && data[i]) filled++; } return `${canvas.width}x${canvas.height}:${hash >>> 0}:${filled}`; };
  // Everything a user could see or get back, without the random ids.
  const look = d => JSON.stringify({ size: [d.width, d.height], active: d.layers.indexOf(d.activeLayer), mask: d.maskEditing, dirty: d.dirty, background: d.background, session: d.hasSelectionSession, undo: d.canUndo, redo: d.canRedo, history: d.history, busy: Boolean(d._transaction),
    selection: d.selection && [bytes(d.selection.canvas), d.selection.transform, d.selection.mask?.reduce((sum, value) => sum + value, 0), d.layers.findIndex(layer => layer.id === d.selection.layerId)],
    layers: d.layers.map(({ name, visible, opacity, blend, clip, lockAlpha, group, canvas, mask }) => [name, visible, opacity, blend, clip, lockAlpha, Boolean(group), bytes(canvas), bytes(mask)]) });
  /** The state, then every state that cancelling the selection, undo and redo lead to. Uses the document up. */
  const trail = d => {
    const states = [look(d)];
    if (d.hasSelectionSession) { d.cancelSelection(); states.push(look(d)); }
    while (d.canUndo) { d.undo(); states.push(look(d)); }
    while (d.canRedo) { d.redo(); states.push(look(d)); }
    return states.join('\n');
  };
  const holdsDead = d => {
    const states = [d, ...d._undo, ...d._redo, d._selectionSession?.before, d._transaction?.before].filter(Boolean);
    const parts = surface => !surface ? [] : surface.canvas ? [surface.canvas, ...(surface.pieces ?? []).map(({ canvas }) => canvas)] : [surface];
    return states.some(state => [state.selection?.canvas, ...state.layers.flatMap(({ canvas, mask }) => [canvas, mask])].flatMap(parts).some(canvas => canvas.getContext && failing.dead(canvas)));
  };
  const ink = (d, color, ...box) => { const c = d.paintCanvas.getContext('2d'); c.fillStyle = color; c.fillRect(...box); };
  const fixture = ({ select = false, clip = false, lock = false, mask = false, saved = true } = {}) => {
    const d = new PaintDocument(W, H);
    d.begin('Red'); ink(d, '#ff0000', 0, 0, W, H); d.commit();
    d.addLayer('Top'); d.begin('Blue'); ink(d, '#0000ff80', 5, 5, 30, 20); d.commit();
    d.addLayerMask(); d.maskEditing = true; d.begin('Mask'); ink(d, '#000000', 8, 8, 6, 6); d.commit(); d.maskEditing = false;
    if (clip) d.setLayer(d.activeLayerId, { clip: true });
    if (lock) d.setLayer(d.activeLayerId, { lockAlpha: true });
    d.fill(6, 6, '#00ff00'); d.begin('Undone'); ink(d, '#123456', 1, 1, 40, 9); d.commit(); d.undo();
    if (mask) d.maskEditing = true;
    if (saved) d.markSaved();
    if (select) { d.selectRect(4, 4, 20, 15); d.translateSelection(3, 2); }
    return d;
  };
  // The screen may still have to draw the document when it is written to.
  const show = d => { for (const canvas of d.layers.flatMap(({ canvas, mask }) => mask ? [canvas, mask] : [canvas])) Object.assign(document.createElement('canvas'), { width: d.width, height: d.height }).getContext('2d').drawImage(canvas, 0, 0); };
  const picture = (w, h) => { const c = createCanvas(w, h), x = c.getContext('2d'); x.fillStyle = '#ff00ff'; x.fillRect(0, 0, w, h); return c; };
  // Like main.js: a stroke that fails is taken back as a whole.
  const painted = (d, work) => { try { work(); } catch (error) { if (d._transaction) d.cancel(); throw error; } };
  const stroke = (d, make, finish = () => d.commit(), begin = () => d.beginStroke('Stroke'), adds = false) => painted(d, () => {
    const kept = begin(d), s = make(d.paintCanvas.getContext('2d'), kept); let last;
    // Paint never takes color off the picture, so a flush that goes through leaves no hole, also when the stroke is refused later.
    const solid = () => { if (!adds) return 0; const { data } = d.paintCanvas.getContext('2d').getImageData(0, 0, W, H); let count = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) count++; return count; }, full = solid();
    const flush = () => { s.flush?.(); if (solid() < full) throw new Error('a flush left a hole in the picture'); };
    const c = d.paintCanvas.getContext('2d');
    // The editor shows the layer after each flush, which carries out what was drawn on it.
    try { s.move(10, 10, .5, 0); s.move(30, 18, .5, 10); flush(); c.getImageData(0, 0, 1, 1); s.move(Math.min(W, 1100) * .67, 22, .5, 16); flush(); c.getImageData(0, 0, 1, 1); s.move(Math.min(W, 1100) - 10, 30, .5, 30); }
    finally {
      let thrown = false;
      try { s.end(); } catch (error) { last = error; thrown = true; }
      try { s.end(); } catch { throw new Error(`end() threw again after ${thrown}`); }
    }
    if (last) throw last;
    finish();
  });
  const image = picture(25, 18), tall = picture(W + 20, H + 10), OPS = {
    'stroke and cancel': [{}, d => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.cancel(); }],
    'stroke, commit and undo': [{}, d => { painted(d, () => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); }); }, d => d.undo()],
    'stroke over all layers': [{}, d => painted(d, () => { d.begin('Stroke'); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); })],
    'stroke with alpha lock': [{ lock: true }, d => painted(d, () => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); })],
    'stroke over a floating selection': [{ select: true }, d => painted(d, () => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); })],
    'Paint brush': [{}, d => stroke(d, (c, kept) => createStroke(c, 'brush', { color: '#ffff00', size: 9, seed: 3, batch: true, kept }))],
    'Paint brush after each mark': [{}, d => stroke(d, (c, kept) => createStroke(c, 'brush', { color: '#ffff00', size: 9, seed: 3, batch: true, kept }), undefined, undefined, true)],
    'SJ brush after each mark': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES[0], { color: '#ffff00', size: 9, seed: 3, opacity: 1, batch: true, kept }), undefined, undefined, true)],
    'Paint brush that is cancelled': [{}, d => stroke(d, (c, kept) => createStroke(c, 'oil', { color: '#ffff00', size: 9, seed: 3, batch: true, kept }), () => d.cancel())],
    'SJ brush': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES[0], { color: '#ffff00', size: 9, seed: 3, opacity: 1, batch: true, kept }))],
    'SJ brush with a texture': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.grain > 0 && brush.effect === 'paint' && brush.textureLock === 'picture'), { color: '#ffff00', size: 30, seed: 3, opacity: 1, batch: true, kept }))],
    'SJ brush with a texture that moves with the tip': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.id === 'graphite-2b'), { color: '#ffff00', size: 14, seed: 3, opacity: 1, batch: true, kept }))],
    'SJ brush with details': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.tip === 'wet'), { color: '#ffff00', size: 30, seed: 3, opacity: 1, batch: true, kept }))],
    'SJ brush that blurs': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.effect === 'blur'), { color: '#ffff00', size: 30, seed: 3, opacity: 1, batch: true, kept }))],
    'SJ brush that darkens': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.effect === 'darken'), { color: '#ffff00', size: 30, seed: 3, opacity: 1, batch: true, kept }))],
    'SJ brush with growing leaves': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.tip === 'sprig-fern'), { color: '#ffff00', size: 30, seed: 3, opacity: 1, batch: true, kept }))],
    'SJ brush with alpha lock': [{ lock: true }, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES[0], { color: '#ffff00', size: 9, seed: 3, opacity: 1, batch: true, kept }))],
    'Paint brush on a mask': [{ mask: true }, d => stroke(d, (c, kept) => createStroke(c, 'brush', { color: '#ffff00', size: 9, seed: 3, batch: true, kept }))],
    'Paint brush over a floating selection': [{ select: true }, d => stroke(d, (c, kept) => createStroke(c, 'brush', { color: '#ffff00', size: 9, seed: 3, batch: true, kept }))],
    // The editor puts a selection down and begins the stroke in one `attempt`.
    'Paint brush that puts a selection down first': [{ select: true }, d => { d.attempt(() => { d.deselect(); d.held = createStroke(d.paintCanvas.getContext('2d'), 'brush', { color: '#ffff00', size: 9, seed: 3, kept: d.beginStroke('Stroke') }); d.held.move(10, 10); }); }, d => { d.held.move(50, 30); d.held.end(); d.commit(); }, null, d => d.deselect()],
    'Paint brush in an edit with more after it': [{ select: true }, d => d.attempt(() => { d.deselect(); d.beginStroke('Other').keep({ left: 0, top: 0, right: 9, bottom: 9 }); ink(d, '#ff00ff', 0, 0, 9, 9); d.commit(); stroke(d, (c, kept) => createStroke(c, 'brush', { color: '#ffff00', size: 9, seed: 3, kept })); d.addLayer('After'); })],
    'a document method inside a stroke': [{}, d => painted(d, () => { const kept = d.beginStroke('Stroke'), c = d.paintCanvas.getContext('2d'); c.fillStyle = '#ffff00'; kept.keep({ left: 2, top: 2, right: 12, bottom: 12 }); c.fillRect(2, 2, 10, 10); d.fill(50, 35, '#abcdef'); c.fillRect(30, 25, 10, 10); d.commit(); })],
    eraser: [{}, d => stroke(d, (c, kept) => createEraserStroke(c, { size: 12, opacity: .5, kept }))],
    'pixel pen': [{}, d => stroke(d, (c, kept) => createPixelStroke(c, { color: '#ffff00', size: 3, kept }))],
    'SJ brush mirrored with splats': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.tip === 'splat'), { color: '#ffff00', size: 20, seed: 3, opacity: 1, batch: true, kept, mirrors: symmetryMatrices('vertical', W, H) }))],
    gradient: [{}, d => stroke(d, (c, kept) => createGradientStroke(c, { from: '#ffff00', to: '#00ffff' }), undefined, d => void d.begin('Stroke', { paint: true, adds: true }))],
    'gradient in parts': [{}, d => finish(d.coverSteps('Gradient', c => { c.fillStyle = '#ffff0080'; c.fillRect(0, 0, W, H); }))],
    'gradient in parts with alpha lock': [{ lock: true }, d => finish(d.coverSteps('Gradient', c => { c.fillStyle = '#ffff0080'; c.fillRect(0, 0, W, H); }))],
    'gradient in parts over a floating selection': [{ select: true }, d => finish(d.coverSteps('Gradient', c => { c.fillStyle = '#ffff0080'; c.fillRect(0, 0, W, H); }))],
    'invert a selection that was not moved': [{}, d => d.invertSelection(), d => d.deselect(), d => d.selectRect(4, 4, 20, 15)],
    'put down an inverted selection that was not moved': [{}, d => d.deselect(), undefined, d => { d.selectRect(4, 4, 20, 15); d.invertSelection(); }],
    'natural media brush': [{}, d => stroke(d, (c, kept) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.effect === 'thick'), { color: '#ffff00', size: 30, seed: 3, opacity: 1, batch: true, kept }))],
    'shape outlined with a brush': [{}, d => painted(d, () => { d.begin('Shape', { paint: true }); drawShape(d.paintCanvas.getContext('2d'), 'triangle', 5, 5, 50, 35, { stroke: '#ffff00', lineWidth: 6, outline: 'sj-brush', outlineBrush: SJ_BRUSHES[0] }); d.commit(); })],
    'shape filled with a texture': [{}, d => painted(d, () => { d.begin('Shape', { paint: true }); drawShape(d.paintCanvas.getContext('2d'), 'rectangle', 5, 5, 50, 35, { stroke: '#ffff00', fill: '#00ffff', fillStyle: 'crayon' }); d.commit(); })],
    'a document method inside an open edit': [{}, d => painted(d, () => { d.begin('Stroke', { paint: true }); const c = d.paintCanvas.getContext('2d'); c.fillStyle = '#ffff00'; c.fillRect(2, 2, 10, 10); d.fill(50, 35, '#abcdef'); c.fillRect(30, 25, 10, 10); d.commit(); })],
    fill: [{}, d => d.fill(50, 35, '#abcdef')],
    'lasso fill': [{}, d => finish(d.outlineSteps('Lasso fill', [[2, 2], [58, 3], [57, 38], [3, 37]], [171, 205, 239, 255]))],
    'lasso fill with alpha lock': [{ lock: true }, d => finish(d.outlineSteps('Lasso fill', [[2, 2], [58, 3], [57, 38], [3, 37]], [171, 205, 239, 120]))],
    'lasso erase over a floating selection': [{ select: true }, d => finish(d.outlineSteps('Lasso erase', [[2, 2], [58, 3], [57, 38], [3, 37]]))],
    'fill a selection': [{ select: true }, d => d.fill(10, 10, '#abcdef')],
    'change pixels': [{}, d => d.invertColors()],
    'change the pixels of a selection': [{ select: true }, d => d.invertColors()],
    'select a part': [{}, d => d.selectRect(6, 6, 20, 20)],
    'select all': [{}, d => d.selectAll()],
    'select a shape': [{}, d => d.selectPolygon([[2, 2], [40, 6], [20, 33]])],
    'select by color': [{}, d => d.selectByColor(6, 6, { tolerance: 10, sampleAll: true })],
    'select another part': [{ select: true }, d => d.selectRect(6, 6, 20, 20)],
    'select another part after one that was not moved': [{}, d => d.selectRect(6, 6, 20, 20), null, d => d.selectRect(4, 4, 20, 15)],
    'drop a selection that was not moved and go on': [{}, d => d.attempt(() => { d.commitSelection(); d.fill(50, 35, '#abcdef'); d.addLayer('After'); }), null, d => d.selectRect(4, 4, 20, 15)],
    'invert the selection': [{ select: true }, d => d.invertSelection()],
    'move a selection': [{ select: true }, d => d.translateSelection(4, 4)],
    'drop a selection': [{ select: true }, d => d.commitSelection()],
    'drop a turned selection': [{ select: true }, d => d.commitSelection(), null, d => d.rotate(17)],
    // Nothing is selected, so the layer is the same afterwards. Finding that out takes the old pixels around both places.
    'drop a moved selection of empty pixels': [{}, d => d.commitSelection(), null, d => { d.selectRect(36, 12, 24, 13); d.translateSelection(-22, 15); }],
    'delete a selection': [{ select: true }, d => d.deleteSelection()],
    'undo with a selection': [{ select: true }, d => d.undo()],
    'redo with a selection': [{ select: true }, d => d.redo()],
    paste: [{}, d => d.pasteCanvas(image, { x: 3, y: 3 })],
    'paste over a selection': [{ select: true }, d => d.pasteCanvas(image, { x: 3, y: 3 })],
    'paste that grows the picture': [{ saved: false }, d => d.pasteCanvas(tall, { growCanvas: true })],
    'add a layer': [{ select: true }, d => d.addLayer('New')],
    'duplicate a layer': [{ select: true }, d => d.duplicateLayer()],
    'merge down': [{}, d => d.mergeDown()],
    'merge a clipped layer': [{ clip: true }, d => d.mergeDown()],
    'add a mask from the selection': [{ select: true }, d => { d.addLayerMask(d.layers[0].id, { fromSelection: true }); }],
    'invert a mask': [{}, d => d.invertLayerMask()],
    'apply a mask': [{}, d => d.removeLayerMask(d.activeLayerId, { apply: true })],
    'choose another layer': [{ select: true }, d => d.selectLayer(d.layers[0].id)],
    'resize the canvas': [{ select: true }, d => d.resizeCanvas(70, 50)],
    'resize with scaling': [{}, d => d.resize(90, 60, { scale: true })],
    crop: [{ select: true }, d => d.crop()],
    rotate: [{}, d => d.rotate(90)],
    flip: [{}, d => d.flip()],
    clear: [{}, d => d.clear()],
    undo: [{}, d => d.undo()],
    redo: [{}, d => d.redo()],
    'new picture': [{}, d => d.newDocument(50, 50)],
    'open a picture': [{}, d => d.loadPicture({ canvas: picture(30, 30), resolution: undefined })],
    'a picture that came without memory': [{}, d => d.pasteCanvas(Object.assign(document.createElement('canvas'), { width: 25, height: 18 }), { x: 3, y: 3 })],
  };
  const wrong = [], runs = {}, plain = /not enough memory|Out of memory/;
  for (const [name, [options, step, then, prepare, half]] of Object.entries(OPS)) {
    if (only && !only.test(name)) continue;
    const build = () => { const d = fixture(options); prepare?.(d); return d; };
    const done = build(); step(done); then?.(done); const before = trail(build()), after = trail(done), between = build(); half?.(between); const halfway = half && trail(between);
    let count = 0;
    for (const kind of ['canvas', 'read', 'copy']) for (const rest of [false, true]) for (let at = 1; at < 60; at++) {
      const d = build(), revision = d.revision, note = problem => wrong.push(`${name}: ${kind} ${at}${rest ? ' and later' : ''}: ${problem}`);
      let error = null;
      // Copies of less than half a megabyte are not tried on a larger picture: a brush whose texture moves with the tip needs one for
      // each stamp and natural media one for each 128 pixels, and nothing tells when such a small one fails.
      failing.start(kind, at, { rest, least: kind === 'copy' ? Math.min(W * H, 2 ** 17) : 100 });
      try { if (kind === 'copy') show(d); step(d); } catch (caught) { error = caught; }
      if (!failing.stop()) break;
      count++;
      if (holdsDead(d)) note('a canvas without memory became part of the document');
      if (error && !plain.test(error.message)) note(`message "${error.message}"`);
      if (error && d.revision !== revision) note('the revision changed');
      if (error && /brush|gradient/.test(name) && failing.held) note(`${failing.held} surfaces of the stroke still hold memory`);
      let right = error ? before : after;
      // A stroke that is refused after it began is taken back. What came before it in the same press stays.
      if (!error) { try { then?.(d); } catch (caught) { if (half && plain.test(caught.message)) { d.cancel(); right = halfway; } else note(`then ${caught.message}`); } }
      if (trail(d) !== right) note(error ? 'refused, but the drawing, selection or history changed' : 'went through, but the result is not the one with enough memory');
    }
    runs[name] = count;
  }
  return { wrong: wrong.slice(0, 60), total: wrong.length, runs };
}

/**
 * Runs in the page. Paints with brushes that keep their artwork for later strokes, with the `at`-th canvas of each stroke failing
 * when `fail` is set. Every stroke has another size, so it needs artwork of its own. Then it paints the same stroke again.
 */
async function tryArtwork(fail) {
  const { PaintDocument } = await import('/src/engine.js'), { createSjStroke, SJ_BRUSHES } = await import('/src/sj-brushes.js');
  const look = d => { const { data } = d.activeLayer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height); let hash = 2166136261; for (const value of data) hash = Math.imul(hash ^ value, 16777619); return hash; };
  const paint = (d, brush, size, options, at) => {
    const kept = d.beginStroke('Stroke');
    if (at) failing.start('canvas', at);
    const stroke = createSjStroke(d.paintCanvas.getContext('2d'), brush, { color: '#205010', size, seed: 5, opacity: 1, batch: true, kept, ...options });
    try { for (let x = 20; x <= 220; x += 20) stroke.move(x, 60, .5, x); stroke.end(); d.commit(); return null; } catch (error) { try { stroke.end(); } catch { d.cancel(); return 'end() threw again'; } d.cancel(); return error.message; }
  };
  const strokes = [];
  for (const [id, base] of [['sprig-fern', 30], ['graphite-2b', 40]]) for (const display of [false, true]) for (let at = 1; at <= 16; at++) {
    const brush = SJ_BRUSHES.find(item => item.id === id || item.tip === id), size = base + (display ? 170 : 0) + at * 10, d = new PaintDocument(240, 120), empty = look(d);
    const error = paint(d, brush, size, { display }, fail && at), hit = fail && failing.stop(), refused = look(d) === empty && !d.canUndo;
    if (d.canUndo) d.undo();
    // A stroke that was only shown may have left artwork without memory. The next one is then refused, and the one after that is right.
    const second = paint(d, brush, size); if (second && display) paint(d, brush, size);
    strokes.push({ id, display, at, size, hit, error, refused, second, look: look(d) });
  }
  return strokes;
}

/** Runs in the page. Saves and exports with every canvas they need failing in turn. */
async function trySaving() {
  const { PaintDocument, BLEND_MODES } = await import('/src/engine.js');
  const build = () => {
    const d = new PaintDocument(60, 40), ink = (color, ...box) => { d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(...box); d.commit(); };
    ink('#ff0000', 4, 4, 30, 30); d.addLayer(); ink('#0000ff80', 0, 0, 60, 20); d.setLayer(d.activeLayerId, { clip: true, blend: BLEND_MODES[1][0] });
    d.addLayerMask(d.activeLayerId, { hide: false }); d.selectRect(8, 8, 20, 20); d.translateSelection(5, 5);
    return d;
  };
  const pixels = canvas => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0); return [...x.getImageData(0, 0, c.width, c.height).data].join(); };
  const opened = async text => { const d = new PaintDocument(1, 1); await d.load(JSON.parse(text)); return JSON.stringify(d.layers.map(layer => [pixels(layer.canvas), layer.mask && pixels(layer.mask)])); };
  // What makes each output, and what shows that it is right.
  const OUTPUTS = { composite: [d => d.composite(), pixels], 'one layer': [d => d.composite({ onlyActive: true }), pixels], selection: [d => d.selectionCanvas(), pixels],
    'layer for a format without masks': [d => d.layerCanvas(d.layers[1]), pixels], project: [d => d.projectText(), opened], 'recovery copy': [d => d.recoveryText(), opened],
    'opened project': [async d => { const other = new PaintDocument(20, 20); try { await other.load(JSON.parse(await saved)); } catch (error) { if (other.width !== 20 || other.canUndo) throw new Error('changed the open document'); throw error; } return other; }, d => JSON.stringify(d.layers.map(layer => [pixels(layer.canvas), layer.mask && pixels(layer.mask)]))] };
  const wrong = [], runs = {}, saved = build().projectText(); await saved;
  for (const [name, [make, read]] of Object.entries(OUTPUTS)) {
    const right = await read(await make(build())); runs[name] = 0;
    for (let at = 1; at < 30; at++) {
      const d = build(), state = [d.revision, d.dirty, d.history.index].join();
      // What is drawn for the screen may have been left without memory. A save must not use that.
      failing.start('canvas', 1, { rest: true }); d.renderTo(window.screenContext ??= Object.assign(document.createElement('canvas'), { width: 60, height: 40 }).getContext('2d')); failing.stop();
      failing.start('canvas', at); let result = null, error = null;
      try { result = await make(d); } catch (caught) { error = caught; }
      const hit = failing.stop(), same = !error && await read(result) === right;
      if (!hit) { if (!same) wrong.push(`${name}: wrong after a failed screen surface: ${error?.message}`); break; }
      runs[name]++;
      if (error ? !/not enough memory/.test(error.message) : !same) wrong.push(`${name}: canvas ${at}: ${error ? error.message : 'saved something else'}`);
      if ([d.revision, d.dirty, d.history.index].join() !== state) wrong.push(`${name}: canvas ${at}: changed the document`);
    }
  }
  return { wrong, runs };
}

export async function verifyFailedAllocation(parent, check) {
  // The failures are built into the page, so it is one of its own.
  const context = await parent.context().browser().newContext({ viewport: { width: 1364, height: 820 }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage(); await page.goto(parent.url()); await page.waitForFunction(() => window.paintApp);
    await verifyFailures(page, check);
  } finally { await context.close(); }
}

async function verifyFailures(page, check) {
  await page.evaluate(`(${installFailures})()`);
  const everything = (...options) => page.evaluate(`(${tryEverything})(${options})`), edits = await everything(60, 40);
  check('every edit that runs out of memory is refused whole, and the drawing, selection, undo, redo and saved state stay as they were', edits.total === 0, { total: edits.total, first: edits.wrong.slice(0, 25) });
  check('every edit was tried with each of its canvases and reads failing', Object.values(edits.runs).filter(Boolean).length >= 58, edits.runs);
  // A stroke keeps the old pixels in tiles of 512, so a later one can be refused after some of the picture was painted.
  const wide = await everything(1100, 40, '/brush|stroke|eraser|pen/i');
  check('a stroke refused halfway across the picture gets back everything it painted over', wide.total === 0 && Object.values(wide.runs).filter(Boolean).length >= 20, { total: wide.total, first: wide.wrong.slice(0, 25), runs: wide.runs });
  // A side of more than 16384 keeps a picture and its tiles in main memory.
  const large = await everything(16400, 40, '/^(Paint brush|SJ brush|SJ brush that blurs|eraser)$/');
  check('the same on a picture that is too large for the graphics card', large.total === 0 && Object.values(large.runs).filter(Boolean).length === 4, { total: large.total, first: large.wrong.slice(0, 25), runs: large.runs });
  // The other page never runs out, so its strokes show how each one should look.
  const other = await page.context().newPage(); await other.goto(page.url()); await other.waitForFunction(() => window.paintApp);
  const right = await other.evaluate(tryArtwork, false), strokes = await page.evaluate(tryArtwork, true); await other.close();
  const spoiled = strokes.filter(({ display, hit, error, refused, second, look }, index) => look !== right[index].look || right[index].error || right[index].second || !display && (hit ? !refused || !/not enough memory/.test(error) : error) || second && !(display && /not enough memory/.test(second)));
  check('a stroke whose kept artwork has no memory is refused, and that artwork is not used again', spoiled.length === 0 && strokes.filter(stroke => stroke.hit).length > 20, { hits: strokes.filter(stroke => stroke.hit).length, total: spoiled.length, spoiled: spoiled.slice(0, 12) });
  const inside = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), d = new PaintDocument(60, 40), at = (x, y) => [...d.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join();
    const start = () => { d.begin('Ink', { paint: true }); const c = d.paintCanvas.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(0, 0, 10, 10); return c; }, shown = () => [at(5, 5), at(25, 5), at(50, 30)];
    const c = start(), held = d.paintCanvas; d.fill(50, 30, '#00ff00'); const same = d.paintCanvas === held; c.fillRect(20, 0, 10, 10); d.commit(); const both = shown(); d.undo(); const undone = shown();
    // The fill goes through and something after it fails, so the document gets the copy from before the fill back.
    const old = start(); let message = ''; try { d.attempt(() => { d.fill(50, 30, '#00ff00'); failing.start('canvas', 1); d.addLayer(); }); } catch (error) { message = error.message; } failing.stop();
    const kept = shown(), swapped = d.paintCanvas !== old.canvas; old.fillRect(40, 20, 20, 20); const next = d.paintCanvas.getContext('2d'); next.fillStyle = '#ff0000'; next.fillRect(20, 0, 10, 10); d.commit(); const after = shown(); d.undo();
    return { same, both, undone, message, kept, swapped, after, back: shown() };
  });
  const red = '255,0,0,255', green = '0,255,0,255', none = '0,0,0,0';
  check('code that paints in an open edit keeps its canvas when a document method runs in between', inside.same && inside.both.join(' ') === [red, red, green].join(' ') && inside.undone.join(' ') === [none, none, none].join(' '), inside);
  check('after a refusal inside an open edit the paint so far is kept, and the edit goes on with the canvas the document has now', /not enough memory/.test(inside.message) && inside.kept.join(' ') === [red, none, none].join(' ') && inside.after.join(' ') === [red, red, none].join(' ') && inside.back.join(' ') === [none, none, none].join(' '), inside);
  const jump = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), ends = [];
    const build = () => { const d = new PaintDocument(60, 40); for (const [x, color] of [[0, '#ff0000'], [10, '#00ff00'], [20, '#0000ff'], [30, '#ffff00']]) { d.begin(color); const c = d.paintCanvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, 0, 10, 40); d.commit(); } return d; };
    const look = d => d.activeLayer.canvas.getContext('2d').getImageData(0, 0, 60, 40).data.join(), steps = [], d = build();
    for (let index = 4; index >= 0; index--) { d.historyJump(index); steps[index] = look(d); }
    for (let at = 1; at <= 4; at++) {
      const d = build(); let message = ''; failing.start('read', at); try { d.historyJump(0); } catch (error) { message = error.message; } failing.stop();
      const { index, labels } = d.history; ends.push({ index, labels: labels.length, right: look(d) === steps[index], message });
    }
    return ends;
  });
  check('a jump in the history without enough memory stops at a step of the history', jump.map(({ index }) => index).join() === '4,3,2,1' && jump.every(({ labels, right, message }) => labels === 4 && right && message), jump);
  const saves = await page.evaluate(trySaving);
  check('a save, export or recovery copy without enough memory is refused, never written with pixels missing', saves.wrong.length === 0 && Object.values(saves.runs).every(Boolean), saves);

  const worker = await page.evaluate(async () => {
    const { bitmapSurface, imageSurface, makeOffscreen } = await import('/src/surface-diff.js'), bitmap = await createImageBitmap(new ImageData(20, 20));
    return Object.entries({ canvas: () => makeOffscreen(20, 20), bitmap: () => bitmapSurface(bitmap).read(0, 0, 20, 20), image: () => imageSurface(new ImageData(20, 20)).read(0, 0, 20, 20) }).map(([name, make]) => {
      failing.start('canvas', 1); let message = ''; try { make(); } catch (error) { message = error.message; } failing.stop(); return [name, message];
    });
  });
  check('what a worker draws on is refused when it has no memory', worker.every(([, message]) => /not enough memory/.test(message)), worker);

  // The check must leave the pixel it uses as it was, for every color a canvas can hold, whatever the state of its context.
  const kept = await page.evaluate(async () => {
    const { assertCanvasMemory } = await import('/src/canvas-memory.js');
    const changed = [];
    for (const [kind, make] of Object.entries({ memory: () => document.createElement('canvas'), offscreen: () => new OffscreenCanvas(2, 2) })) {
      const canvas = make(); canvas.width = canvas.height = 2;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }), image = new ImageData(2, 2);
      for (let alpha = 0; alpha < 256; alpha += 3) for (let value = 0; value < 256; value += 5) {
        image.data.set([value, 255 - value, value >> 1, alpha]); ctx.putImageData(image, 0, 0);
        const was = ctx.getImageData(0, 0, 2, 2).data.join();
        ctx.save(); ctx.globalAlpha = .3; ctx.translate(40, 2); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.rect(1, 1, 1, 1); ctx.clip();
        assertCanvasMemory(canvas); ctx.restore();
        if (ctx.getImageData(0, 0, 2, 2).data.join() !== was) changed.push([kind, value, alpha]);
      }
    }
    return changed.length;
  });
  check('checking a canvas for memory leaves its pixels as they were', kept === 0, kept);

  // In the editor: a refused stroke, fill or selection ends at once, says why, and the next one works.
  const editor = await page.evaluate(() => {
    const { doc, state } = paintApp;
    doc.newDocument(300, 200); doc.begin('Red'); const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(0, 0, 300, 200); doc.commit(); doc.markSaved();
    state.tool = 'brush'; state.size = 12; state.primary = '#0000ff'; paintApp.setZoom?.(1);
    window.filled = () => { const { data } = doc.composite().getContext('2d').getImageData(0, 0, 300, 200); let red = 0; for (let i = 0; i < data.length; i += 4) if (data[i] === 255 && !data[i + 2]) red++; return red; };
    window.shown = () => ({ red: filled(), undo: doc.history.labels.join(), dirty: doc.dirty, busy: Boolean(doc._transaction), selection: Boolean(doc.selection), toast: document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent });
    return shown();
  });
  const area = await page.locator('#overlay').boundingBox(), at = (x, y) => [area.x + x / 300 * area.width, area.y + y / 200 * area.height];
  const drag = async () => { await page.mouse.move(...at(60, 60)); await page.mouse.down(); const down = await page.evaluate(() => document.querySelector('#overlay').hasPointerCapture(1)); await page.mouse.move(...at(120, 90), { steps: 4 }); await page.mouse.up(); await page.mouse.move(...at(200, 150), { steps: 3 }); await page.waitForTimeout(60); return { captured: down, ...await page.evaluate(() => { failing.stop(); return shown(); }) }; };
  // With a selection only a tile of the stroke is large enough to fail, so the selection is put down first.
  const refuse = (tool, select = false) => page.evaluate(([name, selected]) => { document.querySelector('#toast').hidden = true; paintApp.state.tool = name; if (selected) { paintApp.doc.selectRect(150, 100, 50, 50); } failing.start('canvas', 1, { rest: true, least: selected ? 2e5 : 1000 }); }, [tool, select]);
  const told = /^There is not enough memory/;
  await refuse('brush'); const refused = await drag();
  check('a refused stroke leaves the drawing, undo and saved state alone and says why', refused.red === editor.red && refused.undo === editor.undo && !refused.dirty && !refused.busy && told.test(refused.toast), { editor, refused });
  check('a refused stroke lets go of the pointer at once', !refused.captured, refused);
  await refuse('select'); const unselected = await drag();
  check('a refused selection leaves the drawing alone, says why and does not go on following the pointer', unselected.red === editor.red && !unselected.selection && !unselected.busy && told.test(unselected.toast), unselected);
  await refuse('brush', true); const selected = await drag();
  check('a refused stroke keeps the selection that it would have dropped', selected.selection && !selected.busy && told.test(selected.toast), selected);
  const next = await page.evaluate(() => { paintApp.doc.cancelSelection(); paintApp.state.tool = 'brush'; document.querySelector('#toast').hidden = true; return shown(); }), drawn = await drag();
  check('the next stroke works once there is memory', next.red === editor.red && drawn.red < editor.red && drawn.dirty && !drawn.toast && drawn.undo === `${editor.undo},Brush`, { next, drawn });

  const unencoded = await page.evaluate(async () => {
    const { saveImageFile } = await import('/src/files.js'), canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 30 });
    canvas.getContext('2d'); canvas.toBlob = done => setTimeout(() => done(null)); window.paintDesktop = { setTitle() {}, saveImage: () => null };
    try { await saveImageFile(canvas, 'png'); return 'saved'; } catch (error) { return error.message; } finally { delete window.paintDesktop; }
  });
  check('a picture that cannot be encoded is refused with the reason', told.test(unencoded), unencoded);
  await page.locator('[data-menu="sj"]').click(); await page.locator('#menu [data-command="fx-brightness"]').click(); await page.locator('#dialog input[data-for="brightness"]').fill('20');
  const filtering = await page.evaluate(() => { const was = shown(); failing.start('read', 1, { rest: true, least: 2000 }); document.querySelector('#dialog form').requestSubmit(); failing.stop(); return { was, now: shown(), status: document.querySelector('.fx-status').textContent }; });
  await page.locator('#dialog-cancel').click();
  check('a filter that runs out of memory says so in plain words and leaves the drawing alone', told.test(filtering.status) && JSON.stringify(filtering.was) === JSON.stringify(filtering.now), filtering);

  // The text controls take room, so the drawing moves.
  const click = async (x, y) => { const box = await page.locator('#overlay').boundingBox(); await page.mouse.click(box.x + x / 300 * box.width, box.y + y / 200 * box.height); };
  // Typed text is work too. It stays open when it cannot be put on the drawing, whether its picture or the undo step has no memory.
  for (const [kind, top] of [['canvas', 20], ['read', 120]]) {
    await page.evaluate(() => { paintApp.state.tool = 'text'; paintApp.state.primary = '#0000ff'; document.querySelector('#toast').hidden = true; window.untouched = shown(); });
    await click(20, top);
    await page.evaluate(which => failing.start(which, 1, { rest: true }), kind); await page.locator('.text-editor').fill('Wide text');
    await click(250, 200 - top); await page.waitForTimeout(60);
    const kept = await page.evaluate(() => { failing.stop(); return { ...shown(), before: untouched, text: document.querySelector('.text-editor')?.value }; });
    check(`text that is refused for lack of memory stays open (${kind})`, kept.text === 'Wide text' && told.test(kept.toast) && kept.red === kept.before.red && kept.undo === kept.before.undo, kept);
    await click(250, 200 - top); await page.waitForTimeout(60);
    const placed = await page.evaluate(() => ({ ...shown(), text: document.querySelector('.text-editor')?.value ?? null }));
    check(`the same text can be placed once there is memory (${kind})`, placed.text === null && placed.red < kept.red && placed.undo === `${kept.undo},Text`, placed);
  }
}
