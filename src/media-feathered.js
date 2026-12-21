// Feathered paint: a tip that fades out around its edge or to one side, and can take up the color it runs over.
import { catchUp, smooth } from './math.js';
import { TILE, shadeCover } from './media-surface.js';

const { abs, cos, floor, hypot, max, min, sin, sqrt, PI } = Math;
// Per pixel: color times cover, and cover.
const FIELDS = 4, A = 3;
/** Where the brush feels for paint, in tip radii: rings of points around its middle. */
const FEELERS = [[0, 1], [.35, 6], [.7, 10]].flatMap(([away, count]) => Array.from({ length: count }, (_, i) => [cos(i / count * 2 * PI) * away, sin(i / count * 2 * PI) * away]));
const LEVELS = 1024;

export function createFeathered({ brush, size, opacity, erase, ink, random }) {
  const radius = max(.6, size * brush.tipSize / 200), depth = brush.aspect / 100, core = brush.hardness / 100 * .98, side = brush.side / 100, pickup = erase ? 0 : brush.pickup / 100, firm = brush.pressure / 100;
  const run = brush.load >= 100 ? Infinity : size * (brush.load / 100) ** 2 * 40, follows = brush.turn === 'follow', spacing = max(.75, radius * .12 * max(.2, min(1, depth * 1.4)));

  function begin(surface, place) {
    const chance = random('feathered'), variation = chance() * 2 - 1, shares = new Float64Array(LEVELS + 1), held = new Float64Array(4), found = new Float64Array(4), laid = new Float64Array(4);
    // The first step waits for the second, which shows how much of the tip it lays. So a stroke does not start with a whole print.
    // `prints` adds up those shares.
    let first, empty = true, prints = 0;
    let own = ink(variation, 0, chance), cx, cy, ux, uy, vx, vy, long, thin, before = 0;
    /** The paint under the brush as it is now, a little ahead of its middle. */
    function feel(x, y) {
      found.fill(0);
      for (const [px, py] of FEELERS) {
        const tx = floor(x + (ux * px + vx * py * depth) * long), ty = floor(y + (uy * px + vy * py * depth) * long);
        if (tx < 0 || ty < 0 || tx >= surface.width || ty >= surface.height) continue;
        const { data, source } = surface.tileOf(tx, ty), at = surface.placeIn(tx, ty) * 4, rest = (1 - data[at + A]) * source[at + 3] / 65025;
        for (let i = 0; i < 3; i++) found[i] += data[at + i] + source[at + i] * rest;
        found[A] += data[at + A] + rest * 255;
      }
      for (let i = 0; i < 4; i++) found[i] /= FEELERS.length;
    }
    function lay(tile, left, top, right, bottom) {
      const { data } = tile, x0 = cx - tile.x - .5, y0 = cy - tile.y - .5, byLong = 1 / long, byThin = 1 / thin, soft = 1 / (1 - core), [r, g, b, a] = laid, rim = long;
      for (let y = top; y < bottom; y++) {
        const dy = y - y0;
        for (let x = left, at = (y * TILE + left) * FIELDS; x < right; x++, at += FIELDS) {
          const dx = x - x0, px = (dx * ux + dy * uy) * byLong, py = (dx * vx + dy * vy) * byThin, d2 = px * px + py * py;
          if (d2 >= 1) continue;
          const u = sqrt(d2), t = u <= core ? 0 : (u - core) * soft, bell = 1 - t * t;
          // A hard edge is one pixel wide, however large the tip is.
          let level = bell * bell * min(1, (1 - u) * rim + .25);
          if (side) level *= 1 - side * smooth(-.85, .95, py);
          const share = shares[level * LEVELS + .5 | 0], keep = 1 - share;
          if (!share) continue;
          data[at] = data[at] * keep + r * share; data[at + 1] = data[at + 1] * keep + g * share; data[at + 2] = data[at + 2] * keep + b * share; data[at + A] = data[at + A] * keep + a * share;
        }
      }
    }
    function press({ x, y, scale, heading, direction, moved, travel, pressure }, share) {
      const angle = (follows ? heading : 0) + brush.angle * PI / 180, c = cos(angle), s = sin(angle), { grow } = place, r = radius * scale;
      cx = place.a * x + place.c * y + place.e; cy = place.b * x + place.d * y + place.f;
      ux = (place.a * c + place.c * s) / grow; uy = (place.b * c + place.d * s) / grow; vx = (place.c * c - place.a * s) / grow; vy = (place.d * c - place.b * s) / grow;
      long = r * grow; thin = max(.6, long * depth);
      if (ink.changes) own = ink(variation, travel / size, chance);
      const left = run === Infinity ? 1 : 1 - smooth(.35, 1.1, travel / run);
      let mix = 0;
      if (pickup || left < 1) {
        const ahead = moved ? r * .45 : 0;
        feel(cx + (place.a * cos(direction) + place.c * sin(direction)) * ahead, cy + (place.b * cos(direction) + place.d * sin(direction)) * ahead);
        // The first paint the brush touches fills it. New paint takes the place of the old over a short way, and where there is none
        // the brush goes on with what it has for longer.
        const gain = empty ? 1 : catchUp(moved, size * .25), keep = empty ? 0 : 1 - gain * found[A] - catchUp(moved, size * 1.2) * (1 - found[A]);
        empty = false;
        for (let i = 0; i < 4; i++) held[i] = held[i] * keep + found[i] * gain;
        mix = 1 - left * (1 - pickup * held[A]);
      }
      for (let i = 0; i < 3; i++) laid[i] = own[i] * (1 - mix) + held[i] * mix;
      laid[A] = 1 - mix + held[A] * mix;
      // Half the way through the tip in the direction it moves. The dabs along that way add up to the strength of one whole tip.
      const turn = angle - direction, chord = r / hypot(cos(turn), sin(turn) / max(.02, depth)), part = share ?? min(1, moved / (chord * .9)), force = min(.995, brush.flow / 100 * (1 - firm / 2 + firm * pressure));
      prints += part;
      if (part !== before || firm) { for (let i = 0; i <= LEVELS; i++) shares[i] = 1 - (1 - force * i / LEVELS) ** part; before = part; }
      const wide = abs(ux) * long + abs(vx) * thin + 1, tall = abs(uy) * long + abs(vy) * thin + 1;
      surface.each(cx - wide, cy - tall, cx + wide, cy + tall, lay); surface.touch(cx - wide, cy - tall, cx + wide, cy + tall);
    }
    return {
      step(step) {
        if (first === undefined) { first = step; return; }
        if (first) { press({ ...first, direction: step.direction, moved: step.moved }); first = null; }
        press(step);
      },
      // A touch, or a stroke shorter than the tip, ends as one whole print.
      lift(last) { if (prints < 1) press(last, 1 - prints); },
    };
  }
  // Only a tip that looks different from another side has to wait until it knows where the stroke goes.
  return { fields: FIELDS, spacing, prints: true, directed: follows && (depth < 1 || side > 0) || pickup > 0, begin, shade: shadeCover({ opacity, erase }) };
}
