// Line art fill: a fill that does not leak through small gaps in the lines, and can spread under them.
import { findRegion, colorTest, pixelWords } from './engine.js';
import { chamfer } from './sj-effects.js';

const grow = (box, by, width, height) => {
  const x = Math.max(0, box.x - by), y = Math.max(0, box.y - by);
  return { x, y, width: Math.min(width, box.x + box.width + by) - x, height: Math.min(height, box.y + box.height + by) - y };
};
/**
 * The chamfer distance (thirds of a pixel) between two pixels dx and dy apart is 3 * max + min of their absolute values, so the pixels within
 * `limit` of a pixel are, in the row dy away, the ones at most `reach[dy]` columns to either side (-1: none). Index by the absolute dy.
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
/** Set to `value` every pixel of a width x height array within the ball of the pixels x0..x1 of row y. */
function stamp(target, value, width, height, y, x0, x1, reach) {
  for (let dy = 1 - reach.length; dy < reach.length; dy++) {
    const row = y + dy;
    if (row < 0 || row >= height) continue;
    const spread = reach[Math.abs(dy)];
    target.fill(value, row * width + Math.max(0, x0 - spread), row * width + Math.min(width - 1, x1 + spread) + 1);
  }
}
/** Call visit(row, first, last) for each run of non-zero pixels in the rows of a box of a mask. */
function eachRun(mask, width, box, visit) {
  for (let row = box.y; row < box.y + box.height; row++) {
    const start = row * width;
    for (let x = box.x, end = box.x + box.width; x < end; x++) {
      if (!mask[start + x]) continue;
      const first = x;
      while (x + 1 < end && mask[start + x + 1]) x++;
      visit(row, first, x);
    }
  }
}

/**
 * The pixels a line art fill covers, as a Uint8Array mask, with the box that holds all of them.
 * `gap` is the widest opening in pixels that still holds the fill in. `expand` grows the result by that many pixels in every direction.
 * Past the flood only a box around the area is looked at, since a distance of d thirds of a pixel reaches at most d / 3 pixels.
 * Thickening and growing set the balls of a few runs of pixels (`method` 'balls'), or measure the distance to every pixel of the box
 * ('distance'), which is cheaper when there are very many runs. 'auto' takes the one that looks cheaper.
 * `ready(y)`, when given, is called before row y of `data` is read for the first time, see lazyPixels.
 */
export function lineArtFill(data, width, height, x, y, { tolerance = 0, gap = 0, expand = 0, method = 'auto', ready = null } = {}) {
  const found = findRegion(data, width, height, x, y, tolerance, true, null, ready);
  let region = found.mask, bounds = found.bounds;
  if (gap > 0 && bounds) {
    // Thicken everything that is not fill color by half the gap, which closes openings up to that
    // width, flood what is left, then grow the flood back out to the lines.
    const reach = gap / 2 * 3, limit = Math.floor(reach), box = grow(bounds, Math.floor(limit / 3) + 1, width, height), count = box.width * box.height;
    const words = pixelWords(data, width * height), fits = colorTest(data, words, x, y, width, tolerance), balls = ballReach(limit), wider = ballReach(limit + 3);
    const alike = new Uint8Array(count), walls = [], budget = method === 'balls' ? Infinity : method === 'distance' ? -1 : count / (2 * balls.length);
    for (let row = 0, at = 0; row < box.height; row++) {
      let from = -1;
      ready?.(box.y + row);
      // Pixels of one color are asked about once.
      for (let column = 0, pixel = (box.y + row) * width + box.x, word = -1, fit = false; column < box.width; column++, pixel++, at++) {
        if (words[pixel] !== word) { word = words[pixel]; fit = fits(pixel); }
        if (fit) { alike[at] = 1; if (from >= 0) { walls.push(row, from, column - 1); from = -1; } }
        else if (from < 0) from = column;
      }
      if (from >= 0) walls.push(row, from, box.width - 1);
      if (walls.length / 3 > budget) break;
    }
    const seed = (y - box.y) * box.width + x - box.x, near = new Uint8Array(count);
    let open;
    if (walls.length / 3 <= budget) {
      open = alike;
      for (let i = 0; i < walls.length; i += 3) stamp(open, 0, box.width, box.height, walls[i], walls[i + 1], walls[i + 2], balls);
    } else {
      // Many runs: the distance to the nearest non-fill pixel of the whole box, in two passes.
      for (let row = 0, at = 0; row < box.height; row++) { ready?.(box.y + row); for (let column = 0, pixel = (box.y + row) * width + box.x; column < box.width; column++, pixel++, at++) alike[at] = fits(pixel) ? 1 : 0; }
      const away = chamfer(box.width, box.height, alike, true);
      open = alike;
      for (let at = 0; at < count; at++) if (away[at] <= reach) open[at] = 0;
    }
    if (open[seed]) {
      const core = new Uint8Array(count), spans = [];
      spreadInside(core, box.width, box.height, seed, open, spans);
      if (spans.length / 3 <= budget) for (let i = 0; i < spans.length; i += 3) stamp(near, 1, box.width, box.height, spans[i], spans[i + 1], spans[i + 2], wider);
      else { const to = chamfer(box.width, box.height, core); for (let at = 0; at < count; at++) if (to[at] <= reach + 3) near[at] = 1; }
      for (let row = 0; row < bounds.height; row++) {
        for (let column = 0, pixel = (bounds.y + row) * width + bounds.x, at = (bounds.y - box.y + row) * box.width + bounds.x - box.x; column < bounds.width; column++, pixel++, at++) {
          if (region[pixel] && !near[at]) region[pixel] = 0;
        }
      }
    }
  }
  if (expand > 0 && bounds) {
    const grown = new Uint8Array(width * height), balls = ballReach(expand * 3), box = grow(bounds, expand + 1, width, height);
    let runs = 0;
    const limit = method === 'balls' ? Infinity : method === 'distance' ? -1 : width * height / (2 * balls.length);
    eachRun(region, width, bounds, () => { runs++; });
    if (runs <= limit) eachRun(region, width, bounds, (row, first, last) => stamp(grown, 1, width, height, row, first, last, balls));
    else {
      const seeds = new Uint8Array(box.width * box.height);
      for (let row = 0; row < box.height; row++) seeds.set(region.subarray((box.y + row) * width + box.x, (box.y + row) * width + box.x + box.width), row * box.width);
      const near = chamfer(box.width, box.height, seeds);
      for (let row = 0; row < box.height; row++) for (let column = 0, pixel = (box.y + row) * width + box.x, at = row * box.width; column < box.width; column++, pixel++, at++) if (near[at] <= expand * 3) grown[pixel] = 1;
    }
    region = grown; bounds = grow(bounds, expand, width, height);
  }
  return { mask: region, bounds };
}
/** The pixels a line art fill covers, as a Uint8Array mask. See lineArtFill. */
export function lineArtRegion(data, width, height, x, y, options) { return lineArtFill(data, width, height, x, y, options).mask; }

/** Set to 1 the pixels of `mask` that connect to `seed` through the non-zero pixels of `ok`, and add the (row, first, last) of each run to `spans`. */
function spreadInside(mask, width, height, seed, ok, spans) {
  const stack = [seed];
  while (stack.length) {
    const pixel = stack.pop();
    if (mask[pixel]) continue;
    const rowStart = pixel - pixel % width, rowEnd = rowStart + width - 1, y = rowStart / width;
    let left = pixel, right = pixel;
    while (left > rowStart && !mask[left - 1] && ok[left - 1]) left--;
    while (right < rowEnd && !mask[right + 1] && ok[right + 1]) right++;
    mask.fill(1, left, right + 1);
    spans.push(y, left - rowStart, right - rowStart);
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
