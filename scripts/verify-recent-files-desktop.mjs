// The caller owns the hidden app, the inspector, the native-dialog stubs and the fixture
// directory. File choosers are stubbed through q.file. The preload bridge, the IPC handlers
// and the recent-files store are real, and the menu is driven through its public controls.
export async function verifyRecentFilesDesktop(page, check, { main, waitForFile }) {
  const q = expression => main(`(() => { const q = __sjPaintVerification; return ${expression}; })()`);
  const originalFile = await q('q.file');
  const originalConfirm = await q('q.confirmResponse');
  const directory = await q('q.directory');
  const profile = await main("process.mainModule.require('electron').app.getPath('userData')");
  const recentFile = await main(`process.mainModule.require('node:path').join(${JSON.stringify(profile)}, 'recent-files.json')`);
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const key = async value => { await page.locator('#overlay').focus(); await page.keyboard.press(value); await frame(); };
  const title = () => page.title();
  const waitTitle = stem => page.waitForFunction(stem => document.title.startsWith(stem + ' -'), stem, { polling: 100 });
  const pixels = () => page.locator('#canvas').evaluate(canvas => canvas.toDataURL());
  const list = () => page.evaluate(() => window.paintDesktop.listRecent());
  const names = async () => (await list()).map(item => item.name);
  const fileBytes = async name => Buffer.from(await q(`q.fs.readFileSync(q.path.join(q.directory, ${JSON.stringify(name)})).toString('base64')`), 'base64');
  // Point the stubbed chooser at a file, creating a small PNG there when asked.
  const choose = async (name, color) => {
    if (color) {
      const png = await page.evaluate(color => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
        const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, 32, 32);
        ctx.fillStyle = '#ffffff'; for (let i = 0; i < 32; i += 3) ctx.fillRect(i, (i * 7) % 32, 2, 2);
        return canvas.toDataURL().split(',')[1];
      }, color);
      await q(`q.fs.writeFileSync(q.path.join(q.directory, ${JSON.stringify(name)}), Buffer.from(${JSON.stringify(png)}, 'base64'))`);
    }
    await q(`(q.file = q.path.join(q.directory, ${JSON.stringify(name)}))`);
  };
  const fileMenu = () => page.getByRole('button', { name: 'File', exact: true }).click();
  const pick = async name => {
    await fileMenu();
    await page.locator('#menu [data-submenu="recent"]').click();
    await page.locator('#submenu [data-recent-file]').filter({ has: page.locator('.recent-name', { hasText: name }) }).first().click();
  };
  const mark = async () => {
    await page.locator('[data-tool="pencil"]').click();
    const bounds = await page.locator('#overlay').boundingBox();
    await page.mouse.click(bounds.x + 4, bounds.y + 4);
    await page.waitForFunction(() => document.title.includes('•'), null, { polling: 100 });
  };
  const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
  const stored = async () => JSON.parse(await main(`process.mainModule.require('node:fs').readFileSync(${JSON.stringify(recentFile)}, 'utf8')`));
  check('desktop Recent files starts from the pristine document', (await title()).startsWith('Untitled -') &&
    await page.locator('[data-action="undo"]').isDisabled());
  await q('(q.confirmResponse = 1)');
  try {
    // 1. Open adds a file, and Recent opens it
    await choose('recent-a.png', '#237ac1');
    await key('Control+o'); await waitTitle('recent-a');
    check('desktop Open adds the opened file to Recent', (await names())[0] === 'recent-a.png', await names());
    await key('Control+n'); await waitTitle('Untitled');
    const original = await fileBytes('recent-a.png');
    await pick('recent-a.png'); await waitTitle('recent-a');
    check('desktop Recent opens the picked file through the real menu', !(await title()).includes('•') &&
      await page.locator('#menu').evaluate(menu => menu.hidden));

    // 2. Save as adds the file, and Save after opening from Recent writes back to it
    await choose('recent-b.png');
    await key('Control+Shift+s');
    await page.locator('#dialog [name="name"]').fill('recent-b');
    await page.locator('#dialog [name="format"]').selectOption('png');
    await page.locator('#dialog button[type="submit"]').click();
    await waitForFile(); await waitTitle('recent-b');
    check('desktop Save as adds the saved file to Recent', (await names())[0] === 'recent-b.png', await names());
    await key('Control+n'); await waitTitle('Untitled');
    await pick('recent-b.png'); await waitTitle('recent-b');
    await mark();
    const beforeSave = await fileBytes('recent-b.png'), dialogs = await q('q.saveDialogs');
    // A stray chooser destination proves Save used the file Recent opened.
    await q("(q.file = q.path.join(q.directory, 'recent-decoy.png'))");
    await key('Control+s');
    await page.waitForFunction(() => !document.title.includes('•'), null, { polling: 100 });
    const afterSave = await fileBytes('recent-b.png');
    check('desktop Save after Recent writes back to the same file without a chooser',
      !afterSave.equals(beforeSave) && await q('q.saveDialogs') === dialogs && !await q("q.fs.existsSync(q.path.join(q.directory, 'recent-decoy.png'))"));
    check('desktop Save of a recent file keeps it at the top of Recent', (await names())[0] === 'recent-b.png');
    await key('Control+n'); await waitTitle('Untitled');

    // 3. Import to canvas adds nothing
    const beforeImport = JSON.stringify(await list());
    await choose('recent-import.png', '#c12a37');
    await fileMenu(); await page.locator('#menu [data-command="paste-from"]').click();
    await settle(700);
    check('desktop Import to canvas adds nothing to Recent', JSON.stringify(await list()) === beforeImport &&
      !(await names()).includes('recent-import.png'));
    await choose('recent-reference.png', '#2a7a4b');
    await page.evaluate(() => document.querySelector('[data-action="reference-open"]').click());
    await page.waitForFunction(() => document.querySelector('.ref-status').textContent.startsWith('recent-reference.png 32 x 32'), null, { polling: 100 });
    check('desktop reference picture opens from disk and adds nothing to Recent', JSON.stringify(await list()) === beforeImport);
    await page.evaluate(() => document.querySelector('[data-action="reference-clear"]').click());
    await key('Control+n'); await waitTitle('Untitled');
    await page.waitForFunction(() => !document.title.includes('•'), null, { polling: 100 });

    // 4. The bridge exposes no paths
    const entries = await list();
    check('desktop listRecent returns only id, name and folder', entries.length > 0 &&
      entries.every(item => Object.keys(item).sort().join() === 'folder,id,name' && Object.values(item).every(value => typeof value === 'string')), entries);
    check('desktop listRecent contains no file path', !JSON.stringify(entries).includes(directory) &&
      entries.every(item => !/[\\/]/.test(item.name) && !/[\\/]/.test(item.folder)), entries);

    // 5. A deleted file gives a message, leaves the list and keeps the drawing
    await choose('recent-gone.png', '#2aa84a');
    await key('Control+o'); await waitTitle('recent-gone');
    await choose('recent-keep.png', '#8a3fc1');
    await key('Control+o'); await waitTitle('recent-keep');
    await mark();
    const drawing = await pixels(), drawingTitle = await title();
    const countBefore = (await list()).length;
    await q("q.fs.unlinkSync(q.path.join(q.directory, 'recent-gone.png'))");
    await pick('recent-gone.png');
    await page.locator('#toast').filter({ hasText: 'recent-gone.png' }).waitFor();
    const message = await page.locator('#toast').textContent();
    check('desktop Recent gives a readable message for a deleted file without its path',
      /moved or deleted/.test(message) && !message.includes(directory), message);
    check('desktop a deleted recent file leaves the list', !(await names()).includes('recent-gone.png') && (await list()).length === countBefore - 1);
    check('desktop a deleted recent file leaves the current drawing unchanged', await pixels() === drawing && await title() === drawingTitle);
    await key('Control+n'); await waitTitle('Untitled');

    // 6. The list is stored in the profile
    const file = await stored(), listed = await list();
    check('desktop recent-files.json holds the list in the test profile', file.version === 1 && Array.isArray(file.files) &&
      file.files.map(item => item.path.split(/[\\/]/).at(-1)).join('|') === listed.map(item => item.name).join('|') &&
      file.files.map(item => item.id).join('|') === listed.map(item => item.id).join('|') && file.files.length <= 9, { file, listed });
    check('desktop recent-files.json is under the app profile', recentFile.startsWith(profile));
    check('desktop original saved bytes of the first recent file are untouched', (await fileBytes('recent-a.png')).equals(original));
  } finally {
    await q(`(q.file = ${JSON.stringify(originalFile)}, q.confirmResponse = ${JSON.stringify(originalConfirm)})`);
    if (await page.locator('#dialog').evaluate(dialog => dialog.open)) await page.locator('#dialog-cancel').click();
    if (!await page.locator('#menu').evaluate(menu => menu.hidden)) await page.keyboard.press('Escape');
    if ((await title()).includes('•') || !(await title()).startsWith('Untitled -')) { await q('(q.confirmResponse = 1)'); await key('Control+n'); await q(`(q.confirmResponse = ${JSON.stringify(originalConfirm)})`); }
  }
  check('desktop Recent files leaves a clean Untitled document', (await title()).startsWith('Untitled -') && !(await title()).includes('•'));
}
