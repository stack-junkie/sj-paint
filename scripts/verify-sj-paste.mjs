// Large paste: an image that does not fit the document limits is offered at the largest size that fits.
export async function verifySjPaste(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const engine = await page.evaluate(async () => {
      const { PaintDocument, PAINT_LIMITS } = await import('/src/engine.js');
      const d = new PaintDocument(6000, 4000); d.addLayer('Upper');
      const fits = d.pasteScale(100, 100), scale = d.pasteScale(5000, 4000);
      const width = Math.floor(5000 * scale), height = Math.floor(4000 * scale);
      let full = ''; const big = document.createElement('canvas'); big.width = 5000; big.height = 4000;
      try { d.pasteCanvas(big); } catch (error) { full = error.name; }
      const small = document.createElement('canvas'); small.width = width; small.height = height;
      d.pasteCanvas(small);
      const pasted = d.selection && d.selection.canvas.width === width;
      const used = 6000 * 4000 * 2 * 4 + width * height * 5;
      const packed = new PaintDocument(8192, 4096); packed.addLayer('Upper');
      return { fits, scale, width, height, full, pasted, slack: (PAINT_LIMITS.maxDocumentBytes - used) / PAINT_LIMITS.maxDocumentBytes, none: packed.pasteScale(5000, 4000) };
    });
    check('the engine reports the largest scale at which a pasted image fits the document limits', engine.fits === 1 && engine.scale > 0 && engine.scale < 1 && engine.full === 'RangeError' && engine.pasted &&
      engine.slack >= 0 && engine.slack < 0.03 && engine.none === 0, engine);

    await page.evaluate(async () => {
      const d = paintApp.doc; d.newDocument(6000, 4000); d.addLayer('Upper');
      const big = document.createElement('canvas'); big.width = 5000; big.height = 4000;
      const c = big.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(0, 0, 5000, 4000);
      const blob = await new Promise(resolve => big.toBlob(resolve, 'image/png'));
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: ['image/png'], getType: async () => blob }], write: async () => {} } });
    });
    const paste = page.evaluate(() => paintApp.actions.paste());
    await page.locator('#dialog[open]').waitFor();
    const offer = await page.locator('#dialog').innerText();
    await page.locator('#dialog-cancel').click(); await paste; await frame();
    const cancelled = await page.evaluate(() => ({ selection: Boolean(paintApp.doc.selection), undo: paintApp.doc.canUndo }));
    const again = page.evaluate(() => paintApp.actions.paste());
    await page.locator('#dialog[open]').waitFor();
    await page.locator('#dialog button[type="submit"]').click(); await again; await frame();
    const accepted = await page.evaluate(() => { const s = paintApp.doc.selection; return s && { width: s.canvas.width, height: s.canvas.height, pixel: [...s.canvas.getContext('2d').getImageData(5, 5, 1, 1).data].join() }; });
    check('pasting an image that is too large offers a smaller size, and Cancel leaves the picture alone', /5000 × 4000/.test(offer) && /Paste smaller/.test(offer) && !cancelled.selection, { offer, cancelled });
    check('accepting the offer pastes the image scaled down with its proportions kept', accepted && accepted.width < 5000 && Math.abs(accepted.width / accepted.height - 1.25) < 0.01 && accepted.pixel === '255,0,0,255', accepted);
  } finally {
    await page.evaluate(async ({ project, state }) => { document.querySelector('#dialog[open]')?.close(); await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.doc.markSaved(); }, initial);
  }
}
