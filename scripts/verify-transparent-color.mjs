// Transparent as Color 1 or Color 2: an SJ brush erases with its own tip, texture, size and opacity. Runs on a page of its own, so
// the drawing and the settings of the other checks are left alone.
export async function verifyTransparentColor(parent, check) {
  const context = await parent.context().browser().newContext({ viewport: parent.viewportSize(), deviceScaleFactor: 1 }), errors = [];
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(parent.url()); await page.locator('#overlay').waitFor();
    for (const part of [everyBrush, documents, choosing, erasing, refusing, otherTools, changing]) await part(page, check);
  } finally { await context.close(); }
  check('The transparent color raises no errors', errors.length === 0, errors);
}

/** Paints the same stroke with a color and with transparent, with every brush of the library. */
async function everyBrush(page, check) {
  const result = await page.evaluate(async () => {
    const { SJ_BRUSHES, canErase, createSjStroke } = await import('/src/sj-brushes.js');
    const WIDTH = 220, HEIGHT = 120, path = [[30, 40], [90, 85], [150, 40], [190, 80]];
    const picture = empty => { const canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = HEIGHT; const c = canvas.getContext('2d', { willReadFrequently: true });
      if (!empty) { c.fillStyle = '#4a90c0'; c.fillRect(0, 0, WIDTH, HEIGHT); c.fillStyle = '#d0a040'; for (let x = 7; x < WIDTH; x += 22) c.fillRect(x, 0, 9, HEIGHT); } return c; };
    const bytes = c => c.getImageData(0, 0, WIDTH, HEIGHT).data, before = bytes(picture());
    // These depend on what lies under the stroke, so they are painted on the picture. They can also lay down the color that was there.
    // Any other paint on an empty layer shows how much of each pixel the stroke covers.
    const needsPicture = ({ effect, pickup, shape }) => ['replace', 'darken', 'lift'].includes(effect) || effect === 'shape' && shape === 'cut' || ['thick', 'bristles', 'feathered'].includes(effect) && pickup > 0;
    function paint(brush, color, empty) {
      const c = picture(empty), stroke = createSjStroke(c, brush, { color, secondaryColor: '#ffffff', size: 26, opacity: .8, seed: `erase:${brush.id}` }); let time = 0;
      for (const [x, y] of path) stroke.move(x, y, .6, time += 60);
      stroke.end(); return bytes(c);
    }
    const wrong = [], refused = []; let erased = 0;
    for (const [number, brush] of SJ_BRUSHES.entries()) {
      if (!canErase(brush)) { refused.push([brush.id, brush.effect]); continue; }
      const over = needsPicture(brush), painted = paint(brush, '#000000', !over), left = paint(brush, 'transparent');
      let changed = 0, lowered = 0, apart = 0, tinted = 0;
      for (let i = 0; i < left.length; i += 4) {
        const moved = over ? Math.max(...[0, 1, 2, 3].map(j => Math.abs(painted[i + j] - before[i + j]))) : painted[i + 3], gone = 255 - left[i + 3];
        if (moved) changed++; if (gone) lowered++;
        if (over ? moved > 8 && !gone || gone > 24 && !moved : Math.abs(gone - moved) > 3) apart++;
        if (left[i + 3] > 60 && [0, 1, 2].some(j => Math.abs(left[i + j] - before[i + j]) > 5)) tinted++;
      }
      if (lowered) erased++;
      if (!lowered || apart > changed * (over ? .01 : .004) || tinted) wrong.push({ id: brush.id, effect: brush.effect, changed, lowered, apart, tinted });
      if (number % 25 === 0) await new Promise(resolve => setTimeout(resolve));
    }
    return { brushes: SJ_BRUSHES.length, erased, refused: refused.length, kinds: [...new Set(refused.map(([, effect]) => effect))].sort(), wrong: wrong.slice(0, 12), count: wrong.length };
  });
  check('Every library brush erases with transparent where and as much as it paints with a color, or is known not to erase', result.count === 0 && result.erased + result.refused === result.brushes && result.erased > 800, result);
  check('Only brushes that have no use for a color cannot erase', result.kinds.every(kind => ['blur', 'smudge', 'warp', 'dodge', 'burn', 'thick', 'bristles', 'tint', 'posterize', 'sharpen', 'water', 'clone', 'pixelize', 'wetlift', 'splash'].includes(kind)), result);
}

/** Strokes on documents: undo, layers, masks, a large picture and the number of pointer events. */
async function documents(page, check) {
  const result = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), { SJ_BRUSHES, createSjStroke } = await import('/src/sj-brushes.js'), { isMedia } = await import('/src/natural-media.js'), { isSprig } = await import('/src/brush-sprigs.js');
    const first = test => SJ_BRUSHES.find(test), sample = [...['ink-pen', 'charcoal', 'spray-paint', 'leaves', 'neon', 'replace'].map(id => first(brush => brush.id === id)), first(b => isSprig(b.tip)),
      ...['watercolor', 'particles', 'thick', 'bristles', 'darken', 'lift'].map(effect => first(b => b.effect === effect && (b.load > 0 || !['thick', 'bristles'].includes(effect))))];
    const read = (canvas, width = 400, height = 260) => canvas.getContext('2d').getImageData(0, 0, width, height).data;
    const make = (width = 400, height = 260) => { const d = new PaintDocument(width, height); d.setBackground(null); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#c04060'; c.fillRect(0, 0, 400, 260); d.commit(); return d; };
    function stroke(d, brush, { parts = 1, color = 'transparent' } = {}) {
      const kept = d.beginStroke('Stroke', { still: isMedia(brush.effect) }), made = createSjStroke(d.paintCanvas.getContext('2d'), brush, { kept, batch: true, color, size: 30, seed: 'event' });
      let at = [60, 60], time = 0; made.move(...at, .5, time);
      for (const to of [[200, 180], [340, 70]]) { for (let n = 1; n <= parts; n++) { made.move(at[0] + (to[0] - at[0]) * n / parts, at[1] + (to[1] - at[1]) * n / parts, .5, time + 400 * n / parts); made.flush(); } at = to; time += 400; }
      made.end(); d.commit();
    }
    const least = data => { let low = 255; for (let i = 3; i < data.length; i += 4) low = Math.min(low, data[i]); return low; }, differ = (a, b) => { let count = 0; for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 12) count++; return count / (a.length / 4); };
    const wrong = [];
    for (const brush of sample) {
      const d = make(), start = read(d.activeLayer.canvas), steps = d.history.labels.length; stroke(d, brush);
      const done = read(d.activeLayer.canvas);
      if (least(done) > 220) wrong.push(`${brush.id}: erased nothing`);
      if (d.history.labels.length !== steps + 1) wrong.push(`${brush.id}: undo steps`);
      d.undo(); if (read(d.activeLayer.canvas).some((v, i) => v !== start[i])) wrong.push(`${brush.id}: undo`);
      d.redo(); if (read(d.activeLayer.canvas).some((v, i) => v !== done[i])) wrong.push(`${brush.id}: redo`);
      const fine = make(); stroke(fine, brush, { parts: 40 });
      const events = differ(done, read(fine.activeLayer.canvas)); if (events > .02) wrong.push(`${brush.id}: ${events} differs with more pointer events`);
    }
    const pen = SJ_BRUSHES.find(brush => brush.id === 'ink-pen'), shown = (d, x, y) => [...d.composite().getContext('2d').getImageData(x, y, 1, 1).data].join();
    // The mask hides the layer where it is painted, so erasing the mask shows the layer again.
    const masked = make(); masked.addLayerMask(); masked.maskEditing = true; masked.begin('Hide'); masked.paintCanvas.getContext('2d').fillRect(0, 0, 400, 260); masked.commit();
    const mask = { hidden: shown(masked, 130, 120) }; stroke(masked, pen); mask.back = shown(masked, 130, 120); mask.beside = shown(masked, 20, 240); mask.layer = least(read(masked.activeLayer.canvas));
    // A clipped layer over a base, erased in turn.
    const clipped = make(); clipped.addLayer(); clipped.begin('Blue'); const c = clipped.activeLayer.canvas.getContext('2d'); c.fillStyle = '#2040ff'; c.fillRect(0, 0, 400, 260); clipped.commit(); clipped.setLayer(clipped.activeLayerId, { clip: true });
    const clip = { before: shown(clipped, 130, 120) }; stroke(clipped, pen); clip.top = shown(clipped, 130, 120); clipped.undo(); clipped.selectLayer(clipped.layers[0].id); stroke(clipped, pen); clip.base = shown(clipped, 130, 120);
    // More than 33.5 million pixels, where strokes are kept in tiles in main memory. The graphics card smooths edges a little differently,
    // also in paint, so a stroke in a color on an empty layer says how much.
    const chalk = sample.find(b => b.grain > 40), big = make(6000, 6000), small = make(); for (const d of [big, small]) stroke(d, chalk);
    const large = differ(read(big.activeLayer.canvas), read(small.activeLayer.canvas)), low = least(read(big.activeLayer.canvas));
    for (const d of [big, small]) { d.addLayer(); stroke(d, chalk, { color: '#000000' }); } const paint = differ(read(big.activeLayer.canvas), read(small.activeLayer.canvas));
    for (const layer of big.layers) layer.canvas.width = layer.canvas.height = 0;
    return { paint, tried: sample.map(b => b.id), wrong, mask, clip, large, low };
  });
  check('A transparent stroke is one undo step and the same however many pointer events report it', result.tried.length > 9 && result.wrong.length === 0, result);
  check('A transparent stroke on a mask shows the layer again and leaves its pixels', result.mask.hidden === '0,0,0,0' && result.mask.back === '192,64,96,255' && result.mask.beside === '0,0,0,0' && result.mask.layer === 255, result.mask);
  check('A transparent stroke on a clipped layer shows the layer below it, and on the base hides both', result.clip.before === '32,64,255,255' && result.clip.top === '192,64,96,255' && result.clip.base === '0,0,0,0', result.clip);
  check('A transparent stroke erases a large picture the same way', result.large <= result.paint * 1.5 + .0001 && result.low < 20, result);
}

const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const swatch = page => page.locator('#sj-brush-options [data-color="transparent"]');
/** A red picture on one layer without a background, with the SJ brush `id` in use. */
async function start(page, id, settings = {}) {
  await page.evaluate(([id, settings]) => {
    document.querySelector('#toast').hidden = true;
    const { doc, state, setZoom } = paintApp; doc.newDocument(400, 200); doc.setBackground(null); setZoom(1);
    doc.begin('Ink'); const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#c04060'; c.fillRect(0, 0, 400, 200); doc.commit();
    Object.assign(state, { primary: '#2040ff', secondary: '#ffffff', primaryTransparent: false, secondaryTransparent: false, size: 30, opacity: 1, sjBrush: id, ...settings });
  }, [id, settings]);
  await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await frames(page);
}
async function drag(page, y, button = 'left') {
  const area = await page.locator('#overlay').boundingBox();
  await page.mouse.move(area.x + 60, area.y + y); await page.mouse.down({ button }); await page.mouse.move(area.x + 340, area.y + y, { steps: 8 });
  // What the drawing area shows during the stroke.
  await frames(page); const during = await page.evaluate(y => [...document.querySelector('#canvas').getContext('2d').getImageData(200, y, 1, 1).data].join(), y);
  await page.mouse.up({ button }); await frames(page); return during;
}
const look = (page, y) => page.evaluate(y => { const { doc } = paintApp, shows = id => document.querySelector(id).style.background;
  return { pixel: [...doc.activeLayer.canvas.getContext('2d').getImageData(200, y, 1, 1).data].join(), steps: doc.history.labels.length, toast: document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent,
    checker: [/conic/.test(shows('#primary')), /conic/.test(shows('#secondary'))], labels: ['#primary', '#secondary'].map(id => document.querySelector(id).getAttribute('aria-label')) }; }, y);
// Without a graphics card, paint that builds up from several dabs comes out a rounding step lower.
// Dabs on top of each other round the color, a little more without a graphics card.
const near = (pixel, color) => pixel.split(',').every((value, at) => Math.abs(value - color.split(',')[at]) < 4);
const RED = '192,64,96,255', GONE = '0,0,0,0', BLUE = '32,64,255,255';

async function choosing(page, check) {
  await start(page, 'ink-pen');
  const seen = await swatch(page).evaluate(button => ({ badge: button.querySelectorAll('.sj-badge').length, title: button.title, inBar: Boolean(button.closest('#sj-bar')), inPaint: Boolean(button.closest('.toolbar')), shown: button.getBoundingClientRect().width > 0 }));
  const before = await look(page, 100);
  await swatch(page).click(); const first = await look(page, 100), pressed = await swatch(page).getAttribute('aria-pressed');
  await swatch(page).click({ button: 'right' }); const both = await look(page, 100);
  check('The transparent swatch is marked as an SJ Paint tool and kept out of the Paint ribbon', seen.badge === 1 && /SJ Paint tool/.test(seen.title) && seen.inBar && !seen.inPaint && seen.shown, seen);
  check('Transparent can be Color 1, and Color 2 with the right button', before.checker.join() === 'false,false' && first.checker.join() === 'true,false' && pressed === 'true' && both.checker.join() === 'true,true' &&
    first.labels.join() === 'Color 1: transparent,Color 2' && both.labels.join() === 'Color 1: transparent,Color 2: transparent' && before.labels.join() === 'Color 1,Color 2', { before, first, pressed, both });
  await start(page, 'ink-pen'); await swatch(page).click({ modifiers: ['Shift'] }); const shift = await look(page, 100);
  await start(page, 'ink-pen'); await page.locator('[data-menu="sj"]').click(); await page.locator('#menu [data-command="transparent-color"]').click(); const menu = await look(page, 100);
  check('Shift+click and the SJ menu choose it too', shift.checker.join() === 'false,true' && menu.checker.join() === 'true,false', { shift, menu });
}

async function erasing(page, check) {
  await start(page, 'ink-pen'); await swatch(page).click();
  const from = await look(page, 60), during = await drag(page, 60), left = await look(page, 60), during2 = await drag(page, 100, 'right'), right = await look(page, 100);
  check('The left button erases with transparent as Color 1, in one undo step, and Color 2 still paints', from.pixel === RED && left.pixel === GONE && during === GONE && left.steps === from.steps + 1 && right.pixel === '255,255,255,255' && during2 === '255,255,255,255', { from, during, left, during2, right });
  await start(page, 'ink-pen', { opacity: .5 }); await swatch(page).click({ button: 'right' }); await drag(page, 60, 'right'); const half = await look(page, 60); await drag(page, 100); const painted = await look(page, 100);
  check('The right button erases with transparent as Color 2, as far as the opacity says', Math.abs(Number(half.pixel.split(',')[3]) - 128) < 3 && painted.pixel !== RED && painted.pixel.endsWith(',255'), { half, painted });
  // A selection is put down by the stroke, as it is with a color.
  await start(page, 'ink-pen'); await swatch(page).click(); await page.evaluate(() => { const { doc } = paintApp; doc.selectRect(150, 80, 100, 60); doc.translateSelection(0, 20); }); await drag(page, 120);
  const selection = await page.evaluate(() => { const { doc } = paintApp, at = (x, y) => [...doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(); return { open: Boolean(doc.selection), erased: at(200, 120), moved: at(200, 150), source: at(200, 85), beside: at(300, 150) }; });
  check('The stroke puts an open selection down and then erases it like the rest of the layer', !selection.open && selection.erased === GONE && selection.moved === RED && selection.source === GONE && selection.beside === RED, selection);
}

async function refusing(page, check) {
  await start(page, 'blur'); const before = await look(page, 60); await swatch(page).click(); const chosen = await look(page, 60);
  await page.evaluate(() => { document.querySelector('#toast').hidden = true; }); await drag(page, 60); const after = await look(page, 60);
  check('A brush that cannot erase says so when transparent is chosen and before the stroke, and changes nothing', /Blur cannot erase/.test(chosen.toast) && /Blur cannot erase/.test(after.toast) && after.steps === before.steps && after.pixel === RED, { chosen, after });
  await start(page, 'blur', { size: 60 }); await page.evaluate(() => { const { doc } = paintApp; doc.begin('Edge'); doc.activeLayer.canvas.getContext('2d').clearRect(0, 60, 400, 140); doc.commit(); });
  const edge = await look(page, 60); await drag(page, 60); const blurred = await look(page, 60);
  check('With a color the same brush works as before', !blurred.toast && blurred.steps === edge.steps + 1 && blurred.pixel !== edge.pixel, { edge, blurred });
  await start(page, 'charcoal'); await swatch(page).click();
  const locked = await page.evaluate(() => { const { doc } = paintApp; doc.setLayer(doc.activeLayerId, { lockAlpha: true }); window.__before = doc.activeLayer.canvas.getContext('2d').getImageData(0, 0, 400, 200).data; return doc.history.labels.length; });
  await drag(page, 60);
  const kept = await page.evaluate(() => { const now = paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(0, 0, 400, 200).data; return now.every((value, at) => value === window.__before[at]); }), lock = await look(page, 60);
  check('Lock alpha keeps every pixel of the layer, and the message says why', kept && lock.steps === locked && /Lock alpha/.test(lock.toast), { kept, lock, locked });
  await page.evaluate(() => { const { doc } = paintApp; doc.addLayerMask(); doc.maskEditing = true; doc.begin('Hide'); doc.paintCanvas.getContext('2d').fillRect(0, 0, 400, 200); doc.commit(); Object.assign(paintApp.state, { sjBrush: 'ink-pen' }); }); await drag(page, 60);
  const mask = await page.evaluate(() => [...paintApp.doc.composite().getContext('2d').getImageData(200, 60, 1, 1).data].join());
  check('The mask of a locked layer can still be erased', mask === RED, mask);
}

async function otherTools(page, check) {
  await start(page, 'ink-pen'); await swatch(page).click(); await swatch(page).click({ button: 'right' });
  await page.locator('.toolbar [data-tool="pencil"]').click(); await frames(page); const shown = await look(page, 60);
  await drag(page, 60); const pencil = await look(page, 60); await drag(page, 100, 'right'); const right = await look(page, 100);
  await page.locator('.toolbar [data-tool="fill"]').click(); await drag(page, 160); const fill = await look(page, 160);
  await start(page, 'ink-pen'); await swatch(page).click(); await page.locator('.toolbar [data-tool="rectangle"]').click(); await page.evaluate(() => Object.assign(paintApp.state, { fillStyle: 'none', outline: 'solid', size: 80 })); 
  const area = await page.locator('#overlay').boundingBox(); await page.mouse.move(area.x + 100, area.y + 30); await page.mouse.down(); await page.mouse.move(area.x + 300, area.y + 90, { steps: 4 }); await page.mouse.up();
  await page.locator('.toolbar [data-tool="pencil"]').click(); await frames(page); const shape = await look(page, 60);
  check("Paint's tools show and paint with the last color while transparent is chosen", shown.checker.join() === 'false,false' && shown.labels.join() === 'Color 1,Color 2' && pencil.pixel === BLUE && right.pixel === '255,255,255,255' && fill.pixel === BLUE && shape.pixel === BLUE, { shown, pencil, right, fill, shape });
  await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await frames(page); const back = await look(page, 60);
  check('Going back to the SJ brush brings transparent back', back.checker[0], back);
  await start(page, 'ink-pen'); await page.locator('.toolbar [data-tool="pencil"]').click(); await page.locator('[data-menu="sj"]').click(); await page.locator('#menu [data-command="transparent-color"]').click(); const told = await look(page, 60);
  check('Choosing transparent with another tool in use says that only SJ brushes use it', !told.checker[0] && /SJ brushes/.test(told.toast) && /#2040ff/.test(told.toast), told);
}

async function changing(page, check) {
  const results = {}, paints = async (name, choose) => { await start(page, 'ink-pen'); await swatch(page).click(); await choose(); await frames(page); const { checker } = await look(page, 60); await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await drag(page, 60); results[name] = { checker: checker[0], pixel: (await look(page, 60)).pixel }; };
  await paints('swatch', () => page.locator('.palette [data-color="#22b14c"]').click());
  await paints('Color 1 again', () => page.evaluate(() => { const { state } = paintApp; state.primary = '#000000'; document.querySelector('.palette [data-color="#000000"]').click(); }));
  await paints('dialog', async () => { await page.locator('#primary').click(); await page.locator('#dialog button[type="submit"]').click(); });
  await paints('picker', async () => { await page.locator('.toolbar [data-tool="picker"]').click(); const area = await page.locator('#overlay').boundingBox(); await page.mouse.click(area.x + 20, area.y + 20); });
  check('Choosing any color returns the brush to painting', Object.values(results).every(item => !item.checker && item.pixel !== GONE) && near(results.swatch.pixel, '34,177,76,255') && near(results['Color 1 again'].pixel, '0,0,0,255') && near(results.dialog.pixel, BLUE) && near(results.picker.pixel, RED), results);
  await page.evaluate(() => paintApp.actions['swap-color']()); const swapped = await look(page, 60); await page.evaluate(() => paintApp.actions['swap-color']()); const again = await look(page, 60);
  check('Swap with the previous color brings transparent back and takes it away', swapped.checker[0] && !again.checker[0], { swapped, again });
  await start(page, 'ink-pen', { secondary: '#22b14c' }); await swatch(page).click({ button: 'right' }); await drag(page, 60); const single = await look(page, 60);
  check('A transparent Color 2 does not stop Color 1 from painting', near(single.pixel, BLUE), single);
}
