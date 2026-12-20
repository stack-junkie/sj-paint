// Thin lines for natural media strokes. They are added up as fractions on the working surface, because a canvas rounds a line of
// one percent to nothing, and hundreds of them have to build up.
import { TILE_MASK, TILE_SHIFT } from './media-surface.js';

const { abs, ceil, floor, hypot, max, min, sqrt } = Math;
/** A line thinner than this many pixels is drawn this wide and fainter by the same share. */
const THINNEST = .8;
/** Lines longer than this are noted in parts, so the box around a slanted one stays small. */
const PART = 96;

/**
 * Call `visit(x, y, cover)` for each pixel of a line from (x0, y0) to (x1, y1) inside the box, with its share of the pixel.
 * `half` is half the width. The ends are round, or cut straight at the ends so lines that follow each other do not overlap.
 */
export function walkLine(x0, y0, x1, y1, half, round, left, top, right, bottom, visit) {
  const dx = x1 - x0, dy = y1 - y0, length = hypot(dx, dy);
  if (length < 1e-6 && !round) return;
  const ux = length ? dx / length : 1, uy = length ? dy / length : 0, steep = abs(uy) > abs(ux), edge = half + .5;
  // Go along the longer side, and across it as far as the line is wide there.
  const along = abs(steep ? uy : ux), slope = (steep ? ux : uy) / (steep ? uy : ux), spread = edge / along, over = round ? edge : edge * abs(steep ? ux : uy) + .5;
  const a0 = steep ? y0 : x0, a1 = steep ? y1 : x1, b0 = steep ? x0 : y0, low = steep ? left : top, high = steep ? right : bottom;
  for (let a = max(steep ? top : left, ceil(min(a0, a1) - over - .5)), last = min(steep ? bottom : right, floor(max(a0, a1) + over + .5)); a < last; a++) {
    const middle = b0 + (a + .5 - a0) * slope;
    for (let b = max(low, ceil(middle - spread - .5)), end = min(high, floor(middle + spread + .5)); b < end; b++) {
      const px = (steep ? b : a) + .5 - x0, py = (steep ? a : b) + .5 - y0, t = px * ux + py * uy;
      let cover;
      if (round) { const s = max(0, min(length, t)), ox = px - ux * s, oy = py - uy * s; cover = min(1, edge - sqrt(ox * ox + oy * oy)); }
      else cover = min(1, edge - abs(px * uy - py * ux)) * (min(t + .5, length) - max(t - .5, 0));
      if (cover > 0 && (round || t > -.5 && t < length + .5)) visit(steep ? b : a, steep ? a : b, cover);
    }
  }
}

/** Half the width of a line in picture pixels, and the share of its strength that is left when it is thinner than it can be drawn. */
export const lineWeight = wide => ({ half: max(THINNEST, wide) / 2, share: min(1, wide / THINNEST) });
/** Note the area of a line on the surface. */
export function touchLine(surface, x0, y0, x1, y1, half) {
  const parts = ceil(hypot(x1 - x0, y1 - y0) / PART) || 1, pad = half + 2;
  for (let n = 0; n < parts; n++) {
    const ax = x0 + (x1 - x0) * n / parts, ay = y0 + (y1 - y0) * n / parts, bx = x0 + (x1 - x0) * (n + 1) / parts, by = y0 + (y1 - y0) * (n + 1) / parts;
    surface.touch(min(ax, bx) - pad, min(ay, by) - pad, max(ax, bx) + pad, max(ay, by) + pad);
  }
}

/**
 * A pen for one mirrored copy of a stroke, on a surface with four fields: premultiplied color and cover. Places and widths are in
 * stroke pixels. `strength` is the cover of one line. Lines build up where they cross, or with `even` the strongest one counts.
 */
export function createLinePen(surface, place, { even = false } = {}) {
  const { width, height } = surface, atX = (x, y) => place.a * x + place.c * y + place.e, atY = (x, y) => place.b * x + place.d * y + place.f;
  let tile, column = -1, row = -1, red, green, blue, strength;
  function paint(x, y, cover) {
    if (x >> TILE_SHIFT !== column || y >> TILE_SHIFT !== row) { tile = surface.tileOf(x, y); column = x >> TILE_SHIFT; row = y >> TILE_SHIFT; }
    const data = tile.data, at = ((y & TILE_MASK) << TILE_SHIFT | x & TILE_MASK) * 4, old = data[at + 3];
    let a = strength * cover, keep = 1 - a, add = a, next = old * keep + a;
    // The newest color goes on top, at the strength that is already there.
    if (even) { next = max(old, a); add = old ? cover * next : next; keep = old ? (next - add) / old : 0; }
    data[at] = data[at] * keep + red * add; data[at + 1] = data[at + 1] * keep + green * add; data[at + 2] = data[at + 2] * keep + blue * add; data[at + 3] = next;
  }
  /** Set the color and strength, and return half the width in picture pixels. */
  function ink(wide, cover, color) {
    const { half, share } = lineWeight(wide * place.grow);
    [red, green, blue] = color; strength = min(1, cover) * share;
    return half;
  }
  function draw(x0, y0, x1, y1, half, round) {
    walkLine(x0, y0, x1, y1, half, round, 0, 0, width, height, paint);
    touchLine(surface, x0, y0, x1, y1, half);
  }
  return {
    /** A line from (x0, y0) to (x1, y1). */
    line(x0, y0, x1, y1, wide, cover, color, round = false) {
      const half = ink(wide, cover, color);
      draw(atX(x0, y0), atY(x0, y0), atX(x1, y1), atY(x1, y1), half, round);
    },
    /** A curve from the first to the last of four points, pulled toward the two between. */
    curve([ax, ay], [bx, by], [cx, cy], [dx, dy], wide, cover, color) {
      const half = ink(wide, cover, color), length = hypot(bx - ax, by - ay) + hypot(cx - bx, cy - by) + hypot(dx - cx, dy - cy), steps = max(2, min(48, ceil(length * place.grow / 7)));
      // Faint pieces must not overlap at their ends. Strong ones may, and then have no notches on the outside of the bend.
      const round = even || strength > .9;
      let x0 = atX(ax, ay), y0 = atY(ax, ay);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, s = 1 - t, p = s * s * s, q = 3 * s * s * t, r = 3 * s * t * t, u = t * t * t, x = p * ax + q * bx + r * cx + u * dx, y = p * ay + q * by + r * cy + u * dy, x1 = atX(x, y), y1 = atY(x, y);
        draw(x0, y0, x1, y1, half, round); x0 = x1; y0 = y1;
      }
    },
    /** A circle line around (x, y). */
    ring(x, y, r, wide, cover, color) {
      const half = ink(wide, cover, color), cx = atX(x, y), cy = atY(x, y), radius = r * place.grow, outer = radius + half + .5, inner = max(0, radius - half - .5);
      for (let py = max(0, floor(cy - outer)), end = min(height, ceil(cy + outer)); py < end; py++) {
        const oy = py + .5 - cy, wideOut = sqrt(max(0, outer * outer - oy * oy)), wideIn = sqrt(max(0, inner * inner - oy * oy));
        for (const side of wideIn > 1 ? [-1, 1] : [0]) {
          const from = side < 0 ? cx - wideOut : side ? cx + wideIn : cx - wideOut, to = side < 0 ? cx - wideIn : cx + wideOut;
          // The two sides never share a pixel: the left one ends where a pixel's middle passes the inner edge.
          for (let px = max(0, side > 0 ? ceil(from - .5) : floor(from)), last = min(width, side < 0 ? ceil(to - .5) : ceil(to)); px < last; px++) {
            const gap = half + .5 - abs(hypot(px + .5 - cx, oy) - radius);
            if (gap > 0) paint(px, py, min(1, gap));
          }
        }
      }
      surface.touch(cx - outer - 1, cy - outer - 1, cx + outer + 1, cy + outer + 1);
    },
  };
}
