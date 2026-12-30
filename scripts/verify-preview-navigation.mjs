export async function verifyPreviewNavigation(page, check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const source = await page.evaluate(() => ({ project: paintApp.doc.serialize(), zoom: paintApp.state.zoom }));
  const open = async id => {
    await page.evaluate(id => { paintApp.actions['fx-' + id](); }, id);
    await page.locator('#fx-after').waitFor(); await frame();
  };
  const close = () => page.locator('#dialog-cancel').click();
  const before = page.locator('#fx-before'), after = page.locator('#fx-after');
  try {
    await page.evaluate(() => {
      const d = paintApp.doc; d.newDocument(900, 1600); d.begin('Portrait');
      const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = '#b13428'; c.fillRect(0, 0, 900, 1600);
      c.fillStyle = '#2a55ad'; c.fillRect(450, 0, 450, 1600);
      d.commit(); d.markSaved();
    });
    await open('color-balance');
    const start = await before.boundingBox();
    const x = Math.round(start.x + start.width * .65), y = Math.round(start.y + start.height * .35);
    await page.mouse.move(x, y); await page.mouse.wheel(0, -120); await frame();
    const zoomed = await before.boundingBox(), other = await after.boundingBox();
    check('The wheel enlarges both portrait previews around the same point', zoomed.width > start.width &&
      Math.abs(zoomed.width - other.width) < 1 && Math.abs(zoomed.y - other.y) < 1 &&
      Math.abs(zoomed.x + (x - start.x) * zoomed.width / start.width - x) < 1, { start, zoomed, other });
    const drag = async (ax, ay, dx, dy) => {
      await page.mouse.move(ax, ay); await page.mouse.down();
      await page.mouse.move(ax + dx, ay + dy, { steps: 4 }); await page.mouse.up(); await frame();
    };
    await drag(other.x + other.width / 2, y, 20, 0);
    const moved = await before.boundingBox(), movedAfter = await after.boundingBox();
    check('Dragging After pans both previews by the same amount', Math.abs(moved.x - zoomed.x - 20) < 1 &&
      Math.abs(movedAfter.x - other.x - 20) < 1, { moved, movedAfter });
    await page.locator('#dialog .fx-slider input[type=number]').first().fill('25'); await frame();
    check('An adjustment keeps the comparison in place', Math.abs((await after.boundingBox()).x - movedAfter.x) < 1 &&
      await page.evaluate(() => document.querySelector('#fx-before').toDataURL() !== document.querySelector('#fx-after').toDataURL()));
    await page.locator('#fx-zoom').click(); await frame();
    const fit = await before.boundingBox();
    check('Fit restores the whole image', Math.abs(fit.width - start.width) < 1 && Math.abs(fit.x - start.x) < 1 && Math.abs(fit.y - start.y) < 1);
    await page.getByRole('button', { name: 'Expand', exact: true }).click(); await frame();
    check('Expand gives the portrait more room', (await after.boundingBox()).height > start.height * 1.2);
    await page.getByRole('button', { name: 'Restore', exact: true }).click(); await frame();
    await close();
    await open('replace-color');
    const originalColor = await page.locator('#dialog [name=from]').inputValue();
    await page.getByRole('button', { name: 'Zoom preview in' }).click(); await frame();
    const pane = await page.locator('.preview-pane').first().boundingBox();
    const cx = pane.x + pane.width / 2, cy = pane.y + pane.height / 2;
    await drag(cx, cy, -30, 0);
    check('Panning Before does not sample a color', await page.locator('#dialog [name=from]').inputValue() === originalColor);
    await page.mouse.click(cx - 15, cy);
    check('Sampling after a pan uses the source under the pointer', await page.locator('#dialog [name=from]').inputValue() === '#2a55ad');
    await close();
    check('Preview navigation leaves the drawing and editor zoom alone', await page.evaluate(z =>
      !paintApp.doc.dirty && paintApp.state.zoom === z, source.zoom));
  } finally {
    if (await page.locator('#dialog[open]').count()) await close();
    await page.evaluate(async s => { await paintApp.doc.load(s.project); paintApp.setZoom(s.zoom); }, source);
  }
}
