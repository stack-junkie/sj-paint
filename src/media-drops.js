// Drops that fall around the path of a stroke: their place, size and ragged outline, and clear drops that push the paint apart.
import { smooth } from './math.js';
import { TILE, readBetween, writePixel } from './media-surface.js';

const { atan2, ceil, cos, exp, floor, log, max, min, sin, sqrt, PI } = Math;
const TAU = PI * 2, SIDES = 96;

/**
 * Drops of at most `radius` that land up to `scatter` away from the path. Every call of the result gives the next drop as
 * { dx, dy, radius, outline }. `outline(angle)` is how far its edge lies from the middle at that angle, as a share of the radius.
 */
export function createDrops({ brush, size }, radius, chance) {
  const reach = size * brush.scatter / 200;
  return () => {
    const toward = chance() * TAU, away = sqrt(chance()) * reach, share = 1 - brush.sizeVary / 100 * chance() ** .7, waves = [[2, .17], [3, .12], [5, .07], [8, .035]].map(([turns, high]) => [turns, high * (.4 + chance()), chance() * TAU]);
    const edge = Float64Array.from({ length: SIDES + 1 }, (_, i) => waves.reduce((sum, [turns, high, from]) => sum + high * cos(i / SIDES * TAU * turns + from), .86));
    return { dx: cos(toward) * away, dy: sin(toward) * away, radius: radius * share, outline(angle) { const at = (angle / TAU + 1) % 1 * SIDES, i = floor(at); return edge[i] + (edge[i + 1] - edge[i]) * (at - i); } };
  };
}
/** The most an outline sticks out. */
export const DROP_REACH = 1.45;
/** How far apart drops fall along the path, for `drops` of them on every brush width. */
export const dropGap = (size, drops) => max(.75, size / max(1, drops));

// Per pixel: how far away in the picture its paint comes from, across and down, and how much pigment gathered there.
const FIELDS = 3, POOL = 2;
/** Clear drops: each one pushes the paint under it outward and a little along the stroke, and leaves a fringe where it stopped. */
export function createSplash({ brush, size, opacity, random }) {
  const radius = max(1, size * brush.tipSize / 200), force = brush.force / 100, pooling = brush.pooling / 100, flow = brush.flow / 100;

  function begin(surface, place) {
    const next = createDrops({ brush, size }, radius, random('drops'));
    let before = new Float32Array(0), cx, cy, r, driftX, driftY, left, top, side, drop, power;
    function push(tile, x0, y0, x1, y1) {
      const { data } = tile, row = side * FIELDS, midX = cx - tile.x - .5, midY = cy - tile.y - .5, offX = tile.x - left, offY = tile.y - top;
      for (let y = y0; y < y1; y++) for (let x = x0, at = (y * TILE + x0) * FIELDS; x < x1; x++, at += FIELDS) {
        const px = x - midX, py = y - midY, d = sqrt(px * px + py * py);
        if (d >= r * DROP_REACH) continue;
        // The outline is turned with the copy, so mirrored drops have mirrored outlines.
        const angle = atan2(place.c * px / place.grow + place.d * py / place.grow, place.a * px / place.grow + place.b * py / place.grow), u = d / (r * drop.outline((angle + TAU) % TAU));
        if (u >= 1) continue;
        const bell = 1 - u * u, out = -force * .62 * bell * power, along = -force * bell * bell * power, dx = px * out + driftX * along, dy = py * out + driftY * along;
        const gx = offX + x + dx, gy = offY + y + dy, ix = floor(gx), iy = floor(gy), tx = gx - ix, ty = gy - iy, n = (iy * side + ix) * FIELDS;
        for (let i = 0; i < FIELDS; i++) { const a = before[n + i] + (before[n + i + FIELDS] - before[n + i]) * tx, b = before[n + row + i] + (before[n + row + i + FIELDS] - before[n + row + i]) * tx; data[at + i] = a + (b - a) * ty; }
        data[at] += dx; data[at + 1] += dy;
        data[at + POOL] += (smooth(.45, .88, u) * smooth(1, .9, u) * .75 - .34 * bell * bell) * power;
      }
    }
    return {
      step({ x, y, scale, direction, moved, pressure }) {
        drop = next();
        const px = x + drop.dx, py = y + drop.dy, drift = moved ? drop.radius * scale * .5 : 0;
        cx = place.a * px + place.c * py + place.e; cy = place.b * px + place.d * py + place.f; r = drop.radius * scale * place.grow; power = flow * (.6 + pressure * .8);
        if (r < .75) return;
        driftX = place.a * cos(direction) * drift + place.c * sin(direction) * drift; driftY = place.b * cos(direction) * drift + place.d * sin(direction) * drift;
        const reach = r * DROP_REACH, pad = ceil(r) + 2, tall = ceil(cy + reach) + pad - floor(cy - reach) + pad; left = floor(cx - reach) - pad; top = floor(cy - reach) - pad; side = ceil(cx + reach) + pad - left;
        if (before.length < side * tall * FIELDS) before = new Float32Array(side * tall * FIELDS);
        surface.copy(left, top, side, tall, before);
        surface.each(cx - reach, cy - reach, cx + reach, cy + reach, push); surface.touch(cx - reach, cy - reach, cx + reach, cy + reach);
      },
    };
  }
  const mixed = new Float64Array(4);
  function shade(tile, left, top, right, bottom, bytes, surface) {
    const { data, source } = tile, { width, height } = surface;
    for (let y = top; y < bottom; y++) for (let x = left, n = (y * TILE + left) * FIELDS, at = (y * TILE + left) * 4; x < right; x++, n += FIELDS, at += 4) {
      const dx = data[n], dy = data[n + 1], pool = data[n + POOL];
      if (dx < .01 && dx > -.01 && dy < .01 && dy > -.01 && pool < .004 && pool > -.004) continue;
      readBetween(surface, min(width - .5, max(.5, tile.x + x + dx + .5)), min(height - .5, max(.5, tile.y + y + dy + .5)), mixed);
      const alpha = mixed[3], own = source[at + 3] / 255 * (1 - opacity);
      if (alpha < .002) { if (opacity < 1) writePixel(bytes, at, source[at] / 255 * own, source[at + 1] / 255 * own, source[at + 2] / 255 * own, own); else writePixel(bytes, at, 0, 0, 0, 0); continue; }
      // Light passes through more pigment in the fringe, so white paper stays white and a color gets deeper.
      const density = max(.4, 1 + min(1.1, pool) * pooling), through = i => { const c = mixed[i] / alpha; return c <= 0 ? 0 : exp(log(c) * density) * alpha * opacity + source[at + i] / 255 * own; };
      writePixel(bytes, at, through(0), through(1), through(2), alpha * opacity + own);
    }
  }
  return { fields: FIELDS, spacing: dropGap(size, brush.drops || 6), directed: false, begin, shade };
}
