// Palette from picture and brush colors from the palette, through the public controls.
export async function verifyPalettePicture(page, check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), colors: localStorage.getItem('sj-active-palette') }));
  try {
    await page.evaluate(() => {
      const { doc } = paintApp;
      doc.newDocument(32, 24);
      const context = doc.activeLayer.canvas.getContext('2d');
      for (const [x, color] of [[0, '#ff0000'], [8, '#00aa00'], [16, '#0000ff']]) { context.fillStyle = color; context.fillRect(x, 0, 8, 24); }
      paintApp.actions['palette-from-picture']();
    });
    await page.locator('#dialog[open] [name=kind]').selectOption('exact');
    await page.locator('#pal-preview strong, #pal-preview .pal-loose span').first().waitFor();
    const found = await page.locator('#pal-preview .pal-loose span').evaluateAll(spans => spans.map(span => span.title.toLowerCase()));
    check('Palette from picture lists the exact colors of the drawing', ['#ff0000', '#00aa00', '#0000ff'].every(color => found.includes(color)), found);
    await page.locator('#dialog [name=title]').fill('Picture test');
    await page.locator('#dialog button[type=submit]').click();
    await page.locator('#pal-grid [data-color="#ff0000"]').waitFor();
    await frame();
    const saved = await page.evaluate(() => ({ name: document.querySelector('#pal-names').value, colors: [...document.querySelectorAll('#pal-grid [data-color]')].map(b => b.dataset.color) }));
    check('the picture colors are saved as a palette', saved.name === 'Picture test' && saved.colors.includes('#00aa00') && saved.colors.includes('#0000ff'), saved);
    await page.locator('[data-pal=more]').click();
    await page.locator('[data-pal=select]').click();
    await page.locator('#pal-grid [data-color="#ff0000"]').click();
    await page.locator('#pal-grid [data-color="#0000ff"]').click();
    await page.locator('[data-pal=use]').click();
    await frame();
    const brush = await page.evaluate(() => ({ mode: document.querySelector('#pal-mode').value, label: document.querySelector('#pal-mode option[value=picked]').textContent, toast: document.querySelector('#toast').textContent }));
    check('Use for brush keeps the picked colors as the brush colors', brush.mode === 'picked' && brush.label === 'Selected colors (2)' && /Brush uses 2 selected colors/.test(brush.toast), brush);
    await page.locator('[data-pal=more]').click();
    await page.locator('#pal-mode').selectOption('paint');
    const reset = await page.evaluate(() => ({ mode: document.querySelector('#pal-mode').value, hidden: document.querySelector('#pal-mode option[value=picked]').hidden }));
    check('choosing the current color again leaves the picked colors available', reset.mode === 'paint' && !reset.hidden, reset);
    await verifyOrder(page, check, frame);
    if (await page.locator('#pal-more').isHidden()) await page.locator('[data-pal=more]').click();
    await page.locator('[data-pal=delete]').click();
    await page.locator('#dialog button[type=submit]').click();
    await frame();
  } finally {
    await page.evaluate(async ({ project, colors }) => {
      document.querySelector('#sj-palette').hidden = true;
      if (colors === null) localStorage.removeItem('sj-active-palette'); else localStorage.setItem('sj-active-palette', colors);
      // Wait for the drawing to be back before the next check takes its own copy of it.
      await paintApp.doc.load?.(project);
    }, initial);
  }
}

// The Order menu, dragging swatches and rows, and Arrange colors.
async function verifyOrder(page, check, frame) {
  const dialogRows = () => page.locator('.pal-group').evaluateAll(groups => groups.map(group => [...group.querySelectorAll('[data-at]')].map(cell => cell.title.toLowerCase()).join(' ')));
  const order = page.locator('.pal-arrange select');
  const panelColors = () => page.evaluate(() => [...document.querySelectorAll('#pal-grid [data-color]')].map(button => button.dataset.color).join(' '));
  const center = async selector => { const box = await page.locator(selector).boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  const drag = async (from, to, release = true) => {
    await page.mouse.move(...(await center(from)));
    await page.mouse.down();
    await page.mouse.move(...(typeof to === 'string' ? await center(to) : to), { steps: 5 });
    if (release) await page.mouse.up();
  };
  await page.evaluate(() => {
    const { doc } = paintApp, context = doc.activeLayer.canvas.getContext('2d');
    ['#b5d1ff', '#8d2d48', '#0e1a30', '#ffffff', '#240a13', '#3b82f6', '#000000', '#f5c5cc'].forEach((color, i) => { context.fillStyle = color; context.fillRect(i * 4, 0, 4, 24); });
    paintApp.actions['palette-from-picture']();
  });
  await page.locator('#dialog[open] [name=kind]').selectOption('exact');
  await page.locator('.pal-group').first().waitFor();
  const sorted = ['#000000 #ffffff', '#240a13 #8d2d48 #f5c5cc', '#0e1a30 #3b82f6 #b5d1ff'];
  check('Palette from picture starts sorted by color, with one row per color', await order.inputValue() === 'color' && (await dialogRows()).join() === sorted.join(), await dialogRows());

  await page.locator('[data-at="1,0"]').click();
  await drag('[data-at="1,0"]', '[data-at="1,2"]', false);
  const line = await page.locator('.pal-drop').isVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  const escaped = await page.locator('#dialog[open]').count() === 1 && (await dialogRows()).join() === sorted.join();
  await drag('[data-at="1,0"]', [5, 5]);
  check('a click, Escape during a drag and a drop outside the swatches change nothing', line && escaped && await order.inputValue() === 'color' && (await dialogRows()).join() === sorted.join(), { line, escaped, rows: await dialogRows() });

  await drag('[data-at="2,0"]', '[data-at="1,1"]');
  const swatchMoved = await dialogRows();
  await drag('[data-grip="0"]', '[data-grip="2"]');
  const rowMoved = await dialogRows();
  check('dragging moves a swatch or a whole row and switches to Custom', await order.inputValue() === 'custom' && swatchMoved[1] === '#240a13 #0e1a30 #8d2d48 #f5c5cc' && rowMoved.join() === [swatchMoved[1], swatchMoved[2], swatchMoved[0]].join(), { swatchMoved, rowMoved });

  await page.locator('[data-at="0,1"]').focus();
  await page.keyboard.press('ArrowRight');
  const keyed = { rows: await dialogRows(), at: await page.evaluate(() => document.activeElement.dataset.at), spoken: await page.locator('.pal-spoken').textContent() };
  check('arrow keys move the focused swatch, keep it focused and say where it is', keyed.rows[0] === '#240a13 #8d2d48 #0e1a30 #f5c5cc' && keyed.at === '0,2' && keyed.spoken === '#0E1A30, 3 of 4, row 1 of 3', keyed);

  await page.locator('#dialog [name=title]').fill('Order test');
  await page.locator('#dialog button[type=submit]').click();
  await page.locator('#pal-grid [data-color="#f5c5cc"]').waitFor();
  const saved = await panelColors();
  check('the custom order is saved', saved === keyed.rows.join(' '), saved);

  if (await page.locator('#pal-more').isHidden()) await page.locator('[data-pal=more]').click();
  await page.locator('[data-pal=arrange]').click();
  const unchanged = await order.inputValue() === 'found' && await page.locator('#dialog button[type=submit]').isDisabled();
  await order.selectOption('color');
  await page.locator('#dialog button[type=submit]').click();
  await page.waitForFunction(colors => [...document.querySelectorAll('#pal-grid [data-color]')].map(button => button.dataset.color).join(' ') === colors, sorted.join(' '));
  await page.locator('[data-pal=undo]').click();
  await page.waitForFunction(colors => [...document.querySelectorAll('#pal-grid [data-color]')].map(button => button.dataset.color).join(' ') === colors, saved);
  check('Arrange colors sorts a saved palette and Undo palette edit restores it', unchanged, unchanged);
  await frame();

  if (await page.locator('#pal-more').isHidden()) await page.locator('[data-pal=more]').click();
  await page.locator('[data-pal=delete]').click();
  await page.locator('#dialog button[type=submit]').click();
  await page.locator('#pal-grid [data-color="#00aa00"]').waitFor();
}
