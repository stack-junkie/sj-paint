// A chain of boxes along the path, each as long as the hand is fast, twice as wide, and filled with the other color.
import { lineWeight } from './media-lines.js';
import { TILE_MASK, TILE_SHIFT, shadeCover } from './media-surface.js';

const { abs, ceil, cos, floor, hypot, max, min, sin } = Math;

export function createBoxes({ brush, size, opacity, erase, ink, second, random }) {
  const width = size * brush.tipSize / 100, flow = brush.flow / 100;
  /** How long a box is at a speed in pixels per millisecond. */
  const lengthAt = pace => size * min(1.5, .2 + .55 * pace);

  function begin(surface, place) {
    const chance = random('boxes');
    let corner, drawn = false, last;
    /** Draw a box over what is there. (ux, uy) points along the path. */
    function box(x, y, ux, uy, long, wide, color) {
      const cx = place.a * x + place.c * y + place.e, cy = place.b * x + place.d * y + place.f, vx = (place.a * ux + place.c * uy) / place.grow, vy = (place.b * ux + place.d * uy) / place.grow;
      const { half: thin, share } = lineWeight(wide * place.grow), halfU = long * place.grow / 2, halfV = long * place.grow, spanX = abs(vx) * halfU + abs(vy) * halfV + thin + 1, spanY = abs(vy) * halfU + abs(vx) * halfV + thin + 1;
      for (let py = max(0, floor(cy - spanY)), bottom = min(surface.height, ceil(cy + spanY)); py < bottom; py++) for (let px = max(0, floor(cx - spanX)), right = min(surface.width, ceil(cx + spanX)); px < right; px++) {
        const dx = px + .5 - cx, dy = py + .5 - cy, out = max(abs(dx * vx + dy * vy) - halfU, abs(dy * vx - dx * vy) - halfV), cover = min(1, thin + .5 - out);
        if (cover <= 0) continue;
        // The line lies on the edge, so boxes in a row share it.
        const line = min(1, max(0, out + thin + .5)) * share, a = (second ? cover : cover * line) * flow;
        if (!a) continue;
        const { data } = surface.tileOf(px, py), at = ((py & TILE_MASK) << TILE_SHIFT | px & TILE_MASK) * 4;
        for (let n = 0; n < 3; n++) data[at + n] = data[at + n] * (1 - a) + (second ? second[n] + (color[n] - second[n]) * line : color[n]) * a;
        data[at + 3] = data[at + 3] * (1 - a) + a;
      }
      surface.touch(cx - spanX, cy - spanY, cx + spanX, cy + spanY);
      drawn = true;
    }
    function reach(at, long) {
      const dx = at.x - corner.x, dy = at.y - corner.y, away = hypot(dx, dy);
      // Steps can add up to exactly the length, so a rounding error must not decide.
      if (away < long - 1e-6) return;
      box(corner.x + dx / 2, corner.y + dy / 2, dx / away, dy / away, away, width * at.scale, ink(chance() * 2 - 1, at.travel / size, chance));
      corner = { x: at.x, y: at.y };
    }
    return {
      step(at) { corner ??= { x: at.x, y: at.y }; last = at; reach(at, lengthAt(at.pace)); },
      lift() {
        if (!drawn) { const turn = last.heading ?? 0; box(last.x, last.y, cos(turn), sin(turn), lengthAt(0), width * last.scale, ink(chance() * 2 - 1, 0, chance)); return; }
        // A short rest of the way gets a short box, so the chain ends at the pointer.
        reach(last, size * .08);
      },
    };
  }
  return { fields: 4, spacing: max(.75, size * .02), directed: false, begin, shade: shadeCover({ opacity, erase }) };
}
