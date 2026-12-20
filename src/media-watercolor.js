// Watercolor and ink wash. Wet paint spreads to a ragged edge, pools there, and settles between the bumps of the paper.
import { noise, paperReader } from './brush-textures.js';
import { approach, smooth } from './math.js';
import { TILE, erasePixel, writePixel } from './media-surface.js';

const { ceil, exp, floor, log, max, min, sqrt } = Math;
// Per pixel: how far inside the wet area it lies in pixels, plus the margin, and the amount of pigment. A stroke that
// changes color also keeps the color times that amount.
const DEPTH = 0, AMOUNT = 1, COLOR = 2, CELL = 16, DEPTHS = [.34, .62];
// The least light that one layer of the darkest pigment lets through.
const DARKEST = .012;

export function createWatercolor({ brush, size, opacity, erase, ink, random, map }) {
  const radius = max(.6, size * brush.tipSize / 200), spacing = max(.75, radius * .18), bleed = brush.bleed / 100, chance = random('water');
  const ragged = min(radius * .5, .5 + radius * (.04 + bleed * .42));
  let color = ink(0, 0, chance), wanted = color;
  const changing = ink.changes || brush.hueVary > 0, fields = changing ? 5 : 2;

  function begin(surface, place) {
    let cx, cy, r, laid, tint;
    const grow = place.grow;
    function wet(tile, left, top, right, bottom) {
      const data = tile.data, x0 = cx - tile.x - .5, y0 = cy - tile.y - .5, reach = r + ragged * grow, reach2 = reach * reach, full = laid, slope = 1 / (reach * .3), [red, green, blue] = tint;
      for (let y = top; y < bottom; y++) {
        const dy = y - y0, half2 = reach2 - dy * dy;
        if (half2 <= 0) continue;
        const half = sqrt(half2), from = max(left, ceil(x0 - half)), to = min(right, floor(x0 + half) + 1);
        for (let x = from, at = (y * TILE + from) * fields; x < to; x++, at += fields) {
          const dx = x - x0, inside = reach - sqrt(dx * dx + dy * dy);
          if (inside > data[at]) data[at] = inside;
          const part = inside * slope, amount = part < 1 ? full * part : full;
          data[at + 1] += amount;
          if (changing) { data[at + 2] += amount * red; data[at + 3] += amount * green; data[at + 4] += amount * blue; }
        }
      }
    }
    let nextColor = 0, own = color, aim = wanted;
    const picks = random('pigment');
    return {
      step({ x, y, scale, travel, moved, pressure }) {
        if (changing) {
          if (travel >= nextColor) { nextColor = travel + size * .8; aim = ink(picks() * 2 - 1, travel / size, picks); if (!travel) own = aim; }
          own = own.map((v, i) => approach(v, aim[i], moved, size * .5));
        }
        cx = place.a * x + place.c * y + place.e; cy = place.b * x + place.d * y + place.f; r = radius * scale * grow; tint = own;
        // A single touch is a full drop. After that the paint follows the distance covered.
        laid = (moved ? min(1, moved / (radius * scale)) : .8) * (.55 + pressure * .9);
        const reach = r + ragged * grow + 1;
        surface.each(cx - reach, cy - reach, cx + reach, cy + reach, wet); surface.touch(cx - reach, cy - reach, cx + reach, cy + reach);
      },
    };
  }
  // Two depths of the paper together give a softer grain than one.
  const worn = map({ depths: DEPTHS });
  const touched = ({ scale }) => { const r = radius * scale; return { reach: r + ragged + 1, inner: r * .6, outer: r }; };
  return { fields, spacing, directed: false, begin, touched, shade: createShade({ worn, brush, opacity, erase, radius, ragged, bleed, fields, color: changing ? null : color }) };
}

/** How much pigment lies at a place from which the paper removes the share `gone`. */
const settled = (grain, gone) => 1 + grain * (.45 - .95 * gone);

function createShade({ worn, brush, opacity, erase, radius, ragged, bleed, fields, color }) {
  const strength = brush.flow / 100 * opacity, pooling = brush.pooling / 100, grain = brush.grain / 100, rim = max(1.1, min(9, .8 + radius * .055));
  const wornRow = new Float64Array(TILE), paper = grain && !worn ? paperReader(brush.texture, brush.textureScale / 100, brush.textureAngle) : null;
  const wide = max(7, radius * .55), outline = noise([[wide, wide], [wide * .36, wide * .36], [max(3, wide * .13), max(3, wide * .13)]], 211), clouds = noise([[radius * 1.5 + 9, radius * 1.5 + 9], [radius * .5 + 5, radius * .5 + 5]], 221);
  // A stroke in one color lets each amount of pigment through the same way, so look that up.
  const plain = color?.map(channel => Float32Array.from({ length: 4096 }, (_, i) => exp(log(max(DARKEST, channel)) * (i + .5) / 1024)));
  const POINTS = CELL / 2 + 1, u = new Float64Array(POINTS * POINTS), v = new Float64Array(POINTS * POINTS), shares = DEPTHS.map(strength => new Float64Array(CELL).fill(strength)), depth = new Float64Array(CELL), gone = new Float64Array(CELL), soft = .9 + bleed * radius * .1;
  /**
   * What the paper does to the paint never changes, so it is worked out once for every square a stroke reaches: where the
   * edge runs, how the pigment drifts, and the grain. The first two change slowly, so every second pixel is enough.
   */
  function readPaper(tile, column, row) {
    const { still } = tile, left = column * CELL, top = row * CELL;
    for (let i = 0; i < POINTS * POINTS; i++) { u[i] = tile.x + left + i % POINTS * 2; v[i] = tile.y + top + (i / POINTS | 0) * 2; }
    const ragging = outline(u, v, POINTS * POINTS), cloud = clouds(u, v, POINTS * POINTS);
    const between = (values, i, x, y) => { const a = values[i], b = values[i + 1], c = values[i + POINTS], d = values[i + POINTS + 1]; return a + (b - a) * x + (c - a) * y + (a - b - c + d) * x * y; };
    for (let y = 0; y < CELL; y++) {
      if (paper) { gone.fill(0); for (const share of shares) { paper(tile.x + left, tile.y + top + y, CELL, share, depth, share !== shares[0]); for (let x = 0; x < CELL; x++) gone[x] += depth[x] / 2; } }
      for (let x = 0, at = ((top + y) * TILE + left) * 3; x < CELL; x++, at += 3) {
        const i = (y >> 1) * POINTS + (x >> 1), px = (x & 1) / 2, py = (y & 1) / 2;
        still[at] = ragged + (between(ragging, i, px, py) - .5) * 2.6 * ragged; still[at + 1] = .5 + .85 * between(cloud, i, px, py); still[at + 2] = settled(grain, gone[x]);
      }
    }
  }
  const wetCell = (data, column, row) => { for (let y = row * CELL; y < row * CELL + CELL; y++) for (let x = column * CELL, at = (y * TILE + x) * fields; x < column * CELL + CELL; x++, at += fields) if (data[at]) return true; return false; };
  return (tile, left, top, right, bottom, bytes) => {
    const { data, source } = tile, cells = TILE / CELL;
    tile.still ??= new Float32Array(TILE * TILE * 3); tile.known ??= new Uint8Array(cells * cells);
    for (let row = top / CELL | 0; row * CELL < bottom; row++) for (let column = left / CELL | 0; column * CELL < right; column++) if (!tile.known[row * cells + column] && wetCell(data, column, row)) { tile.known[row * cells + column] = 1; readPaper(tile, column, row); }
    const { still } = tile;
    for (let y = top; y < bottom; y++) {
      if (worn) worn.removedFrom(tile.x + left, tile.y + y, right - left, wornRow);
      for (let x = left, at = (y * TILE + left) * 4, n = at / 4 * fields, s = at / 4 * 3; x < right; x++, n += fields, at += 4, s += 3) {
        if (!(data[n + DEPTH] > 0)) continue;
        const inside = data[n + DEPTH] - still[s];
        if (inside <= -.5) continue;
        const amount = data[n + AMOUNT], edge = inside < soft ? smooth(-.5, soft, inside) : 1, t = max(0, inside) / rim, pool = t < 9 ? pooling * exp(-t * .9) * smooth(-.5, 1.2, inside) : 0;
        // The edge takes its pigment from the paint just inside it.
        let density = (amount < 12 ? 1 - exp(-amount * .9) : 1) * still[s + 1] * (1 - pooling * .4 * exp(-t * .12)) + pool * 2.1;
        density *= strength * edge * (worn ? settled(grain, wornRow[x - left]) : still[s + 2]);
        if (density < .003) continue;
        // As much as black pigment covers.
        if (erase) { erasePixel(bytes, at, 1 - DARKEST ** density); continue; }
        const r = color ? color[0] : data[n + COLOR] / amount, g = color ? color[1] : data[n + COLOR + 1] / amount, b = color ? color[2] : data[n + COLOR + 2] / amount, light = .3 * r + .59 * g + .11 * b;
        // Light passes through the pigment once more for every layer. Pale colors need some body to show at all.
        const step = density < 4 ? density * 1024 | 0 : 4095, tr = plain ? plain[0][step] : exp(log(max(DARKEST, r)) * density), tg = plain ? plain[1][step] : exp(log(max(DARKEST, g)) * density), tb = plain ? plain[2][step] : exp(log(max(DARKEST, b)) * density), body = min(.95, density * .75 * light * light * light);
        const clear = min(tr, tg, tb), own = 1 - clear * (1 - body), alpha = source[at + 3] / 255, bare = 1 - alpha;
        writePixel(bytes, at,
          source[at] / 255 * alpha * tr * (1 - body) + r * body * alpha + bare * ((tr - clear) * (1 - body) + r * body),
          source[at + 1] / 255 * alpha * tg * (1 - body) + g * body * alpha + bare * ((tg - clear) * (1 - body) + g * body),
          source[at + 2] / 255 * alpha * tb * (1 - body) + b * body * alpha + bare * ((tb - clear) * (1 - body) + b * body),
          alpha + bare * own);
      }
    }
  };
}
