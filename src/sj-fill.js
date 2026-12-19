// Line art fill: a fill that does not leak through small gaps in the lines, and can spread under them.
import { BAND, Region, arrayPixels, findRegion, finish, flood } from './pixel-region.js';

const grow = (box, by, width, height) => {
  const x = Math.max(0, box.x - by), y = Math.max(0, box.y - by);
  return { x, y, width: Math.min(width, box.x + box.width + by) - x, height: Math.min(height, box.y + box.height + by) - y };
};
/**
 * Two pixels dx and dy apart are 3 * max + min of their absolute values away from each other, in thirds of a pixel, so the pixels within
 * `limit` of a pixel are, in the row dy away, the ones at most `reach[dy]` columns to either side. Index by the absolute dy.
 */
function ballReach(limit) {
  const reach = [];
  for (let dy = 0; 3 * dy <= limit; dy++) {
    let dx = 0;
    while (3 * Math.max(dx + 1, dy) + Math.min(dx + 1, dy) <= limit) dx++;
    reach.push(dx);
  }
  return reach;
}
/** Steps that give the pixels within the ball `reach` of a region that lies in the rows `top` to `bottom`. */
function* widen(region, top, bottom, reach) {
  const { width, height, stride, bits } = region, wide = new Region(width, height), into = wide.bits;
  let row = new Int32Array(stride), spare = new Int32Array(stride);
  for (let y = top; y < bottom; y++) {
    const start = y * stride;
    let low = 0, high = stride - 1;
    while (low < stride && !bits[start + low]) low++;
    if (low === stride) continue;
    while (!bits[start + high]) high--;
    for (let at = 0; at < stride; at++) row[at] = bits[start + at];
    // The rows furthest away take the narrowest part of the ball, so the row only grows.
    for (let dy = reach.length - 1, grown = 0; dy >= 0; dy--) {
      while (grown < reach[dy]) {
        // Moved by at most twice its reach and one, the copies still touch.
        const by = Math.min(2 * grown + 1, reach[dy] - grown), words = by >> 5, shift = by & 31;
        low = Math.max(0, low - words - 1); high = Math.min(stride - 1, high + words + 1);
        for (let at = low; at <= high; at++) {
          let word = row[at];
          const left = at - words, right = at + words;
          if (left >= 0) word |= row[left] << shift;
          if (right < stride) word |= row[right] >>> shift;
          if (shift) {
            if (left > 0) word |= row[left - 1] >>> 32 - shift;
            if (right + 1 < stride) word |= row[right + 1] << 32 - shift;
          }
          spare[at] = word;
        }
        for (let at = 0; at < low; at++) spare[at] = 0;
        for (let at = high + 1; at < stride; at++) spare[at] = 0;
        [row, spare] = [spare, row]; grown += by;
      }
      for (const to of dy ? [y - dy, y + dy] : [y]) if (to >= 0 && to < height) for (let at = low, pixel = to * stride + low; at <= high; at++, pixel++) into[pixel] |= row[at];
    }
    if (y % BAND === BAND - 1) yield;
  }
  if (wide.last !== -1) for (let at = stride - 1; at < into.length; at += stride) into[at] &= wide.last;
  return wide;
}

/**
 * Steps that find the pixels a line art fill covers, as { region, bounds }.
 * `gap` is the widest opening in pixels that still holds the fill in. `expand` grows the result by that many pixels in every direction.
 * Only the area that connects to (x, y) and a little around it is read.
 */
export function* lineArtFill(pixels, x, y, { tolerance = 0, gap = 0, expand = 0 } = {}) {
  const { width, height } = pixels, found = yield* findRegion(pixels, x, y, { tolerance });
  let { region, bounds } = found;
  if (gap > 0) {
    // Thicken everything that is not fill color by half the gap, which closes openings up to that
    // width, flood what is left, then grow the flood back out to the lines.
    const limit = Math.floor(gap / 2 * 3), box = grow(bounds, Math.floor(limit / 3) + 1, width, height), bottom = box.y + box.height;
    for (let row = box.y; row < bottom; row++) if (found.ready(row)) yield;
    const walls = new Region(width, height), { stride, last } = walls;
    for (let row = box.y, at = box.y * stride; row < bottom; row++) {
      for (let column = 0; column < stride; column++, at++) walls.bits[at] = ~(region.bits[at] | found.alike.bits[at]);
      walls.bits[at - 1] &= last;
    }
    yield;
    const open = region.copy().subtract(yield* widen(walls, box.y, bottom, ballReach(limit)));
    const core = yield* flood(open, x, y);
    if (core.bounds) {
      const near = yield* widen(core.region, core.bounds.y, core.bounds.y + core.bounds.height, ballReach(limit + 3));
      for (let at = 0; at < near.bits.length; at++) near.bits[at] &= region.bits[at];
      region = near; bounds = region.bounds();
    }
  }
  if (expand > 0) {
    region = yield* widen(region, bounds.y, bounds.y + bounds.height, ballReach(expand * 3));
    bounds = grow(bounds, expand, width, height);
  }
  return { region, bounds };
}
/** Steps of a line art fill at (x, y) of a document with a color in RGBA bytes. The document changes in the last one. */
export function* lineFillSteps(doc, x, y, color, { onlyActive = false, ...options }) {
  yield* doc.recolorSteps('Line art fill', yield* lineArtFill(doc.searchPixels({ onlyActive }), x, y, options), color);
}
/** The pixels a line art fill covers in RGBA bytes, as a Uint8Array mask. See lineArtFill. */
export function lineArtRegion(data, width, height, x, y, options) {
  return finish(finish(lineArtFill(arrayPixels(data, width, height), x, y, options)).region.bytes());
}
