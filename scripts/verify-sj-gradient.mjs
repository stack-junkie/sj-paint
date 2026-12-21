// Gradient: the fill itself and the tool on the SJ bar. Comparisons allow for the dithering Chromium applies to gradients.
export async function verifySjGradient(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const unit = await page.evaluate(async () => {
      const { createGradientStroke, GRADIENT_TYPES } = await import('/src/sj-gradient.js');
      const run = (options, path = [[20, 20], [50, 20], [80, 20]], prepare) => { const canvas = document.createElement('canvas'); canvas.width = 100; canvas.height = 40; const c = canvas.getContext('2d', { willReadFrequently: true });
        prepare?.(c); const stroke = createGradientStroke(c, { from: '#ff0000', to: '#0000ff', ...options }); for (const point of path) stroke.move(...point); stroke.end();
        return (x, y) => [...c.getImageData(x, y, 1, 1).data]; };
      const linear = run({}), radial = run({ type: 'radial' }, [[50, 20], [80, 20]]), mirror = run({ type: 'mirror' }, [[50, 20], [80, 20]]), fade = run({ fade: true }), half = run({ opacity: .5 }, undefined, c => { c.fillStyle = '#00ff00'; c.fillRect(0, 0, 100, 40); });
      const click = run({}, [[20, 20]], c => { c.fillStyle = '#00ff00'; c.fillRect(0, 0, 100, 40); }), back = run({}, [[20, 20], [80, 20], [20, 20]], c => { c.fillStyle = '#00ff00'; c.fillRect(0, 0, 100, 40); });
      return { types: GRADIENT_TYPES.map(([id]) => id), before: linear(5, 20), mid: linear(50, 20), after: linear(95, 20), up: linear(50, 5), down: linear(50, 35),
        radialCenter: radial(50, 20), radialEdge: radial(95, 20), radialUp: radial(50, 5), radialDown: radial(50, 35), mirrorCenter: mirror(50, 20), mirrorLeft: mirror(15, 20), mirrorRight: mirror(85, 20),
        fadeStart: fade(5, 20), fadeEnd: fade(95, 20), half: half(5, 20), click: click(50, 20), back: back(50, 20) };
    });
    const near = (a, b, slack = 6) => a.every((v, i) => Math.abs(v - b[i]) <= slack);
    check('a linear gradient runs from the first color to the second along the drag', unit.types.join() === 'linear,radial,mirror' && near(unit.before, [255, 0, 0, 255]) && near(unit.after, [0, 0, 255, 255]) && near(unit.mid, [128, 0, 128, 255], 12) && near(unit.up, unit.down, 12), unit);
    check('radial and reflected gradients spread from the start point', near(unit.radialCenter, [255, 0, 0, 255], 12) && near(unit.radialEdge, [0, 0, 255, 255]) && near(unit.radialUp, unit.radialDown, 12) &&
      near(unit.mirrorCenter, [255, 0, 0, 255], 12) && near(unit.mirrorLeft, unit.mirrorRight, 12) && unit.mirrorLeft[2] > 200, unit);
    check('fade ends transparent, and opacity blends with what is underneath', unit.fadeStart[3] === 255 && unit.fadeEnd[3] === 0 && near(unit.half, [128, 128, 0, 255], 3), unit);
    check('a click without a drag, or dragging back to the start, leaves the picture as it was', unit.click.join() === '0,255,0,255' && unit.back.join() === '0,255,0,255', unit);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(200, 100); paintApp.setZoom(1); Object.assign(paintApp.state, { primary: '#ff0000', secondary: '#0000ff', opacity: 1 }); });
    await frame();
    const history = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('#sj-bar [data-tool="gradient"]').click(); await frame();
    const chosen = await page.evaluate(() => ({ tool: paintApp.state.tool, options: !document.querySelector('#gradient-options').hidden, brush: document.querySelector('#sj-brush-options').hidden,
      icon: document.querySelector('#sj-bar [data-tool="gradient"] svg').getBoundingClientRect().width, label: document.querySelector('#tool-label').textContent }));
    check('Gradient is a tool on the SJ bar with its own options', chosen.tool === 'gradient' && chosen.options && chosen.brush && chosen.icon === 20 && chosen.label === 'Gradient', chosen);
    const box = await page.locator('#overlay').boundingBox(), pixel = (x, y) => page.evaluate(([px, py]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(px, py, 1, 1).data], [x, y]);
    await page.mouse.move(box.x + 20, box.y + 50); await page.mouse.down(); await page.mouse.move(box.x + 100, box.y + 50, { steps: 4 });
    const during = await pixel(190, 50);
    await page.mouse.move(box.x + 180, box.y + 50, { steps: 4 }); await page.mouse.up(); await frame();
    const done = { left: await pixel(5, 50), right: await pixel(195, 50), undo: await page.evaluate(() => paintApp.doc._undo.length) };
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    check('dragging previews the gradient and releasing commits it as one undo step', near(during, [0, 0, 255, 255]) && near(done.left, [255, 0, 0, 255]) && near(done.right, [0, 0, 255, 255]) && done.undo === history + 1 &&
      !near(await pixel(5, 50), [255, 0, 0, 255]), { during, done });
    await page.locator('#gradient-type').selectOption('radial'); await page.locator('#gradient-fade').check(); await frame();
    await page.mouse.move(box.x + 100, box.y + 50); await page.mouse.down({ button: 'right' }); await page.mouse.move(box.x + 140, box.y + 50, { steps: 4 }); await page.mouse.up({ button: 'right' }); await frame();
    const options = { center: await pixel(100, 50), far: await pixel(195, 50), state: await page.evaluate(() => [paintApp.state.gradientType, paintApp.state.gradientFade]) };
    await page.evaluate(() => paintApp.doc.undo());
    check('the type and fade options apply, and the right button starts from the second color', options.state.join() === 'radial,true' && near(options.center, [0, 0, 255, 255], 14) && !near(options.far, [0, 0, 255, 255], 14), options);

    // A large picture gets its gradient in parts, under a progress dialog.
    const parts = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js'), { createGradientDraft } = await import('/src/sj-gradient.js'), { finish } = await import('/src/pixel-region.js');
      const width = 700, height = 3200, results = {};
      for (const lockAlpha of [false, true]) for (const type of ['linear', 'radial', 'mirror']) {
        const [whole, steps] = [0, 1].map(() => {
          const d = new PaintDocument(width, height); d.begin(); const c = d.activeLayer.canvas.getContext('2d'); c.clearRect(0, 0, width, height);
          ['#ff0000', '#00ff0080', 'rgba(0,0,255,.03)'].forEach((color, i) => { c.fillStyle = color; c.fillRect(90 + i * 150, 300 + i * 700, 250, 1100); });
          d.commit(); d.setLayer(d.activeLayerId, { lockAlpha }); return d;
        });
        const bytes = d => new Uint32Array(d.activeLayer.canvas.getContext('2d').getImageData(0, 0, width, height).data.buffer), same = (a, b) => a.every((value, i) => value === b[i]), start = bytes(whole);
        const drag = createGradientDraft(whole, { from: '#ffee00', to: '#2040c0', type, opacity: .7 }); drag.move(100.5, 200); drag.move(500, 2900);
        whole.begin('Gradient', { paint: true }); drag.draft.paint(whole.paintCanvas.getContext('2d')); whole.commit();
        finish(steps.coverSteps('Gradient', drag.draft.paint));
        const after = bytes(steps), kept = d => JSON.stringify([d._retainedSnapshotBytes().history, d.history.labels, d.dirty]);
        const result = { pixels: same(bytes(whole), after), changed: !same(start, after), history: kept(whole) === kept(steps) };
        steps.undo(); result.undo = same(bytes(steps), start); steps.redo(); result.redo = same(bytes(steps), after);
        results[`${type}${lockAlpha ? ', locked' : ''}`] = result;
      }
      return results;
    });
    check('a gradient that is drawn in parts has the pixels, the undo step and the history size of one drawn whole', Object.values(parts).every(result => Object.values(result).every(Boolean)), parts);

    await page.evaluate(() => {
      const d = paintApp.doc; d.newDocument(5900, 5900); paintApp.setZoom(.1); Object.assign(paintApp.state, { primary: '#ff0000', secondary: '#0000ff', opacity: 1, gradientType: 'linear', gradientFade: false, tool: 'gradient' });
      window.largeGradient = () => JSON.stringify([[...d.activeLayer.canvas.getContext('2d').getImageData(5899, 100, 1, 1).data], d.history, d.revision, Boolean(d._transaction)]);
      window.dragLarge = () => {
        const overlay = document.querySelector('#overlay'), box = overlay.getBoundingClientRect(); overlay.setPointerCapture = () => {};
        const send = (type, x) => overlay.dispatchEvent(new PointerEvent(type, { clientX: box.x + x, clientY: box.y + 60, pointerId: 1, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true }));
        send('pointerdown', 20); send('pointermove', 60); send('pointermove', 200); send('pointerup', 200);
        return { open: document.querySelector('.search-progress[open]') !== null };
      };
    });
    await frame();
    const ended = () => page.waitForFunction(() => !document.querySelector('.search-progress'), null, { timeout: 60000 }), state = () => page.evaluate(() => largeGradient());
    const before = await state(), canceled = await page.evaluate(() => dragLarge());
    await page.keyboard.press('Escape'); await ended();
    const left = await state(), pressed = await page.evaluate(() => dragLarge());
    await ended();
    const large = { canceled: canceled.open && left === before, pressed: pressed.open, after: await pixel(5899, 100), labels: await page.evaluate(() => paintApp.doc.history.labels) };
    await page.evaluate(() => paintApp.doc.undo());
    large.undone = JSON.parse(await state())[0].join() === JSON.parse(before)[0].join();
    check('the gradient of a large picture can be canceled while it is drawn, and is one undo step when it is done', large.canceled && large.pressed && large.after.join() === '0,0,255,255' && large.labels.at(-1) === 'Gradient' && large.undone, large);
    // The right half of the layer is empty and has to stay empty on the screen too, also while the gradient is worked out.
    const locked = await page.evaluate(async () => {
      const d = paintApp.doc, shown = document.querySelector('#canvas'), seen = [], turn = () => new Promise(resolve => requestAnimationFrame(resolve));
      d.addLayer('Half'); d.begin('Fill'); const c = d.paintCanvas.getContext('2d'); c.fillStyle = '#00ff00'; c.fillRect(0, 0, 2950, 5900); d.commit(); d.setLayer(d.activeLayerId, { lockAlpha: true });
      await turn(); await turn();
      const { open } = dragLarge(), look = () => { const { width, height } = shown, at = x => [...shown.getContext('2d').getImageData(Math.floor(width * x), Math.floor(height / 2), 1, 1).data]; return [at(.05), at(.9)].join(' '); };
      while (document.querySelector('.search-progress')) { await turn(); if (document.querySelector('.search-progress')) seen.push(look()); }
      await turn(); await turn();
      return { open, seen: [...new Set(seen)], after: look(), empty: d.activeLayer.canvas.getContext('2d').getImageData(5800, 100, 1, 1).data[3] };
    });
    check('a large gradient on a layer with Lock alpha shows only where the layer has paint, also while it is worked out', locked.open && locked.seen.length > 0 && locked.empty === 0 && /^2\d\d,0,\d+,255 255,255,255,255$/.test(locked.after) && locked.seen.every(look => look.endsWith(' 255,255,255,255')), locked);
  } finally {
    await page.evaluate(async initial => { delete document.querySelector('#overlay').setPointerCapture; delete window.largeGradient; delete window.dragLarge; await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
