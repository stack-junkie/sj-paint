// SJ layer extras: blend modes in the engine, the project file and the Layers panel.
export async function verifySjLayers(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const engine = await page.evaluate(async () => {
      const { BLEND_MODES } = await import('/src/engine.js'), d = paintApp.doc;
      d.newDocument(20, 20); d.begin('base'); let c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, 20, 20); d.commit();
      d.addLayer(); d.begin('top'); c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff8000'; c.fillRect(0, 0, 10, 20); d.commit();
      const top = d.activeLayerId, at = (x, options) => [...d.composite(options).getContext('2d').getImageData(x, 5, 1, 1).data].join();
      const normal = at(5), history = d._undo.length;
      d.setLayer(top, { blend: 'multiply' }); const multiply = at(5), beside = at(15), alone = at(5, { onlyActive: true }), afterSet = d._undo.length;
      d.setLayer(top, { blend: 'screen' }); const screen = at(5);
      d.setLayer(top, { blend: 'nonsense' }); const ignored = d.activeLayer.blend, afterBad = d._undo.length;
      const saved = d.serialize(); d.undo(); const undone = d.activeLayer.blend; d.redo();
      d.duplicateLayer(top); const copied = d.layers.at(-1).blend; if (d.layers.length === 3) d.undo();
      d.mergeDown(top); const merged = { layers: d.layers.length, pixel: at(5), blend: d.layers[0].blend };
      await d.load(saved); const loaded = { blend: d.layers[1].blend, pixel: at(5), base: d.layers[0].blend };
      let rejected = false; try { await d.load({ ...saved, layers: saved.layers.map((layer, i) => i ? { ...layer, blend: 'bogus' } : layer) }); } catch { rejected = true; }
      return { modes: BLEND_MODES.length, ids: BLEND_MODES.map(([id]) => id).slice(0, 3), normal, multiply, beside, alone, screen, ignored, steps: [afterSet - history, afterBad - afterSet], undone, copied, merged, loaded, rejected,
        stored: saved.layers.map(layer => layer.blend ?? null), kept: at(5) };
    });
    check('blend modes change how a layer mixes with the layers below, and only there', engine.modes === 17 && engine.ids.join() === 'normal,multiply,screen' && engine.normal === '255,128,0,255' && engine.multiply === '128,64,0,255' &&
      engine.screen === '255,192,128,255' && engine.beside === '128,128,128,255' && engine.alone === '255,128,0,255', engine);
    check('setting a blend mode is one undo step, and an unknown mode is ignored', engine.steps.join() === '1,1' && engine.ignored === 'screen' && engine.undone === 'multiply', engine);
    check('duplicating keeps the blend mode and merging down bakes it into the pixels', engine.copied === 'screen' && engine.merged.layers === 1 && engine.merged.pixel === '255,192,128,255' && engine.merged.blend === 'normal', engine);
    check('projects store blend modes only where set, load them back and reject unknown ones', engine.stored.join() === ',screen' && engine.loaded.blend === 'screen' && engine.loaded.base === 'normal' && engine.loaded.pixel === '255,192,128,255' &&
      engine.rejected && engine.kept === '255,192,128,255', engine);

    await page.evaluate(() => paintApp.doc.selectLayer(paintApp.doc.layers[1].id));
    if (await page.locator('#layers-panel').isHidden()) await page.locator('[data-action="layers"]').first().click();
    await frame();
    const panel = await page.evaluate(() => ({ shown: !document.querySelector('#layers-panel').hidden, value: document.querySelector('#layer-blend').value, options: document.querySelectorAll('#layer-blend option').length,
      badge: document.querySelector('.layer-sj .sj-badge')?.textContent }));
    await page.locator('#layer-blend').selectOption('difference'); await frame();
    const changed = await page.evaluate(() => ({ blend: paintApp.doc.activeLayer.blend, pixel: [...paintApp.doc.composite().getContext('2d').getImageData(5, 5, 1, 1).data].join() }));
    await page.evaluate(() => paintApp.doc.selectLayer(paintApp.doc.layers[0].id)); await frame();
    const other = await page.evaluate(() => document.querySelector('#layer-blend').value);
    check('the Layers panel has a labeled SJ blend control that follows the active layer and changes it', panel.shown && panel.value === 'screen' && panel.options === 17 && panel.badge === 'SJ' && changed.blend === 'difference' &&
      changed.pixel === '127,0,128,255' && other === 'normal', { panel, changed, other });
  } finally {
    // Close the panel through its own toggle before restoring state, so the two stay in step.
    if (!initial.state.layers && await page.locator('#layers-panel').isVisible()) await page.locator('[data-action="layers"]').first().click();
    await page.evaluate(async initial => { await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
