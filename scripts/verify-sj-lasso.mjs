// Lasso fill and Lasso erase: a freehand outline is filled or cleared when the button is let go.
export async function verifySjLasso(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, stored: localStorage.getItem('sj-tools') }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const ZOOM = 4, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fresh = async (setup = '') => {
    await page.evaluate(source => { const d = paintApp.doc; d.newDocument(60, 40); paintApp.setZoom(4);
      Object.assign(paintApp.state, { primary: '#ff0000', secondary: '#0000ff', opacity: 1 }); (0, eval)(source || '(d) => {}')(d); }, setup);
    await frame();
  };
  const choose = async id => { await page.locator('[data-menu="sj"]').click(); await page.locator(`#menu [data-command="tool:${id}"]`).click(); await frame(); };
  const outline = async (points, { button = 'left', release = true } = {}) => {
    const box = await page.locator('#overlay').boundingBox(), at = ([x, y]) => [box.x + x * ZOOM, box.y + y * ZOOM];
    await page.mouse.move(...at(points[0])); await page.mouse.down({ button });
    for (const point of points.slice(1)) await page.mouse.move(...at(point));
    if (release) await page.mouse.up({ button });
    await frame();
  };
  const pixel = (x, y) => page.evaluate(([x, y]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), [x, y]);
  const undoCount = () => page.evaluate(() => paintApp.doc._undo.length);
  const square = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  const paint = '(d) => { d.begin("art"); const c = d.activeLayer.canvas.getContext("2d"); c.fillStyle = "#00ff00"; c.fillRect(0, 0, 60, 40); d.commit(); }';
  try {
    // Where the tools sit.
    await page.evaluate(() => localStorage.removeItem('sj-tools'));
    await fresh();
    await page.locator('[data-menu="sj"]').click();
    const menu = await page.evaluate(() => ['lasso-fill', 'lasso-erase'].map(id => document.querySelector(`#menu [data-command="tool:${id}"]`)?.textContent.trim()));
    await page.keyboard.press('Escape');
    check('Lasso fill and Lasso erase are in the SJ menu', same(menu, ['Lasso fill', 'Lasso erase']), menu);
    await page.locator('[data-action="sj-customize"]').first().click();
    await page.locator('#dialog input[name="bar.lasso-fill"]').check(); await page.locator('#dialog input[name="bar.lasso-erase"]').check();
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    await page.locator('#sj-bar [data-tool="lasso-fill"]').click(); await frame();
    const pinned = await page.evaluate(() => ({ tool: paintApp.state.tool, erase: Boolean(document.querySelector('#sj-bar [data-tool="lasso-erase"]')), opacity: !document.querySelector('#opacity-control').hidden }));
    await page.locator('#sj-bar [data-tool="lasso-erase"]').click(); await frame();
    const erasing = await page.evaluate(() => ({ tool: paintApp.state.tool, opacity: document.querySelector('#opacity-control').hidden }));
    check('both tools can be pinned to the SJ bar, and only Lasso fill has an opacity', pinned.tool === 'lasso-fill' && pinned.erase && pinned.opacity && erasing.tool === 'lasso-erase' && erasing.opacity, { pinned, erasing });

    // Fill: Color 1 with the left button, Color 2 with the right, in one undo step and with no selection left.
    await fresh(); await choose('lasso-fill');
    let history = await undoCount();
    await outline(square(10, 10, 30, 30));
    const filled = await page.evaluate(() => ({ undo: paintApp.doc._undo.length, selection: Boolean(paintApp.doc.selection), session: paintApp.doc.hasSelectionSession }));
    check('Lasso fill fills the outlined pixels with Color 1 and no others', await pixel(10, 10) === '255,0,0,255' && await pixel(29, 29) === '255,0,0,255' && await pixel(9, 15) === '0,0,0,0' && await pixel(30, 15) === '0,0,0,0' && await pixel(20, 30) === '0,0,0,0');
    check('a fill is one undo step and leaves no selection', filled.undo === history + 1 && !filled.selection && !filled.session, filled);
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    check('undo takes the fill back', await pixel(20, 20) === '0,0,0,0' && await undoCount() === history);
    await outline(square(10, 10, 30, 30), { button: 'right' });
    check('the right button fills with Color 2', await pixel(20, 20) === '0,0,255,255');

    // Erase.
    await fresh(paint); await choose('lasso-erase'); history = await undoCount();
    await outline(square(10, 10, 30, 30));
    const erased = await page.evaluate(() => ({ undo: paintApp.doc._undo.length, selection: Boolean(paintApp.doc.selection) }));
    check('Lasso erase clears the outlined pixels as one undo step with no selection', await pixel(20, 20) === '0,0,0,0' && await pixel(10, 10) === '0,0,0,0' && await pixel(29, 29) === '0,0,0,0' &&
      await pixel(9, 20) === '0,255,0,255' && await pixel(30, 20) === '0,255,0,255' && erased.undo === history + 1 && !erased.selection, erased);

    // Escape, a click, and a line.
    await fresh(); await choose('lasso-fill'); history = await undoCount();
    await outline(square(10, 10, 30, 30), { release: false }); await page.keyboard.press('Escape'); await page.mouse.up(); await frame();
    check('Escape while the outline is drawn changes nothing', await pixel(20, 20) === '0,0,0,0' && await undoCount() === history);
    await outline([[20, 20]]);
    await outline([[10, 10], [30, 30], [10, 10]]);
    check('a click without a drag, and an outline with no area, change nothing', await pixel(20, 20) === '0,0,0,0' && await undoCount() === history);

    // A self-crossing outline fills both loops, one that leaves the picture is cut at the edge.
    await outline([[5, 5], [25, 5], [5, 25], [25, 25]]);
    check('an outline that crosses itself fills each loop', await pixel(15, 10) === '255,0,0,255' && await pixel(15, 20) === '255,0,0,255' && await pixel(6, 15) === '0,0,0,0', [await pixel(15, 10), await pixel(15, 20), await pixel(6, 15)]);
    await fresh();
    await outline([[40, 20], [70, 5], [70, 40], [40, 36]]);
    const past = [await pixel(55, 20), await pixel(59, 36), await pixel(39, 20)];
    check('an outline that leaves the picture fills only what is on it', same(past, ['255,0,0,255', '255,0,0,255', '0,0,0,0']), past);
    await fresh(); await outline([[-30, -20], [100, -20], [100, 80], [-30, 80]]);
    check('an outline around the whole picture fills all of it', await pixel(0, 0) === '255,0,0,255' && await pixel(59, 39) === '255,0,0,255');

    // A semi-transparent color is laid over the picture.
    await fresh(paint); await page.evaluate(() => { paintApp.state.opacity = .5; });
    await outline(square(10, 10, 30, 30));
    const mixed = (await pixel(20, 20)).split(',').map(Number);
    check('a color with some opacity is laid over what is there', Math.abs(mixed[0] - 128) <= 1 && Math.abs(mixed[1] - 128) <= 1 && mixed[2] === 0 && mixed[3] === 255, mixed);

    // Alpha lock keeps how transparent each pixel is.
    await fresh('(d) => { d.begin("art"); const c = d.activeLayer.canvas.getContext("2d"); c.fillStyle = "#00ff00"; c.fillRect(10, 10, 10, 20); d.commit(); d.setLayer(d.activeLayerId, { lockAlpha: true }); }');
    await outline(square(5, 5, 30, 35));
    check('with alpha lock Lasso fill recolors painted pixels and leaves clear ones clear', await pixel(15, 20) === '255,0,0,255' && await pixel(25, 20) === '0,0,0,0');
    await choose('lasso-erase'); await outline(square(5, 5, 30, 35));
    check('with alpha lock Lasso erase takes nothing away', await pixel(15, 20) === '255,0,0,255');

    // A hidden layer is refused.
    await fresh(paint); await choose('lasso-fill');
    await page.evaluate(() => paintApp.doc.setLayer(paintApp.doc.activeLayerId, { visible: false })); history = await undoCount();
    await outline(square(10, 10, 30, 30));
    check('a hidden layer is not drawn on', await pixel(20, 20) === '0,255,0,255' && await undoCount() === history);
    await page.evaluate(() => paintApp.doc.setLayer(paintApp.doc.activeLayerId, { visible: true }));

    // A selection limits the tool, takes the paint and stays as it was.
    await fresh(); await choose('lasso-fill');
    await page.evaluate(() => paintApp.doc.selectRect(20, 10, 20, 20)); await frame();
    const kept = () => page.evaluate(() => { const d = paintApp.doc; if (!d.selection) return null; const b = d.getSelectionGeometry().bounds;
      return { x: b.x, y: b.y, width: b.width, height: b.height, pixel: [...d.selection.canvas.getContext('2d').getImageData(5, 5, 1, 1).data].join(), corner: [...d.selection.canvas.getContext('2d').getImageData(15, 5, 1, 1).data].join() }; });
    check('choosing the tool keeps an existing selection', (await kept())?.width === 20);
    const selectedHistory = await undoCount();
    await outline(square(10, 5, 30, 25));
    const limited = await kept();
    check('an outline over a selection fills only inside it and the selection stays', limited && limited.x === 20 && limited.width === 20 && limited.pixel === '255,0,0,255' && limited.corner === '0,0,0,0', limited);
    await page.evaluate(() => paintApp.doc.deselect()); await frame();
    check('the fill is in the layer once the selection is put down, and nothing outside it', await pixel(25, 15) === '255,0,0,255' && await pixel(15, 15) === '0,0,0,0' && await pixel(25, 27) === '0,0,0,0');
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    check('the fill and the selection are undone together', await pixel(25, 15) === '0,0,0,0' && await undoCount() <= selectedHistory);
    await fresh(); await page.evaluate(() => paintApp.doc.selectRect(20, 10, 20, 20)); await frame();
    await outline(square(10, 5, 30, 25), { release: false }); await page.keyboard.press('Escape'); await page.mouse.up(); await frame();
    check('Escape while drawing over a selection leaves the selection as it was', (await kept())?.x === 20 && (await kept()).pixel === '0,0,0,0');

    // A selection that was moved takes the paint where it is now.
    await fresh(paint); await choose('lasso-erase');
    await page.evaluate(() => { const d = paintApp.doc; d.selectRect(5, 5, 20, 20); d.translateSelection(25, 10); }); await frame();
    await outline(square(25, 10, 45, 30));
    const moved = await page.evaluate(() => { const d = paintApp.doc, c = d.selection.canvas.getContext('2d'), at = (x, y) => [...c.getImageData(x, y, 1, 1).data].join(), under = [...d.activeLayer.canvas.getContext('2d').getImageData(35, 20, 1, 1).data].join();
      return { inside: at(5, 5), beyond: at(17, 5), under, x: d.getSelectionGeometry().bounds.x }; });
    check('an outline over a moved selection clears it where it lies now, and the picture under it stays', moved.inside === '0,0,0,0' && moved.beyond === '0,255,0,255' && moved.under === '0,255,0,255' && moved.x === 30, moved);

    // A mask: painting hides and clearing shows.
    await fresh(paint); await choose('lasso-fill');
    await page.evaluate(() => { const d = paintApp.doc; d.addLayerMask(d.activeLayerId); d.maskEditing = true; }); await frame();
    const maskAlpha = (x, y) => page.evaluate(([x, y]) => paintApp.doc.activeLayer.mask.getContext('2d').getImageData(x, y, 1, 1).data[3], [x, y]);
    await outline(square(10, 10, 30, 30));
    check('on a mask Lasso fill hides the outlined pixels and leaves the picture alone', await maskAlpha(20, 20) === 255 && await maskAlpha(5, 5) === 0 && await pixel(20, 20) === '0,255,0,255');
    await choose('lasso-erase'); await outline(square(15, 15, 25, 25));
    check('on a mask Lasso erase shows them again', await maskAlpha(20, 20) === 0 && await maskAlpha(12, 12) === 255);

    await page.evaluate(() => paintApp.doc.selectRect(5, 5, 20, 20)); await choose('lasso-fill');
    const onMask = async () => [await maskAlpha(7, 12), await maskAlpha(28, 35), await page.evaluate(() => paintApp.doc.selection?.canvas.width ?? 0)];
    await outline(square(2, 8, 35, 38)); const once = await onMask();
    await outline(square(2, 8, 36, 39)); const twice = await onMask();
    check('on a mask a selection limits every outline and stays', [once, twice].every(([within, beyond, width]) => within === 255 && beyond === 0 && width === 20), { once, twice });

    // The outline shows on light and on dark pictures.
    for (const [name, color] of [['light', '#ffffff'], ['dark', '#101010']]) {
      await fresh(`(d) => { d.begin("art"); const c = d.activeLayer.canvas.getContext("2d"); c.fillStyle = "${color}"; c.fillRect(0, 0, 60, 40); d.commit(); }`); await choose('lasso-fill');
      await outline(square(10, 10, 40, 30), { release: false });
      const seen = await page.evaluate(() => { const canvas = document.querySelector('#overlay'), data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let light = 0, dark = 0, any = 0; for (let i = 0; i < data.length; i += 4) { if (data[i + 3]) any++; if (data[i + 3] > 200 && data[i] > 230) light++; else if (data[i + 3] > 200 && data[i] < 190) dark++; } return { light, dark, any, w: canvas.width, h: canvas.height, tool: paintApp.state.tool }; });
      await page.mouse.up(); await frame();
      check(`the outline has a light and a dark line, so it shows on a ${name} picture`, seen.light > 20 && seen.dark > 10, seen);
    }

    // A custom shortcut in the real dialog, in a context of its own so that no saved shortcut reaches the other checks.
    const context = await page.context().browser().newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 1 });
    try {
      const other = await context.newPage();
      await other.goto(page.url()); await other.waitForFunction(() => window.paintApp && document.querySelector('#sj-palette'));
      await other.locator('[data-menu="sj"]').click(); await other.locator('#menu [data-command="custom-shortcuts"]').click();
      const dialog = other.locator('#dialog');
      await dialog.locator('.shortcut-rows').waitFor();
      for (const [target, press] of [['tool:lasso-fill', 'Alt+j'], ['tool:lasso-erase', 'Alt+k']]) {
        const index = await dialog.locator('.shortcut-row').count();
        await dialog.locator('#shortcut-add').click(); await dialog.locator('.shortcut-row').nth(index).locator('select').selectOption(target);
        await dialog.locator('.shortcut-row').nth(index).locator('.shortcut-key').click(); await other.keyboard.press(press);
      }
      await dialog.locator('button[type=submit]').click(); await dialog.waitFor({ state: 'hidden' });
      await other.locator('#overlay').focus(); await other.keyboard.press('Alt+j');
      const first = await other.evaluate(() => paintApp.state.tool);
      await other.keyboard.press('Alt+k');
      check('both tools can be given a custom shortcut', first === 'lasso-fill' && await other.evaluate(() => paintApp.state.tool) === 'lasso-erase', first);
    } finally { await context.close(); }
  } finally {
    await page.mouse.up(); await page.keyboard.press('Escape');
    await page.locator('[data-action="sj-customize"]').first().click();
    for (const id of ['lasso-fill', 'lasso-erase']) await page.locator(`#dialog input[name="bar.${id}"]`).uncheck();
    await page.locator('#dialog button[type="submit"]').click();
    await page.evaluate(async initial => { await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
      if (initial.stored === null) localStorage.removeItem('sj-tools'); else localStorage.setItem('sj-tools', initial.stored); }, initial);
    await frame();
  }
}
