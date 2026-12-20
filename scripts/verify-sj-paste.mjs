// Large paste: an image that does not fit the document limits is offered at the largest size that fits.
export async function verifySjPaste(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const engine = await page.evaluate(async () => {
      const { PaintDocument, PAINT_LIMITS } = await import('/src/engine.js');
      const d = new PaintDocument(100, 100);
      const { maxDimension, maxPixels } = PAINT_LIMITS, side = Math.ceil(Math.sqrt(maxPixels));
      // Only sizes are compared here, so no picture of these sizes is made.
      const wide = d.pasteScale(maxDimension + 5000, 100), area = d.pasteScale(side + 1000, side + 1000);
      // As many layers as a drawing may have, at a size where they alone are past the memory limit.
      const full = new PaintDocument(100, 100); full.layers = Array(PAINT_LIMITS.maxLayers).fill(full.layers[0]); full.width = full.height = Math.floor(Math.sqrt(maxPixels));
      return { none: full.pasteScale(5000, 4000), fits: d.pasteScale(8000, 6000), wide, wideWidth: Math.floor((maxDimension + 5000) * wide), area, areaPixels: Math.floor((side + 1000) * area) * Math.floor((side + 1000) * area), maxDimension, maxPixels,
        huge: d.pasteScale(1e6, 1e6) };
    });
    // A paste kept in main memory is sent to the graphics card again in every frame of a drag.
    const places = await page.evaluate(async () => {
      const { readImageFile } = await import('/src/files.js'), c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30);
      const blob = await new Promise(resolve => c.toBlob(resolve)), inMemory = async options => (await readImageFile(blob, options)).canvas.getContext('2d').getContextAttributes().willReadFrequently;
      return { pasted: await inMemory({ oversize: true }), opened: await inMemory() };
    });
    check('a pasted picture of ordinary size stays on the graphics card and an opened one in main memory', places.pasted === false && places.opened === true, places);
    check('the engine fits a large picture and reports the largest scale for one past the side or area limit', engine.fits === 1 &&
      engine.wide < 1 && engine.wideWidth <= engine.maxDimension && engine.wideWidth > engine.maxDimension * 0.95 &&
      engine.area < 1 && engine.areaPixels <= engine.maxPixels && engine.areaPixels > engine.maxPixels * 0.9 && engine.huge > 0, engine);
    check('the engine reports no scale when the layers leave no room for a paste', engine.none === 0, engine.none);

    // A picture is pasted from a stand-in clipboard that holds this PNG.
    const stage = (width, height) => page.evaluate(async ({ width, height }) => {
      const big = document.createElement('canvas'); big.width = width; big.height = height;
      const c = big.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(0, 0, width, height); c.fillStyle = '#0000ff'; c.fillRect(width - 10, height - 10, 10, 10);
      const blob = await new Promise(resolve => big.toBlob(resolve, 'image/png'));
      big.width = big.height = 0;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: ['image/png'], getType: async () => blob }], write: async () => {} } });
    }, { width, height });
    const floating = () => page.evaluate(() => { const s = paintApp.doc.selection; return s && { width: s.canvas.width, height: s.canvas.height, doc: [paintApp.doc.width, paintApp.doc.height],
      corner: [...s.canvas.getContext('2d').getImageData(s.canvas.width - 5, s.canvas.height - 5, 1, 1).data].join(), origin: [...s.canvas.getContext('2d').getImageData(5, 5, 1, 1).data].join() }; });
    for (const [label, prepare] of [['a new drawing', () => paintApp.doc.newDocument(1152, 648)], ['a drawing that already has content', () => { const d = paintApp.doc; d.newDocument(1152, 648); d.fill(30, 30, '#00aa00'); if (!d.canUndo) throw new Error('The content fixture was not drawn.'); }]]) {
      await page.evaluate(prepare);
      await stage(8000, 6000);
      await page.evaluate(() => paintApp.actions.paste()); await frame();
      const result = await floating(), dialog = await page.locator('#dialog[open]').count();
      check(`an 8000 x 6000 image pastes at full size into ${label} with no dialog`, dialog === 0 && result?.width === 8000 && result.height === 6000 && result.origin === '255,0,0,255' && result.corner === '0,0,255,255', { result, dialog });
      await page.evaluate(() => { paintApp.doc.cancelSelection(); });
    }

    // A PNG past the side limit is built by hand, since no canvas can hold it. It must reach the Paste smaller offer.
    const wideWidth = await page.evaluate(async () => {
      const { PAINT_LIMITS } = await import('/src/engine.js');
      const width = PAINT_LIMITS.maxDimension + 5000, height = 100, row = new Uint8Array(1 + width * 4);
      for (let x = 0; x < width; x++) row.set([255, 0, 0, 255], 1 + x * 4);
      const raw = new Uint8Array(row.length * height); for (let y = 0; y < height; y++) raw.set(row, y * row.length);
      const zipped = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
      const crc = bytes => { let c = 0xffffffff; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
      const chunk = (type, data) => { const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer); view.setUint32(0, data.length);
        out.set([...type].map(ch => ch.charCodeAt(0)), 4); out.set(data, 8); view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length))); return out; };
      const header = new Uint8Array(13), hv = new DataView(header.buffer); hv.setUint32(0, width); hv.setUint32(4, height); header.set([8, 6, 0, 0, 0], 8);
      const blob = new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', header), chunk('IDAT', zipped), chunk('IEND', new Uint8Array(0))], { type: 'image/png' });
      paintApp.doc.newDocument(1152, 648);
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: ['image/png'], getType: async () => blob }], write: async () => {} } });
      return width;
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
    check('pasting an image past the side limit offers a smaller size, and Cancel leaves the picture alone', new RegExp(`${wideWidth} × 100`).test(offer) && /Paste smaller/.test(offer) && !cancelled.selection, { offer, cancelled });
    check('accepting the offer pastes the image scaled down with its proportions kept', accepted && accepted.width < wideWidth && Math.abs(accepted.width / accepted.height - wideWidth / 100) < 5 && accepted.pixel === '255,0,0,255', accepted);
  } finally {
    await page.evaluate(async ({ project, state }) => { document.querySelector('#dialog[open]')?.close(); await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.doc.markSaved(); }, initial);
  }
}
