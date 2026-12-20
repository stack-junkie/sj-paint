// Finds where two surfaces of the same size differ. A surface is a canvas, or an object with its size and a `read` that gives
// the pixels of an area like getImageData. Areas are { x, y, width, height }.
import { assertCanvasMemory } from './canvas-memory.js';
import { finish } from './pixel-region.js';

export function union(a, b) {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}
export const contains = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
export const readSurface = (surface, x, y, width, height) => surface.read ? surface.read(x, y, width, height)
  : surface.getContext('2d', { willReadFrequently: true }).getImageData(x, y, width, height);
/** A canvas in main memory for a worker. Throws when there is no memory for it. */
export const makeOffscreen = (width, height) => { const canvas = new OffscreenCanvas(width, height); canvas.getContext('2d', { willReadFrequently: true }); return assertCanvasMemory(canvas); };
/** An ImageBitmap as a surface. A part of it has to be drawn to be read. */
export const bitmapSurface = bitmap => ({ width: bitmap.width, height: bitmap.height, read(x, y, width, height) {
  const part = makeOffscreen(width, height), context = part.getContext('2d');
  context.drawImage(bitmap, -x, -y);
  const image = context.getImageData(0, 0, width, height);
  part.width = part.height = 0;
  return image;
} });
/**
 * An ImageData as the surface it makes when it is put on a canvas, for a worker. A canvas keeps fewer colors for a faint pixel
 * and none for a transparent one, so different bytes can be the same pixel.
 */
export const imageSurface = image => ({ width: image.width, height: image.height, read(x, y, width, height) {
  const part = makeOffscreen(width, height), context = part.getContext('2d');
  context.putImageData(image, -x, -y, x, y, width, height);
  const stored = context.getImageData(0, 0, width, height);
  part.width = part.height = 0;
  return stored;
} });
const words = (surface, ...area) => { const { data } = readSurface(surface, ...area); return new Uint32Array(data.buffer, data.byteOffset, data.length / 4); };
/**
 * The smallest rectangle that holds every pixel where two same sized canvases differ, or null. `within` limits the search.
 * A `b` of null stands for an empty canvas. The search comes in from each side of the area and stops where it meets a
 * difference, so it reads all pixels only when the canvases are the same.
 */
export const differingRect = (a, b, within = null) => finish(differingSteps(a, b, within));
/** `differingRect` in steps, one for each block that is read. */
export function* differingSteps(a, b, within = null) {
  if (a === b) return null;
  if (a.areas && a.canvas === b && !within) {
    const { areas } = a, size = area => area.width * area.height, box = areas.reduce(union, null);
    if (!box) return null;
    // Every read waits for the graphics card, so areas that fill most of the box around them are read in one go.
    if (size(box) <= 2 * areas.reduce((sum, area) => sum + size(area), 0)) return yield* differingSteps(a, b, box);
    let found = null;
    for (const area of areas) found = union(found, yield* differingSteps(a, b, area));
    return found;
  }
  const { x: left, y: top, width, height } = within ?? { x: 0, y: 0, width: a.width, height: a.height };
  if (!width || !height) return null;
  // Most differences reach close to the sides, so the first reads are small. Where they find nothing they grow: on the graphics
  // card many small reads take longer than a few large ones, and the old pixels of a stroke can be there.
  const most = 2 ** 22;
  let size = a.areas ? most : 2 ** 16, x0 = width, x1 = -1;
  const take = length => { const count = Math.max(16, Math.floor(size / length)); size = Math.min(most, size * 2); return count; };
  /** Widen x0 to x1 by the differences in a block. Returns its first and last row that has one, or null. */
  const search = (x, y, w, h) => {
    const before = words(a, left + x, top + y, w, h), after = b && words(b, left + x, top + y, w, h);
    let first = -1, last = -1;
    for (let row = 0, start = 0; row < h; row++, start += w) {
      let lo = 0, hi = w - 1;
      if (after) { while (lo < w && before[start + lo] === after[start + lo]) lo++; } else while (lo < w && !before[start + lo]) lo++;
      if (lo === w) continue;
      if (after) { while (before[start + hi] === after[start + hi]) hi--; } else while (!before[start + hi]) hi--;
      if (first < 0) first = y + row;
      last = y + row; x0 = Math.min(x0, x + lo); x1 = Math.max(x1, x + hi);
    }
    return first < 0 ? null : [first, last];
  };
  let y = 0, rows = null;
  while (y < height && !rows) { const h = Math.min(take(width), height - y); rows = search(0, y, width, h); y += h; yield; }
  if (!rows) return null;
  const [y0] = rows; let [, y1] = rows, end = height;
  for (let below = null; end > y && !below;) { const h = Math.min(take(width), end - y); below = search(0, end -= h, width, h); if (below) [, y1] = below; yield; }
  // The rows between those two blocks can only add differences further left or right.
  const between = end - y;
  for (let x = 0; between > 0 && x < x0;) { const w = Math.min(take(between), x0 - x); search(x, y, w, between); x += w; yield; }
  for (let x = width - 1; between > 0 && x > x1;) { const w = Math.min(take(between), x - x1); search(x - w + 1, y, w, between); x -= w; yield; }
  return { x: left + x0, y: top + y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
