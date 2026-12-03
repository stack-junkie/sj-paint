// Typed zoom, the System theme and the hidden selection outline during a move.
export async function verifySmallPaint(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, stored: localStorage.getItem('paint-theme') }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    // Typed zoom.
    await page.evaluate(() => { paintApp.doc.newDocument(200, 160); paintApp.setZoom(1); }); await frame();
    const zoom = page.locator('#zoom-input');
    const type = async (text, key = 'Enter') => { await zoom.click(); await zoom.fill(text); await page.keyboard.press(key); await frame();
      return page.evaluate(() => ({ zoom: paintApp.state.zoom, input: document.querySelector('#zoom-input').value, preset: document.querySelector('#zoom-presets').selectedOptions[0]?.textContent,
        width: document.querySelector('#canvas').getBoundingClientRect().width, focus: document.activeElement.id })); };
    const typed = await type('137');
    check('a typed zoom value applies on Enter', typed.zoom === 1.37 && typed.input === '137%' && Math.abs(typed.width - 274) < .01 && typed.focus === 'zoom-input', typed);
    const percent = await type('250%');
    check('a typed zoom value may include the percent sign', percent.zoom === 2.5 && percent.input === '250%', percent);
    const high = await type('5000'), low = await type('1');
    check('typed zoom is held to the 12.5% to 800% range', high.zoom === 8 && high.input === '800%' && low.zoom === .125 && low.input === '12.5%', { high, low });
    await type('100');
    const invalid = await type('abc');
    check('an invalid typed zoom keeps the current zoom', invalid.zoom === 1 && invalid.input === '100%', invalid);
    const escaped = await type('300', 'Escape');
    check('Escape discards a typed zoom and returns to the canvas', escaped.zoom === 1 && escaped.input === '100%' && escaped.focus === 'overlay', escaped);
    await page.locator('#zoom-presets').selectOption({ label: '200%' }); await frame();
    check('choosing a preset updates the typed zoom box', await zoom.inputValue() === '200%');
    await page.evaluate(() => paintApp.setZoom(1)); await frame();

    // System theme.
    const theme = () => page.evaluate(() => ({ applied: document.documentElement.dataset.theme, setting: paintApp.state.theme, stored: localStorage.getItem('paint-theme') }));
    const choose = async value => { await page.evaluate(() => { void paintApp.actions.settings(); }); await page.locator('#dialog select[name="theme"]').selectOption(value);
      await page.locator('#dialog button[type="submit"]').click(); await frame(); };
    await choose('system');
    await page.emulateMedia({ colorScheme: 'dark' }); await frame();
    const dark = await theme();
    await page.emulateMedia({ colorScheme: 'light' }); await frame();
    const light = await theme();
    check('the System theme follows the operating system setting as it changes', dark.applied === 'dark' && light.applied === 'light' &&
      dark.setting === 'system' && light.stored === null, { dark, light });
    await choose('dark');
    const fixed = await theme();
    check('a chosen Dark theme overrides the system setting and is remembered', fixed.applied === 'dark' && fixed.stored === 'dark', fixed);
    await choose('system');

    // Selection outline during a move.
    await page.locator('[data-tool="select"]').first().click();
    const p = await page.locator('#overlay').boundingBox();
    await page.mouse.move(p.x + 40, p.y + 40); await page.mouse.down(); await page.mouse.move(p.x + 100, p.y + 90, { steps: 3 }); await page.mouse.up(); await frame();
    const marks = () => page.evaluate(() => { const o = document.querySelector('#overlay'), data = o.getContext('2d').getImageData(0, 0, o.width, o.height).data;
      let count = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) count++; return count; });
    const idle = await marks();
    await page.mouse.move(p.x + 70, p.y + 65); await page.mouse.down(); await page.mouse.move(p.x + 90, p.y + 75, { steps: 3 }); await frame();
    const moving = await marks();
    await page.mouse.up(); await frame();
    const after = await marks();
    check('the selection outline and handles are hidden while the selection moves', idle > 0 && moving === 0 && after > 0 &&
      await page.evaluate(() => !!paintApp.doc.selection), { idle, moving, after });
    await page.keyboard.press('Escape'); await frame();

    // Strokes that start just outside the canvas edge.
    await page.evaluate(() => { paintApp.doc.newDocument(200, 160); paintApp.state.primary = '#000000'; }); await frame();
    await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click();
    await page.locator('#size').evaluate(input => { input.value = 6; input.dispatchEvent(new Event('input', { bubbles: true })); });
    const q = await page.locator('#overlay').boundingBox();
    const inked = (x, y) => page.evaluate(([x, y]) => { const d = paintApp.doc.composite().getContext('2d').getImageData(x, y, 1, 1).data; return d[0] < 128 && d[3] > 0; }, [x, y]);
    const history = () => page.evaluate(() => ({ undo: paintApp.doc._undo.length, dirty: paintApp.doc.dirty }));
    await page.mouse.click(q.x - 20, q.y + 80); await frame();
    const idleClick = await history();
    check('a click beside the canvas leaves the drawing and history alone', idleClick.undo === 0 && !idleClick.dirty && !await inked(0, 80), idleClick);
    await page.mouse.move(q.x - 15, q.y + 80); await page.mouse.down(); await page.mouse.move(q.x + 20, q.y + 80, { steps: 5 }); await page.mouse.move(q.x + 60, q.y + 80, { steps: 5 }); await page.mouse.up(); await frame();
    const outside = { edge: await inked(0, 80), middle: await inked(30, 80), end: await inked(58, 80), away: await inked(30, 100), ...await history() };
    check('a brush stroke that starts just outside the canvas draws from the edge inward', outside.edge && outside.middle && outside.end && !outside.away && outside.undo === 1, outside);
    await page.locator('[data-tool="select"]').first().click();
    await page.mouse.move(q.x - 12, q.y - 12); await page.mouse.down(); await page.mouse.move(q.x + 50, q.y + 40, { steps: 4 }); await page.mouse.up(); await frame();
    const selected = await page.evaluate(() => { const s = paintApp.doc.selection; return s && { x: s.x, y: s.y, width: s.width, height: s.height }; });
    check('a selection drag may start just outside the canvas', !!selected && selected.x === 0 && selected.y === 0 && selected.width === 50 && selected.height === 40, selected);
    await page.mouse.click(q.x - 20, q.y + 80); await frame();
    check('a click beside the canvas still clears a selection', await page.evaluate(() => !paintApp.doc.selection));
  } finally {
    await page.emulateMedia({ colorScheme: null });
    await page.evaluate(async initial => {
      if (initial.stored === null) localStorage.removeItem('paint-theme'); else localStorage.setItem('paint-theme', initial.stored);
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
      document.documentElement.dataset.theme = initial.state.theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : initial.state.theme;
    }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
