// JPEG, GIF, BMP, TIFF, PSD and Paint saves encode on a worker. The file holds the picture as it was when the save was asked
// for, whatever is painted while it runs, and a worker failure reaches the caller.
export async function verifySaveBackground(page, check) {
  const result = await page.evaluate(async () => {
    const { saveImageFile, savePsdFile, savePaintFile } = await import('/src/files.js');
    const { writeBmp } = await import('/src/bmp.js'), { encodeGif } = await import('/src/gif.js');
    const { writeTiff } = await import('/src/tiff.js'), { writePsd } = await import('/src/sj-psd.js'), { writePaint } = await import('/src/paint-format.js');
    const sent = [], original = Object.getOwnPropertyDescriptor(window, 'paintDesktop');
    const keep = async request => { sent.push(request); return { name: 'saved' }; };
    Object.defineProperty(window, 'paintDesktop', { configurable: true, value: { saveImage: keep, savePaint: keep, exportFile: keep } });
    let seed = 5; const noise = () => (seed = (seed * 1664525 + 1013904223) >>> 0) >>> 24;
    const picture = (width, height, transparent) => {
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true }), image = context.createImageData(width, height);
      for (let i = 0; i < width * height; i++) image.data.set([noise(), noise(), noise(), transparent && i % 5 === 0 ? 0 : transparent && i % 7 === 0 ? noise() : 255], i * 4);
      context.putImageData(image, 0, 0); return canvas;
    };
    const pixels = canvas => { const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; return new Uint8Array(data.buffer, data.byteOffset, data.length); };
    const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
    const scribble = canvas => { const context = canvas.getContext('2d'); context.fillStyle = '#ff00ff'; context.fillRect(0, 0, canvas.width, canvas.height); };
    const out = {};
    const resolution = { xDpi: 96, yDpi: 72 };
    // A flat picture: the bytes match an encode of the pixels read before the edit.
    for (const format of ['gif', 'bmp', 'tiff']) {
      const canvas = picture(301, 197, true), rgba = pixels(canvas).slice();
      const expected = format === 'gif' ? encodeGif({ width: 301, height: 197, rgba }, 1e9) : format === 'bmp' ? writeBmp({ width: 301, height: 197, rgba }, { resolution }) :
        writeTiff({ width: 301, height: 197, rgba }, { resolution });
      const pending = saveImageFile(canvas, format, 'flat', { resolution }); scribble(canvas); await pending;
      out[format] = same(sent.at(-1).bytes, expected);
    }
    {
      // JPEG: the bytes the browser gives for the picture on white.
      const { writeImageResolution } = await import('/src/image-metadata.js'), canvas = picture(301, 197, true), flat = document.createElement('canvas'); flat.width = 301; flat.height = 197;
      const context = flat.getContext('2d', { willReadFrequently: true }); context.fillStyle = '#ffffff'; context.fillRect(0, 0, 301, 197); context.drawImage(canvas, 0, 0);
      const blob = await new Promise(resolve => flat.toBlob(resolve, 'image/jpeg', .92)), expected = writeImageResolution(new Uint8Array(await blob.arrayBuffer()), 'jpeg', resolution);
      const pending = saveImageFile(canvas, 'jpeg', 'flat', { resolution }); scribble(canvas); await pending;
      out.jpeg = same(sent.at(-1).bytes, expected);
    }
    // A layered picture.
    const layered = () => {
      const layers = [0, 1].map(index => ({ id: `l${index}`, name: `Layer ${index}`, blend: 'normal', lockAlpha: index === 1, clip: false, canvas: picture(120, 90, true) }));
      const flat = picture(120, 90, false);
      return { width: 120, height: 90, resolution, background: '#ffffff', layers, flat, layerCanvas: layer => layer.canvas, layerShown: () => true, layerOpacity: () => 1, composite: () => flat };
    };
    let doc = layered(), layerPixels = doc.layers.map(layer => pixels(layer.canvas).slice()), flatPixels = pixels(doc.flat).slice();
    let expected = writePsd({ width: 120, height: 90, resolution, layers: doc.layers.map((layer, index) => ({ name: layer.name, visible: true, opacity: 1, blend: 'normal', lockAlpha: index === 1, clip: false, rgba: layerPixels[index] })), composite: flatPixels });
    let pending = savePsdFile(doc, 'layers'); doc.layers.forEach(layer => scribble(layer.canvas)); scribble(doc.flat); await pending;
    out.psd = same(sent.at(-1).bytes, expected);
    doc = layered(); layerPixels = doc.layers.map(layer => pixels(layer.canvas).slice());
    expected = await writePaint({ width: 120, height: 90, resolution, background: [255, 255, 255, 255], layers: doc.layers.map((layer, index) => ({ name: layer.name, visible: true, opacity: 1, rgba: layerPixels[index] })) });
    pending = savePaintFile(doc, 'paint'); doc.layers.forEach(layer => scribble(layer.canvas)); const receipt = await pending;
    out.paint = same(sent.at(-1).bytes, expected); out.receiptBytes = receipt?.encodedBytes === expected.length;
    // A failure in the worker reaches the caller and leaves the pictures alone.
    doc = layered(); const before = pixels(doc.layers[0].canvas).slice(); doc.layerOpacity = () => 0.5; const count = sent.length;
    try { await savePaintFile(doc, 'bad'); out.failure = 'no error'; } catch (error) { out.failure = error.message; }
    out.failureKept = same(pixels(doc.layers[0].canvas), before) && sent.length === count;
    // The window keeps running while a large GIF encodes.
    const big = picture(2400, 1800, false); let last = performance.now(), longest = 0;
    const timer = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 10);
    await saveImageFile(big, 'gif', 'big'); clearInterval(timer); out.longestGap = Math.round(longest);
    if (original) Object.defineProperty(window, 'paintDesktop', original); else delete window.paintDesktop;
    return out;
  });
  check('JPEG, GIF, BMP and TIFF saves hold the picture as it was when asked for', result.jpeg && result.gif && result.bmp && result.tiff, result);
  check('a PSD save holds every layer and the flattened picture as they were', result.psd, result);
  check('a Paint save holds every layer as it was and reports its size', result.paint && result.receiptBytes, result);
  check('a failed background save reports its error and changes nothing', /opacity/.test(result.failure) && result.failureKept, result);
  check('the window keeps responding while a 2400 x 1800 GIF encodes', result.longestGap < 250, result);
}
