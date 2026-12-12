// History: labelled undo steps in the engine and the History panel on the SJ bar.
export async function verifySjHistory(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#history-list .history-step')].map(row => ({ label: row.textContent, current: row.getAttribute('aria-selected') === 'true', undone: row.classList.contains('undone') })));
  const pixel = (x, y) => page.evaluate(([x, y]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), [x, y]);
  try {
    const engine = await page.evaluate(() => {
      const d = paintApp.doc; d.newDocument(40, 30);
      const paint = (label, color, x) => { d.begin(label); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, 0, 10, 10); d.commit(); };
      paint('Red', '#ff0000', 0); paint('Green', '#00ff00', 10); paint('Blue', '#0000ff', 20);
      const full = d.history; d.undo(); d.undo(); const back = d.history; d.redo(); const forward = d.history;
      d.historyJump(0); const start = { history: d.history, alpha: d.activeLayer.canvas.getContext('2d').getImageData(5, 5, 1, 1).data[3] };
      d.historyJump(3); const end = { history: d.history, blue: [...d.activeLayer.canvas.getContext('2d').getImageData(25, 5, 1, 1).data].join() };
      d.historyJump(1); paint('Black', '#000000', 30); const branched = d.history;
      let range = ''; try { d.historyJump(9); } catch (error) { range = error.name; }
      return { full, back, forward, start, end, branched, range };
    });
    check('the engine keeps a label with each undo step through undo and redo', engine.full.labels.join() === 'Red,Green,Blue' && engine.full.index === 3 && engine.back.labels.join() === 'Red,Green,Blue' && engine.back.index === 1 &&
      engine.forward.labels.join() === 'Red,Green,Blue' && engine.forward.index === 2, engine);
    check('jumping to a history step restores that state, and a new edit drops the undone steps', engine.start.history.index === 0 && engine.start.alpha === 0 && engine.end.history.index === 3 && engine.end.blue === '0,0,255,255' &&
      engine.branched.labels.join() === 'Red,Black' && engine.branched.index === 2 && engine.range === 'RangeError', engine);

    const depth = await page.evaluate(async () => {
      const { PaintDocument, PAINT_LIMITS } = await import('/src/engine.js');
      const d = new PaintDocument(1000, 1000); d.addLayer('Upper');
      const shot = () => JSON.stringify(d.serialize());
      const states = [shot()];
      for (let i = 0; i < 60; i++) { d.begin('Dot ' + i); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = `rgba(${i * 4},40,200,0.6)`; c.fillRect(i * 12, i * 9, 30, 30); d.commit(); if (i % 20 === 19) states.push(shot()); }
      const steps = d._undo.length, bytes = d._retainedSnapshotBytes().history, fullStep = 1000 * 1000 * 4 * 2;
      // Structural steps: a mask, a resize, a new layer, a deleted layer.
      d.addLayerMask(); const masked = shot(); d.resize(700, 500); const resized = shot(); d.addLayer('Third'); d.deleteLayer(d.layers[0].id); const final = shot();
      const total = d._undo.length;
      d.historyJump(steps + 2); const backResized = shot() === resized; d.historyJump(steps + 1); const backMasked = shot() === masked;
      d.historyJump(41); const at40 = shot() === states[2]; d.historyJump(21); const at20 = shot() === states[1]; d.historyJump(1); const atStart = shot() === states[0];
      d.historyJump(total); const redone = shot() === final;
      return { steps, total, bytes, oldCapSteps: Math.floor(PAINT_LIMITS.historyBytes / fullStep), small: bytes < fullStep, backResized, backMasked, at40, at20, atStart, redone };
    });
    check('undo keeps only what each step changed, so small edits on a large picture stay undoable far past the old depth', depth.steps === 61 && depth.steps > depth.oldCapSteps * 3 && depth.small, depth);
    check('undo and redo through paint, mask, resize and layer steps restore each state exactly', depth.backResized && depth.backMasked && depth.at40 && depth.at20 && depth.atStart && depth.redone, depth);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(40, 30); paintApp.setZoom(4);
      for (const [label, color, x] of [['Red', '#ff0000', 0], ['Green', '#00ff00', 10], ['Blue', '#0000ff', 20]]) { d.begin(label); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, 0, 10, 10); d.commit(); } });
    await frame();
    const button = page.locator('#sj-bar [data-action="history"]');
    const closed = await page.evaluate(() => document.querySelector('#history-panel').hidden);
    await button.click(); await frame();
    const opened = { hidden: await page.evaluate(() => document.querySelector('#history-panel').hidden), badge: await page.locator('#history-panel .sj-badge').count(), icon: await button.locator('svg').evaluate(svg => svg.getBoundingClientRect().width), rows: await rows() };
    check('History opens from the SJ bar as an SJ labeled panel listing every step', closed && !opened.hidden && opened.badge === 1 && opened.icon === 20 && opened.rows.map(row => row.label).join() === 'Start,Red,Green,Blue' &&
      opened.rows[3].current && opened.rows.every(row => !row.undone), opened);
    await page.locator('#history-list .history-step').nth(1).click(); await frame();
    const jumped = { rows: await rows(), red: await pixel(5, 5), green: await pixel(15, 5), redo: await page.evaluate(() => paintApp.doc.canRedo) };
    check('clicking a step goes back to it and marks the later steps as undone', jumped.rows[1].current && !jumped.rows[1].undone && jumped.rows[2].undone && jumped.rows[3].undone && jumped.red === '255,0,0,255' && jumped.green === '0,0,0,0' && jumped.redo, jumped);
    await page.locator('#history-list .history-step').nth(3).click(); await frame();
    const forward = { rows: await rows(), blue: await pixel(25, 5) };
    check('clicking an undone step redoes up to it', forward.rows[3].current && forward.rows.every(row => !row.undone) && forward.blue === '0,0,255,255', forward);
    await page.keyboard.press('Control+z'); await frame();
    const keyed = await rows();
    await page.locator('#history-list .history-step').nth(0).click(); await frame();
    const start = { rows: await rows(), red: await pixel(5, 5) };
    check('the panel follows keyboard undo, and Start returns to the first state', keyed[2].current && keyed[3].undone && start.rows[0].current && start.red === '0,0,0,0', { keyed, start });
    await page.locator('#history-panel [data-action="history"]').click(); await frame();
    check('the panel closes from its close button', await page.evaluate(() => document.querySelector('#history-panel').hidden && !paintApp.state.history));
  } finally {
    await page.evaluate(() => { if (paintApp.state.history) paintApp.actions.history(); });
    await page.evaluate(async saved => { await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    await frame();
  }
}
