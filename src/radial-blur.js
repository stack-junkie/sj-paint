// Zoom blur and spin blur: several passes over the picture, each of which blends every pixel with one or two copies of the picture that are
// scaled or turned around a point. Each pass extends the streak of the one before, so three passes of a spin blur cover 27 angles with six samples.
// A pass only reads what the last one left, so its rows can be shared out over several workers.

/**
 * The passes for a streak of `distance` times the longest side. `copies` is how often each multiplies the angles or sizes covered. `lines(step)`
 * gives the copies of a pass as [ax, bx, ay, by]: a pixel at (x, y) from the point is blended with the one at (ax * x + bx * y, ay * x + by * y) from it.
 */
export function radialPasses({ width, height }, distance, copies, lines) {
  const span = Math.max(width, height) * distance, passes = [];
  let count = copies;
  while (count < span && count < 512) count *= copies;
  for (let step = 1; step < count; step *= copies) passes.push(lines(step / (count - 1)));
  return passes;
}
/** The rows a pass reads for rows `from` to `to` of the picture, as [first, end]. */
function rowsRead({ width, height, cx, cy }, copies, from, to) {
  const ox = (width - 1) * cx / 100, oy = (height - 1) * cy / 100;
  const ends = copies.flatMap(([, , ay, by]) => [0, width - 1].flatMap(x => [from, to - 1].map(y => oy + ay * (x - ox) + by * (y - oy))));
  return [Math.max(0, Math.min(from, Math.floor(Math.min(...ends)) - 1)), Math.min(height, Math.max(to, Math.ceil(Math.max(...ends)) + 2))];
}
/**
 * Blend rows `from` to `to` of a pass into `out`, which starts at row `from`. `source` has the pixels from before the pass, from row `first` on.
 * Samples are bilinear, in color multiplied by alpha, and the sides of the picture are extended.
 */
export function blendRows(out, source, first, { width, height, cx, cy }, copies, from, to) {
  const ox = (width - 1) * cx / 100, oy = (height - 1) * cy / 100, lastX = width - 1, lastY = height - 1, samples = copies.length + 1;
  const words = new Uint32Array(source.buffer, source.byteOffset, source.length / 4);
  const alpha = new Float64Array(width), red = new Float64Array(width), green = new Float64Array(width), blue = new Float64Array(width);
  for (let y = from, i = 0; y < to; y++) {
    for (let x = 0, at = (y - first) * width; x < width; x++, at++) {
      const own = words[at], opacity = own >>> 24;
      alpha[x] = opacity; red[x] = (own & 255) * opacity; green[x] = (own >>> 8 & 255) * opacity; blue[x] = (own >>> 16 & 255) * opacity;
    }
    for (const [ax, bx, ay, by] of copies) {
      const addX = bx * (y - oy), addY = by * (y - oy);
      for (let x = 0; x < width; x++) {
        const sx = Math.max(0, Math.min(ox + ax * (x - ox) + addX, lastX)), sy = Math.max(0, Math.min(oy + ay * (x - ox) + addY, lastY));
        const left = sx | 0, top = sy | 0, above = (top - first) * width + left, below = top < lastY ? above + width : above, right = left < lastX ? 1 : 0;
        const a = words[above], b = words[above + right], c = words[below], d = words[below + right], u = sx - left, v = sy - top;
        const wa = (a >>> 24) * (1 - u) * (1 - v), wb = (b >>> 24) * u * (1 - v), wc = (c >>> 24) * (1 - u) * v, wd = (d >>> 24) * u * v;
        alpha[x] += wa + wb + wc + wd;
        red[x] += (a & 255) * wa + (b & 255) * wb + (c & 255) * wc + (d & 255) * wd;
        green[x] += (a >>> 8 & 255) * wa + (b >>> 8 & 255) * wb + (c >>> 8 & 255) * wc + (d >>> 8 & 255) * wd;
        blue[x] += (a >>> 16 & 255) * wa + (b >>> 16 & 255) * wb + (c >>> 16 & 255) * wc + (d >>> 16 & 255) * wd;
      }
    }
    for (let x = 0; x < width; x++, i += 4) {
      out[i + 3] = alpha[x] / samples;
      const factor = out[i + 3] ? 1 / alpha[x] : 0;
      out[i] = red[x] * factor; out[i + 1] = green[x] * factor; out[i + 2] = blue[x] * factor;
    }
  }
}
/** Blur an image in place. `place` has the point as { cx, cy } in percent. */
export function radialBlur({ data, width, height }, { cx, cy }, passes) {
  const source = new Uint8ClampedArray(data.length);
  for (const copies of passes) { source.set(data); blendRows(data, source, 0, { width, height, cx, cy }, copies, 0, height); }
}
/**
 * `radialBlur` with the rows of each pass shared out over `workers`, which answer `blendPart`. Each gets a copy of the rows it reads. The
 * bytes come out the same.
 */
export async function radialBlurShared({ data, width, height }, { cx, cy }, passes, workers) {
  const size = { width, height, cx, cy }, rows = Math.ceil(height / workers.length);
  for (const copies of passes) {
    // All parts are copied before the first result is written over them.
    const parts = workers.map((worker, index) => {
      const from = Math.min(height, index * rows), to = Math.min(height, from + rows), [first, end] = rowsRead(size, copies, from, to);
      return { worker, from, message: { source: data.slice(first * width * 4, end * width * 4), first, size, copies, from, to } };
    }).filter(({ message }) => message.to > message.from);
    await Promise.all(parts.map(({ worker, from, message }) => new Promise((resolve, reject) => {
      worker.onmessage = ({ data: { rows: done, error } }) => { if (error) return reject(new Error(error)); data.set(done, from * width * 4); resolve(); };
      worker.onerror = event => { event.preventDefault(); reject(new Error('Could not run the filter.')); };
      worker.postMessage({ part: message }, [message.source.buffer]);
    })));
  }
}
/** The rows that one worker of `radialBlurShared` is asked for. */
export function blendPart({ source, first, size, copies, from, to }) {
  const rows = new Uint8ClampedArray((to - from) * size.width * 4);
  blendRows(rows, source, first, size, copies, from, to);
  return rows;
}
