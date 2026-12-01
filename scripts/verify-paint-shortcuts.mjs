// Paint conventions: Shift+click a swatch sets Color 2, Ctrl+B/I/U format the
// focused text draft, and F12 opens Save as.
export async function verifyPaintShortcuts(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const state = () => page.evaluate(() => ({ ...paintApp.state }));
  try {
    await page.evaluate(() => { paintApp.doc.newDocument(300, 200); paintApp.setZoom(1); });
    const before = await state();
    await page.locator('[data-color="#22b14c"]').first().click({ modifiers: ['Shift'] });
    const shifted = await state();
    check('Shift+click on a swatch sets Color 2 and keeps Color 1', shifted.secondary === '#22b14c' && shifted.primary === before.primary, shifted);
    await page.locator('[data-color="#3f48cc"]').first().click();
    const plain = await state();
    check('plain click on a swatch still sets Color 1', plain.primary === '#3f48cc' && plain.secondary === '#22b14c', plain);

    await page.getByRole('button', { name: 'Text', exact: true }).click();
    const paper = await page.locator('#overlay').boundingBox();
    await page.mouse.click(paper.x + 40, paper.y + 40);
    const editor = page.getByRole('textbox', { name: 'Text on canvas' });
    await editor.pressSequentially('ab');
    for (const key of ['b', 'i', 'u']) await page.keyboard.press(`Control+${key}`);
    await frame();
    const formatted = await page.evaluate(() => ({ bold: paintApp.state.bold, italic: paintApp.state.italic, underline: paintApp.state.underline,
      value: document.querySelector('.text-editor')?.value, focused: document.activeElement === document.querySelector('.text-editor'),
      pressed: ['bold', 'italic', 'underline'].map(name => document.querySelector(`[data-action="${name}"]`).getAttribute('aria-pressed')) }));
    check('Ctrl+B, Ctrl+I and Ctrl+U format the text draft without leaving it', formatted.bold && formatted.italic && formatted.underline &&
      formatted.value === 'ab' && formatted.focused && formatted.pressed.every(value => value === 'true'), formatted);
    await page.keyboard.press('Control+b'); await frame();
    check('Ctrl+B toggles bold off again', await page.evaluate(() => !paintApp.state.bold && paintApp.state.italic), null);
    await page.keyboard.press('Escape'); await frame();
    await page.locator('#overlay').focus();
    const inverted = await page.evaluate(() => paintApp.doc._undo.length);
    check('canceled text draft leaves no history', inverted === 0, inverted);

    await page.keyboard.press('F12');
    await page.getByRole('heading', { name: 'Save image' }).waitFor();
    check('F12 opens Save as', true, null);
    await page.keyboard.press('Escape'); await frame();
  } finally {
    await page.evaluate(async initial => {
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    await frame();
  }
}
