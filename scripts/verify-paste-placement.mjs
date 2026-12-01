// Paste placement through the public Paste shortcut with a private clipboard.
// A pasted image lands at the top-left of the visible canvas. The first paste
// into an untouched new document grows the canvas to fit a larger image.
export async function verifyPastePlacement(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const paste = async (width, height, color) => {
    await page.evaluate(async ({ width, height, color }) => {
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, width, height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      Object.defineProperty(navigator, 'clipboard', { configurable: true,
        value: { read: async () => [{ types: ['image/png'], getType: async () => blob }] } });
    }, { width, height, color });
    await page.locator('#overlay').focus();
    await page.keyboard.press('Control+v');
    await page.waitForFunction(() => paintApp.doc.selection);
    await frame();
  };
  const observe = () => page.evaluate(() => {
    const d = paintApp.doc, s = d.selection, pixel = (x, y) => [...d.composite().getContext('2d').getImageData(x, y, 1, 1).data];
    return { width: d.width, height: d.height, dirty: d.dirty, undo: d._undo.length, tool: paintApp.state.tool,
      selection: s ? { x: s.x, y: s.y, width: s.width, height: s.height } : null,
      origin: d.width && d.height ? pixel(0, 0) : null, far: pixel(d.width - 1, 0), low: pixel(0, d.height - 1) };
  });
  const commit = async () => { await page.locator('#overlay').focus(); await page.keyboard.press('Control+Space'); await frame(); };
  try {
    // First paste into an untouched document grows each dimension that is too small.
    await page.evaluate(() => { paintApp.doc.newDocument(300, 200); paintApp.setZoom(1); });
    await frame();
    await paste(500, 120, '#ff0000');
    const grown = await observe();
    check('first paste into an untouched document grows the canvas to fit', grown.width === 500 && grown.height === 200 &&
      grown.selection.x === 0 && grown.selection.y === 0 && grown.selection.width === 500 && grown.selection.height === 120 &&
      grown.far[0] === 255 && grown.far[3] === 255 && grown.low.join() === '255,255,255,255' && grown.tool === 'select', grown);
    await page.keyboard.press('Escape'); await frame();
    const canceled = await observe();
    check('Escape cancels the first paste and its canvas growth without history', canceled.width === 300 && canceled.height === 200 &&
      !canceled.selection && !canceled.dirty && canceled.undo === 0, canceled);
    await paste(500, 120, '#ff0000'); await commit();
    const committed = await observe();
    await page.keyboard.press('Control+z'); await frame();
    const undone = await observe();
    await page.keyboard.press('Control+y'); await frame();
    const redone = await observe();
    check('committed first paste and canvas growth are one Undo step', committed.width === 500 && committed.undo === 1 &&
      undone.width === 300 && undone.height === 200 && undone.undo === 0 && undone.origin.join() === '255,255,255,255' &&
      redone.width === 500 && redone.far[0] === 255 && redone.far[1] === 0, { committed, undone, redone });

    // A later paste never resizes the canvas.
    await paste(900, 700, '#0000ff');
    const later = await observe();
    check('a later larger paste keeps the canvas size', later.width === 500 && later.height === 200 &&
      later.selection.width === 900 && later.selection.height === 700, later);
    await page.keyboard.press('Escape'); await frame();

    // An untouched document that already fits the image is left alone.
    await page.evaluate(() => paintApp.doc.newDocument(300, 200)); await frame();
    await paste(40, 30, '#00ff00');
    const fits = await observe();
    check('a first paste that already fits keeps the canvas size', fits.width === 300 && fits.height === 200 &&
      fits.selection.x === 0 && fits.selection.y === 0 && fits.selection.width === 40, fits);
    await page.keyboard.press('Escape'); await frame();

    // Scrolled and zoomed: the paste lands on the first fully visible document pixel.
    await page.evaluate(() => {
      const d = paintApp.doc; d.newDocument(1600, 1200); d.begin('fixture');
      const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#000000'; c.fillRect(0, 0, 4, 4); d.commit();
      paintApp.setZoom(2);
    });
    await frame();
    const expected = await page.evaluate(() => {
      const v = document.querySelector('#viewport'); v.scrollLeft = 1237; v.scrollTop = 811;
      const view = v.getBoundingClientRect(), paper = document.querySelector('#overlay').getBoundingClientRect();
      return { x: Math.ceil((view.left + v.clientLeft - paper.left) / paintApp.state.zoom),
        y: Math.ceil((view.top + v.clientTop - paper.top) / paintApp.state.zoom), scroll: [v.scrollLeft, v.scrollTop] };
    });
    await paste(60, 40, '#00ff00');
    const scrolled = await observe();
    check('paste lands at the top-left of the visible canvas', expected.x > 100 && expected.y > 100 &&
      scrolled.selection.x === expected.x && scrolled.selection.y === expected.y && scrolled.width === 1600 && scrolled.height === 1200,
      { expected, scrolled });
    await commit();
    const placed = await page.evaluate(({ x, y }) => {
      const data = (px, py) => [...paintApp.doc.composite().getContext('2d').getImageData(px, py, 1, 1).data].join();
      return { inside: data(x, y), last: data(x + 59, y + 39), before: data(x - 1, y), after: data(x + 60, y + 40), undo: paintApp.doc._undo.length };
    }, expected);
    check('placed paste commits exact pixels as one Undo step', placed.inside === '0,255,0,255' && placed.last === '0,255,0,255' &&
      placed.before === '255,255,255,255' && placed.after === '255,255,255,255' && placed.undo === 2, placed);

    // With the canvas origin in view, the paste stays at the canvas origin.
    await page.evaluate(() => { paintApp.setZoom(.5); const v = document.querySelector('#viewport'); v.scrollLeft = 0; v.scrollTop = 0; });
    await frame();
    await paste(60, 40, '#ff00ff');
    const origin = await observe();
    check('paste stays at the canvas origin when it is visible', origin.selection.x === 0 && origin.selection.y === 0, origin);
    await page.keyboard.press('Escape'); await frame();
  } finally {
    await page.evaluate(async initial => {
      delete navigator.clipboard;
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    await frame();
  }
}
