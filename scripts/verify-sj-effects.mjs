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
      const neutral = EFFECTS.filter(effect => !['black-white', 'sepia', 'threshold', 'posterize', 'reduce-colors'].includes(effect.id))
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

    // The dialog.
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(80, 60); paintApp.setZoom(1); d.begin('Test art'); const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = '#646464'; c.fillRect(0, 0, 40, 60); c.fillStyle = '#c86432'; c.fillRect(40, 0, 20, 60); d.commit(); });
    await frame();
    const pixel = (x, y) => page.evaluate(([px, py]) => [...paintApp.doc.composite({ onlyActive: true }).getContext('2d').getImageData(px, py, 1, 1).data], [x, y]);
    const buttons = await page.evaluate(() => [...document.querySelectorAll('#sj-bar-items [data-action^="fx-"]')].map(b => [b.dataset.action, b.getAttribute('aria-label'), b.querySelector('svg').getBoundingClientRect().width]));
    check('every adjustment has a labeled icon in the SJ bar', buttons.length === unit.ids.length && buttons.every(([action, label, width], i) => action === `fx-${unit.ids[i]}` && label && width === 16), buttons);
    await page.locator('#sj-bar [data-action="fx-brightness"]').click(); await frame();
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
    await page.locator('#sj-bar [data-action="fx-brightness"]').click(); await page.locator('#dialog input[data-for="brightness"]').fill('20'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const applied = await pixel(5, 5);
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    check('Apply changes the active layer in one undo step', applied.join() === '151,151,151,255' && (await pixel(5, 5)).join() === '100,100,100,255', applied);

    // Selection only.
    await page.evaluate(() => paintApp.doc.selectRect(0, 0, 10, 10)); await frame();
    await page.locator('#sj-bar [data-action="fx-threshold"]').click(); await frame();
    const target = await page.evaluate(() => ({ text: document.querySelector('.fx-target').textContent, size: [document.querySelector('#fx-before').width, document.querySelector('#fx-before').height] }));
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    const inside = await pixel(5, 5), outside = await pixel(20, 20), stillSelected = await page.evaluate(() => Boolean(paintApp.doc.selection));
    check('with a selection an adjustment changes only the selection and keeps it selected', /selection/.test(target.text) && target.size.join() === '10,10' && inside.join() === '0,0,0,255' &&
      outside.join() === '100,100,100,255' && stillSelected, { target, inside, outside, stillSelected });
    await page.evaluate(() => { paintApp.doc.deselect(); paintApp.doc.undo(); }); await frame();
    check("undo after deselecting restores the pixels an adjustment changed", (await pixel(5, 5)).join() === "100,100,100,255");

    // Reduce colors through the dialog.
    await page.locator('#sj-bar [data-action="fx-reduce-colors"]').click(); await page.locator('#dialog input[data-for="colors"]').fill('2');
    await page.locator('#dialog select[name="dither"]').selectOption('none'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const counted = await page.evaluate(() => { const d = paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(0, 0, 80, 60).data, colors = new Set(); let clear = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3]) colors.add(d.slice(i, i + 3).join()); else clear++; } return { colors: [...colors].sort(), clear }; });
    check('Reduce colors applies the chosen count and leaves empty areas empty', counted.colors.join('|') === '100,100,100|200,100,50' && counted.clear === 20 * 60, counted);
  } finally {
    if (await page.locator('#dialog[open]').count()) await page.locator('#dialog-cancel').click();
    await page.evaluate(async initial => { await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
