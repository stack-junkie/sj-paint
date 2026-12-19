// What a small stroke of every SJ Paint brush costs, counted in pixels, on pictures of different sizes. No timing.

export async function verifyBrushWork(page, check) {
  const found = await page.evaluate(async () => {
    const { SJ_BRUSHES, createSjStroke } = await import('/src/sj-brushes.js'), { isLarge } = await import('/src/stroke-surfaces.js');
    const kinds = [CanvasRenderingContext2D.prototype, OffscreenCanvasRenderingContext2D.prototype], originals = kinds.map(proto => ({ clearRect: proto.clearRect, fillRect: proto.fillRect, drawImage: proto.drawImage, getImageData: proto.getImageData, putImageData: proto.putImageData })), Offscreen = globalThis.OffscreenCanvas;
    const { abs, min } = Math, areaOf = ({ width, height }) => width * height, moved = new WeakSet();
    let pixels = 0;
    const inMemory = canvas => !moved.has(canvas) && Boolean(canvas.getContext('2d').getContextAttributes().willReadFrequently);
    const box = (context, width, height) => { const { a, b, c, d } = context.getTransform(); return min(areaOf(context.canvas), abs(width * height * (a * d - b * c))); };
    // Pixels that cross between main memory and the graphics card cross with the whole canvas they are on, and a canvas in main
    // memory that gets pixels of the graphics card moves there itself.
    const cross = (from, to) => { if (inMemory(from) === inMemory(to)) return 0; if (inMemory(to)) { moved.add(to); return areaOf(from) + areaOf(to); } return areaOf(from); };
    const counted = original => ({
      clearRect(x, y, width, height) { pixels += box(this, width, height); original.clearRect.call(this, x, y, width, height); },
      fillRect(x, y, width, height) { pixels += box(this, width, height); original.fillRect.call(this, x, y, width, height); },
      drawImage(source, ...at) { const [width, height] = at.length === 8 ? at.slice(6) : at.length === 4 ? at.slice(2) : [source.width, source.height]; pixels += cross(source, this.canvas) + box(this, width, height); original.drawImage.call(this, source, ...at); },
      getImageData(x, y, width, height, ...rest) { pixels += width * height; return original.getImageData.call(this, x, y, width, height, ...rest); },
      putImageData(image, x, y, ...part) { pixels += part.length ? part[2] * part[3] : areaOf(image); original.putImageData.call(this, image, x, y, ...part); },
    });
    /** The pixels one small stroke touches on a picture, which is painted again by the next one unless it has moved. */
    function work(brush, picture, mirrors) {
      if (!picture.canvas || moved.has(picture.canvas)) {
        if (picture.canvas) picture.canvas.width = picture.canvas.height = 0;
        picture.canvas = document.createElement('canvas'); picture.canvas.width = picture.width; picture.canvas.height = picture.height;
      }
      // Layers of a picture that fits the graphics card are there after the first stroke.
      const context = picture.canvas.getContext('2d', { willReadFrequently: isLarge(picture) });
      context.fillStyle = '#30a040'; context.fillRect(0, 0, 900, 700); pixels = 0;
      kinds.forEach((proto, at) => Object.assign(proto, counted(originals[at])));
      globalThis.OffscreenCanvas = class extends Offscreen { constructor(width, height) { super(width, height); pixels += width * height; } };
      try {
        const stroke = createSjStroke(context, brush, { color: '#c03070', size: 24, opacity: 1, seed: 'work', batch: true, mirrors });
        for (let step = 0; step <= 12; step++) { stroke.move(300 + step * 5, 300 + step, .5, step * 8); if (step % 4 === 0) stroke.flush(); }
        stroke.end();
      } finally { kinds.forEach((proto, at) => Object.assign(proto, originals[at])); globalThis.OffscreenCanvas = Offscreen; }
      return Math.round(pixels);
    }
    const pictures = { small: { width: 1024, height: 1024 }, ordinary: { width: 2560, height: 2048 }, large: { width: 17000, height: 1024 } }, grown = [], flip = [new DOMMatrix(), new DOMMatrix([-1, 0, 0, 1, 700, 0])];
    const compare = (name, brush, mirrors) => {
      // The first stroke makes the artwork that later ones share, once for each kind of canvas.
      for (const size of ['small', 'large']) work(brush, pictures[size], mirrors);
      const small = work(brush, pictures.small, mirrors);
      for (const size of ['ordinary', 'large']) { const pixels = work(brush, pictures[size], mirrors); if (pixels > small * 1.02) grown.push(`${name}, ${size} picture: ${small} to ${pixels}`); }
    };
    for (const brush of SJ_BRUSHES) compare(brush.id, brush);
    // Mirrored splats are left out. On the graphics card they differ from copy to copy, so they are drawn in main memory, on a
    // surface as large as the picture: on a smaller one some of their edges come out different.
    for (const id of ['ink-pen', 'sprig-ivy', 'charcoal-dust', 'blur']) compare(`${id} mirrored`, SJ_BRUSHES.find(brush => brush.id === id), flip);
    compare('own tip', { ...SJ_BRUSHES[0], mask: btoa(String.fromCharCode(...new Uint8Array(4096).fill(200))) });
    return { grown: grown.length, first: grown.slice(0, 20) };
  });
  check('a small stroke of any SJ brush costs the same on a picture of any size', found.grown === 0, found);
}
