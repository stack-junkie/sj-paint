// Renderer workflows with a private bridge, never the host filesystem or dialogs.
export async function verifySaveTargets(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40;
    canvas.getContext('2d').fillRect(5, 5, 5, 5);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const q = window.__saveTargets = { descriptor: Object.getOwnPropertyDescriptor(window, 'paintDesktop'),
      bytes: new Uint8Array(await blob.arrayBuffer()), requests: [], openName: 'opened.png', receipt: { name: 'renamed.png', target: 'saved-png' } };
    const save = async request => { q.requests.push(request); return q.receipt; };
    Object.defineProperty(window, 'paintDesktop', { configurable: true, value: {
      setTitle() {}, confirmSaveChanges: async () => 'discard',
      openImage: async () => ({ bytes: q.bytes, name: q.openName, target: 'opened-png', targetFormat: 'png' }),
      saveImage: save, savePaint: save, saveProject: save,
    } });
  });
  const sides = await page.evaluate(async () => {
    const { saveImageFile, savePsdFile } = await import('/src/files.js'), q = __saveTargets, out = {};
    for (const [format, limit] of [['webp', 16383], ['jpeg', 65500]]) for (const extra of [0, 1]) {
      const canvas = document.createElement('canvas'); canvas.width = limit + extra; canvas.height = 2; canvas.getContext('2d').fillRect(0, 0, limit + extra, 2);
      const before = q.requests.length; let width, message;
      try { await saveImageFile(canvas, format); const bitmap = await createImageBitmap(new Blob([q.requests.at(-1).bytes])); width = bitmap.width; bitmap.close(); } catch (error) { message = error.message; }
      out[`${format}${extra}`] = { width, message, sent: q.requests.length - before };
    }
    try { await savePsdFile({ width: 30001, height: 1 }); } catch (error) { out.psd = error.message; }
    q.requests.length = 0; return out;
  });
  check('JPEG and WebP save whole pictures up to their longest side', sides.webp0.width === 16383 && sides.jpeg0.width === 65500, sides);
  check('a picture longer than its format holds is refused and nothing is saved', [sides.webp1, sides.jpeg1].every(item => !item.sent && /pixels per side/.test(item.message)) && /30000 pixels per side/.test(sides.psd), sides);
  const shortcut = async keys => { await page.locator('#overlay').focus(); await page.keyboard.press(keys); };
  const saved = async count => {
    await page.waitForFunction(count => __saveTargets.requests.length === count, count);
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
    return page.evaluate(() => ({ request: __saveTargets.requests.at(-1), name: paintApp.state.name,
      format: paintApp.state.format, dirty: paintApp.doc.dirty }));
  };
  const saveAs = async (format, name) => {
    await shortcut('Control+Shift+s');
    await page.locator('#dialog [name="name"]').fill(name);
    await page.locator('#dialog [name="format"]').selectOption(format);
    await page.locator('#dialog button[type="submit"]').click();
  };
  try {
    await shortcut('Control+o'); await page.waitForFunction(() => paintApp.state.name === 'opened');
    await shortcut('Control+s'); let result = await saved(1);
    check('Ctrl+S reuses the opened document destination', result.request.target === 'opened-png', result.request);
    check('native Save adopts the selected basename', result.name === 'renamed' && !result.dirty, result);
    await shortcut('Control+s'); result = await saved(2);
    check('next Save uses the successful native receipt destination', result.request.target === 'saved-png', result.request);

    await page.evaluate(() => { __saveTargets.receipt = false; });
    await saveAs('png', 'canceled'); result = await saved(3);
    check('Save As always requests a chooser and cancel keeps the current identity',
      !result.request.target && result.name === 'renamed' && result.format === 'png', result);
    await shortcut('Control+s'); result = await saved(4);
    check('Save after canceled Save As still targets the previous file', result.request.target === 'saved-png', result.request);

    await page.evaluate(() => { __saveTargets.receipt = { name: 'chosen.paint', target: 'saved-paint' }; });
    await saveAs('paint', 'suggested'); result = await saved(5);
    check('Save As format change adopts the chosen project name and target',
      !result.request.target && result.name === 'chosen' && result.format === 'paint', result);
    await shortcut('Control+s'); result = await saved(6);
    check('Ctrl+S preserves the native project destination', result.request.target === 'saved-paint', result.request);

    await shortcut('Control+n'); await page.waitForFunction(() => paintApp.state.name === 'Untitled');
    await page.evaluate(() => { __saveTargets.receipt = { name: 'new.png', target: 'new-png' }; });
    await shortcut('Control+s');
    await page.locator('#dialog button[type="submit"]').click(); result = await saved(7);
    check('New document cannot overwrite the previous document destination', !result.request.target && result.name === 'new', result);
    await page.evaluate(() => { __saveTargets.receipt = { name: 'Untitled.png', target: 'untitled-png' }; });
    await saveAs('png', 'Untitled'); await saved(8);
    await shortcut('Control+s'); result = await saved(9);
    check('a saved file named Untitled has an existing destination', result.request.target === 'untitled-png' && !await page.locator('#dialog').evaluate(d => d.open));
    await page.evaluate(async () => {
      const { exportTiff } = await import('/src/files.js');
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 4;
      __saveTargets.bytes = new Uint8Array(await exportTiff(canvas).arrayBuffer());
      __saveTargets.openName = 'disguised.png';
      __saveTargets.receipt = { name: 'corrected.tiff', target: 'corrected-tiff' };
    });
    await shortcut('Control+o'); await page.waitForFunction(() => paintApp.state.name === 'disguised');
    await shortcut('Control+s'); result = await saved(10);
    check('TIFF detected under a PNG filename chooses a compatible destination instead of reusing a PNG grant',
      !result.request.target && result.request.format === 'tiff' && result.name === 'corrected', result);
    await page.evaluate(() => { paintApp.doc.newDocument(240, 160); paintApp.setZoom(1); });
    await page.waitForFunction(() => document.querySelector('#overlay').width === 240);
    await page.locator('[data-tool="text"]').click();
    const box = await page.locator('#overlay').boundingBox(); await page.mouse.click(box.x + 20, box.y + 20);
    await page.locator('.text-editor').fill('Save while typing'); await page.keyboard.press('Control+s');
    result = await saved(11);
    check('Ctrl+S while typing commits and saves the draft instead of invoking browser Save',
      await page.locator('.text-editor').count() === 0 && !result.dirty && result.request.bytes.length > 100);
    // A project save captures the drawing when Save is chosen. Later edits stay out of the file and stay unsaved.
    const edited = await page.evaluate(async () => {
      const d = paintApp.doc; d.newDocument(60, 40);
      Object.assign(paintApp.state, { name: 'proj', project: true, format: 'sjpaint' });
      __saveTargets.receipt = { name: 'proj.sjpaint', target: 'proj-target' };
      const ink = (x, color) => { d.begin('Ink', { paint: true }); const c = d.paintCanvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, 5, 8, 8); d.commit(); };
      const alpha = async (request, x) => {
        const bitmap = await createImageBitmap(await (await fetch(JSON.parse(request.text).layers[0].png)).blob()), canvas = document.createElement('canvas');
        canvas.width = bitmap.width; canvas.height = bitmap.height; const c = canvas.getContext('2d'); c.drawImage(bitmap, 0, 0);
        return c.getImageData(x, 8, 1, 1).data[3];
      };
      ink(2, '#ff0000');
      const count = __saveTargets.requests.length, pending = paintApp.actions.save();
      ink(30, '#00ff00');
      await pending;
      const first = __saveTargets.requests.at(-1), result = { sent: __saveTargets.requests.length === count + 1, red: await alpha(first, 4), green: await alpha(first, 32), dirty: d.dirty };
      await paintApp.actions.save();
      result.next = { green: await alpha(__saveTargets.requests.at(-1), 32), dirty: d.dirty };
      return result;
    });
    check('edits made while a project save encodes stay out of the file and leave the drawing unsaved', edited.sent && edited.red === 255 && edited.green === 0 && edited.dirty, edited);
    check('the next save holds those edits and marks the drawing saved', edited.next.green === 255 && !edited.next.dirty, edited);

    // A layer whose PNG is over 100 MB saves, passes the project checks and opens to the same pixels.
    const large = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js'), { saveProjectFile, readProjectFile } = await import('/src/files.js');
      const size = 5300, d = new PaintDocument(size, size), image = new ImageData(size, size), words = new Uint32Array(image.data.buffer);
      let seed = 2463534242;
      for (let i = 0; i < words.length; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; words[i] = seed | 0xff000000; }
      d.layers[0].canvas.getContext('2d').putImageData(image, 0, 0);
      const started = performance.now(), text = await d.projectText(), encodeMs = performance.now() - started;
      const original = window.paintDesktop; let sent = 0;
      Object.defineProperty(window, 'paintDesktop', { configurable: true, value: { saveProject: async request => { sent = request.text.length; return { name: 'big.sjpaint', target: 'big' }; } } });
      let receipt; try { receipt = await saveProjectFile(text, 'big'); } finally { if (original) window.paintDesktop = original; else delete window.paintDesktop; }
      const opened = await readProjectFile(new File([text], 'big.sjpaint')), e = new PaintDocument(1, 1);
      await e.load(opened.data);
      const same = [[0, 0], [1234, 4321], [5299, 5299], [2650, 17]].every(([x, y]) => {
        const a = d.layers[0].canvas.getContext('2d').getImageData(x, y, 1, 1).data.join(), b = e.layers[0].canvas.getContext('2d').getImageData(x, y, 1, 1).data.join();
        return a === b;
      });
      return { megabytes: Math.round(text.length / 1048576), sent: sent === text.length, receipt: receipt.encodedBytes > 100 * 1048576, layers: e.layers.length, same, encodeMs: Math.round(encodeMs) };
    });
    check('a project with a layer PNG over 100 MB saves, passes validation and reopens to the same pixels',
      large.megabytes > 100 && large.sent && large.receipt && large.layers === 1 && large.same, large);
  } finally {
    if (await page.locator('#dialog').evaluate(d => d.open)) await page.locator('#dialog-cancel').click();
    await page.evaluate(async initial => {
      const q = __saveTargets;
      if (q.descriptor) Object.defineProperty(window, 'paintDesktop', q.descriptor); else delete window.paintDesktop;
      delete window.__saveTargets;
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
  }
}
