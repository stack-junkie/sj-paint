// Hide panels takes everything but the canvas off the screen and puts it back as it was.
export async function verifyHiddenPanels(page, check) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
  try {
    const target = await context.newPage();
    const errors = [];
    target.on('pageerror', error => errors.push(error.message));
    await target.goto(page.url());
    await target.waitForFunction(() => window.paintApp);
    await run(target, check);
    check('Hiding and showing panels raises no errors', errors.length === 0, errors);
  } finally { await context.close(); }
}

async function run(page, check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const visible = selector => page.locator(selector).first().isVisible();
  const hiding = () => page.evaluate(() => document.body.classList.contains('panels-hidden'));
  const layout = () => page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
    const rows = {};
    for (const selector of ['#layers-panel', '#history-panel', '#sj-palette', '[data-dock="left"]', '[data-dock="right"]', '.toolbar', '.statusbar', '#viewport', '#stage'])
      { const el = document.querySelector(selector); rows[selector] = el && el.getClientRects().length ? box(el) : null; }
    const view = document.querySelector('#viewport');
    return { rows, scroll: [view.scrollLeft, view.scrollTop], zoom: window.paintApp.state.zoom };
  });
  const near = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pixel = async (x, y) => page.evaluate(([x, y]) => [...document.querySelector('#canvas').getContext('2d').getImageData(x, y, 1, 1).data], [x, y]);
  const stageAt = async (docX, docY) => page.evaluate(([x, y]) => {
    const r = document.querySelector('#stage').getBoundingClientRect(), z = window.paintApp.state.zoom;
    return [r.left + (x + .5) * z, r.top + (y + .5) * z];
  }, [docX, docY]);
  const openPanels = async () => {
    for (const action of ['sj-palette', 'layers']) await page.evaluate(name => { const b = document.querySelector(`[data-action="${name}"]`); if (b) b.click(); }, action);
    await page.evaluate(() => window.paintApp.actions.history());
    await frame();
    // Layers float, History goes to the left dock and the palette stays in the right dock.
    if (!await page.locator('#layers-panel.floating-pane').count()) await page.locator('#layers-panel .pane-toggle').click();
    await page.locator('#history-panel .pane-toggle').focus();
    await page.keyboard.press('ArrowLeft');
    await frame();
  };

  await openPanels();
  check('Panels start shown', !await hiding() && await visible('.toolbar') && await visible('.statusbar') && await visible('#layers-panel') && await visible('#history-panel'), null);
  check('The return button is not shown while panels are', !await visible('#show-panels'), null);

  await page.evaluate(() => { window.paintApp.setZoom(4); });
  await frame();
  await page.evaluate(() => { const v = document.querySelector('#viewport'); v.scrollLeft = 137; v.scrollTop = 91; });
  await frame();
  const before = await layout();

  // From the View menu.
  await page.locator('[data-menu="view"]').click();
  await page.locator('#menu [data-command="hide-panels"]').click();
  await frame();
  const hidden = await layout();
  const gone = ['.menubar', '.toolbar', '.sj-bar', '.contextbar', '.tool-rail', '.statusbar', '#layers-panel', '#history-panel', '#sj-palette', '[data-dock="left"]', '[data-dock="right"]'];
  const shown = [];
  for (const selector of gone) if (await visible(selector)) shown.push(selector);
  check('Hide panels from the View menu hides the ribbon, bars, panels and status bar', await hiding() && shown.length === 0, shown);
  check('The canvas stays and the return button shows', await visible('#canvas') && await visible('#show-panels'), null);
  check('The zoom is the same while panels are hidden', hidden.zoom === before.zoom, [hidden.zoom, before.zoom]);
  check('The picture keeps its scroll while panels are hidden', Math.abs(hidden.scroll[0] - before.scroll[0]) <= 1 && Math.abs(hidden.scroll[1] - before.scroll[1]) <= 1, [hidden.scroll, before.scroll]);
  check('Focus is not left on a control that is out of sight', await page.evaluate(() => { const a = document.activeElement; return a === document.body || a.getClientRects().length > 0; }), null);

  // Drawing, zoom, undo and tool shortcuts work, and the pointer lands where it points.
  await page.keyboard.press('P');
  await frame();
  const dot = await page.evaluate(() => { const v = document.querySelector('#viewport'), s = document.querySelector('#stage').getBoundingClientRect(), r = v.getBoundingClientRect();
    const x = Math.max(r.left, s.left) + 60, y = Math.max(r.top, s.top) + 60;
    return { x, y, docX: Math.floor((x - s.left) / window.paintApp.state.zoom), docY: Math.floor((y - s.top) / window.paintApp.state.zoom) }; });
  const empty = await pixel(dot.docX, dot.docY);
  await page.mouse.move(dot.x, dot.y); await page.mouse.down(); await page.mouse.move(dot.x + 40, dot.y + 12, { steps: 4 }); await page.mouse.up();
  await frame();
  const inked = await pixel(dot.docX, dot.docY);
  check('Drawing works while panels are hidden, at the pointer', empty[0] === 255 && inked[0] === 0, { empty, inked });
  await page.keyboard.press('Control+z');
  await frame();
  check('Undo works while panels are hidden', (await pixel(dot.docX, dot.docY))[0] === 255, null);
  await page.keyboard.press('Control+PageUp');
  await frame();
  check('Zoom works while panels are hidden', await page.evaluate(() => window.paintApp.state.zoom) > before.zoom, null);
  await page.evaluate(() => { window.paintApp.setZoom(4); const v = document.querySelector('#viewport'); v.scrollLeft = 137; v.scrollTop = 91; });
  await frame();

  // A dialog opens over the hidden panels and closing it leaves them hidden.
  await page.keyboard.press('Control+e');
  await page.locator('dialog[open]').waitFor();
  check('A dialog opens while panels are hidden', await hiding(), null);
  await page.keyboard.press('Escape');
  await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {});
  await frame();
  check('Escape in a dialog does not bring the panels back', await hiding() && !await page.locator('dialog[open]').count(), null);

  // The text tool does not bring its bar with it.
  await page.keyboard.press('T');
  await frame();
  check('The text tool bar stays hidden with the panels', await hiding() && !await visible('.contextbar'), null);
  const at = await stageAt(dot.docX, dot.docY), end = await stageAt(dot.docX + 30, dot.docY + 10);
  await page.mouse.move(at[0], at[1]); await page.mouse.down(); await page.mouse.move(end[0], end[1], { steps: 3 }); await page.mouse.up();
  check('A text box opens while panels are hidden', await page.locator('.text-editor').isVisible(), null);
  await page.keyboard.type('hi');
  await page.keyboard.press('Escape');
  await frame();
  check('Escape closes the text first and the panels stay hidden', await hiding(), null);
  await page.keyboard.press('Escape');
  await frame();
  check('A second Escape brings the panels back', !await hiding() && await visible('.toolbar'), null);

  // Escape with a selection or a stroke on hand does those jobs first.
  await page.evaluate(() => window.paintApp.actions['hide-panels']());
  await frame();
  await page.keyboard.press('S');
  const a = await stageAt(dot.docX + 2, dot.docY + 2), b = await stageAt(dot.docX + 25, dot.docY + 15);
  await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up();
  await frame();
  check('A selection can be made while panels are hidden', await page.evaluate(() => Boolean(window.paintApp.doc.selection)), null);
  await page.keyboard.press('Escape');
  await frame();
  check('Escape drops the selection first and the panels stay hidden', await hiding() && await page.evaluate(() => !window.paintApp.doc.selection), null);
  await page.keyboard.press('P');
  await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(b[0], b[1], { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await frame();
  check('Escape cancels a stroke first and the panels stay hidden', await hiding() && (await pixel(dot.docX + 12, dot.docY + 9))[0] === 255, null);
  await page.keyboard.press('Escape');
  await frame();
  check('Escape with nothing to cancel brings the panels back', !await hiding(), null);

  const after = await layout();
  check('Panels, docks and the toolbar return to the same places and sizes', near(after.rows, before.rows), { before: before.rows, after: after.rows });
  check('The picture is where it was and at the same zoom', near(after.scroll, before.scroll) && after.zoom === before.zoom, { before: [before.scroll, before.zoom], after: [after.scroll, after.zoom] });
  check('The return button is gone with the panels back', !await visible('#show-panels'), null);

  // The button brings them back, and the same command does.
  await page.evaluate(() => window.paintApp.actions['hide-panels']());
  await frame();
  await page.locator('#show-panels').click();
  await frame();
  check('The return button brings the panels back', !await hiding() && near((await layout()).rows, before.rows), null);

  // The pointer is exact right after the change.
  await page.evaluate(() => window.paintApp.actions['hide-panels']());
  await page.evaluate(() => window.paintApp.actions['hide-panels']());
  await page.keyboard.press('P');
  const fresh = await stageAt(40, 40);
  await page.mouse.move(fresh[0], fresh[1]); await page.mouse.down(); await page.mouse.up();
  await frame();
  check('A click right after the panels return lands on the pointer', (await pixel(40, 40))[0] === 0, await pixel(40, 40));
  await page.keyboard.press('Control+z');

  // A panel that opens while the panels are hidden is laid out when they return.
  await page.evaluate(() => window.paintApp.actions.history());
  await frame();
  await page.evaluate(() => window.paintApp.actions['hide-panels']());
  await page.evaluate(() => window.paintApp.actions.history());
  await frame();
  check('A panel that opens while hidden stays hidden', await hiding() && !await visible('#history-panel'), null);
  await page.setViewportSize({ width: 1100, height: 700 });
  await frame();
  await page.keyboard.press('Escape');
  await frame();
  const laid = await page.evaluate(() => {
    const work = document.querySelector('.workspace').getBoundingClientRect(), problems = [];
    for (const id of ['layers-panel', 'history-panel', 'sj-palette']) {
      const el = document.getElementById(id);
      if (el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 100 || r.height < 80 || r.left < work.left - 1 || r.right > work.right + 1 || r.top < work.top - 1 || r.bottom > work.bottom + 1) problems.push([id, r.left, r.top, r.width, r.height]);
    }
    const view = document.querySelector('#viewport').getBoundingClientRect();
    return { problems, view: view.width > 200 };
  });
  check('Panels that opened while hidden, and a resize while hidden, leave every panel whole and inside the window', !await hiding() && await visible('#history-panel') && laid.problems.length === 0 && laid.view, laid);
  await page.setViewportSize({ width: 1364, height: 820 });
  await frame();

  // A custom shortcut for the command, and the app starts with panels showing.
  await page.evaluate(() => {
    const rows = [['B', 'tool:fill'], ['T', 'tool:text'], ['I', 'tool:picker'], ['Z', 'tool:zoom'], ['P', 'tool:pencil'], ['E', 'tool:eraser'], ['S', 'tool:select'], ['F9', 'command:hide-panels']];
    localStorage.setItem('sj-custom-shortcuts', JSON.stringify(rows.map(([shortcut, target]) => ({ shortcut, target }))));
  });
  await page.reload();
  await page.waitForFunction(() => window.paintApp);
  await frame();
  await page.keyboard.press('F9');
  await frame();
  check('A custom shortcut hides the panels', await hiding(), null);
  await page.reload();
  await page.waitForFunction(() => window.paintApp);
  await frame();
  check('The app starts with its panels showing', !await hiding() && await visible('.toolbar') && await visible('.statusbar'), null);
  await page.keyboard.press('F9');
  await page.keyboard.press('F9');
  await frame();
  check('The shortcut brings the panels back', !await hiding(), null);
  await page.evaluate(() => localStorage.removeItem('sj-custom-shortcuts'));

  // Full screen keeps its own job.
  check('Full screen is still its own command', await page.evaluate(() => typeof window.paintApp.actions.fullscreen === 'function' && !document.body.classList.contains('panels-hidden')), null);

  // The setting that hides the return button.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const box = page.locator('#dialog [name="panels-button"]');
  check('Settings offers the return button', await box.isChecked(), null);
  await box.uncheck();
  await page.locator('#dialog button[type="submit"]').click();
  await frame();
  await page.evaluate(() => window.paintApp.actions['hide-panels']());
  await frame();
  check('The setting hides the return button', await hiding() && !await visible('#show-panels'), null);
  await page.reload();
  await page.waitForFunction(() => window.paintApp);
  await page.evaluate(() => window.paintApp.actions['hide-panels']());
  await frame();
  check('The setting is kept after a restart', await hiding() && !await visible('#show-panels'), null);
  await page.keyboard.press('Escape');
  await frame();
  check('Escape still brings the panels back without the button', !await hiding(), null);
  await page.evaluate(() => localStorage.removeItem('sj-panels-button'));
}
