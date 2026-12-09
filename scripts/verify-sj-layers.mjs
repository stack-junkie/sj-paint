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

    const extras = await page.evaluate(async () => {
      // The picture has a white background, so composite pixels show white where layers are empty.
      const d = paintApp.doc, px = (canvas, x, y = 5) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), shown = x => px(d.composite(), x);
      d.newDocument(20, 20); d.begin('shape'); let c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(0, 0, 10, 20); c.fillStyle = 'rgba(255,0,0,0.5)'; c.fillRect(10, 0, 4, 20); d.commit();
      const base = d.activeLayerId; d.setLayer(base, { lockAlpha: true });
      const paintAll = (label, draw) => { d.begin(label, { paint: true }); draw(d.activeLayer.canvas.getContext('2d')); const live = [shown(5), shown(12), shown(17)]; d.commit(); return live; };
      const live = paintAll('paint', c => { c.fillStyle = '#0000ff'; c.fillRect(0, 0, 20, 20); }), layer = () => d.activeLayer.canvas;
      const locked = { live, solid: px(layer(), 5), soft: px(layer(), 12), empty: px(layer(), 17) };
      paintAll('erase', c => c.clearRect(0, 0, 20, 20)); const erased = { solid: px(layer(), 5), soft: px(layer(), 12) };
      d.fill(5, 5, '#00ff00ff', 0); const filled = px(layer(), 5);
      d.editPixels('fx', image => image.data.fill(255)); const effect = { solid: px(layer(), 5), empty: px(layer(), 17) };
      d.begin('move'); d.activeLayer.canvas.getContext('2d').clearRect(0, 0, 20, 20); d.commit(); const unpainted = px(layer(), 5); d.undo();
      d.setLayer(base, { lockAlpha: false });
      d.addLayer(); const top = d.activeLayerId; d.begin('top'); c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#000000'; c.fillRect(0, 0, 20, 20); d.commit();
      const unclipped = shown(17); d.setLayer(top, { clip: true });
      const clipped = { inside: shown(5), soft: shown(12), outside: shown(17), alone: px(d.composite({ onlyActive: true }), 17) };
      d.setLayer(base, { visible: false }); const hiddenBase = shown(5); d.setLayer(base, { visible: true });
      const saved = d.serialize(); d.mergeDown(top); const merged = { layers: d.layers.length, inside: shown(5), outside: shown(17) };
      await d.load(saved); const loaded = { flags: d.layers.map(l => [l.lockAlpha, l.clip].join()), outside: shown(17) };
      let rejected = false; try { await d.load({ ...saved, layers: saved.layers.map(l => ({ ...l, clip: 'yes' })) }); } catch { rejected = true; }
      return { locked, erased, filled, effect, unpainted, unclipped, clipped, hiddenBase, merged, loaded, rejected, stored: saved.layers.map(l => [l.lockAlpha ?? null, l.clip ?? null].join()) };
    });
    check('alpha lock lets painting, fill and effects recolor a layer without changing its shape, also while drawing', extras.locked.live.join('|') === '0,0,255,255|127,127,255,255|255,255,255,255' && extras.locked.solid === '0,0,255,255' &&
      /^0,0,255,12[78]$/.test(extras.locked.soft) && extras.locked.empty === '0,0,0,0' && extras.filled === '0,255,0,255' && extras.effect.solid === '255,255,255,255' && extras.effect.empty === '0,0,0,0', extras);
    check('alpha lock stops erasing, and does not restrict edits that are not painting', extras.erased.solid === '0,0,255,255' && /^0,0,255,12[78]$/.test(extras.erased.soft) && extras.unpainted === '0,0,0,0', extras);
    check('a clipped layer shows only where the layer below has paint, and hides with it', extras.unclipped === '0,0,0,255' && extras.clipped.inside === '0,0,0,255' && /^12[78],12[78],12[78],255$/.test(extras.clipped.soft) &&
      extras.clipped.outside === '255,255,255,255' && extras.clipped.alone === '0,0,0,255' && extras.hiddenBase === '255,255,255,255', extras);
    check('merging a clipped layer keeps the clipped result, and projects store both settings', extras.merged.layers === 1 && extras.merged.inside === '0,0,0,255' && extras.merged.outside === '255,255,255,255' &&
      extras.stored.join('|') === ',|,true' && extras.loaded.flags.join('|') === 'false,false|false,true' && extras.loaded.outside === '255,255,255,255' && extras.rejected, extras);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(20, 20); d.begin('base'); let c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, 20, 20); d.commit();
      d.addLayer(); d.begin('top'); c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff8000'; c.fillRect(0, 0, 10, 20); d.commit(); d.setLayer(d.activeLayerId, { blend: 'screen' }); });
    if (await page.locator('#layers-panel').isHidden()) await page.locator('[data-action="layers"]').first().click();
    await frame();
    const panel = await page.evaluate(() => ({ shown: !document.querySelector('#layers-panel').hidden, value: document.querySelector('#layer-blend').value, options: document.querySelectorAll('#layer-blend option').length,
      badge: document.querySelector('.layer-sj .sj-badge')?.textContent }));
    await page.locator('#layer-blend').selectOption('difference'); await frame();
    const changed = await page.evaluate(() => ({ blend: paintApp.doc.activeLayer.blend, pixel: [...paintApp.doc.composite().getContext('2d').getImageData(5, 5, 1, 1).data].join() }));
    await page.locator('#layer-lock').check(); await page.locator('#layer-clip').check(); await frame();
    const flags = await page.evaluate(() => [paintApp.doc.activeLayer.lockAlpha, paintApp.doc.activeLayer.clip, document.querySelector('#layers-panel').scrollWidth <= document.querySelector('#layers-panel').clientWidth]);
    check('the Layers panel has Lock alpha and Clip checkboxes that set the active layer', flags.join() === 'true,true,true', flags);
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
