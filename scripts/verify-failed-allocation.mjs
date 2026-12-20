// What happens when there is no memory for a canvas. Chromium then throws nothing: it ignores what is drawn on the canvas and
// reads it back transparent. Here the canvases a step needs fail one at a time, and nothing of the drawing may be lost.

/** Runs in the page. Adds `failing`, which makes chosen canvases or pixel reads fail. */
function installFailures() {
  const dead = new WeakSet(), seen = new WeakSet(), area = canvas => canvas.width * canvas.height;
  const plan = { kind: null, at: 0, rest: false, count: 0, least: 100, hit: false };
  const due = kind => {
    if (plan.kind !== kind) return false;
    plan.count++;
    const fails = plan.rest ? plan.count >= plan.at : plan.count === plan.at;
    plan.hit ||= fails;
    return fails;
  };
  for (const [Canvas, Context] of [[HTMLCanvasElement, CanvasRenderingContext2D], [OffscreenCanvas, OffscreenCanvasRenderingContext2D]]) {
    const getContext = Canvas.prototype.getContext, read = Context.prototype.getImageData;
    // A canvas that gets another size asks for memory again.
    for (const side of ['width', 'height']) {
      const { get, set } = Object.getOwnPropertyDescriptor(Canvas.prototype, side);
      Object.defineProperty(Canvas.prototype, side, { configurable: true, enumerable: true, get, set(value) { seen.delete(this); dead.delete(this); set.call(this, value); } });
    }
    Canvas.prototype.getContext = function(...args) {
      const context = getContext.apply(this, args);
      if (!seen.has(this) && area(this) >= plan.least) { seen.add(this); if (due('canvas')) dead.add(this); }
      return context;
    };
    for (const name of ['drawImage', 'putImageData', 'fillRect', 'clearRect', 'strokeRect', 'fill', 'stroke', 'fillText', 'strokeText']) {
      const draw = Context.prototype[name];
      Context.prototype[name] = function(...args) { if (!dead.has(this.canvas)) return draw.apply(this, args); };
    }
    Context.prototype.getImageData = function(x, y, width, height, ...rest) {
      if (width * height >= plan.least && due('read')) throw new RangeError("Failed to execute 'getImageData': Out of memory at ImageData creation");
      return read.call(this, x, y, width, height, ...rest);
    };
  }
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function(done, ...args) { if (dead.has(this)) setTimeout(() => done(null)); else toBlob.call(this, done, ...args); };
  window.failing = {
    /** Let the `at`-th canvas or read from now on fail, or that one and all later ones with `rest`. */
    start(kind, at, { rest = false, least = 100 } = {}) { Object.assign(plan, { kind, at, rest, least, count: 0, hit: false }); },
    /** Whether something failed since start(). */
    stop() { plan.kind = null; return plan.hit; },
    dead: canvas => dead.has(canvas),
  };
}

/** Runs in the page. Takes every operation through every failure and returns what went wrong. */
async function tryEverything() {
  const { PaintDocument, createCanvas } = await import('/src/engine.js'), { createStroke } = await import('/src/brushes.js');
  const { createSjStroke, SJ_BRUSHES } = await import('/src/sj-brushes.js'), { createGradientStroke } = await import('/src/sj-gradient.js');
  const W = 60, H = 40;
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
    return states.some(state => [state.selection?.canvas, ...state.layers.flatMap(({ canvas, mask }) => [canvas?.canvas ?? canvas, mask?.canvas ?? mask])].some(canvas => canvas && failing.dead(canvas)));
  };
  const ink = (d, color, ...box) => { const c = d.paintCanvas.getContext('2d'); c.fillStyle = color; c.fillRect(...box); };
  const fixture = ({ select = false, clip = false, lock = false, saved = true } = {}) => {
    const d = new PaintDocument(W, H);
    d.begin('Red'); ink(d, '#ff0000', 0, 0, W, H); d.commit();
    d.addLayer('Top'); d.begin('Blue'); ink(d, '#0000ff80', 5, 5, 30, 20); d.commit();
    d.addLayerMask(); d.maskEditing = true; d.begin('Mask'); ink(d, '#000000', 8, 8, 6, 6); d.commit(); d.maskEditing = false;
    if (clip) d.setLayer(d.activeLayerId, { clip: true });
    if (lock) d.setLayer(d.activeLayerId, { lockAlpha: true });
    d.fill(6, 6, '#00ff00'); d.begin('Undone'); ink(d, '#123456', 1, 1, 40, 9); d.commit(); d.undo();
    if (saved) d.markSaved();
    if (select) { d.selectRect(4, 4, 20, 15); d.translateSelection(3, 2); }
    return d;
  };
  const picture = (w, h) => { const c = createCanvas(w, h), x = c.getContext('2d'); x.fillStyle = '#ff00ff'; x.fillRect(0, 0, w, h); return c; };
  // Like main.js: a stroke that fails is taken back as a whole.
  const painted = (d, work) => { try { work(); } catch (error) { if (d._transaction) d.cancel(); throw error; } };
  const stroke = (d, make, finish = () => d.commit()) => painted(d, () => {
    d.begin('Stroke', { paint: true });
    const s = make(d.paintCanvas.getContext('2d'), d.paintedFrom); let last;
    try { s.move(10, 10, .5, 0); s.move(40, 22, .5, 16); s.flush?.(); } finally { try { s.end(); } catch (error) { last = error; } }
    if (last) throw last;
    finish();
  });
  const image = picture(25, 18), tall = picture(W + 20, H + 10), OPS = {
    'stroke and cancel': [{}, d => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.cancel(); }],
    'stroke, commit and undo': [{}, d => { painted(d, () => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); }); }, d => d.undo()],
    'stroke over all layers': [{}, d => painted(d, () => { d.begin('Stroke'); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); })],
    'stroke with alpha lock': [{ lock: true }, d => painted(d, () => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); })],
    'stroke over a floating selection': [{ select: true }, d => painted(d, () => { d.begin('Stroke', { paint: true }); ink(d, '#ffff00', 2, 2, 30, 30); d.commit(); })],
    'Paint brush': [{}, d => stroke(d, (c, before) => createStroke(c, 'brush', { color: '#ffff00', size: 9, seed: 3, batch: true, before }))],
    'Paint brush that is cancelled': [{}, d => stroke(d, (c, before) => createStroke(c, 'oil', { color: '#ffff00', size: 9, seed: 3, batch: true, before }), () => d.cancel())],
    'SJ brush': [{}, d => stroke(d, (c, before) => createSjStroke(c, SJ_BRUSHES[0], { color: '#ffff00', size: 9, seed: 3, opacity: 1, batch: true, before }))],
    'SJ brush with a texture': [{}, d => stroke(d, (c, before) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.grain > 0 && !brush.effect), { color: '#ffff00', size: 30, seed: 3, opacity: 1, batch: true, before }))],
    gradient: [{}, d => stroke(d, (c, before) => createGradientStroke(c, { from: '#ffff00', to: '#00ffff', before }))],
    fill: [{}, d => d.fill(50, 35, '#abcdef')],
    'fill a selection': [{ select: true }, d => d.fill(10, 10, '#abcdef')],
    'change pixels': [{}, d => d.invertColors()],
    'change the pixels of a selection': [{ select: true }, d => d.invertColors()],
    'select a part': [{}, d => d.selectRect(6, 6, 20, 20)],
    'select all': [{}, d => d.selectAll()],
    'select a shape': [{}, d => d.selectPolygon([[2, 2], [40, 6], [20, 33]])],
    'select by color': [{}, d => d.selectByColor(6, 6, { tolerance: 10, sampleAll: true })],
    'select another part': [{ select: true }, d => d.selectRect(6, 6, 20, 20)],
    'invert the selection': [{ select: true }, d => d.invertSelection()],
    'move a selection': [{ select: true }, d => d.translateSelection(4, 4)],
    'drop a selection': [{ select: true }, d => d.commitSelection()],
    'drop a turned selection': [{ select: true }, d => d.commitSelection(), null, d => d.rotate(17)],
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
  for (const [name, [options, step, then, prepare]] of Object.entries(OPS)) {
    const build = () => { const d = fixture(options); prepare?.(d); return d; };
    const done = build(); step(done); then?.(done); const before = trail(build()), after = trail(done);
    let count = 0;
    for (const kind of ['canvas', 'read']) for (const rest of [false, true]) for (let at = 1; at < 60; at++) {
      const d = build(), revision = d.revision, note = problem => wrong.push(`${name}: ${kind} ${at}${rest ? ' and later' : ''}: ${problem}`);
      let error = null;
      failing.start(kind, at, { rest });
      try { step(d); } catch (caught) { error = caught; }
      if (!failing.stop()) break;
      count++;
      if (holdsDead(d)) note('a canvas without memory became part of the document');
      if (error && !plain.test(error.message)) note(`message "${error.message}"`);
      if (error && d.revision !== revision) note('the revision changed');
      if (!error) { try { then?.(d); } catch (caught) { note(`then ${caught.message}`); } }
      if (trail(d) !== (error ? before : after)) note(error ? 'refused, but the drawing, selection or history changed' : 'went through, but the result is not the one with enough memory');
    }
    runs[name] = count;
  }
  return { wrong: wrong.slice(0, 60), total: wrong.length, runs };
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
  const edits = await page.evaluate(tryEverything);
  check('every edit that runs out of memory is refused whole, and the drawing, selection, undo, redo and saved state stay as they were', edits.total === 0, { total: edits.total, first: edits.wrong.slice(0, 25) });
  check('every edit was tried with each of its canvases and reads failing', Object.values(edits.runs).filter(Boolean).length >= 45, edits.runs);
  const saves = await page.evaluate(trySaving);
  check('a save, export or recovery copy without enough memory is refused, never written with pixels missing', saves.wrong.length === 0 && Object.values(saves.runs).every(Boolean), saves);

  // The check must leave the pixel it uses as it was, for every color a canvas can hold, whatever the state of its context.
  const kept = await page.evaluate(async () => {
    const { assertCanvasMemory } = await import('/src/engine.js');
    if (!assertCanvasMemory) return 'missing';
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
  const refuse = (tool, select = false) => page.evaluate(([name, selected]) => { document.querySelector('#toast').hidden = true; paintApp.state.tool = name; if (selected) { paintApp.doc.selectRect(150, 100, 50, 50); } failing.start('canvas', 1, { rest: true, least: 2000 }); }, [tool, select]);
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
