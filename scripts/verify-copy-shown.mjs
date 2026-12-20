// Copy and Cut through the public shortcuts with a private clipboard. Other
// apps get the pixels as shown on the document background. Pasting the same
// image back keeps its transparency.
export async function verifyCopyShown(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const press = async keys => { await page.locator('#overlay').focus(); await page.keyboard.press(keys); await page.waitForFunction(() => !window.__clip.busy); await frame(); };
  const written = () => page.evaluate(async () => {
    const bitmap = await createImageBitmap(window.__clip.blob), c = new OffscreenCanvas(bitmap.width, bitmap.height), x = c.getContext('2d');
    x.drawImage(bitmap, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
    let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) clear++;
    const at = (px, py) => [...d.slice((py * c.width + px) * 4, (py * c.width + px) * 4 + 4)].join();
    return { width: c.width, height: c.height, clear, erased: at(100, 50), kept: at(100, 10) };
  });
  const layer = (x, y) => page.evaluate(([x, y]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), [x, y]);
  try {
    await page.evaluate(() => {
      window.__clip = { blob: null, busy: false };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        write: async items => { window.__clip.busy = true; try { window.__clip.blob = await items[0].getType('image/png'); } finally { window.__clip.busy = false; } },
        read: async () => [{ types: ['image/png'], getType: async () => window.__clip.blob }] } });
      const d = paintApp.doc; d.newDocument(200, 100); d.begin('fixture');
      const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#3366cc'; c.fillRect(0, 0, 200, 100); c.clearRect(20, 40, 160, 20); d.commit();
      paintApp.setZoom(1);
    });
    await frame();
    await page.evaluate(() => {
      // Canvases as large as the document that exist when the clipboard is asked: the picture itself. The one on the background comes later.
      const { createElement } = document, made = window.__made = []; document.createElement = function (...args) { const element = createElement.apply(this, args); if (element instanceof HTMLCanvasElement) made.push(element); return element; };
      const { write } = navigator.clipboard, large = () => made.filter(canvas => canvas.width === 200 && canvas.height === 100).length;
      navigator.clipboard.write = async items => { const asked = large(); await write(items); window.__turns = { asked, done: large() }; navigator.clipboard.write = write; delete document.createElement; };
    });
    await press('Control+c');
    const copy = await written(), turns = await page.evaluate(() => window.__turns);
    check('Copy asks for the clipboard first and prepares the picture after that', turns.asked === 1 && turns.done === 2, turns);
    check('Copy gives other apps erased areas in the background color, not transparent', copy.width === 200 && copy.height === 100 && copy.clear === 0 &&
      copy.erased === '255,255,255,255' && copy.kept === '51,102,204,255', copy);

    await page.evaluate(() => { const d = paintApp.doc; d.begin('fixture'); d.activeLayer.canvas.getContext('2d').clearRect(0, 0, 200, 100); d.commit(); });
    await press('Control+v'); await page.waitForFunction(() => paintApp.doc.selection); await press('Control+Space');
    const back = { erased: await layer(100, 50), kept: await layer(100, 10) };
    check('pasting the copied image back keeps its transparent areas', back.erased === '0,0,0,0' && back.kept === '51,102,204,255', back);

    // An image from another app is pasted as it is.
    await page.evaluate(async () => { const c = new OffscreenCanvas(200, 100), x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 200, 100);
      window.__clip.blob = await c.convertToBlob({ type: 'image/png' }); const d = paintApp.doc; d.begin('fixture'); d.activeLayer.canvas.getContext('2d').clearRect(0, 0, 200, 100); d.commit(); });
    await press('Control+v'); await page.waitForFunction(() => paintApp.doc.selection); await press('Control+Space');
    check('an image from another app is pasted unchanged', await layer(100, 50) === '255,255,255,255');

    // A transparent document keeps transparency on the clipboard.
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(200, 100); d.setBackground(null); d.begin('fixture');
      const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#3366cc'; c.fillRect(0, 0, 200, 40); d.commit(); });
    await press('Control+c');
    const clear = await written();
    check('a document with a transparent background copies transparent pixels', clear.clear === 200 * 60 && clear.erased === '0,0,0,0' && clear.kept === '51,102,204,255', clear);

    // Cut uses the same clipboard image and still clears the layer.
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(200, 100); d.begin('fixture');
      const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#3366cc'; c.fillRect(0, 0, 200, 40); d.commit(); });
    await press('Control+x');
    const cut = await written();
    check('Cut gives other apps the background color and clears the layer', cut.clear === 0 && cut.erased === '255,255,255,255' && await layer(100, 10) === '0,0,0,0', cut);
  } finally {
    await page.evaluate(async initial => {
      delete navigator.clipboard; delete window.__clip; delete window.__made; delete window.__turns;
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    await frame();
  }
}
