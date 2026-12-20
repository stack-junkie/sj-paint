// Warp: the brush moves the place each pixel of the picture is read from, so a long stroke still reads the picture once.
import { TILE, TILE_MASK, TILE_SHIFT, writePixel } from './media-surface.js';

const { abs, ceil, floor, max, min, round, sqrt } = Math;
// Per pixel: how far away in the picture its paint comes from, across and down.
const FIELDS = 2;

export function createWarp({ brush, size, opacity }) {
  const radius = max(1, size * brush.tipSize / 200), kind = brush.warp, spacing = max(1, radius * .24), core = brush.hardness / 100 * .7, strength = brush.flow / 100 * opacity;

  function begin(surface, place) {
    let fromX, fromY, before = new Float32Array(0), side, left, top, cx, cy, r, moveX, moveY, power, pad;
    const turn = (kind === 'untwirl' ? -1 : 1) * place.flip, push = kind === 'push', pull = kind === 'pinch' ? .35 : kind === 'bulge' ? -.35 : 0;
    /** The moves so far, read between pixels of the copied area. */
    function bend(tile, x0, y0, x1, y1) {
      const data = tile.data, r2 = r * r, full = power, old = before, row = side * FIELDS, rim = core * r, reach = 1 / (r - rim), fromLeft = tile.x - left, fromTop = tile.y - top, midX = cx - tile.x - .5, midY = cy - tile.y - .5, byX = -moveX, byY = -moveY;
      for (let y = y0; y < y1; y++) {
        const py = y - midY, half2 = r2 - py * py;
        if (half2 <= 0) continue;
        const half = sqrt(half2), from = max(x0, ceil(midX - half)), to = min(x1, floor(midX + half) + 1);
        for (let x = from, at = (y * TILE + from) * FIELDS; x < to; x++, at += FIELDS) {
          const px = x - midX, u = max(0, (sqrt(px * px + py * py) - rim) * reach), bell = 1 - u * u, fall = bell * bell * full;
          let dx, dy;
          if (push) { dx = byX * fall; dy = byY * fall; }
          else if (pull) { const by = max(-.75, min(.75, fall * pull)); dx = px * by; dy = py * by; }
          // Turns are under one radian, where a few terms of the series for cosine and sine are exact enough.
          else { const angle = -turn * fall * .45, a2 = angle * angle, c = a2 * (a2 / 24 - .5), s = angle * (1 + a2 * (a2 / 120 - 1 / 6)); dx = px * c - py * s; dy = px * s + py * c; }
          const gx = fromLeft + x + dx, gy = fromTop + y + dy, ix = gx | 0, iy = gy | 0, tx = gx - ix, ty = gy - iy, n = iy * row + ix * FIELDS, m = n + row;
          const ax = old[n] + (old[n + 2] - old[n]) * tx, bx = old[m] + (old[m + 2] - old[m]) * tx, ay = old[n + 1] + (old[n + 3] - old[n + 1]) * tx, by = old[m + 1] + (old[m + 3] - old[m + 1]) * tx;
          data[at] = dx + ax + (bx - ax) * ty; data[at + 1] = dy + ay + (by - ay) * ty;
        }
      }
    }
    return {
      step({ x, y, scale, moved, pressure }) {
        cx = place.a * x + place.c * y + place.e; cy = place.b * x + place.d * y + place.f; r = radius * scale * place.grow;
        moveX = fromX === undefined ? 0 : cx - fromX; moveY = fromY === undefined ? 0 : cy - fromY; fromX = cx; fromY = cy;
        if (kind === 'push' && !moveX && !moveY) return;
        // A single touch of a brush that does not push works as if it moved a little.
        power = strength * (kind === 'push' ? 1 : moved ? min(1, moved / spacing) * (.5 + pressure) : 1.25);
        pad = ceil(max(abs(moveX), abs(moveY), r * .25)) + 2; left = floor(cx - r) - pad; top = floor(cy - r) - pad; side = ceil(cx + r) + pad - left;
        const tall = ceil(cy + r) + pad - top;
        if (before.length < side * tall * FIELDS) before = new Float32Array(side * tall * FIELDS);
        surface.copy(left, top, side, tall, before);
        surface.each(cx - r, cy - r, cx + r, cy + r, bend); surface.touch(cx - r, cy - r, cx + r, cy + r);
      },
    };
  }
  const mixed = new Float64Array(4), tiles = new Array(4), places = new Int32Array(4);
  let column = -1, row = -1, near, nearWords;
  /** The tile that holds the last point read is nearly always the one for the next. */
  function enter(surface, x, y) { const tile = surface.tileOf(x, y); column = x >> TILE_SHIFT; row = y >> TILE_SHIFT; near = tile.source; nearWords = tile.words ??= new Uint32Array(near.buffer); }
  function add(source, at, alpha) { alpha *= source[at + 3] / 65025; mixed[0] += source[at] * alpha; mixed[1] += source[at + 1] * alpha; mixed[2] += source[at + 2] * alpha; mixed[3] += alpha * 255; }
  /** Add the picture at a point between pixels, premultiplied so see-through paint brings no color along. */
  function read(surface, x, y, weight) {
    x = min(surface.width - 1, max(0, x)); y = min(surface.height - 1, max(0, y));
    const ix = x | 0, iy = y | 0, tx = x - ix, ty = y - iy;
    if (ix >> TILE_SHIFT !== column || iy >> TILE_SHIFT !== row) enter(surface, ix, iy);
    if ((ix & TILE_MASK) < TILE_MASK && (iy & TILE_MASK) < TILE_MASK) {
      const nw = (iy & TILE_MASK) << TILE_SHIFT | ix & TILE_MASK, ne = nw + 1, sw = nw + TILE, se = sw + 1, word = nearWords[nw];
      if (word === nearWords[ne] && word === nearWords[sw] && word === nearWords[se]) { add(near, nw * 4, weight); return; }
      const low = (1 - ty) * weight, high = ty * weight;
      if (word >>> 24 === 255 && nearWords[ne] >>> 24 === 255 && nearWords[sw] >>> 24 === 255 && nearWords[se] >>> 24 === 255) {
        const a = (1 - tx) * low / 255, b = tx * low / 255, c = (1 - tx) * high / 255, d = tx * high / 255, i = nw * 4, j = sw * 4;
        mixed[0] += near[i] * a + near[i + 4] * b + near[j] * c + near[j + 4] * d; mixed[1] += near[i + 1] * a + near[i + 5] * b + near[j + 1] * c + near[j + 5] * d;
        mixed[2] += near[i + 2] * a + near[i + 6] * b + near[j + 2] * c + near[j + 6] * d; mixed[3] += weight;
        return;
      }
      add(near, nw * 4, (1 - tx) * low); add(near, ne * 4, tx * low); add(near, sw * 4, (1 - tx) * high); add(near, se * 4, tx * high);
      return;
    }
    for (let i = 0; i < 4; i++) { const px = ix + (i & 1), py = iy + (i >> 1); tiles[i] = surface.tileOf(px, py).source; places[i] = surface.placeIn(px, py) * 4; }
    for (let i = 0; i < 4; i++) add(tiles[i], places[i], (i & 1 ? tx : 1 - tx) * (i > 1 ? ty : 1 - ty) * weight);
  }
  /** Give each pixel the color of the one it came from, so no color is made that was not in the picture. */
  function shadeWhole(tile, left, top, right, bottom, bytes, surface) {
    const { data } = tile, words = new Uint32Array(bytes.buffer);
    for (let y = top; y < bottom; y++) for (let x = left, at = y * TILE + left; x < right; x++, at++) {
      const dx = round(data[at * FIELDS]), dy = round(data[at * FIELDS + 1]);
      if (!dx && !dy) continue;
      const px = min(surface.width - 1, max(0, tile.x + x + dx)), py = min(surface.height - 1, max(0, tile.y + y + dy));
      if (px >> TILE_SHIFT !== column || py >> TILE_SHIFT !== row) enter(surface, px, py);
      words[at] = nearWords[(py & TILE_MASK) << TILE_SHIFT | px & TILE_MASK];
    }
  }
  function shade(tile, left, top, right, bottom, bytes, surface) {
    const { data } = tile, words = new Uint32Array(bytes.buffer), ROW = TILE * FIELDS, { width, height } = surface;
    for (let y = top; y < bottom; y++) for (let x = left, n = (y * TILE + left) * FIELDS, at = y * TILE + left, flipY = y < TILE - 1 ? 1 : -1, below = flipY * ROW; x < right; x++, n += FIELDS, at++) {
      const dx = data[n], dy = data[n + 1];
      if (dx < .004 && dx > -.004 && dy < .004 && dy > -.004) continue;
      // Where the picture is squeezed, one pixel covers several, so read more of them.
      const flipX = x < TILE - 1 ? 1 : -1, next = flipX * FIELDS, ax = flipX * (data[n + next] - dx) + 1, ay = flipX * (data[n + next + 1] - dy), bx = flipY * (data[n + below] - dx), by = flipY * (data[n + below + 1] - dy) + 1, wide = ax * ax + ay * ay, tall = bx * bx + by * by, fromX = tile.x + x + dx, fromY = tile.y + y + dy;
      if (wide > 2 || tall > 2) {
        const way = ax * bx + ay * by < 0 ? -1 : 1, longX = ax + way * bx, longY = ay + way * by, long = sqrt(longX * longX + longY * longY), area = abs(ax * by - ay * bx);
        mixed[0] = mixed[1] = mixed[2] = mixed[3] = 0;
        // Pushed paint is squeezed one way and stretched the other, so what a pixel covers is a thin line.
        if (area < long * 1.2) {
          const count = min(5, ceil(long / 1.4)), share = 1 / count;
          for (let i = 0; i < count; i++) { const a = (i + .5) * share - .5; read(surface, fromX + longX * a, fromY + longY * a, share); }
        } else {
          const across = wide > 7 ? 3 : wide > 2 ? 2 : 1, down = tall > 7 ? 3 : tall > 2 ? 2 : 1, share = 1 / across / down;
          for (let i = 0; i < across * down; i++) { const a = (i % across + .5) / across - .5, b = ((i / across | 0) + .5) / down - .5; read(surface, fromX + ax * a + bx * b, fromY + ay * a + by * b, share); }
        }
      } else {
        // Flat color, which is most of a drawing, needs no mixing.
        const ix = fromX | 0, iy = fromY | 0;
        if (ix > 0 && iy > 0 && ix < width && iy < height && (ix & TILE_MASK) < TILE_MASK && (iy & TILE_MASK) < TILE_MASK) {
          if (ix >> TILE_SHIFT !== column || iy >> TILE_SHIFT !== row) enter(surface, ix, iy);
          const nw = (iy & TILE_MASK) << TILE_SHIFT | ix & TILE_MASK, word = nearWords[nw];
          if (word === nearWords[nw + 1] && word === nearWords[nw + TILE] && word === nearWords[nw + TILE + 1]) { words[at] = word; continue; }
        }
        mixed[0] = mixed[1] = mixed[2] = mixed[3] = 0; read(surface, fromX, fromY, 1);
      }
      writePixel(bytes, at * 4, mixed[0], mixed[1], mixed[2], mixed[3]);
    }
  }
  return { fields: FIELDS, spacing, directed: false, begin, shade: brush.moves === 'whole' ? shadeWhole : shade };
}
