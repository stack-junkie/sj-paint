// Isolate persisted colors, page reloads and startup controls from the editor under test.
export async function verifyPreferences(parent, check) {
  const context = await parent.context().browser().newContext({ viewport: {width:800,height:560} });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(parent.url());
    page.setDefaultTimeout(5000);
    const ready = () => page.waitForFunction(() => window.paintApp && document.querySelector('#sj-palette'));
    await ready();
    const settings = async () => {
      await page.locator('.menubar [data-action=settings]').click();
      await page.locator('#dialog .drawing-defaults summary').click();
    };
    const save = () => page.locator('#dialog button[type=submit]').click();
    const cancel = () => page.locator('#dialog-cancel').click();
    const field = key => page.locator('#dialog [name=default-' + key + ']');
    const get = key => page.evaluate(key => localStorage.getItem(key),key);
    const state = () => page.evaluate(() => {
      const s = paintApp.state;
      return [s.tool,s.size,s.lastBrushSize,s.opacity,s.eraserOpacity,s.primary,s.secondary,s.tolerance,s.pixelPerfect];
    });
    const initial = await state();
    check('drawing defaults start with the original brush and colors', initial.join() === 'brush,5,5,1,1,#000000,#ffffff,0,true', initial);
    await page.evaluate(() => {
      localStorage.setItem('sj-drawing-defaults','{not json');
      localStorage.setItem('sj-recent-colors','[42,"#zvffff"]');
      localStorage.setItem('paint-colors','["#13579b"]');
    });
    await page.reload(); await ready();
    check('bad preferences are ignored on launch', (await state()).join() === initial.join() &&
      (await page.locator('[data-recent]').count()) === 0);
    const toolbar = page.locator('.toolbar');
    const pick = (color,button='left') => toolbar.locator('[data-color="' + color + '"]').click({button});
    await pick('#ed1c24'); await pick('#00a2e8','right'); await pick('#ed1c24');
    const swatches = () => page.locator('#sj-recent-colors [data-recent]').evaluateAll(list => list.map(el=>el.dataset.recent));
    check('chosen primary and secondary colors appear once in recency order', (await swatches()).join() === '#ed1c24,#00a2e8');
    await settings();
    const accessible = await page.evaluate(() => ['#dialog-cancel','#dialog button[type=submit]'].every(sel => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return r.bottom <= innerHeight && r.top > 0;
    }));
    check('Settings keeps both actions visible in a small window with drawing defaults expanded', accessible);
    await field('tool').selectOption('eraser');
    await field('size').fill('37');
    await page.locator('#recent-clear').click();
    await cancel();
    check('cancel preserves startup choices and recent colors', await get('sj-drawing-defaults') === '{not json' && (await swatches()).length === 2);
    await settings();
    await page.locator('#defaults-use').click();
    await field('tool').selectOption('eraser');
    await field('size').fill('37');
    await field('eraserSize').fill('19');
    await field('opacity').fill('70');
    await field('eraserOpacity').fill('81');
    await field('tolerance').fill('25');
    await field('pixelPerfect').uncheck();
    await save();
    check('saving launch defaults leaves the active tool and document untouched', (await state())[0] === 'brush' &&
      await page.evaluate(() => !paintApp.doc.dirty));
    await page.reload(); await ready();
    const restored = await state();
    check('startup restores defaults including independent eraser settings and UI values',
      restored.join() === 'eraser,19,37,0.7,0.81,#ed1c24,#00a2e8,25,false' &&
      await page.locator('#size-number').inputValue() === '19' && await page.locator('#opacity').inputValue() === '81' &&
      await page.locator('#tolerance').inputValue() === '25',restored);
    await toolbar.locator('[data-tool=pencil]').click();
    check('switching back to a brush restores its independent size and opacity', await page.locator('#size-number').inputValue() === '37' &&
      await page.locator('#opacity').inputValue() === '70');
    await page.locator('#sj-bar-items [data-action=sj-palette]').click();
    await page.locator('[data-recent="#00a2e8"]').click();
    await page.locator('[data-recent="#ed1c24"]').click({button:'right'});
    check('SJ Palette can recall either color without adding it to saved swatches',
      (await state()).slice(5,7).join() === '#00a2e8,#ed1c24' && await get('paint-colors') === '["#13579b"]');
    const sibling = await context.newPage();
    await sibling.goto(parent.url());
    await sibling.waitForFunction(() => window.paintApp && document.querySelector('#sj-recent-colors'));
    await sibling.locator('.toolbar [data-color="#ff7f27"]').click();
    await page.waitForFunction(() => document.querySelector('[data-recent]')?.dataset.recent === '#ff7f27');
    check('another window shares recent colors without changing the current paint color',
      (await state())[5] === '#00a2e8' && (await swatches()).join() === '#ff7f27,#ed1c24,#00a2e8');
    await sibling.close();
    await page.setViewportSize({width:1200,height:780});
    for (const color of ['#fff200','#22b14c','#3f48cc','#a349a4','#ffffff','#000000']) await pick(color);
    check('recent swatches keep the last eight distinct colors', (await swatches()).length === 8 &&
      !(await swatches()).includes('#00a2e8'));
    for (const theme of ['light','dark']) {
      await page.emulateMedia({colorScheme:theme});
      await page.locator('#sj-palette').screenshot({path:'output/preferences-palette-'+theme+'.png'});
      await settings();
      await page.locator('#dialog').screenshot({path:'output/preferences-settings-'+theme+'.png'});
      await cancel();
    }
    await settings();
    await field('tool').selectOption('sj-brush');
    const preset = await field('sjBrush').evaluate(list => list.options[1].value);
    await field('sjBrush').selectOption(preset);
    await field('sjStabilizer').fill('14');
    await save();
    await page.reload(); await ready();
    check('the selected SJ brush and stabilizer start together', await page.evaluate(preset =>
      paintApp.state.tool === 'sj-brush' && paintApp.state.sjBrush === preset &&
      document.querySelector('#sj-stabilizer').value === '14', preset));
    await settings();
    await page.locator('#defaults-reset').click();
    await page.locator('#recent-clear').click();
    await save();
    check('clearing recent colors leaves custom colors and toolbar intact', !(await swatches()).length &&
      await get('paint-colors') === '["#13579b"]' && await get('sj-tools') === null);
    await settings();
    await page.locator('[name=remember-colors]').uncheck();
    await save();
    await page.reload(); await ready();
    check('reset restores original defaults after restart and stores nothing', (await state()).join() === initial.join() && await get('sj-drawing-defaults') === null);
    await pick('#ed1c24');
    check('recent color opt-out persists and prevents collection', await get('sj-recent-colors') === 'false' && !(await swatches()).length);
    check('no drawing preference workflow errors', !errors.length, errors);
  } finally { await context.close(); }
}
