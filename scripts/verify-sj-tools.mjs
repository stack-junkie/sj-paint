// The SJ bar, the quick bar, the Customize dialog and the magic wand.
export async function verifySjTools(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, stored: localStorage.getItem('sj-tools') }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const selection = () => page.evaluate(() => { const d = paintApp.doc; if (!d.selection) return null;
    const b = d.getSelectionGeometry().bounds; return { x: b.x, y: b.y, width: b.width, height: b.height, pixels: d.selection.mask.reduce((sum, v) => sum + v, 0) }; });
  const clickCanvas = async (x, y, modifiers = []) => { const box = await page.locator('#overlay').boundingBox();
    await page.locator('#overlay').click({ position: { x: x + .5, y: y + .5 }, modifiers }); await frame(); return box; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  try {
    await page.evaluate(() => { localStorage.removeItem('sj-tools'); const d = paintApp.doc; d.newDocument(100, 80); paintApp.setZoom(1);
      d.begin('Test art'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(10, 10, 30, 30); c.fillRect(60, 10, 20, 20);
      c.fillStyle = '#f00000'; c.fillRect(10, 50, 10, 10); d.commit(); });
    await frame();

    // Layout.
    const layout = await page.evaluate(() => { const bar = document.querySelector('#sj-bar').getBoundingClientRect(), ribbon = document.querySelector('.toolbar').getBoundingClientRect();
      const button = document.querySelector('#sj-bar [data-tool="wand"]'), svg = button?.querySelector('svg').getBoundingClientRect();
      return { below: bar.top >= ribbon.bottom - 1, height: bar.height, label: button?.getAttribute('aria-label'), icon: svg && [svg.width, svg.height],
        inRibbon: Boolean(document.querySelector('.toolbar [data-tool="wand"]')), quick: document.querySelector('#sj-quick').children.length }; });
    check('the SJ bar sits below the Paint ribbon, is compact and holds the magic wand', layout.below && layout.height <= 36 && layout.label === 'Magic wand' &&
      same(layout.icon, [16, 16]) && !layout.inRibbon && layout.quick === 0, layout);

    // Magic wand.
    await page.locator('#sj-bar [data-tool="wand"]').click(); await frame();
    const chosen = await page.evaluate(() => ({ tool: paintApp.state.tool, options: !document.querySelector('#wand-options').hidden,
      tolerance: !document.querySelector('#tolerance-control').hidden, opacity: document.querySelector('#opacity-control').hidden,
      pressed: document.querySelector('#sj-bar [data-tool="wand"]').getAttribute('aria-pressed') }));
    check('choosing the magic wand shows its options and the tolerance control', chosen.tool === 'wand' && chosen.options && chosen.tolerance && chosen.opacity && chosen.pressed === 'true', chosen);
    const before = await page.evaluate(() => paintApp.doc.composite().toDataURL());
    await clickCanvas(20, 20);
    const first = await selection();
    check('a wand click selects the connected area of one color', same(first, { x: 10, y: 10, width: 30, height: 30, pixels: 900 }), first);
    await clickCanvas(65, 15, ['Shift']);
    const added = await selection();
    check('Shift adds an area to the selection', same(added, { x: 10, y: 10, width: 70, height: 30, pixels: 1300 }), added);
    await clickCanvas(20, 20, ['Control']);
    const subtracted = await selection();
    check('Ctrl subtracts an area from the selection', same(subtracted, { x: 60, y: 10, width: 20, height: 20, pixels: 400 }), subtracted);
    await page.locator('[data-wand-mode="add"]').click(); await clickCanvas(20, 20);
    const modeAdd = await selection();
    await page.locator('[data-wand-mode="subtract"]').click(); await clickCanvas(65, 15); await clickCanvas(20, 20);
    const emptied = await selection();
    check('the Add and Subtract buttons work without modifier keys, and subtracting everything deselects', modeAdd?.pixels === 1300 && emptied === null, { modeAdd, emptied });
    await page.locator('[data-wand-mode="replace"]').click();
    await page.locator('#wand-contiguous').uncheck(); await clickCanvas(20, 20);
    const global = await selection();
    check('with Contiguous off the wand selects every matching pixel', same(global, { x: 10, y: 10, width: 70, height: 30, pixels: 1300 }), global);
    await page.locator('#wand-contiguous').check();
    await page.evaluate(() => { paintApp.state.tolerance = 10; }); await page.locator('#wand-contiguous').uncheck(); await clickCanvas(20, 20);
    const tolerant = await selection();
    check('tolerance widens the match to near colors', tolerant?.pixels === 1400 && tolerant.height === 50, tolerant);
    await page.evaluate(() => { paintApp.state.tolerance = 0; }); await page.locator('#wand-contiguous').check();
    await page.evaluate(() => paintApp.doc.deselect()); await frame();
    check('selecting with the wand and deselecting leaves the picture unchanged', await page.evaluate(() => paintApp.doc.composite().toDataURL()) === before);
    await clickCanvas(20, 20); await page.evaluate(() => paintApp.doc.undo()); await frame();
    check('undo removes a wand selection without changing the picture', await page.evaluate(() => !paintApp.doc.selection && paintApp.doc.composite().toDataURL()) === before);

    // Layers.
    await page.evaluate(() => paintApp.doc.addLayer()); await frame();
    await clickCanvas(20, 20);
    const activeOnly = await selection();
    await page.locator('#wand-all-layers').check(); await clickCanvas(20, 20);
    const allLayers = await selection();
    check('the wand reads the active layer unless All layers is on', same(activeOnly, { x: 0, y: 0, width: 100, height: 80, pixels: 8000 }) &&
      same(allLayers, { x: 10, y: 10, width: 30, height: 30, pixels: 900 }), { activeOnly, allLayers });
    await page.locator('#wand-all-layers').uncheck(); await page.evaluate(() => paintApp.doc.deselect());

    // A selection made with another tool can be extended.
    await page.evaluate(() => { const d = paintApp.doc; d.selectLayer(d.layers[0].id); }); await page.locator('[data-tool="select"]').click();
    await page.evaluate(() => paintApp.doc.selectRect(60, 10, 20, 20)); await page.locator('#sj-bar [data-tool="wand"]').click(); await clickCanvas(20, 20, ['Shift']);
    const extended = await selection();
    check('the wand can add to a rectangle selection', extended?.pixels === 1300, extended);
    await page.locator('[data-tool="pencil"]').click(); await frame();
    check('choosing a Paint tool hides the wand options', await page.evaluate(() => document.querySelector('#wand-options').hidden && document.querySelector('#tolerance-control').hidden && !paintApp.doc.selection));

    // Customize.
    const customize = async change => { await page.locator('[data-action="sj-customize"]').first().click(); await change(page.locator('#dialog')); await page.locator('#dialog button[type="submit"]').click(); await frame(); };
    await customize(async d => { await d.locator('input[name="quick.wand"]').check(); });
    const pinned = await page.evaluate(() => ({ quick: document.querySelectorAll('#sj-quick [data-tool="wand"]').length, divider: !document.querySelector('#sj-quick-divider').hidden,
      inMenubar: Boolean(document.querySelector('.menubar #sj-quick')), saved: JSON.parse(localStorage.getItem('sj-tools')) }));
    check('a tool pinned in Customize appears in the quick bar and is remembered', pinned.quick === 1 && pinned.divider && pinned.inMenubar && same(pinned.saved.quick, ['wand']) && pinned.saved.bar.includes('wand'), pinned);
    await page.locator('#sj-quick [data-tool="wand"]').click(); await frame();
    check('a quick bar button chooses its tool', await page.evaluate(() => paintApp.state.tool === 'wand' && document.querySelector('#sj-quick [data-tool="wand"]').classList.contains('active')));
    await customize(async d => { await d.locator('input[name="bar.wand"]').uncheck(); });
    const removed = await page.evaluate(() => ({ bar: document.querySelectorAll('#sj-bar-items [data-tool="wand"]').length, quick: document.querySelectorAll('#sj-quick [data-tool="wand"]').length }));
    check('a tool removed from the SJ bar stays in the quick bar', removed.bar === 0 && removed.quick === 1, removed);
    await page.locator('[data-menu="view"]').click(); await page.locator('[data-command="sj-bar"]').click(); await frame();
    const hidden = await page.evaluate(() => ({ hidden: document.querySelector('#sj-bar').hidden, saved: JSON.parse(localStorage.getItem('sj-tools')).visible }));
    await page.locator('[data-menu="view"]').click();
    const unchecked = await page.locator('[data-command="sj-bar"]').getAttribute('aria-checked');
    await page.locator('[data-command="sj-bar"]').click(); await frame();
    check('the View menu shows and hides the SJ bar', hidden.hidden && hidden.saved === false && unchecked === 'false' && await page.evaluate(() => !document.querySelector('#sj-bar').hidden), { hidden, unchecked });
    await page.locator('[data-action="sj-customize"]').first().click(); await page.locator('#dialog-cancel').click(); await frame();
    check('cancelling Customize changes nothing', await page.evaluate(() => document.querySelectorAll('#sj-quick [data-tool="wand"]').length === 1 && document.querySelectorAll('#sj-bar-items [data-tool="wand"]').length === 0));
    // Magic select needs the desktop app and its local models, which the test runner does not have.
    const undoBefore = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('[data-action="sj-customize"]').first().click(); await page.locator('#dialog input[name="bar.magic-select"]').check(); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const magic = await page.evaluate(() => { const b = document.querySelector('#sj-bar-items [data-action="magic-select"]'); return b && [b.getAttribute('aria-label'), b.querySelector('svg').getBoundingClientRect().width]; });
    await page.locator('#sj-bar-items [data-action="magic-select"]').click(); await frame();
    const refused = await page.evaluate(() => ({ toast: document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent, selection: Boolean(paintApp.doc.selection), undo: paintApp.doc._undo.length }));
    check('Magic select is on the SJ bar, and without the desktop app it reports that and changes nothing', magic?.[0] === 'Magic select' && magic[1] === 16 && /desktop/i.test(refused.toast) && !refused.selection && refused.undo === undoBefore, { magic, refused });
  } finally {
    // Put the in-memory layout back before restoring what was stored.
    await page.evaluate(() => { void paintApp.actions['sj-customize'](); });
    for (const [name, on] of [['bar.wand', true], ['quick.wand', false], ['visible', true]]) await page.locator(`#dialog input[name="${name}"]`).setChecked(on);
    await page.locator('#dialog button[type="submit"]').click();
    await page.evaluate(async initial => {
      if (initial.stored === null) localStorage.removeItem('sj-tools'); else localStorage.setItem('sj-tools', initial.stored);
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    await page.evaluate(() => { document.querySelector('#wand-contiguous').checked = true; document.querySelector('#wand-all-layers').checked = false; });
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
