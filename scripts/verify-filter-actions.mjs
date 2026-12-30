export async function verifyFilterActions(parent, check) {
  const context = await parent.context().browser().newContext({ viewport: { width: 940, height: 690 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    await page.goto(parent.url());
    const invoke = id => page.evaluate(id => { void paintApp.actions[id](); }, id);
    const open = () => invoke('filter-actions');
    const submit = () => page.locator('#dialog button[type=submit]').click();
    const fresh = () => page.evaluate(() => {
      const d = paintApp.doc;
      d.newDocument(96, 96); d.fill(1, 1, '#235678'); d.markSaved();
    });
    const sample = () => page.evaluate(() => Array.from(paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(0, 0, 1, 1).data).join());
    const run = async () => {
      await open();
      await page.locator('[data-play]').click();
      await page.locator('#dialog').waitFor({ state: 'hidden' });
    };
    await fresh();
    const before = await sample();
    await open();
    await page.fill('[name=actionName]', 'Warm <proof>');
    await submit();
    await invoke('fx-blur');
    await page.locator('#dialog-cancel').click();
    for (const id of ['fx-black-white', 'fx-sepia']) {
      await invoke(id);
      await submit();
      await page.locator('#dialog').waitFor({ state: 'hidden' });
    }
    const after = await sample();
    await page.locator('#recording-filters').click();
    check('Record only the two applied filters', before !== after && await page.locator('.action-steps li').count() === 2, { before, after });
    await submit();
    await page.evaluate(() => paintApp.doc.markSaved());
    await page.reload();
    await fresh();
    await open();
    await page.locator('.filter-action summary').click();
    for (const theme of ['dark', 'light']) {
      await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
      await page.screenshot({ path: 'output/actions-' + theme + '.png' });
    }
    await page.locator('#dialog-cancel').click();
    await run();
    const replay = await sample();
    check('Replay after reload matches both individual filters', replay === after, { before, after, replay, toast: await page.textContent('#toast') });
    await page.evaluate(() => paintApp.doc.undo());
    check('One undo restores the layer and saved state', await sample() === before && await page.evaluate(() => !paintApp.doc.dirty), {});
    await page.evaluate(() => {
      const key = 'sj-filter-actions-v1', list = JSON.parse(localStorage.getItem(key));
      list[0].steps[1].id = 'unavailable';
      localStorage.setItem(key, JSON.stringify(list));
    });
    await run();
    const message = await page.textContent('#toast');
    check('Failure on step two leaves no changes', message.includes('Step 2') && await sample() === before && await page.evaluate(() => !paintApp.doc.dirty), { message });
    await open();
    await page.locator('[data-forget]').click();
    await submit();
    await page.locator('[name=actionName]').waitFor();
    check('Delete a saved action', await page.locator('.filter-action').count() === 0, {});
  } finally { await context.close(); }
}
