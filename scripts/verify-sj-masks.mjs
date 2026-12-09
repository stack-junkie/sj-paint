// Layer masks: hiding parts of a layer without erasing them, in the engine and in the Layers panel.
export async function verifySjMasks(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const engine = await page.evaluate(async () => {
      const d = paintApp.doc, px = (canvas, x, y) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), shown = (x, y) => px(d.composite(), x, y);
      d.newDocument(40, 30); d.setBackground(null);
      const paint = (label, canvas, color, x, y, w, h) => { d.begin(label); const c = canvas().getContext('2d'); c.fillStyle = color; c.fillRect(x, y, w, h); d.commit(); };
      paint('red', () => d.activeLayer.canvas, '#ff0000', 0, 0, 40, 30);
      const out = {};
      out.added = d.addLayerMask(); out.again = d.addLayerMask(); out.label = d.history.labels.at(-1); out.empty = shown(5, 5);
      d.maskEditing = true; paint('hide', () => d.paintCanvas, '#000000', 0, 0, 20, 30); d.maskEditing = false;
      out.hidden = shown(5, 5); out.kept = shown(30, 5); out.pixels = px(d.activeLayer.canvas, 5, 5); out.shownCanvas = px(d.layerCanvas(d.activeLayer), 5, 5);
      d.undo(); out.undone = shown(5, 5); d.redo(); out.redone = shown(5, 5);
      d.invertLayerMask(); out.inverted = [shown(5, 5), shown(30, 5)]; d.undo();
      d.flip(true); out.flipped = [shown(5, 5), shown(30, 5)]; d.undo();
      d.resize(80, 60, { scale: true, target: 'document' }); out.scaled = [d.activeLayer.mask.width, shown(10, 10), shown(60, 10)]; d.undo();
      d.rotate(90); out.rotated = [d.width, d.activeLayer.mask.width, shown(5, 5), shown(5, 30)]; d.undo();
      const saved = d.serialize(); out.savedMask = typeof saved.layers[0].mask === 'string';
      d.duplicateLayer(); out.copy = [Boolean(d.activeLayer.mask), d.activeLayer.mask !== d.layers[0].mask]; d.undo();
      d.addLayer(); paint('blue', () => d.activeLayer.canvas, '#0000ff', 0, 0, 40, 15); d.selectLayer(d.layers[0].id); d.selectLayer(d.layers[1].id);
      d.mergeDown(); out.merged = [d.layers.length, Boolean(d.layers[0].mask), shown(5, 5), shown(5, 20), shown(30, 20)]; d.undo(); d.undo(); d.undo();
      d.removeLayerMask(d.activeLayerId, { apply: true }); out.applied = [Boolean(d.activeLayer.mask), px(d.activeLayer.canvas, 5, 5), px(d.activeLayer.canvas, 30, 5), d.history.labels.at(-1)]; d.undo();
      d.removeLayerMask(); out.deleted = [Boolean(d.activeLayer.mask), shown(5, 5)]; d.undo();
      await d.load(saved); out.loaded = [Boolean(d.layers[0].mask), shown(5, 5), shown(30, 5), d.dirty];
      d.selectRect(10, 5, 10, 10); d.removeLayerMask(); d.selectRect(10, 5, 10, 10); d.addLayerMask(d.activeLayerId, { fromSelection: true });
      out.fromSelection = [shown(12, 8), shown(5, 8), shown(25, 8), Boolean(d.selection)];
      return out;
    });
    check('a mask hides what is painted on it without changing the layer, with undo and redo', engine.added && !engine.again && engine.label === 'Add layer mask' && engine.empty === '255,0,0,255' && engine.hidden === '0,0,0,0' &&
      engine.kept === '255,0,0,255' && engine.pixels === '255,0,0,255' && engine.shownCanvas === '0,0,0,0' && engine.undone === '255,0,0,255' && engine.redone === '0,0,0,0', engine);
    check('masks follow invert, flip, resize, rotate and duplicate', engine.inverted.join(' ') === '255,0,0,255 0,0,0,0' && engine.flipped.join(' ') === '255,0,0,255 0,0,0,0' && engine.scaled.join(' ') === '80 0,0,0,0 255,0,0,255' &&
      engine.rotated[0] === 30 && engine.rotated[1] === 30 && engine.rotated[2] !== engine.rotated[3] && engine.copy.join() === 'true,true', engine);
    check('merging and applying bake a mask, deleting discards it, and projects keep it', engine.merged.join(' ') === '1 false 0,0,255,255 0,0,0,0 255,0,0,255' && engine.applied.join(' ') === 'false 0,0,0,0 255,0,0,255 Apply layer mask' &&
      engine.deleted.join(' ') === 'false 255,0,0,255' && engine.savedMask && engine.loaded.join(' ') === 'true 0,0,0,0 255,0,0,255 false', engine);
    check('a mask made from a selection hides everything outside it', engine.fromSelection.join(' ') === '255,0,0,255 0,0,0,0 0,0,0,0 false', engine);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(60, 40); d.setBackground(null); paintApp.setZoom(4); d.begin('red'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(0, 0, 60, 40); d.commit();
      Object.assign(paintApp.state, { primary: '#000000', size: 8, opacity: 1 }); if (!paintApp.state.layers) paintApp.actions.layers(); });
    await page.locator('[data-tool="pencil"]').first().click(); await frame();
    const state = () => page.evaluate(() => Object.fromEntries(['mask-add', 'mask-edit', 'mask-invert', 'mask-apply', 'mask-delete'].map(id => [id, !document.querySelector(`[data-action="${id}"]`).disabled])));
    const before = await state();
    await page.locator('[data-action="mask-add"]').click(); await frame();
    const after = { ...await state(), pressed: await page.locator('[data-action="mask-edit"]').getAttribute('aria-pressed'), row: await page.locator('#layer-list .layer.masked.mask-editing').count(), badge: await page.locator('.layer-mask').evaluate(row => row.closest('.layers-panel').querySelectorAll('.sj-badge').length > 0) };
    check('the Layers panel has mask buttons that follow whether the layer has a mask', before['mask-add'] && !before['mask-edit'] && !before['mask-delete'] && !after['mask-add'] && after['mask-edit'] && after['mask-invert'] && after['mask-apply'] &&
      after['mask-delete'] && after.pressed === 'true' && after.row === 1, { before, after });
    const area = await page.locator('#overlay').boundingBox();
    await page.mouse.move(area.x + 20, area.y + 80); await page.mouse.down(); await page.mouse.move(area.x + 220, area.y + 80, { steps: 6 }); await page.mouse.up(); await frame();
    const painted = await page.evaluate(() => { const d = paintApp.doc, px = (canvas, x, y) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(); return { shown: px(d.composite(), 30, 20), away: px(d.composite(), 30, 5), layer: px(d.activeLayer.canvas, 30, 20), step: d.history.labels.at(-1) }; });
    await page.locator('[data-tool="eraser"]').first().click();
    await page.mouse.move(area.x + 100, area.y + 80); await page.mouse.down(); await page.mouse.move(area.x + 140, area.y + 80, { steps: 4 }); await page.mouse.up(); await frame();
    const revealed = await page.evaluate(() => [...paintApp.doc.composite().getContext('2d').getImageData(30, 20, 1, 1).data].join());
    check('with Edit mask on, painting hides the layer without erasing it and the eraser shows it again', painted.shown === '0,0,0,0' && painted.away === '255,0,0,255' && painted.layer === '255,0,0,255' && revealed === '255,0,0,255', { painted, revealed });
    await page.locator('[data-action="mask-edit"]').click(); await page.locator('[data-tool="pencil"]').first().click();
    await page.mouse.move(area.x + 20, area.y + 140); await page.mouse.down(); await page.mouse.move(area.x + 100, area.y + 140, { steps: 4 }); await page.mouse.up(); await frame();
    const normal = await page.evaluate(() => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(15, 35, 1, 1).data].join());
    await page.locator('[data-action="mask-apply"]').click(); await frame();
    const applied = await page.evaluate(() => { const d = paintApp.doc; return { mask: Boolean(d.activeLayer.mask), erased: d.activeLayer.canvas.getContext('2d').getImageData(10, 20, 1, 1).data[3], add: !document.querySelector('[data-action="mask-add"]').disabled }; });
    check('with Edit mask off painting goes to the layer, and Apply mask erases the hidden parts', normal === '0,0,0,255' && !applied.mask && applied.erased === 0 && applied.add, { normal, applied });
  } finally {
    await page.evaluate(async saved => { if (paintApp.state.layers && !saved.state.layers) paintApp.actions.layers(); await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
