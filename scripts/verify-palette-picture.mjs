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
