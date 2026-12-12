// PSD and ICO files: the encoders and decoders, export from the SJ bar, and opening both formats.
import { readFile } from 'node:fs/promises';
export async function verifySjFiles(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const open = async (name, bytes) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { paintApp.actions.open(); })]);
    await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    await page.waitForFunction(stem => paintApp.state.name === stem, name.replace(/\.[^.]+$/, '')); await frame();
  };
  try {
    const unit = await page.evaluate(async () => {
      const { writePsd, readPsd, packBits } = await import('/src/sj-psd.js'), { writeIco, readIco, isIco } = await import('/src/sj-ico.js');
      const W = 40, H = 30, blank = () => new Uint8Array(W * H * 4), same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
      const box = (rgba, x0, y0, x1, y1, color) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) rgba.set(color, (y * W + x) * 4); return rgba; };
      const layers = [{ name: 'Background', visible: true, opacity: 1, blend: 'normal', lockAlpha: false, clip: false, rgba: box(blank(), 0, 0, W, H, [255, 255, 255, 255]) },
        { name: 'Red box', visible: true, opacity: 1, blend: 'multiply', lockAlpha: true, clip: false, rgba: box(blank(), 5, 4, 20, 15, [255, 0, 0, 255]) },
        { name: 'Blå ✓', visible: false, opacity: .5, blend: 'add', lockAlpha: false, clip: true, rgba: box(blank(), 10, 10, 35, 28, [0, 0, 255, 128]) },
        { name: 'Empty', visible: true, opacity: 1, blend: 'normal', lockAlpha: false, clip: false, rgba: blank() }];
      const composite = box(box(blank(), 0, 0, W, H, [255, 255, 255, 255]), 5, 4, 20, 15, [255, 0, 0, 255]);
      const bytes = writePsd({ width: W, height: H, resolution: { xDpi: 144, yDpi: 144 }, layers, composite }), back = readPsd(bytes);
      const flat = readPsd(bytes, { maxLayers: 2 }), refused = []; for (const damage of [bytes.slice(0, 200), Uint8Array.from(bytes, (value, index) => index === 5 ? 2 : value), Uint8Array.from(bytes, (value, index) => index === 23 ? 16 : value)]) {
        try { readPsd(damage); refused.push(''); } catch (error) { refused.push(error.message); } }
      let admitted = ''; try { readPsd(bytes, { admit: (width, height) => { throw new Error(`${width}x${height}`); } }); } catch (error) { admitted = error.message; }
      const packed = packBits(Uint8Array.from([1, 1, 1, 1, 2, 3, 4, 4, 4, 5]));
      // A 2 by 2 bitmap coded icon entry: 32 bit rows stored bottom up, then the 1 bit mask.
      const dib = new Uint8Array(40 + 16 + 8), view = new DataView(dib.buffer); view.setUint32(0, 40, true); view.setInt32(4, 2, true); view.setInt32(8, 4, true); view.setUint16(12, 1, true); view.setUint16(14, 32, true);
      dib.set([0, 0, 255, 255, 0, 255, 0, 255, 255, 0, 0, 255, 0, 0, 0, 0], 40);
      const ico = new Uint8Array(22 + dib.length), icoView = new DataView(ico.buffer); icoView.setUint16(2, 1, true); icoView.setUint16(4, 1, true); ico[6] = ico[7] = 2; icoView.setUint16(10, 1, true); icoView.setUint16(12, 32, true);
      icoView.setUint32(14, dib.length, true); icoView.setUint32(18, 22, true); ico.set(dib, 22);
      const bitmap = readIco(ico), png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]), written = writeIco([{ size: 16, png }, { size: 256, png: Uint8Array.from([...png, 9]) }]), chosen = readIco(written);
      return { header: String.fromCharCode(...bytes.slice(0, 4)), size: [back.width, back.height], dpi: back.resolution, layers: back.layers.map(layer => [layer.name, layer.visible, Math.round(layer.opacity * 100), layer.blend, layer.lockAlpha, layer.clip].join('|')),
        pixels: back.layers.every((layer, index) => same(layer.rgba, layers[index].rgba)), composite: same(back.composite, composite), flat: [flat.layers.length, same(flat.composite, composite)], refused, admitted, packed: [...packed].join(),
        bitmap: [bitmap.width, bitmap.height, [...bitmap.rgba].join()], isIco: [isIco(written), isIco(bytes)], stored: [written[6], written[22], chosen.width, chosen.png.length] };
    });
    check('a PSD round trip keeps layer pixels, names, visibility, opacity, blend, lock and clip, and the resolution', unit.header === '8BPS' && unit.size.join() === '40,30' && unit.dpi.xDpi === 144 && unit.pixels && unit.composite &&
      unit.layers.join(';') === 'Background|true|100|normal|false|false;Red box|true|100|multiply|true|false;Blå ✓|false|50|add|false|true;Empty|true|100|normal|false|false', unit);
    check('the PSD reader falls back to the flattened picture past the layer limit and refuses damaged or unsupported files', unit.flat.join() === '0,true' && unit.refused.every(Boolean) && /PSB/.test(unit.refused[1]) && /8-bit RGB/.test(unit.refused[2]) &&
      unit.admitted === '40x30' && unit.packed === '253,1,1,2,3,254,4,0,5', unit);
    check('icons are written with PNG entries and read from PNG or bitmap entries, largest first', unit.bitmap.join('/') === '2/2/0,0,255,255,0,0,0,0,255,0,0,255,0,255,0,255' && unit.isIco.join() === 'true,false' && unit.stored.join() === '16,0,256,12', unit);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(64, 48); paintApp.setZoom(2); const paint = (label, color, x, y, w, h) => { d.begin(label); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, y, w, h); d.commit(); };
      paint('one', '#ff0000', 4, 4, 30, 20); d.setLayer(d.activeLayerId, { name: 'Base' }); d.addLayer(); paint('two', '#0000ff', 20, 10, 30, 30); d.setLayer(d.activeLayerId, { name: 'Shade', opacity: .5, blend: 'multiply', clip: true }); paintApp.state.name = 'Art'; });
    await frame();
    const before = await page.evaluate(() => ({ undo: paintApp.doc.history.index, dirty: paintApp.doc.dirty }));
    await page.locator('[data-menu="sj"]').click(); const buttons = { psd: await page.locator('#menu [data-command="export-psd"]').count(), ico: await page.locator('#menu [data-command="export-ico"]').count() }; await page.keyboard.press('Escape');
    const [psdFile] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { paintApp.actions['export-psd'](); })]);
    const psd = await readFile(await psdFile.path());
    const [icoFile] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { paintApp.actions['export-ico'](); })]);
    const ico = await readFile(await icoFile.path()); await frame();
    const after = await page.evaluate(() => ({ undo: paintApp.doc.history.index, dirty: paintApp.doc.dirty, name: paintApp.state.name }));
    check('Export PSD and Export icon are in the SJ menu and save files without changing the drawing', buttons.psd === 1 && buttons.ico === 1 && psdFile.suggestedFilename() === 'Art.psd' && icoFile.suggestedFilename() === 'Art.ico' &&
      psd.subarray(0, 4).toString('latin1') === '8BPS' && ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) === 5 && after.undo === before.undo && after.dirty === before.dirty && after.name === 'Art',
      { buttons, names: [psdFile.suggestedFilename(), icoFile.suggestedFilename()], entries: ico.readUInt16LE(4), before, after });

    await page.evaluate(() => { paintApp.doc.newDocument(8, 8); paintApp.doc.markSaved(); });
    await open('Copy.psd', psd);
    const opened = await page.evaluate(() => { const d = paintApp.doc, px = (layer, x, y) => [...layer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join();
      return { size: [d.width, d.height], layers: d.layers.map(layer => [layer.name, layer.visible, layer.opacity, layer.blend, layer.clip].join('|')), base: px(d.layers[0], 10, 10), baseEmpty: px(d.layers[0], 60, 40),
        shade: px(d.layers[1], 30, 20), project: paintApp.state.project, format: paintApp.state.format, dirty: d.dirty }; });
    check('opening a PSD brings back its layers as a layered document', opened.size.join() === '64,48' && opened.layers.join(';') === 'Base|true|1|normal|false;Shade|true|0.5|multiply|true' && opened.base === '255,0,0,255' && opened.baseEmpty === '0,0,0,0' &&
      opened.shade === '0,0,255,255' && opened.project === true && opened.format === 'sjpaint' && opened.dirty === false, opened);
    await open('Icon.ico', ico);
    const icon = await page.evaluate(() => { const d = paintApp.doc; return { size: [d.width, d.height], layers: d.layers.length, red: [...d.layers[0].canvas.getContext('2d').getImageData(10, 14, 1, 1).data].join(), project: paintApp.state.project }; });
    check('opening an icon loads its largest image as a picture', icon.size.join() === '64,64' && icon.layers === 1 && icon.red === '255,0,0,255' && icon.project === false, icon);
  } finally {
    await page.evaluate(async saved => { await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); paintApp.doc.markSaved(); }, initial);
    await frame();
  }
}
