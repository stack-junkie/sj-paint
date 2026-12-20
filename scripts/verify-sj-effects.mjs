// SJ adjustments: the pixel functions, the shared preview dialog and how edits apply.
export async function verifySjEffects(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    // Pixel functions.
    const unit = await page.evaluate(async () => {
      const { EFFECTS, buildPalette } = await import('/src/sj-effects.js');
      const fx = id => EFFECTS.find(effect => effect.id === id);
      const image = pixels => ({ width: pixels.length, height: 1, data: new Uint8ClampedArray(pixels.flat()) });
      const run = (id, pixels, values) => { const target = image(pixels); fx(id).apply(target, values); return [...target.data]; };
      const defaults = effect => Object.fromEntries(effect.params.map(p => [p.name, p.value]));
      const sample = [[200, 100, 50, 255], [10, 20, 30, 128], [0, 0, 0, 0], [255, 255, 255, 255]];
      const neutral = EFFECTS.filter(effect => ['brightness','hue','temperature'].includes(effect.id))
        .map(effect => [effect.id, run(effect.id, sample, defaults(effect)).join() === sample.flat().join()]);
      const gradient = Array.from({ length: 256 }, (_, v) => [v, 255 - v, (v * 7) % 256, v % 5 ? 255 : 0]);
      const reduced = id => { const target = { width: 16, height: 16, data: new Uint8ClampedArray(gradient.flat()) }; fx('reduce-colors').apply(target, { colors: 6, dither: id });
        const colors = new Set(); let alphaKept = true;
        for (let i = 0; i < target.data.length; i += 4) { if (target.data[i + 3] !== gradient[i / 4][3]) alphaKept = false; if (target.data[i + 3]) colors.add(target.data.slice(i, i + 3).join()); }
        return { colors: colors.size, alphaKept }; };
      const few = { width: 3, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]) };
      return { ids: EFFECTS.map(effect => effect.id), neutral,
        brighter: run('brightness', [[100, 100, 100, 255]], { brightness: 20, contrast: 0 }), transparent: run('brightness', [[9, 9, 9, 0]], { brightness: 50, contrast: 0 }),
        hue: run('hue', [[255, 0, 0, 255]], { hue: 120, saturation: 0, lightness: 0 }), gray: run('black-white', [[200, 100, 50, 200]], { amount: 100 }),
        threshold: run('threshold', [[200, 200, 200, 255], [50, 50, 50, 255]], { level: 128 }), posterize: run('posterize', [[100, 180, 30, 255]], { levels: 2 }),
        none: reduced('none'), diffusion: reduced('diffusion'), pattern: reduced('pattern'), exact: buildPalette(few, 8).map(color => color.join()).sort() };
    });
    check('SJ adjustments leave the picture unchanged at their neutral settings', unit.neutral.length === 3 && unit.neutral.every(([, same]) => same), unit.neutral);
    check('brightness, hue, black and white, threshold and posterize change colors as set and keep alpha', unit.brighter.join() === '151,151,151,255' && unit.transparent.join() === '9,9,9,0' &&
      unit.hue.join() === '0,255,0,255' && unit.gray.join() === '124,124,124,200' && unit.threshold.join() === '255,255,255,255,0,0,0,255' && unit.posterize.join() === '0,255,0,255', unit);
    check('reduce colors keeps to the chosen number of colors with every dither and keeps alpha', [unit.none, unit.diffusion, unit.pattern].every(r => r.colors <= 6 && r.colors >= 2 && r.alphaKept),
      { none: unit.none, diffusion: unit.diffusion, pattern: unit.pattern });
    check('reduce colors keeps exact colors when the picture has fewer than asked for', unit.exact.join('|') === '0,0,255|0,255,0|255,0,0', unit.exact);

    // Filters.
    const filters = await page.evaluate(async () => {
      const { EFFECTS } = await import('/src/sj-effects.js');
      const fx = id => EFFECTS.find(effect => effect.id === id);
      const grid = (width, height, paint) => { const data = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4); return { width, height, data }; };
      const at = (image, x, y) => [...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];
      const run = (id, image, values, scale) => { fx(id).apply(image, values, scale); return image; };
      const dot = () => grid(9, 9, (x, y) => x === 4 && y === 4 ? [255, 255, 255, 255] : [0, 0, 0, 255]);
      const blurred = run('blur', dot(), { radius: 4 });
      const half = run('blur', grid(24, 4, x => x < 12 ? [255, 0, 0, 255] : [0, 0, 0, 0]), { radius: 4 });
      const blocks = run('pixelate', grid(4, 4, (x, y) => [x * 60, y * 60, 0, 255]), { size: 2 });
      const scaled = run('pixelate', grid(8, 8, (x, y) => [x * 30, y * 30, 0, 255]), { size: 8 }, .5);
      const noisy = () => [...run('noise', grid(6, 6, () => [120, 120, 120, 200]), { amount: 30, color: true }).data];
      const island = () => grid(11, 11, (x, y) => x === 5 && y === 5 ? [255, 0, 0, 255] : [0, 0, 0, 0]);
      const outlined = run('outline', island(), { width: 2, color: '#0000ff' });
      const shaded = run('shadow', grid(9, 9, (x, y) => x === 2 && y === 2 ? [255, 0, 0, 255] : [0, 0, 0, 0]), { x: 3, y: 3, blur: 0, opacity: 100, color: '#000000' });
      const vignette = run('vignette', grid(21, 21, () => [200, 200, 200, 255]), { amount: 100, size: 20 });
      const flat = () => grid(6, 6, () => [90, 140, 200, 255]);
      const a = noisy(), b = noisy();
      return { groups: EFFECTS.map(effect => effect.id),
        blurCenter: at(blurred, 4, 4), blurNear: at(blurred, 3, 4), halfEdge: at(half, 13, 2), halfFar: at(half, 0, 2),
        blocks: [at(blocks, 0, 0), at(blocks, 1, 1), at(blocks, 2, 2), at(blocks, 3, 3)], scaled: [at(scaled, 0, 0), at(scaled, 3, 3), at(scaled, 4, 4)],
        noiseSame: a.join() === b.join(), noiseChanged: a.some((v, i) => i % 4 < 3 && v !== 120), noiseAlpha: a.every((v, i) => i % 4 < 3 || v === 200),
        coloring: (() => { const art = () => grid(40, 40, (x, y) => x >= 10 && x < 30 && y >= 10 && y < 30 ? [200, 30, 30, 255] : y < 3 ? [0, 0, 0, 0] : [255, 255, 255, 255]);
          const page = run('coloring-book', art(), { detail: 50, smoothing: 0, thickness: 2, clear: false }), lines = run('coloring-book', art(), { detail: 50, smoothing: 0, thickness: 2, clear: true });
          return { line: at(page, 10, 20), inside: at(page, 20, 20), paper: at(page, 4, 20), wasClear: at(page, 20, 0), clearLine: at(lines, 10, 20), clearInside: at(lines, 20, 20) }; })(),
        outline: { center: at(outlined, 5, 5), ring: at(outlined, 7, 5), far: at(outlined, 0, 0) }, shadow: { source: at(shaded, 2, 2), cast: at(shaded, 5, 5), empty: at(shaded, 8, 0) },
        vignette: { center: at(vignette, 10, 10), corner: at(vignette, 0, 0) }, edges: at(run('edges', flat(), { strength: 2, invert: true }), 3, 3),
        emboss: at(run('emboss', flat(), { strength: 3 }), 3, 3), sharpen: at(run('sharpen', flat(), { amount: 0, radius: 2 }), 3, 3), motion: at(run('motion-blur', dot(), { distance: 4, angle: 0 }), 3, 4) };
    });
    check('all original filters remain available', 'blur,motion-blur,sharpen,noise,pixelate,emboss,edges,coloring-book,outline,shadow,vignette'.split(',').every(id => filters.groups.includes(id)), filters.groups);
    check('coloring book draws black lines at edges on white paper, or lines alone on transparent paper', filters.coloring.line.join() === '0,0,0,255' && filters.coloring.inside.join() === '255,255,255,255' &&
      filters.coloring.paper.join() === '255,255,255,255' && filters.coloring.wasClear.join() === '255,255,255,255' && filters.coloring.clearLine.join() === '0,0,0,255' && filters.coloring.clearInside[3] === 0, filters.coloring);
    check('blur spreads light, keeps opaque pixels opaque and does not darken colors at transparent edges', filters.blurCenter[0] < 255 && filters.blurNear[0] > 0 && filters.blurCenter[3] === 255 &&
      filters.halfEdge[0] === 255 && filters.halfEdge[1] === 0 && filters.halfEdge[3] > 0 && filters.halfEdge[3] < 255 && filters.halfFar.join() === '255,0,0,255', filters);
    check('pixelate makes uniform blocks and follows the preview scale', filters.blocks[0].join() === filters.blocks[1].join() && filters.blocks[2].join() === filters.blocks[3].join() &&
      filters.blocks[0].join() !== filters.blocks[2].join() && filters.scaled[0].join() === filters.scaled[1].join() && filters.scaled[0].join() !== filters.scaled[2].join(), filters);
    check('noise is repeatable, changes colors and keeps alpha', filters.noiseSame && filters.noiseChanged && filters.noiseAlpha);
    check('outline surrounds a shape in the chosen color without changing it', filters.outline.center.join() === '255,0,0,255' && filters.outline.ring.join() === '0,0,255,255' && filters.outline.far[3] === 0, filters.outline);
    check('drop shadow casts an offset shadow and leaves the shape alone', filters.shadow.source.join() === '255,0,0,255' && filters.shadow.cast.join() === '0,0,0,255' && filters.shadow.empty[3] === 0, filters.shadow);
    check('vignette darkens corners and keeps the center', filters.vignette.center.join() === '200,200,200,255' && filters.vignette.corner[0] < 20, filters.vignette);
    check('find edges, emboss, sharpen and motion blur give the expected result on simple pictures', filters.edges.join() === '255,255,255,255' && filters.emboss.join() === '128,128,128,255' &&
      filters.sharpen.join() === '90,140,200,255' && filters.motion[0] > 0 && filters.motion[0] < 255, filters);

    // The dialog.
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(80, 60); paintApp.setZoom(1); d.begin('Test art'); const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = '#646464'; c.fillRect(0, 0, 40, 60); c.fillStyle = '#c86432'; c.fillRect(40, 0, 20, 60); d.commit(); });
    await frame();
    const pixel = (x, y) => page.evaluate(([px, py]) => [...paintApp.doc.composite({ onlyActive: true }).getContext('2d').getImageData(px, py, 1, 1).data], [x, y]);
    await page.locator('[data-menu="sj"]').click(); const buttons = await page.evaluate(() => [...document.querySelectorAll('#menu [data-command^="fx-"]')].map(b => [b.dataset.command, b.textContent.trim(), b.querySelector('.menu-glyph svg').getBoundingClientRect().width]));
    const offBar = await page.locator('#sj-bar-items [data-action^="fx-"]').count(); await page.keyboard.press('Escape');
    check('every adjustment and filter has a labeled icon in the SJ menu and none is on the SJ bar by default', offBar === 0 && buttons.length === unit.ids.length && buttons.every(([action, label, width], i) => action === `fx-${unit.ids[i]}` && label && width === 16), buttons);
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"fx-brightness\"]').click(); await frame();
    const opened = await page.evaluate(() => { const before = document.querySelector('#fx-before'), after = document.querySelector('#fx-after');
      return { title: document.querySelector('#dialog-title').textContent, size: [before.width, before.height], same: before.toDataURL() === after.toDataURL(), target: document.querySelector('.fx-target').textContent,
        submit: document.querySelector('#dialog button[type="submit"]').textContent }; });
    check('an adjustment opens with before and after previews that match until a control moves', opened.title === 'Brightness and contrast' && opened.size.join() === '80,60' && opened.same &&
      /active layer/.test(opened.target) && opened.submit === 'Apply', opened);
    await page.locator('#dialog input[data-for="brightness"]').fill('20'); await frame();
    const previewed = await page.evaluate(() => ({ after: [...document.querySelector('#fx-after').getContext('2d').getImageData(5, 5, 1, 1).data], before: [...document.querySelector('#fx-before').getContext('2d').getImageData(5, 5, 1, 1).data],
      slider: document.querySelector('#dialog input[name="brightness"]').value }));
    check('moving a control updates the After preview only', previewed.after.join() === '151,151,151,255' && previewed.before.join() === '100,100,100,255' && previewed.slider === '20' && (await pixel(5, 5)).join() === '100,100,100,255', previewed);
    await page.locator('#fx-reset').click(); await frame();
    check('Reset returns the controls and preview to the start', await page.evaluate(() => document.querySelector('#dialog input[name="brightness"]').value === '0' && document.querySelector('#fx-before').toDataURL() === document.querySelector('#fx-after').toDataURL()));
    await page.locator('#dialog-cancel').click(); await frame();
    check('Cancel leaves the picture and history unchanged', (await pixel(5, 5)).join() === '100,100,100,255' && await page.evaluate(() => paintApp.doc._undo.length === 1));
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"fx-brightness\"]').click(); await page.locator('#dialog input[data-for="brightness"]').fill('20'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const applied = await pixel(5, 5);
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    check('Apply changes the active layer in one undo step', applied.join() === '151,151,151,255' && (await pixel(5, 5)).join() === '100,100,100,255', applied);

    // Selection only.
    await page.evaluate(() => paintApp.doc.selectRect(0, 0, 10, 10)); await frame();
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"fx-threshold\"]').click(); await frame();
    const target = await page.evaluate(() => ({ text: document.querySelector('.fx-target').textContent, size: [document.querySelector('#fx-before').width, document.querySelector('#fx-before').height] }));
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    const inside = await pixel(5, 5), outside = await pixel(20, 20), stillSelected = await page.evaluate(() => Boolean(paintApp.doc.selection));
    check('with a selection an adjustment changes only the selection and keeps it selected', /selection/.test(target.text) && target.size.join() === '10,10' && inside.join() === '0,0,0,255' &&
      outside.join() === '100,100,100,255' && stillSelected, { target, inside, outside, stillSelected });
    await page.evaluate(() => { paintApp.doc.deselect(); paintApp.doc.undo(); }); await frame();
    check("undo after deselecting restores the pixels an adjustment changed", (await pixel(5, 5)).join() === "100,100,100,255");

    // Reduce colors through the dialog.
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"fx-reduce-colors\"]').click(); await page.locator('#dialog input[data-for="colors"]').fill('2');
    await page.locator('#dialog select[name="dither"]').selectOption('none'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const counted = await page.evaluate(() => { const d = paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(0, 0, 80, 60).data, colors = new Set(); let clear = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3]) colors.add(d.slice(i, i + 3).join()); else clear++; } return { colors: [...colors].sort(), clear }; });
    check('Reduce colors applies the chosen count and leaves empty areas empty', counted.colors.join('|') === '100,100,100|200,100,50' && counted.clear === 20 * 60, counted);
    // A filter with a color and a width, through the dialog.
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(60, 60); d.begin('Shape'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(20, 20, 20, 20); d.commit(); });
    await frame();
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"fx-outline\"]').click(); await frame();
    await page.locator('#dialog input[name="color"]').fill('#00ff00'); await page.locator('#dialog input[data-for="width"]').fill('3'); await frame();
    const preview = await page.evaluate(() => [...document.querySelector('#fx-after').getContext('2d').getImageData(18, 30, 1, 1).data]);
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    const ring = await pixel(18, 30), body = await pixel(30, 30), beyond = await pixel(10, 30);
    check('Outline previews and applies with its color and width controls', preview.join() === '0,255,0,255' && ring.join() === '0,255,0,255' && body.join() === '255,0,0,255' && beyond[3] === 0, { preview, ring, body, beyond });
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(60, 60); paintApp.actions['fx-noise'](); }); await frame();
    const empty = await page.evaluate(() => ({ note: document.querySelector('#dialog .fx-empty')?.textContent ?? '', same: document.querySelector('#fx-before').toDataURL() === document.querySelector('#fx-after').toDataURL() }));
    await page.locator('#dialog-cancel').click(); await frame();
    await page.evaluate(() => { const d = paintApp.doc; d.begin('Paint'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, 60, 60); d.commit(); paintApp.actions['fx-emboss'](); }); await frame();
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    await page.evaluate(() => { paintApp.actions['fx-noise'](); }); await frame();
    const second = await page.evaluate(() => { const d = paintApp.doc, before = document.querySelector('#fx-before'), after = document.querySelector('#fx-after');
      return { note: document.querySelectorAll('#dialog .fx-empty').length, layer: [...d.activeLayer.canvas.getContext('2d').getImageData(30, 30, 1, 1).data].join(), before: [...before.getContext('2d').getImageData(30, 30, 1, 1).data].join(), changed: before.toDataURL() !== after.toDataURL() }; });
    await page.locator('#dialog-cancel').click(); await frame();
    check('an effect opened on a layer with no paint says there is nothing to change', /no paint yet/.test(empty.note) && empty.same, empty);
    check('an effect opened after another was applied previews the layer as it is now', second.note === 0 && second.before === second.layer && second.changed, second);

    // Line art from a scan: a new layer above the scan, one undo step, the scan untouched.
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(120, 80); paintApp.setZoom(1); d.begin('Scan');
      const c = d.activeLayer.canvas.getContext('2d'), g = c.createLinearGradient(0, 0, 120, 0); g.addColorStop(0, '#f4eee0'); g.addColorStop(1, '#7a7770');
      c.fillStyle = g; c.fillRect(0, 0, 120, 80); c.fillStyle = '#282828'; c.fillRect(10, 38, 100, 3); d.commit(); });
    await frame();
    const art = await page.evaluate(async () => {
      const d = paintApp.doc, scan = d.activeLayer, scanPixels = scan.canvas.getContext('2d').getImageData(0, 0, 120, 80).data.join(), steps = d._undo.length, layers = d.layers.length;
      const pending = paintApp.actions['fx-line-art']();
      const form = document.querySelector('#dialog[open] form');
      const names = [...form.elements].map(e => e.name).filter(Boolean);
      const labels = [...form.querySelectorAll('.fx-controls label')].map(l => l.textContent.trim());
      const afterData = () => document.querySelector('#fx-after').getContext('2d').getImageData(0, 0, 120, 80).data;
      const paperPreview = afterData()[(10 * 120 + 100) * 4 + 3], linePreview = afterData()[(39 * 120 + 100) * 4 + 3];
      const hideDefault = form.elements.namedItem('hideOriginal')?.checked;
      form.requestSubmit();
      for (let n = 0; n < 200 && form.closest('dialog[open]'); n++) await new Promise(resolve => setTimeout(resolve, 20));
      await pending;
      const added = d.layers.length === layers + 1, top = d.layers[d.layers.indexOf(scan) + 1], pixels = top?.canvas.getContext('2d').getImageData(0, 0, 120, 80).data;
      const result = { names, labels, paperPreview, linePreview, added, name: top?.name, steps: d._undo.length - steps, scanKept: scan.canvas.getContext('2d').getImageData(0, 0, 120, 80).data.join() === scanPixels,
        hideDefault, scanHidden: !scan.visible, active: d.activeLayerId === top?.id, paper: pixels?.[(10 * 120 + 100) * 4 + 3], line: pixels?.[(39 * 120 + 100) * 4 + 3], paperLeft: pixels?.[(10 * 120 + 5) * 4 + 3] };
      d.undo();
      result.undone = d.layers.length === layers && d.activeLayerId === scan.id && d.layers.find(l => l.id === scan.id).visible && scan.canvas.getContext('2d').getImageData(0, 0, 120, 80).data.join() === scanPixels;
      d.redo();
      result.redone = d.layers.length === layers + 1 && !d.layers.find(l => l.id === scan.id).visible && d.activeLayerId === top.id;
      d.undo();
      // With the box cleared the scan stays shown.
      const again = paintApp.actions['fx-line-art'](), form2 = document.querySelector('#dialog[open] form');
      form2.elements.namedItem('hideOriginal').checked = false;
      form2.requestSubmit();
      for (let n = 0; n < 200 && form2.closest('dialog[open]'); n++) await new Promise(resolve => setTimeout(resolve, 20));
      await again;
      result.offShown = d.layers.length === layers + 1 && d.layers.find(l => l.id === scan.id).visible;
      d.undo();
      result.offUndone = d.layers.length === layers && d.layers.find(l => l.id === scan.id).visible;
      return result;
    });
    check('Line art from scan has threshold, softness, paper and line color controls with a live preview', ['threshold', 'softness', 'even', 'thickest', 'lines'].every(name => art.names.includes(name)) &&
      !art.names.includes('copyLayer') && !art.names.includes('effectMix') && art.paperPreview === 0 && art.linePreview > 200, art);
    check('Line art adds a layer above the scan with transparent paper, hides the scan by default, keeps its pixels and is one undo step, also with Hide the original cleared', art.added && art.steps === 1 && art.scanKept && art.hideDefault && art.scanHidden && art.active &&
      art.paper === 0 && art.paperLeft === 0 && art.line > 200 && art.undone && art.redone && art.offShown && art.offUndone, art);
    const masked = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js'), d = new PaintDocument(20, 10); d.setBackground(null);
      d.addLayer(); d.setLayer(d.activeLayerId, { clip: true }); d.addLayerMask(d.activeLayerId);
      const below = d.activeLayer; d.begin('mask'); below.mask.getContext('2d').fillRect(0, 0, 10, 10); d.commit();
      const pixels = new ImageData(20, 10); pixels.data.fill(255);
      d.addLayerFromImage(d.captureEditTarget(), 'Lines', pixels);
      const made = d.activeLayer, at = x => made.mask?.getContext('2d').getImageData(x, 5, 1, 1).data[3];
      const found = { above: made !== below && made.mask !== below.mask, hidden: at(5), shown: at(15), clip: made.clip, layers: d.layers.length }; d.undo();
      return { ...found, undone: d.layers.length };
    });
    check('a layer made from a masked, clipped scan keeps its mask and clipping', masked.above && masked.hidden === 255 && masked.shown === 0 && masked.clip && masked.layers === 3 && masked.undone === 2, masked);
    // A picture large enough for the blurs of many passes to be shared over several workers.
    const shared = await page.evaluate(async () => {
      const { EFFECTS } = await import('/src/sj-effects.js'), { bitmapSurface } = await import('/src/surface-diff.js'), width = 2100, height = 1000, canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d', { willReadFrequently: true });
      for (let i = 0; i < 300; i++) { ctx.fillStyle = `hsl(${i * 47} 80% ${20 + i % 60}% / ${i % 3 ? 1 : .4})`; ctx.fillRect(i * 331 % width, i * 173 % height, 90, 60); }
      const result = [];
      for (const id of ['zoom-blur', 'spin-blur']) {
        const effect = EFFECTS.find(item => item.id === id), values = Object.fromEntries(effect.params.map(param => [param.name, param.value]));
        const source = bitmapSurface(await createImageBitmap(canvas)).read(0, 0, width, height), expected = new ImageData(source.data.slice(), width, height); effect.apply(expected, values);
        const worker = new Worker('/src/effect-worker.js', { type: 'module' }), bitmap = await createImageBitmap(canvas);
        const { image, error } = await new Promise((resolve, reject) => { worker.onmessage = ({ data }) => resolve(data); worker.onerror = ({ message }) => reject(new Error(message)); worker.postMessage({ id, bitmap, settings: { values, mix: 100 } }, [bitmap]); });
        worker.terminate(); result.push({ id, error, same: !error && expected.data.every((value, index) => value === image.data[index]), changed: expected.data.some((value, index) => value !== source.data[index]) });
      }
      return result;
    });
    check('zoom and spin blur of a large picture on several workers give the same bytes as on one', shared.every(item => item.same && item.changed), shared);
    await page.evaluate(() => { paintApp.doc.selectRect(0, 0, 10, 10); paintApp.actions['fx-line-art'](); });
    await frame();
    check('Line art asks for the selection to be finished first', await page.locator('#dialog[open] .fx-preview').count() === 0 && await page.evaluate(() => paintApp.doc.layers.length === 1));
    await page.evaluate(() => paintApp.doc.deselect());
  } finally {
    if (await page.locator('#dialog[open]').count()) await page.locator('#dialog-cancel').click();
    await page.evaluate(async initial => { await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
