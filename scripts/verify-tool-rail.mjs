// Size, Opacity and Tolerance sliders on the left edge of the canvas, the live
// brush preview and eraser opacity, through the public controls.
export async function verifyToolRail(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const slide = (selector, value) => page.locator(selector).evaluate((input, value) => {
    input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
  }, String(value));
  const tool = async name => {
    if (name === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    else await page.locator(`[data-tool="${name}"]`).first().click();
    await frame();
  };
  try {
    await page.evaluate(() => { paintApp.doc.newDocument(200, 160); paintApp.setZoom(1); });
    await tool('brush');
    const layout = await page.evaluate(() => {
      const box = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
      const visible = selector => { const e = document.querySelector(selector); return !!e && e.getClientRects().length > 0; };
      return { rail: box('#tool-rail'), viewport: box('#viewport'), workspace: box('.workspace'), size: box('#size'), opacity: box('#opacity'),
        inWorkspace: !!document.querySelector('.workspace > #tool-rail'), contextbar: visible('.contextbar'),
        sizeShown: visible('#size'), opacityShown: visible('#opacity'), toleranceShown: visible('#tolerance') };
    });
    check('tool sliders sit on the left edge of the canvas workspace', layout.inWorkspace && layout.rail.left === layout.workspace.left &&
      layout.rail.right <= layout.viewport.left + .5 && layout.rail.top >= layout.workspace.top - .5 && layout.rail.bottom <= layout.workspace.bottom + .5, layout);
    check('Size and Opacity sliders are vertical and the old bar is gone for brushes', layout.sizeShown && layout.opacityShown && !layout.toleranceShown &&
      layout.size.height > layout.size.width * 2 && layout.opacity.height > layout.opacity.width * 2 && !layout.contextbar, layout);

    await page.locator('#size').focus(); await slide('#size', 20);
    await page.keyboard.press('ArrowUp'); await frame();
    const up = await page.evaluate(() => ({ size: paintApp.state.size, number: document.querySelector('#size-number').value }));
    check('Arrow Up raises the vertical Size slider', up.size === 21 && up.number === '21', up);

    await tool('fill');
    const fill = await page.evaluate(() => ['#size', '#opacity', '#tolerance'].map(s => document.querySelector(s).getClientRects().length > 0));
    check('Fill shows the Tolerance slider in the rail', fill[2] && fill[1], fill);
    await tool('text');
    const text = await page.evaluate(() => ({ bar: document.querySelector('.contextbar').getClientRects().length > 0,
      font: document.querySelector('#font').getClientRects().length > 0, opacity: document.querySelector('#opacity').getClientRects().length > 0 }));
    check('Text keeps its formatting bar under the ribbon', text.bar && text.font && !text.opacity, text);

    // Live preview while a slider moves.
    await tool('brush');
    await page.evaluate(() => paintApp.setZoom(2)); await frame();
    await page.locator('#primary').evaluate(() => { paintApp.state.primary = '#ff0000'; });
    await slide('#size', 40); await slide('#opacity', 50); await frame();
    const preview = await page.evaluate(() => {
      const e = document.querySelector('#brush-preview'), r = e.getBoundingClientRect(), v = document.querySelector('#viewport').getBoundingClientRect(), style = getComputedStyle(e);
      return { hidden: e.hidden, width: r.width, height: r.height, centerX: r.left + r.width / 2 - (v.left + v.width / 2), centerY: r.top + r.height / 2 - (v.top + v.height / 2),
        background: style.backgroundColor, opacity: style.opacity, radius: style.borderRadius, pointer: style.pointerEvents };
    });
    check('dragging Size or Opacity previews the brush at canvas scale', !preview.hidden && preview.width === 80 && preview.height === 80 &&
      Math.abs(preview.centerX) < 12 && Math.abs(preview.centerY) < 12 && preview.background === 'rgb(255, 0, 0)' && preview.opacity === '0.5' &&
      preview.radius === '50%' && preview.pointer === 'none', preview);
    await page.waitForFunction(() => document.querySelector('#brush-preview').hidden, null, { timeout: 3000 });
    check('the slider preview goes away on its own', true);

    // Brush-size ring under the pointer.
    await page.evaluate(() => paintApp.setZoom(1)); await frame();
    const paper = await page.locator('#overlay').boundingBox();
    await page.mouse.move(paper.x + 100, paper.y + 80); await frame();
    const ring = await page.evaluate(() => { const e = document.querySelector('#brush-cursor'), r = e.getBoundingClientRect(), o = document.querySelector('#overlay').getBoundingClientRect();
      return { hidden: e.hidden, width: r.width, cx: r.left + r.width / 2 - o.left, cy: r.top + r.height / 2 - o.top }; });
    check('a ring the size of the brush follows the pointer', !ring.hidden && ring.width === 40 && Math.abs(ring.cx - 100) < 1 && Math.abs(ring.cy - 80) < 1, ring);
    await slide('#size', 60); await frame();
    const resized = await page.locator('#brush-cursor').evaluate(e => e.getBoundingClientRect().width);
    check('the pointer ring resizes with the Size slider', resized === 60, resized);
    const previousSize = page.viewportSize();
    try {
      await slide('#size', 480);
      await page.setViewportSize({width:640,height:700});
      await page.locator('[data-action="fit"]').first().click(); await frame();
      const bounds = await page.locator('#overlay').boundingBox();
      await page.mouse.move(bounds.x + bounds.width - 3, bounds.y + 10); await frame();
      const overflow = await page.locator('#viewport').evaluate(v => ({
        x:v.scrollWidth-v.clientWidth, y:v.scrollHeight-v.clientHeight,
        preview:!document.querySelector('#brush-preview').hidden,
        ring:!document.querySelector('#brush-cursor').hidden,
      }));
      check('large cursors and size previews do not add scrollbars after Fit', overflow.ring && !overflow.preview && overflow.x <= 1 && overflow.y <= 1, overflow);
    } finally {
      await page.setViewportSize(previousSize);
      await slide('#size', 60); await page.evaluate(() => paintApp.setZoom(1)); await frame();
    }
    await tool('select');
    await page.mouse.move(paper.x + 90, paper.y + 70); await frame();
    check('the pointer ring is only shown for brushes', await page.locator('#brush-cursor').evaluate(e => e.hidden));

    // Eraser opacity.
    await tool('eraser');
    const eraserStart = await page.evaluate(() => ({ value: document.querySelector('#opacity').value, shown: document.querySelector('#opacity').getClientRects().length > 0, brush: paintApp.state.opacity }));
    check('Eraser shows its own Opacity slider at 100%', eraserStart.shown && eraserStart.value === '100' && eraserStart.brush === .5, eraserStart);
    await page.evaluate(() => { const d = paintApp.doc; d.begin('fixture'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#0000ff'; c.fillRect(0, 0, 200, 160); d.commit(); });
    await slide('#size', 20); await slide('#opacity', 50); await frame();
    const alpha = (x, y) => page.evaluate(([x, y]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data], [x, y]);
    const stroke = async () => { await page.mouse.move(paper.x + 40, paper.y + 80); await page.mouse.down();
      await page.mouse.move(paper.x + 120, paper.y + 80, { steps: 8 }); await page.mouse.move(paper.x + 40, paper.y + 80, { steps: 8 }); await page.mouse.up(); await frame(); };
    await stroke();
    const once = { inside: await alpha(80, 80), outside: await alpha(80, 120), undo: await page.evaluate(() => paintApp.doc._undo.length) };
    check('a 50% eraser stroke halves alpha once even where it overlaps itself', once.inside.join() === '0,0,255,128' && once.outside.join() === '0,0,255,255' && once.undo === 2, once);
    await stroke();
    const twice = await alpha(80, 80);
    check('a second 50% eraser stroke fades the same pixels again', twice.join() === '0,0,255,64', twice);
    await page.locator('#overlay').focus(); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await frame();
    const undone = await alpha(80, 80);
    check('Undo restores each faded eraser stroke', undone.join() === '0,0,255,255', undone);
    await slide('#opacity', 100); await stroke();
    const full = await alpha(80, 80);
    check('a 100% eraser stroke still erases fully', full[3] === 0, full);
    await tool('brush');
    const back = await page.evaluate(() => ({ value: document.querySelector('#opacity').value, label: document.querySelector('#opacity-value').value, eraser: paintApp.state.eraserOpacity }));
    check('Brush and Eraser remember separate opacity', back.value === '50' && back.label === '50%' && back.eraser === 1, back);
  } finally {
    await page.evaluate(async initial => {
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    await tool(initial.state.tool);
    await frame();
  }
}
