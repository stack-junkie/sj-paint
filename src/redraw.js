// Draws a surface again for an edit of the whole picture. The page and redraw-worker.js both run this, so the pixels are the same.
// `job` is { kind, width, height } with the size of the result, and what that kind needs.
const TILE = 256;
const DRAW = {
  // Quarter turns and mirror images move whole pixels, so there is nothing to smooth.
  rotate(source, { width, height, angle }, make) {
    const canvas = make(width, height), ctx = canvas.getContext('2d');
    if (angle === 90 || angle === 270) {
      ctx.imageSmoothingEnabled = false;
      if (angle === 90) ctx.setTransform(0, 1, -1, 0, width, 0); else ctx.setTransform(0, -1, 1, 0, 0, height);
      // A row of the source becomes a column. Small tiles keep the pixels of both close together in memory.
      for (let y = 0; y < source.height; y += TILE) for (let x = 0; x < source.width; x += TILE) {
        const across = Math.min(TILE, source.width - x), down = Math.min(TILE, source.height - y);
        ctx.drawImage(source, x, y, across, down, x, y, across, down);
      }
    } else if (angle === 180) { ctx.imageSmoothingEnabled = false; ctx.setTransform(-1, 0, 0, -1, width, height); ctx.drawImage(source, 0, 0); }
    else {
      ctx.translate(width / 2, height / 2); ctx.rotate(angle * Math.PI / 180);
      ctx.drawImage(source, -source.width / 2, -source.height / 2);
    }
    return canvas;
  },
  flip(source, { width, height, horizontal }, make) {
    const canvas = make(width, height), ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (horizontal) ctx.setTransform(-1, 0, 0, 1, width, 0); else ctx.setTransform(1, 0, 0, -1, 0, height);
    ctx.drawImage(source, 0, 0);
    return canvas;
  },
  /** The source at its base size, scaled or cut off there, and then skewed. */
  resize(source, { width, height, baseWidth, baseHeight, scale, smooth, sx, sy }, make) {
    const base = make(baseWidth, baseHeight), flat = base.getContext('2d');
    if (scale) { flat.imageSmoothingEnabled = smooth; flat.drawImage(source, 0, 0, baseWidth, baseHeight); flat.imageSmoothingEnabled = true; }
    else flat.drawImage(source, 0, 0);
    if (!sx && !sy) return base;
    const canvas = make(width, height), ctx = canvas.getContext('2d');
    ctx.setTransform(1, sy, sx, 1, sx < 0 ? -sx * baseHeight : 0, sy < 0 ? -sy * baseWidth : 0);
    ctx.drawImage(base, 0, 0);
    base.width = base.height = 0;
    return canvas;
  },
  invert(source, { width, height }, make) {
    const canvas = make(width, height), ctx = canvas.getContext('2d'), rows = Math.max(1, Math.floor(2 ** 22 / width));
    // Read from a small surface: the source can be a bitmap, which has no pixels to read.
    const band = make(width, Math.min(rows, height)), from = band.getContext('2d');
    for (let y = 0; y < height; y += rows) {
      const down = Math.min(rows, height - y);
      from.clearRect(0, 0, width, down); from.drawImage(source, 0, -y);
      const image = from.getImageData(0, 0, width, down), words = new Uint32Array(image.data.buffer);
      for (let i = 0; i < words.length; i++) if (words[i] >>> 24) words[i] ^= 0xffffff;
      ctx.putImageData(image, 0, y);
    }
    band.width = band.height = 0;
    return canvas;
  },
};
/** `make(width, height)` gives the canvases, all in main memory. `source` is anything that can be drawn on them. */
export function redrawSurface(job, source, make) {
  const canvas = DRAW[job.kind](source, job, make), ctx = canvas.getContext('2d');
  ctx.resetTransform(); ctx.imageSmoothingEnabled = true;
  return canvas;
}
