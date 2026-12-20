// Panels docked at the same edge share its whole length, whatever sizes they had before.
export async function verifyPanelDocks(page, check) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
  try {
    const target = await context.newPage(); await target.goto(page.url());
    await target.locator('#overlay').waitFor();
    await checkDocks(target, check);
  } finally { await context.close(); }
}

async function checkDocks(page, check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const shown = async (selector, action, wanted) => {
    if (await page.locator(selector).isVisible() !== wanted) await page.evaluate(name => document.querySelector(`[data-action="${name}"]`).click(), action);
    await frame();
  };
  // The part of the right dock that its panels and dividers cover, from 0 to 1.
  const filled = () => page.evaluate(() => {
    const dock = document.querySelector('[data-dock="right"]'), box = dock.getBoundingClientRect();
    const parts = [...dock.children].filter(el => !el.hidden && !el.classList.contains('pane-depth'));
    return (Math.max(...parts.map(el => el.getBoundingClientRect().bottom)) - box.top) / box.height;
  });
  const height = async selector => (await page.locator(selector).boundingBox()).height;
  const whole = share => Math.abs(share - 1) < .005;

  await shown('#layers-panel', 'layers', true);
  await shown('#sj-palette', 'sj-palette', true);
  if (await page.locator('#sj-palette.floating-pane').count()) await page.locator('#sj-palette .pane-toggle').click();
  await frame();
  check('Layers and the palette fill the right dock', whole(await filled()), await filled());

  const divider = page.locator('[data-dock="right"] .pane-split:not(.pane-depth)').first();
  const bar = await divider.boundingBox(), x = bar.x + bar.width / 2, y = bar.y + bar.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x, y - 150, { steps: 4 }); await page.mouse.up(); await frame();
  const small = await height('#layers-panel'), tall = await height('#sj-palette');
  check('Dragging the divider makes Layers smaller than the palette and leaves no gap', small < tall * .7 && whole(await filled()), { small, tall, filled: await filled() });

  await page.locator('#sj-palette .pane-toggle').click(); await frame();
  check('Layers takes the whole dock when the palette floats', whole(await filled()), await filled());

  await page.locator('#sj-palette .pane-toggle').click(); await frame();
  check('The divider position returns with the palette', Math.abs(await height('#layers-panel') - small) < 2, { small, now: await height('#layers-panel') });

  await shown('#sj-palette', 'sj-palette', false);
  check('Layers takes the whole dock when the palette closes', whole(await filled()), await filled());
  await page.screenshot({ path: 'output/panel-dock-alone.png' });
  await page.reload(); await page.locator('#overlay').waitFor(); await frame();
  check('Layers still takes the whole dock after a restart', await page.locator('#layers-panel').isVisible() && whole(await filled()), await filled());
}
