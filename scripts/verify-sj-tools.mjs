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
    check('the SJ bar sits below the Paint ribbon, is compact and holds the magic wand', layout.below && layout.height <= 40 && layout.label === 'Magic wand' &&
      same(layout.icon, [20, 20]) && !layout.inRibbon && layout.quick === 0, layout);

    // SJ menu and the default shortcuts.
    const unit = await page.evaluate(async () => { const m = await import('/src/sj-tools.js'); const store = value => ({ getItem: () => value, setItem() {} });
      return { tools: m.SJ_TOOLS.map(t => [t.label, t.tool ? `tool:${t.tool}` : t.action]), groups: m.SJ_GROUPS, fresh: m.loadSjLayout(store(null)),
        old: m.loadSjLayout(store(JSON.stringify({ visible: false, bar: m.SJ_TOOLS.map(t => t.id), quick: ['wand'], seen: m.SJ_TOOLS.map(t => t.id) }))),
        kept: m.loadSjLayout(store(JSON.stringify({ version: 2, position: 'left', size: 99, bar: ['brightness', 'nope'], quick: [], seen: m.SJ_TOOLS.map(t => t.id) }))) }; });
    const bar = await page.evaluate(() => [...document.querySelectorAll('#sj-bar-items button')].map(b => b.getAttribute('aria-label')));
    check('a new SJ bar holds a short set of shortcuts', same(bar, ['Magic wand', 'SJ brushes', 'Gradient', 'Line art fill', 'SJ Palette', 'Palette from picture', 'Pixel pen', 'History']) && same(unit.fresh.bar, ['wand', 'sj-brush', 'gradient', 'line-fill', 'sj-palette', 'palette-from-picture', 'pixel-pen', 'history']) &&
      unit.fresh.position === 'top' && unit.fresh.size === 20, { bar, fresh: unit.fresh });
    check('a layout saved when every tool was on the bar gets the short bar and keeps its other choices', unit.old.bar.length === 8 && unit.old.visible === false && same(unit.old.quick, ['wand']), unit.old);
    check('a saved layout keeps its shortcuts and position, and an icon size out of range is clamped', same(unit.kept.bar, ['brightness']) && unit.kept.position === 'left' && unit.kept.size === 48, unit.kept);
    await page.locator('[data-menu="sj"]').click(); await frame();
    const menu = await page.evaluate(() => ({ items: [...document.querySelectorAll('#menu .sj-results button')].map(b => [b.textContent.trim(), b.dataset.command]), headings: [...document.querySelectorAll('#menu .menu-heading')].map(h => h.textContent),
      icons: [...document.querySelectorAll('#menu .menu-glyph svg')].length, inMenubar: Boolean(document.querySelector('.menubar [data-menu="sj"] .sj-badge')), fits: document.querySelector('#menu').getBoundingClientRect().right <= innerWidth }));
    check('the SJ menu in the menu bar lists every SJ Paint tool by group with its icon', menu.inMenubar && menu.fits && same(menu.items.slice(0, unit.tools.length), unit.tools) && same(menu.headings, [...unit.groups, 'SJ bar', 'Workspace']) && menu.items.at(-1)[1] === 'reset-viewports' && menu.icons === unit.tools.length, menu);
    await page.locator('#menu [data-command="fx-brightness"]').click(); await frame();
    const fromMenu = await page.evaluate(() => document.querySelector('#dialog').open && document.querySelector('#dialog-title').textContent);
    await page.locator('#dialog-cancel').click(); await frame();
    await page.locator('[data-menu="sj"]').click(); await page.locator('#menu [data-command="tool:gradient"]').click(); await frame();
    await page.locator('[data-menu="sj"]').click();
    const picked = await page.evaluate(() => ({ tool: paintApp.state.tool, checked: document.querySelector('#menu [data-command="tool:gradient"]').getAttribute('aria-checked'), role: document.querySelector('#menu [data-command="tool:gradient"]').getAttribute('role') }));
    await page.keyboard.press('Escape');
    check('SJ menu entries run their command or choose their tool, and the chosen tool is checked', /brightness/i.test(fromMenu || '') && picked.tool === 'gradient' && picked.checked === 'true' && picked.role === 'menuitemradio', { fromMenu, picked });

    const glyphs = await page.locator('#menu .menu-glyph path').evaluateAll(paths => paths.map(p => p.getAttribute('d')));
    check('each SJ command has a distinct icon', new Set(glyphs).size === unit.tools.length);
    const palette = page.locator('#sj-bar [data-action="sj-palette"]');
    await palette.click(); await frame();
    await page.locator('[data-menu="sj"]').click();
    check('SJ Palette shows its open state in the menu and on the bar',
      await palette.getAttribute('aria-pressed') === 'true' && await page.locator('#menu [data-command="sj-palette"]').getAttribute('aria-checked') === 'true');
    await page.keyboard.press('Escape');
    await page.locator('[data-pal="close"]').click(); await frame();
    check('closing the palette releases its shortcut', await palette.getAttribute('aria-pressed') === 'false');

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
    await page.locator('[data-menu="sj"]').click(); await page.locator('[data-command="sj-bar"]').click(); await frame();
    const hidden = await page.evaluate(() => ({ shortcuts: document.querySelector('#sj-shortcuts').hidden, options: !document.querySelector('#sj-bar').hidden && !document.querySelector('#wand-options').hidden, saved: JSON.parse(localStorage.getItem('sj-tools')).visible }));
    await page.locator('[data-tool="pencil"]').click(); await frame();
    const gone = await page.evaluate(() => document.querySelector('#sj-bar').hidden);
    await page.locator('[data-menu="sj"]').click();
    const unchecked = await page.locator('[data-command="sj-bar"]').getAttribute('aria-checked');
    await page.locator('[data-command="sj-bar"]').click(); await frame();
    check('the SJ menu shows and hides the SJ bar, and a hidden bar still shows the options of an SJ Paint tool', hidden.shortcuts && hidden.options && gone && hidden.saved === false && unchecked === 'false' &&
      await page.evaluate(() => !document.querySelector('#sj-bar').hidden && !document.querySelector('#sj-shortcuts').hidden), { hidden, gone, unchecked });

    const viewport = page.viewportSize();
    try {
      await page.setViewportSize({ width: 800, height: 560 });
      await customize(async d => {
        const submit = await d.locator('button[type="submit"]').boundingBox();
        check('Customize keeps its action buttons visible at minimum window size', submit.y + submit.height <= 560, submit);
        await d.locator('input[name^="quick."]').evaluateAll(boxes => boxes.forEach(b => b.checked = true));
      });
      const pins = await page.evaluate(() => {
        const bar = document.querySelector('#sj-quick'), last = bar.lastElementChild;
        last.focus();
        return { settings: document.querySelector('.menubar [data-action="settings"]').getBoundingClientRect().right,
          visible: last.getBoundingClientRect().right <= bar.getBoundingClientRect().right + 1, scrolled: bar.scrollLeft > 0 };
      });
      check('all pins remain accessible without pushing Settings outside the window', pins.settings <= 800 && pins.visible && pins.scrolled, pins);
      await customize(async d => {
        await d.locator('#sj-pick-reset').click();
        check('reset restores both sets of shortcuts', await d.locator('input[name^="quick."]:checked').count() === 0 &&
          await d.locator('input[name^="bar."]:checked').count() === 8);
        await d.locator('input[name="quick.wand"]').check();
        await d.locator('input[name="bar.wand"]').uncheck();
      });
    } finally { await page.setViewportSize(viewport); }

    // Position and icon size.
    await customize(async d => { await d.locator('select[name="position"]').selectOption('left'); await d.locator('input[name="size"]').fill('40'); });
    await page.locator('#sj-side [data-tool="gradient"]').click(); await frame();
    const side = await page.evaluate(() => { const rect = s => document.querySelector(s).getBoundingClientRect(), side = rect('#sj-side'), rail = rect('#tool-rail'), strip = rect('#sj-bar'), ribbon = rect('.toolbar'), view = rect('#viewport');
      const buttons = [...document.querySelectorAll('#sj-side .sj-items button')].map(b => b.getBoundingClientRect()), svg = rect('#sj-side [data-tool="gradient"] svg');
      return { leftOfRail: side.right <= rail.left + 1 && side.left === 0, stacked: buttons.every((b, i) => !i || b.top >= buttons[i - 1].bottom - 1), icon: [svg.width, svg.height], pressed: document.querySelector('#sj-side [data-tool="gradient"]').getAttribute('aria-pressed'),
        options: !document.querySelector('#gradient-options').hidden && strip.top >= ribbon.bottom - 1 && strip.bottom <= view.top + 1 && !document.querySelector('#sj-bar #sj-shortcuts'), ribbonIcon: rect('.toolbar [data-tool="pencil"] svg').width,
        saved: JSON.parse(localStorage.getItem('sj-tools')) }; });
    check('the SJ bar can dock on the left edge with larger icons, with tool options in a strip under the ribbon', side.leftOfRail && side.stacked && same(side.icon, [40, 40]) && side.pressed === 'true' && side.options &&
      side.saved.position === 'left' && side.saved.size === 40, side);
    await page.locator('[data-tool="pencil"]').click(); await frame();
    const noStrip = await page.evaluate(() => document.querySelector('#sj-bar').hidden && !document.querySelector('#sj-side').hidden);
    await page.locator('[data-action="sj-customize"]').first().click(); await page.locator('#dialog input[name="size"]').fill('16'); await frame();
    const live = await page.evaluate(() => document.querySelector('#sj-side [data-tool="gradient"] svg').getBoundingClientRect().width);
    await page.locator('#dialog-cancel').click(); await frame();
    const reverted = await page.evaluate(() => document.querySelector('#sj-side [data-tool="gradient"] svg').getBoundingClientRect().width);
    check('the strip goes away when no SJ Paint tool is chosen, the size slider previews live and Cancel restores the size', noStrip && live === 16 && reverted === 40 && side.ribbonIcon === await page.evaluate(() => document.querySelector('.toolbar [data-tool="pencil"] svg').getBoundingClientRect().width), { noStrip, live, reverted });
    await customize(async d => { await d.locator('select[name="position"]').selectOption('top'); await d.locator('input[name="size"]').fill('20'); });
    check('the SJ bar returns under the ribbon', await page.evaluate(() => document.querySelector('#sj-side').hidden && Boolean(document.querySelector('#sj-bar #sj-shortcuts')) && !document.querySelector('#sj-bar').hidden));
    await page.locator('[data-action="sj-customize"]').first().click(); await page.locator('#dialog-cancel').click(); await frame();
    check('cancelling Customize changes nothing', await page.evaluate(() => document.querySelectorAll('#sj-quick [data-tool="wand"]').length === 1 && document.querySelectorAll('#sj-bar-items [data-tool="wand"]').length === 0));
    // Magic select needs the desktop app and its local models, which the test runner does not have.
    const undoBefore = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('[data-action="sj-customize"]').first().click(); await page.locator('#dialog input[name="bar.magic-select"]').check(); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const magic = await page.evaluate(() => { const b = document.querySelector('#sj-bar-items [data-action="magic-select"]'); return b && [b.getAttribute('aria-label'), b.querySelector('svg').getBoundingClientRect().width]; });
    await page.locator('#sj-bar-items [data-action="magic-select"]').click();
    // The AI parts load when first used, so the message comes a moment after the click.
    await page.waitForFunction(() => !document.querySelector('#toast').hidden && /desktop/i.test(document.querySelector('#toast').textContent)); await frame();
    const refused = await page.evaluate(() => ({ toast: document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent, selection: Boolean(paintApp.doc.selection), undo: paintApp.doc._undo.length }));
    check('Magic select is on the SJ bar, and without the desktop app it reports that and changes nothing', magic?.[0] === 'Magic select' && magic[1] === 20 && /desktop/i.test(refused.toast) && !refused.selection && refused.undo === undoBefore, { magic, refused });
  } finally {
    // Put the in-memory layout back before restoring what was stored.
    await page.evaluate(() => { void paintApp.actions['sj-customize'](); });
    for (const [name, on] of [['bar.wand', true], ['bar.magic-select', false], ['quick.wand', false], ['visible', true]]) await page.locator(`#dialog input[name="${name}"]`).setChecked(on);
    await page.locator('#dialog select[name="position"]').selectOption('top'); await page.locator('#dialog input[name="size"]').fill('20');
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
