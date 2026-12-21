// Watercolor and ink wash. Wet paint spreads to a ragged edge, pools there, and settles between the bumps of the paper.
import { noise, paperReader } from './brush-textures.js';
import { approach, smooth } from './math.js';
import { DROP_REACH, createDrops, dropGap } from './media-drops.js';
import { TILE, erasePixel, writePixel } from './media-surface.js';

const { abs, atan2, ceil, cos, exp, floor, hypot, log, max, min, sin, sqrt, PI } = Math;
// Per pixel: how far inside the wet area it lies in pixels, plus the margin, and the amount of pigment. A stroke that
// changes color also keeps the color times that amount.
const DEPTH = 0, AMOUNT = 1, COLOR = 2, CELL = 16, DEPTHS = [.34, .62];
// The least light that one layer of the darkest pigment lets through.
const DARKEST = .012;

export function createWatercolor({ brush, size, opacity, erase, ink, random, map }) {
  // `drops` leaves separate drops along the path instead of one wet line. A tip that is not round has a `depth` below 1.
  const radius = max(.6, size * brush.tipSize / 200), drops = brush.drops, depth = drops ? 1 : brush.aspect / 100, follows = brush.turn === 'follow', bleed = brush.bleed / 100, chance = random('water');
  const ragged = min(radius * .5, .5 + radius * (.04 + bleed * .42));
  const spacing = drops ? dropGap(size, drops) : max(.75, min(radius * .18, depth < 1 ? radius * depth * .5 : Infinity));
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
    let ux, uy, vx, vy, long, thin, steep, drop;
    /** Wet one pixel that lies `inside` pixels from the edge of the tip. */
    function soak(data, at, inside, slope) {
      if (inside > data[at]) data[at] = inside;
      const amount = laid * min(1, inside * slope);
      data[at + 1] += amount;
      if (changing) for (let i = 0; i < 3; i++) data[at + 2 + i] += amount * tint[i];
    }
    /** A flat tip. It is as deep across its short side as across half of its long one, so the edge does not dry all through it. */
    function wetFlat(tile, left, top, right, bottom) {
      const { data } = tile, x0 = cx - tile.x - .5, y0 = cy - tile.y - .5, slope = 1 / (thin * steep * .6);
      for (let y = top; y < bottom; y++) for (let x = left, at = (y * TILE + left) * fields; x < right; x++, at += fields) {
        const dx = x - x0, dy = y - y0, inside = min(long - abs(dx * ux + dy * uy), (thin - abs(dx * vx + dy * vy)) * steep);
        if (inside > 0) soak(data, at, inside, slope);
      }
    }
    /** One drop, with an outline of its own. */
    function wetDrop(tile, left, top, right, bottom) {
      const { data } = tile, x0 = cx - tile.x - .5, y0 = cy - tile.y - .5, slope = 1 / (r * .3);
      for (let y = top; y < bottom; y++) for (let x = left, at = (y * TILE + left) * fields; x < right; x++, at += fields) {
        const dx = x - x0, dy = y - y0, d = hypot(dx, dy);
        if (d >= r * DROP_REACH + ragged * grow) continue;
        // The angle in the stroke, before it is mirrored.
        const angle = atan2(place.c * dx + place.d * dy, place.a * dx + place.b * dy), inside = r * drop.outline(angle < 0 ? angle + PI * 2 : angle) + ragged * grow - d;
        if (inside > 0) soak(data, at, inside, slope);
      }
    }
    const next = drops ? createDrops({ brush, size }, radius, random('drops')) : null;
    let nextColor = 0, own = color, aim = wanted;
    const picks = random('pigment');
    return {
      step({ x, y, scale, travel, moved, pressure, heading, direction }) {
        if (changing) {
          if (travel >= nextColor) { nextColor = travel + size * .8; aim = ink(picks() * 2 - 1, travel / size, picks); if (!travel) own = aim; }
          own = own.map((v, i) => approach(v, aim[i], moved, size * .5));
        }
        if (next) { drop = next(); x += drop.dx; y += drop.dy; scale *= drop.radius / radius; moved = 0; }
        cx = place.a * x + place.c * y + place.e; cy = place.b * x + place.d * y + place.f; r = radius * scale * grow; tint = own;
        // A single touch is a full drop. After that the paint follows the distance covered.
        laid = (moved ? min(1, moved / (radius * scale)) : .8) * (.55 + pressure * .9);
        let wide = r * (next ? DROP_REACH : 1) + ragged * grow + 1, tall = wide;
        if (depth < 1) {
          const angle = (follows ? heading : 0) + brush.angle * PI / 180, c = cos(angle), s = sin(angle), turn = angle - direction;
          ux = (place.a * c + place.c * s) / grow; uy = (place.b * c + place.d * s) / grow; vx = (place.c * c - place.a * s) / grow; vy = (place.d * c - place.b * s) / grow;
          long = r + ragged * grow; thin = r * depth + min(ragged * grow, r * .25); steep = max(1, r * .6 / thin); wide = abs(ux) * long + abs(vx) * thin + 1; tall = abs(uy) * long + abs(vy) * thin + 1;
          // The way through the tip in the direction it moves, so that a narrow side lays as much paint as a wide one.
          if (moved) laid = min(1, moved * grow / min(long / max(.02, abs(cos(turn))), thin / max(.02, abs(sin(turn))))) * (.55 + pressure * .9);
        }
        surface.each(cx - wide, cy - tall, cx + wide, cy + tall, next ? wetDrop : depth < 1 ? wetFlat : wet); surface.touch(cx - wide, cy - tall, cx + wide, cy + tall);
      },
    };
  }
  // Two depths of the paper together give a softer grain than one.
  const worn = map({ depths: DEPTHS });
  const touched = ({ scale, heading, direction, moved }) => {
    const r = radius * scale, around = drops ? size * brush.scatter / 200 + r * (DROP_REACH - 1) : 0, lean = (follows ? heading : 0) + brush.angle * PI / 180 - direction, half = r * (depth < 1 && moved ? abs(sin(lean)) + abs(cos(lean)) * depth : 1);
    return { reach: r * (depth < 1 ? 1.5 : 1) + ragged + 1 + around, inner: half * .6, outer: half + around };
  };
  return { fields, spacing, directed: depth < 1 && follows, begin, touched, shade: createShade({ worn, brush, opacity, erase, radius, ragged, bleed, fields, color: changing ? null : color }) };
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
