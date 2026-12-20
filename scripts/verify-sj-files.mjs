// PSD and ICO files: the encoders and decoders, export from the SJ bar, and opening both formats.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export async function verifySjFiles(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const open = async (name, bytes) => {
    // The open drawing may have the name of the file already, so the name is cleared to see the file arrive.
    await page.evaluate(() => { paintApp.state.name = ''; });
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

    // OpenRaster: export, the list of what it cannot keep, opening it again, files built by Python's zipfile, and damaged files.
    const fixture = name => readFile(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)));
    const snapshot = () => page.evaluate(() => { const d = paintApp.doc, groupOf = id => d.groups.find(group => group.id === id);
      return { size: [d.width, d.height], layers: d.layers.map(layer => [layer.name, layer.visible, layer.opacity, layer.blend, layer.group ? groupOf(layer.group).name : '-'].join('|'),),
        groups: d.groups.map(group => [group.name, group.visible, group.opacity].join('|')), pixels: d.layers.map(layer => [...layer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data].join()),
        resolution: [d.resolution.xDpi, d.resolution.yDpi], active: d.layers.findIndex(layer => layer.id === d.activeLayerId) }; });
    const exportOra = async () => { const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { paintApp.actions['export-ora'](); })]); return { file, bytes: await readFile(await file.path()) }; };
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(24, 16); d.setBackground(null); d.resolution = { xDpi: 144, yDpi: 144 };
      const paint = (label, color, x, y, w, h) => { d.begin(label); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, y, w, h); d.commit(); };
      paint('a', '#ff0000', 0, 0, 12, 8); d.setLayer(d.activeLayerId, { name: 'Red' });
      d.addLayer(); paint('b', 'rgba(0,0,255,0.5)', 6, 4, 14, 10); d.setLayer(d.activeLayerId, { name: 'Blue half', blend: 'multiply', opacity: .6 });
      d.addLayer(); paint('c', '#00ff00', 2, 10, 8, 4); d.setLayer(d.activeLayerId, { name: 'Green "x" & <y>', visible: false, blend: 'exclusion' });
      d.addLayer(); paint('d', 'rgba(255,255,0,0.25)', 14, 0, 8, 6); d.setLayer(d.activeLayerId, { name: 'Yellow faint', blend: 'add' });
      const group = d.groupLayer(d.layers[1].id, 'Pair'); d.selectLayer(d.layers[2].id); d.moveLayer(d.layers[2].id, -1); d.setGroup(group.id, { opacity: .4, visible: true });
      paintApp.state.name = 'Layered'; });
    await frame();
    const bands = await page.evaluate(async () => { const d = paintApp.doc, whole = d.composite().getContext('2d').getImageData(0, 0, d.width, d.height).data;
      const banded = (await d.compositeInBands(undefined, 5)).getContext('2d').getImageData(0, 0, d.width, d.height).data; return whole.length === banded.length && whole.every((value, index) => value === banded[index]); });
    check('the merged picture drawn in bands equals the picture drawn at once', bands);
    const during = await page.evaluate(async () => { const d = paintApp.doc, dot = () => d.activeLayer.canvas.getContext('2d').fillRect(0, 12, 4, 4), step = () => new Promise(resolve => setTimeout(resolve));
      const at = canvas => canvas.getContext('2d').getImageData(0, 12, 4, 4).data.join(); let pauses = 0; const active = d.activeLayerId; d.selectLayer(d.layers[0].id);
      d.begin('dot', { paint: true }); dot();
      const unfinished = await d.compositeInBands(step, 5).then(() => 'drawn', error => error.message); d.cancel();
      const before = at(d.composite()), finished = at(await d.compositeInBands(() => { if (++pauses === 2) { d.begin('dot'); dot(); } if (pauses === 5) d.commit(); return step(); }, 5)), now = at(d.composite());
      d.undo(); d.selectLayer(active); return { unfinished, changed: before !== now, whole: finished === now, restored: at(d.composite()) === before }; });
    check('a picture drawn in bands never holds half a stroke', /kept changing/.test(during.unfinished) && during.changed && during.whole && during.restored, during);
    const clean = await snapshot();
    await page.evaluate(() => { paintApp.doc.layers[2].blend = 'normal'; });
    const plain = await snapshot();
    // The group is not fully opaque, which other programs may show differently, so the export asks first.
    const asking = page.waitForSelector('#dialog[open] .accent'), exporting = exportOra(); await asking;
    const groupLoss = await page.evaluate(() => [...document.querySelectorAll('#dialog li')].map(item => item.textContent)); await page.click('#dialog .accent');
    const exported = await exporting;
    check('exporting a half transparent group of several layers says that it can look different elsewhere', groupLoss.length === 1 && /a group that is not fully opaque/.test(groupLoss[0]), groupLoss);
    const zipText = exported.bytes.toString('latin1');
    check('Export OpenRaster is in the SJ menu and writes the required parts first and last', exported.file.suggestedFilename() === 'Layered.ora' && exported.bytes.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004' &&
      zipText.startsWith('PK\u0003\u0004') && exported.bytes.readUInt16LE(8) === 0 && exported.bytes.readUInt32LE(18) === 16 && exported.bytes.subarray(30, 46).toString('latin1') === 'mimetypeimage/op' &&
      zipText.includes('mimetypeimage/openraster') && zipText.includes('mergedimage.png') && zipText.includes('Thumbnails/thumbnail.png') && zipText.includes('data/layer3.png'), { name: exported.file.suggestedFilename() });
    await page.locator('[data-menu="sj"]').click(); const oraButton = await page.locator('#menu [data-command="export-ora"]').count(); await page.keyboard.press('Escape');
    check('Export OpenRaster is listed in the SJ menu', oraButton === 1, oraButton);
    await page.evaluate(() => { paintApp.doc.newDocument(8, 8); paintApp.doc.markSaved(); });
    await open('Layered.ora', exported.bytes);
    const noticeAfterRoundTrip = await page.evaluate(() => document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent);
    const reopened = await snapshot(), openedOra = await page.evaluate(() => ({ project: paintApp.state.project, format: paintApp.state.format, dirty: paintApp.doc.dirty }));
    check('a document saved as OpenRaster opens again with the same layers, groups, settings and pixels', JSON.stringify({ ...reopened, active: 0 }) === JSON.stringify({ ...plain, active: 0 }) && reopened.active === reopened.layers.length - 1 &&
      openedOra.project === true && openedOra.format === 'sjpaint' && openedOra.dirty === false && !/Opened with changes/.test(noticeAfterRoundTrip), { plain: { ...plain, pixels: undefined }, reopened: { ...reopened, pixels: undefined }, same: plain.pixels.map((value, index) => value === reopened.pixels[index]) });

    // What the format cannot hold is listed first, and cancelling saves nothing and changes nothing.
    await page.evaluate(() => { const d = paintApp.doc, paintMask = layer => { d.addLayerMask(layer.id); const c = layer.mask.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 4, 16); };
      paintMask(d.layers[0]); d.setLayer(d.layers[1].id, { clip: true, lockAlpha: true }); d.setLayer(d.layers[2].id, { blend: 'exclusion' }); d.setBackground('#ffffff'); d.markSaved(); });
    const lossy = await snapshot(), listedBefore = await page.evaluate(() => paintApp.doc.revision);
    let downloads = 0; const count = () => { downloads++; }; page.on('download', count);
    await page.evaluate(() => { window.__exported = paintApp.actions['export-ora'](); });
    await page.waitForSelector('#dialog[open] #dialog-title');
    const dialog = await page.evaluate(() => ({ title: document.querySelector('#dialog-title').textContent, items: [...document.querySelectorAll('#dialog li')].map(item => item.textContent), buttons: [...document.querySelectorAll('#dialog footer button')].map(button => button.textContent) }));
    await page.click('#dialog-cancel'); await page.evaluate(() => window.__exported); await frame();
    const afterCancel = await page.evaluate(() => ({ revision: paintApp.doc.revision, dirty: paintApp.doc.dirty }));
    check('exporting OpenRaster lists masks, clipping, alpha lock, Exclusion and the background color first, and Cancel saves nothing', dialog.items.length === 6 && /layer mask/.test(dialog.items[0]) && /Clipping/.test(dialog.items[1]) && /Alpha lock/.test(dialog.items[2]) && /Exclusion/.test(dialog.items[3]) && /not fully opaque/.test(dialog.items[4]) && /background color/.test(dialog.items[5]) &&
      dialog.buttons.join() === 'Cancel,Export anyway' && downloads === 0 && afterCancel.revision === listedBefore && afterCancel.dirty === false, { dialog, downloads, afterCancel });
    page.off('download', count);
    const [confirmed] = await Promise.all([page.waitForEvent('download'), (async () => { await page.evaluate(() => { window.__exported = paintApp.actions['export-ora'](); }); await page.waitForSelector('#dialog[open] #dialog-title'); await page.click('#dialog .accent'); })()]);
    const lossyBytes = await readFile(await confirmed.path()); await page.evaluate(() => window.__exported);
    await page.evaluate(() => { paintApp.doc.newDocument(8, 8); paintApp.doc.markSaved(); });
    await open('Lossy.ora', lossyBytes);
    const afterLoss = await page.evaluate(() => { const d = paintApp.doc, px = (layer, x, y) => [...layer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join();
      return { masked: px(d.layers[0], 2, 2), unmasked: px(d.layers[0], 8, 2), clip: d.layers.some(layer => layer.clip), lock: d.layers.some(layer => layer.lockAlpha), mask: d.layers.some(layer => layer.mask), blend: d.layers[2].blend }; });
    check('Export anyway writes the layers with masks applied and without clipping or alpha lock', afterLoss.masked === '0,0,0,0' && afterLoss.unmasked === '255,0,0,255' && !afterLoss.clip && !afterLoss.lock && !afterLoss.mask && afterLoss.blend === 'exclusion', afterLoss);

    // Files built by Python's zipfile: offsets, nested stacks, hidden layers and every composite-op.
    await page.evaluate(() => { paintApp.doc.newDocument(8, 8); paintApp.doc.markSaved(); });
    await open('Python.ora', await fixture('ora-independent.ora'));
    const python = await page.evaluate(() => { const d = paintApp.doc, px = (index, x, y) => [...d.layers[index].canvas.getContext('2d').getImageData(x, y, 1, 1).data].join();
      return { size: [d.width, d.height, d.resolution.xDpi], layers: d.layers.map(layer => [layer.name, layer.visible, +layer.opacity.toFixed(3), layer.blend, d.groups.find(group => group.id === layer.group)?.name ?? '-'].join('|')),
        groups: d.groups.map(group => [group.name, group.visible, group.opacity].join('|')), base: px(0, 39, 29), big: [px(1, 0, 0), px(1, 29, 19), px(1, 30, 19)], top: [px(6, 30, -0 + 0), px(6, 29, 0), px(6, 39, 6), px(6, 39, 7)], open: px(3, 5, 5), deep: px(4, 1, 1), shown: d.composite().getContext('2d').getImageData(5, 5, 1, 1).data.join() }; });
    check('an OpenRaster file made elsewhere opens with offsets, groups, nesting, hidden layers and settings', python.size.join() === '40,30,144' &&
      python.layers.join(';') === 'Base|true|1|normal|-;Big|true|1|normal|-;Open two|true|1|normal|Open group;Open one|true|1|screen|Open group;Deep plus|true|0.5|add|Folder;Inner hidden|false|1|normal|Folder;Top & <red> \u00e9|true|0.5|multiply|-' &&
      python.groups.join(';') === 'Open group|true|0.8;Folder|false|0.75' && python.base === '255,255,255,255' && python.big[0] === '0,0,255,255' && python.big[1] === '0,0,255,255' && python.big[2] === '0,0,255,255' &&
      python.top[1] === '0,0,0,0' && python.top[2] === '255,0,0,255' && python.top[3] === '0,0,0,0' && python.open === '200,100,50,255', python);
    const noticePython = await page.evaluate(() => document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent);
    check('a file whose groups blend as one picture says that they now blend layer by layer', /^Opened with changes: groups that were blended/.test(noticePython), noticePython);
    const flat = await page.evaluate(async bytes => { const { readImageFile } = await import('/src/files.js'), file = () => new File([new Uint8Array(bytes)], 'x.ora');
      const withPicture = await readImageFile(file(), { picture: true }), without = await readImageFile(file());
      return [withPicture.canvas?.width, withPicture.canvas?.getContext('2d').getImageData(5, 5, 1, 1).data.join(), without.canvas === undefined, without.data.layers.length]; }, [...await fixture('ora-independent.ora')]);
    check('a paste gets the layers drawn as one picture, and opening a document skips drawing it', flat[0] === 40 && flat[1] === '160,80,255,255' && flat[2] === true && flat[3] === 7, flat);
    await open('Blends.ora', await fixture('ora-blends.ora'));
    const noticeBlends = await page.evaluate(() => document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent);
    check('blend modes the editor does not have are reported once after opening', /^Opened with changes: 5 blend modes this editor does not have read as Normal\.$/.test(noticeBlends), noticeBlends);
    const blends = await page.evaluate(() => paintApp.doc.layers.map(layer => `${layer.name.slice(4)}=${layer.blend}`).join(' '));
    check('every composite-op the editor can represent opens as its blend mode', blends === 'src-over=normal multiply=multiply screen=screen overlay=overlay darken=darken lighten=lighten color-dodge=color-dodge color-burn=color-burn hard-light=hard-light soft-light=soft-light difference=difference color=color luminosity=luminosity hue=hue saturation=saturation plus=add dst-in=normal dst-out=normal src-atop=normal dst-atop=normal exclusion=exclusion known:op=normal', blends);

    // Damaged and hostile files give a message and leave the open document alone.
    await page.evaluate(() => { paintApp.doc.newDocument(8, 8); paintApp.doc.markSaved(); }); await frame();
    const before2 = await page.evaluate(() => ({ revision: paintApp.doc.revision, name: paintApp.state.name, layers: paintApp.doc.layers.length }));
    const good = await fixture('ora-independent.ora'), broken = { truncated: good.subarray(0, good.length - 60), junk: Buffer.from('PK\u0003\u0004 and then nothing a zip would hold'), flipped: Buffer.from(good) };
    broken.flipped[200] ^= 0xff; broken.flipped[400] ^= 0xff;
    const refusals = [];
    for (const [label, bytes] of Object.entries(broken)) {
      await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), (async () => { await page.locator('[data-menu="file"]').click(); await page.locator('#menu [data-command="open"]').click(); })()]);
      await chooser.setFiles({ name: `${label}.ora`, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
      await page.waitForFunction(() => document.querySelector('#toast').textContent.length > 0); await frame();
      refusals.push(await page.evaluate(() => document.querySelector('#toast').textContent));
    }
    const after2 = await page.evaluate(() => ({ revision: paintApp.doc.revision, name: paintApp.state.name, layers: paintApp.doc.layers.length }));
    check('a damaged OpenRaster file shows a message and changes nothing', refusals.every(message => /OpenRaster|PNG|decoded/.test(message)) && JSON.stringify(after2) === JSON.stringify(before2), { refusals, before2, after2 });
  } finally {
    await page.evaluate(async saved => { await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); paintApp.doc.markSaved(); }, initial);
    await frame();
  }
}
