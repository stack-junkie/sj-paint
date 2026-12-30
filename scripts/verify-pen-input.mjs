export async function verifyPenInput(parent, check) {
  const context = await parent.context().browser().newContext({ viewport: { width: 860, height: 690 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    await page.goto(parent.url());
    const open = async () => {
      await page.locator('.menubar [data-action=settings]').click();
      await page.locator('.pen-settings summary').click();
      await page.locator('.pen-grid').scrollIntoViewIfNeeded();
    };
    const input = name => page.locator('[name=pen-' + name + ']');
    await open();
    await input('response').fill('90');
    await page.locator('#dialog-cancel').click();
    await open();
    check('Cancelling keeps the linear pressure curve', await input('response').inputValue() === '50', {});
    await input('response').fill('100'); await input('tilt').fill('85');
    const box = await page.locator('.pen-grid canvas').boundingBox();
    await page.mouse.move(box.x + 15, box.y + 30); await page.mouse.down();
    await page.mouse.move(box.x + box.width - 20, box.y + 55, { steps: 14 }); await page.mouse.up();
    const ink = () => page.locator('.pen-grid canvas').evaluate(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(n => n));
    check('The test pad draws without modifying the document', await ink() && await page.evaluate(() => !paintApp.doc.dirty), {});
    for (const theme of ['dark', 'light']) {
      await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
      await page.screenshot({ path: 'output/pen-' + theme + '.png' });
    }
    await page.locator('.pen-grid button').click();
    check('Clearing the test pad removes the sample', !await ink(), {});
    await page.locator('#dialog button[type=submit]').click();
    await page.reload(); await open();
    check('Pen preferences persist', await input('response').inputValue() === '100' && await input('tilt').inputValue() === '85', {});
    await page.locator('#dialog-cancel').click();
    const values = await page.evaluate(async () => {
      const { penPressure } = await import('/src/pen-input.js');
      const sample = { pointerType: 'pen', pressure: .25, tiltX: 45, tiltY: 0 };
      return [penPressure(sample, 50, 0), penPressure(sample, 100, 0), penPressure(sample, 0, 0), penPressure(sample, 50, 100),
        penPressure({ ...sample, pointerType: 'mouse' }, 100, 100), penPressure({ ...sample, pressure: 0 }, 100, 100)];
    });
    check('Pressure changes smoothly with curve and tilt while the mouse stays at half pressure',
      values.join() === '0.25,0.5,0.0625,0.625,0.5,0', values);
  } finally { await context.close(); }
}
