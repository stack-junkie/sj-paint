// Brushes that compare each pixel with the colors around it: sharpen, and clear water that softens paint and leaves a fringe.
import { noise } from './brush-textures.js';
import { createCover } from './media-cover.js';
import { clamp, smooth } from './math.js';
import { TILE, writePixel } from './media-surface.js';

const { abs, exp, floor, log, log2, max, min, round } = Math;

/** Average every run of 2 * `radius` + 1 values. `along` is the way to the next value of a line and `next` that to the next line. */
function boxBlur(from, to, lines, length, along, next, radius) {
  const share = 1 / (2 * radius + 1);
  for (let line = 0; line < lines; line++) for (let channel = 0; channel < 4; channel++) {
    const start = line * next + channel, end = start + (length - 1) * along;
    let sum = from[start] * (radius + 1);
    for (let i = 1; i <= radius; i++) sum += from[min(end, start + i * along)];
    for (let i = 0, at = start; i < length; i++, at += along) {
      to[at] = sum * share;
      sum += from[min(end, at + (radius + 1) * along)] - from[max(start, at - radius * along)];
    }
  }
}
/**
 * A reader for the picture as it was, softened by about `reach` pixels: premultiplied colors and cover from 0 to 255, for a whole
 * tile. It is worked out once for each tile the stroke reaches. A wide blur is made from a smaller picture, whose pixels lie at
 * the same places in every tile, so no seam shows.
 */
export function createSoftener(reach) {
  const cell = 2 ** clamp(floor(log2(reach / 2)), 0, 4), radius = max(1, round(reach / cell / 1.6)), pad = radius * 2 + 2, side = TILE / cell + pad * 2, wide = side * cell;
  const raw = new Uint8ClampedArray(wide * wide * 4), small = new Float32Array(side * side * 4), room = new Float32Array(side * side * 4);
  return (surface, tile) => {
    if (tile.soft) return tile.soft;
    surface.copySource(tile.x - pad * cell, tile.y - pad * cell, wide, wide, raw);
    small.fill(0);
    for (let y = 0, at = 0; y < wide; y++) for (let x = 0, row = (y / cell | 0) * side; x < wide; x++, at += 4) {
      const n = (row + (x / cell | 0)) * 4, alpha = raw[at + 3] / 255 / (cell * cell);
      small[n] += raw[at] * alpha; small[n + 1] += raw[at + 1] * alpha; small[n + 2] += raw[at + 2] * alpha; small[n + 3] += 255 * alpha;
    }
    for (let pass = 0; pass < 2; pass++) { boxBlur(small, room, side, side, 4, side * 4, radius); boxBlur(room, small, side, side, side * 4, 4, radius); }
    const soft = tile.soft = new Float32Array(TILE * TILE * 4), row = side * 4;
    for (let y = 0, at = 0; y < TILE; y++) {
      const v = (y + .5) / cell - .5 + pad, iy = v | 0, ty = v - iy;
      for (let x = 0; x < TILE; x++) {
        const u = (x + .5) / cell - .5 + pad, ix = u | 0, tx = u - ix;
        for (let n = (iy * side + ix) * 4, end = n + 4; n < end; n++) { const a = small[n] + (small[n + 4] - small[n]) * tx, b = small[n + row] + (small[n + row + 4] - small[n + row]) * tx; soft[at++] = a + (b - a) * ty; }
      }
    }
    return soft;
  };
}

/** How far sharpening can take a color from where it was. More than this draws light and dark rims along an edge. */
const RIM = 60;
/** Differences much smaller than this are grain and stay as they are, except on an edge. */
const GRAIN = 7;
/** How much the softened picture, where grain is gone, has to change over four pixels to count as half an edge. */
const EDGE = 12;
/** Sharpen: push every pixel away from the average around it. */
export function createSharpen(options) {
  const { brush } = options, softened = createSoftener(brush.detail);
  return createCover({ even: brush.overlap === 'even', row(tile, y, left, right, powers, bytes, surface) {
    const { source } = tile, soft = softened(surface, tile), up = max(0, y - 2), down = min(TILE - 1, y + 2), above = (up - y) * TILE * 4, below = (down - y) * TILE * 4, tall = 4 / (down - up);
    /** What turns a softened color back into one without its cover, or 0 where there is none. */
    const full = n => soft[n + 3] < 1 ? 0 : 255 / soft[n + 3];
    for (let x = left, at = (y * TILE + left) * 4; x < right; x++, at += 4) {
      const power = powers[x - left];
      if (!power || !source[at + 3] || soft[at + 3] < 1) continue;
      const before = (max(0, x - 2) - x) * 4, after = (min(TILE - 1, x + 2) - x) * 4, whole = full(at), fromLeft = full(at + before), fromRight = full(at + after), fromUp = full(at + above), fromDown = full(at + below);
      // Beside an empty spot there is no slope to measure.
      const wide = fromLeft && fromRight ? 16 / (after - before) : 0, high = fromUp && fromDown ? tall : 0;
      for (let n = at; n < at + 3; n++) {
        const apart = source[n] - soft[n] * whole, slope = abs(soft[n + after] * fromRight - soft[n + before] * fromLeft) * wide + abs(soft[n + below] * fromDown - soft[n + above] * fromUp) * high;
        const size = abs(apart) * max(slope / (slope + EDGE), abs(apart) / (abs(apart) + GRAIN)) * power * 3;
        bytes[n] = source[n] + (apart < 0 ? -1 : 1) * size / (1 + size / RIM);
      }
    }
  } }, options);
}

/**
 * Lift paint: water softens it and the brush takes it up, so it goes toward the color of the paper, which is the other color in
 * use. Where that is transparent the layer itself gets thinner. A stain always stays.
 */
export function createLift(options) {
  const { brush, size, second } = options, softened = createSoftener(clamp(size * brush.tipSize / 200 * .16, 1, 24)), paper = second?.map(value => value * 255);
  return createCover({ row(tile, y, left, right, powers, bytes, surface) {
    const { source } = tile, soft = softened(surface, tile);
    for (let x = left, at = (y * TILE + left) * 4; x < right; x++, at += 4) {
      const power = powers[x - left], alpha = source[at + 3];
      if (!power || !alpha) continue;
      const lifted = power * .9, wet = soft[at + 3] < 1 ? 0 : smooth(0, .5, power), full = 255 / max(1, soft[at + 3]);
      for (let n = at; n < at + 3; n++) { const color = source[n] + (soft[n] * full - source[n]) * wet; bytes[n] = paper ? color + (paper[n - at] - color) * lifted : color; }
      if (!paper) bytes[at + 3] = alpha * (1 - lifted);
    }
  } }, options);
}

/** Clear water: loosen the paint, so it softens and thins inside the stroke, and carry the pigment to the rim, where it dries darker. */
export function createWater(options) {
  const { brush, size, opacity } = options, radius = max(.6, size * brush.tipSize / 200), softened = createSoftener(clamp(radius * .24, 1, 32)), flow = brush.flow / 100 * opacity, pooling = brush.pooling / 100, bleed = brush.bleed / 100;
  const wide = max(6, radius * .5), ragged = noise([[wide, wide], [wide * .35, wide * .35]], 431), u = new Float64Array(TILE), v = new Float64Array(TILE), rim = clamp(2.2 / radius, .09, .5);
  return createCover({ depth: true, row(tile, y, left, right, powers, bytes, surface) {
    const { source } = tile, soft = softened(surface, tile), count = right - left;
    for (let x = 0; x < count; x++) { u[x] = tile.x + left + x; v[x] = tile.y + y; }
    const edge = bleed ? ragged(u, v, count) : null;
    for (let x = left, at = (y * TILE + left) * 4; x < right; x++, at += 4) {
      const depth = powers[x - left] - (edge ? edge[x - left] * bleed * .5 : 0);
      if (!(depth > 0) || soft[at + 3] < 1) continue;
      const wet = smooth(0, rim, depth) * flow, t = depth / rim, pool = pooling * flow * smooth(0, .45, t) * exp(-max(0, t - .45) * .9) * 1.15, thin = pooling * .22 * smooth(.6, 3, t) * flow;
      const alpha = source[at + 3] + (soft[at + 3] - source[at + 3]) * wet, density = 1 + pool - thin, own = source[at + 3] / 255 * (1 - wet);
      if (alpha < .5) continue;
      // Light passes through more pigment at the rim and through less inside, so white paper stays white and a color gets deeper.
      const through = n => { const c = (source[n] * own + soft[n] * wet) / alpha; return c <= 0 ? 0 : exp(log(c) * density) * alpha / 255; };
      writePixel(bytes, at, through(at), through(at + 1), through(at + 2), alpha / 255);
    }
  } }, options);
}
