// Line art fill: a fill that does not leak through small gaps in the lines, and can spread under them.
import { findRegion, colorTest, pixelWords } from './engine.js';
import { chamfer } from './sj-effects.js';

const grow = (box, by, width, height) => {
  const x = Math.max(0, box.x - by), y = Math.max(0, box.y - by);
  return { x, y, width: Math.min(width, box.x + box.width + by) - x, height: Math.min(height, box.y + box.height + by) - y };
};

/**
 * The pixels a line art fill covers, as a Uint8Array mask, with the box that holds all of them.
 * `gap` is the widest opening in pixels that still holds the fill in. `expand` grows the result by that many pixels in every direction.
 * Past the flood, only a box around the area is looked at: a distance of d thirds of a pixel reaches at most d / 3 pixels.
 */
export function lineArtFill(data, width, height, x, y, { tolerance = 0, gap = 0, expand = 0 } = {}) {
  const found = findRegion(data, width, height, x, y, tolerance, true);
  let region = found.mask, bounds = found.bounds;
  if (gap > 0 && bounds) {
    // Thicken everything that is not fill color by half the gap, which closes openings up to that
    // width, flood what is left, then grow the flood back out to the lines.
    const reach = gap / 2 * 3, box = grow(bounds, Math.ceil(reach / 3) + 1, width, height), count = box.width * box.height;
    const words = pixelWords(data, width * height), fits = colorTest(data, words, x, y, width, tolerance);
    const alike = new Uint8Array(count);
    for (let row = 0, at = 0; row < box.height; row++) for (let column = 0, pixel = (box.y + row) * width + box.x; column < box.width; column++, pixel++, at++) alike[at] = fits(pixel) ? 1 : 0;
    const walls = chamfer(box.width, box.height, alike, true), open = new Uint8Array(count);
    for (let at = 0; at < count; at++) if (walls[at] > reach) open[at] = 1;
    const seed = (y - box.y) * box.width + x - box.x;
    if (open[seed]) {
      const both = new Uint8Array(count);
      for (let at = 0; at < count; at++) both[at] = alike[at] & open[at];
      const core = new Uint8Array(count), near = (spreadInside(core, box.width, box.height, seed, both), chamfer(box.width, box.height, core));
      for (let row = 0; row < bounds.height; row++) {
        for (let column = 0, pixel = (bounds.y + row) * width + bounds.x, at = (bounds.y - box.y + row) * box.width + bounds.x - box.x; column < bounds.width; column++, pixel++, at++) {
          if (region[pixel] && !(near[at] <= reach + 3)) region[pixel] = 0;
        }
      }
    }
  }
  if (expand > 0 && bounds) {
    const box = grow(bounds, expand + 1, width, height), count = box.width * box.height, seeds = new Uint8Array(count);
    for (let row = 0; row < box.height; row++) seeds.set(region.subarray((box.y + row) * width + box.x, (box.y + row) * width + box.x + box.width), row * box.width);
    const near = chamfer(box.width, box.height, seeds), grown = new Uint8Array(width * height);
    for (let row = 0; row < box.height; row++) for (let column = 0, pixel = (box.y + row) * width + box.x, at = row * box.width; column < box.width; column++, pixel++, at++) if (near[at] <= expand * 3) grown[pixel] = 1;
    region = grown; bounds = grow(bounds, expand, width, height);
  }
  return { mask: region, bounds };
}
/** The pixels a line art fill covers, as a Uint8Array mask. See lineArtFill. */
export function lineArtRegion(data, width, height, x, y, options) { return lineArtFill(data, width, height, x, y, options).mask; }

/** Set to 1 the pixels of `mask` that connect to `seed` through the non-zero pixels of `ok`. */
function spreadInside(mask, width, height, seed, ok) {
  const stack = [seed];
  while (stack.length) {
    const pixel = stack.pop();
    if (mask[pixel]) continue;
    const rowStart = pixel - pixel % width, rowEnd = rowStart + width - 1, y = rowStart / width;
    let left = pixel, right = pixel;
    while (left > rowStart && !mask[left - 1] && ok[left - 1]) left--;
    while (right < rowEnd && !mask[right + 1] && ok[right + 1]) right++;
    mask.fill(1, left, right + 1);
    for (let side = 0; side < 2; side++) {
      if (side ? y === height - 1 : !y) continue;
      const row = side ? width : -width;
      for (let next = left + row, end = right + row, inside = false; next <= end; next++) {
        const open = !mask[next] && ok[next] !== 0;
        if (open && !inside) stack.push(next);
        inside = open;
      }
    }
  }
}
