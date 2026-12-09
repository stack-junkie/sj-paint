// Line art fill: a fill that does not leak through small gaps in the lines, and can spread under them.
import { matchRegion } from './engine.js';
import { chamfer } from './sj-effects.js';

/**
 * The pixels a line art fill covers, as a Uint8Array mask. `gap` is the widest opening in pixels
 * that still holds the fill in. `expand` grows the result by that many pixels in every direction.
 */
export function lineArtRegion(data, width, height, x, y, { tolerance = 0, gap = 0, expand = 0 } = {}) {
  let region = matchRegion(data, width, height, x, y, tolerance, true);
  if (gap > 0) {
    // Thicken everything that is not fill color by half the gap, which closes openings up to that
    // width, flood what is left, then grow the flood back out to the lines.
    const alike = matchRegion(data, width, height, x, y, tolerance, false), reach = gap / 2 * 3;
    const walls = chamfer(width, height, pixel => !alike[pixel]), open = new Uint8Array(width * height);
    for (let pixel = 0; pixel < open.length; pixel++) if (walls[pixel] > reach) open[pixel] = 1;
    if (open[y * width + x]) {
      const core = matchRegion(data, width, height, x, y, tolerance, true, open), near = chamfer(width, height, pixel => core[pixel]);
      for (let pixel = 0; pixel < region.length; pixel++) region[pixel] = region[pixel] && near[pixel] <= reach + 3 ? 1 : 0;
    }
  }
  if (expand > 0) {
    const near = chamfer(width, height, pixel => region[pixel]), grown = new Uint8Array(width * height);
    for (let pixel = 0; pixel < grown.length; pixel++) if (near[pixel] <= expand * 3) grown[pixel] = 1;
    region = grown;
  }
  return region;
}
