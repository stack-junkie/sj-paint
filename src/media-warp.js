// Warp: the brush moves the place each pixel of the picture is read from, so a long stroke still reads the picture once.
import { TILE, writePixel } from './media-surface.js';

const { abs, ceil, floor, max, min, sqrt } = Math;
// Per pixel: how far away in the picture its paint comes from.
const DX = 0, DY = 1, FIELDS = 2;

export function createWarp({ brush, size, opacity }) {
  const radius = max(1, size * brush.tipSize / 200), kind = brush.warp, spacing = max(1, radius * (kind === 'push' ? .2 : .15)), core = brush.hardness / 100 * .7, strength = brush.flow / 100 * opacity;

  function begin(surface, place) {
    let fromX, fromY, along = new Float32Array(0), down, side, left, top, cx, cy, r, moveX, moveY, power, pad;
    const turn = (kind === 'untwirl' ? -1 : 1) * place.flip;
    /** The moves so far, read between pixels of the copied area. */
    function bend(tile, x0, y0, x1, y1) {
      const data = tile.data, r2 = r * r, full = power, oldX = along, oldY = down, row = side, reach = 1 / (r * (1 - core)), fromLeft = tile.x - left, fromTop = tile.y - top;
      for (let y = y0; y < y1; y++) for (let x = x0, at = (y * TILE + x0) * FIELDS; x < x1; x++, at += FIELDS) {
        const px = tile.x + x + .5 - cx, py = tile.y + y + .5 - cy, d2 = px * px + py * py;
        if (d2 >= r2) continue;
        const u = max(0, (sqrt(d2) - core * r) * reach), bell = 1 - u * u, fall = bell * bell * full;
        let dx, dy;
        if (kind === 'push') { dx = -moveX * fall; dy = -moveY * fall; }
        else if (kind === 'pinch' || kind === 'bulge') { const pull = (kind === 'pinch' ? 1 : -1) * min(.75, fall * .22); dx = px * pull; dy = py * pull; }
        // Turns are under half a radian, where a few terms of the series for cosine and sine are exact enough.
        else { const angle = -turn * fall * .28, a2 = angle * angle, c = a2 * (a2 / 24 - .5), s = angle * (1 + a2 * (a2 / 120 - 1 / 6)); dx = px * c - py * s; dy = px * s + py * c; }
        const gx = fromLeft + x + dx, gy = fromTop + y + dy, ix = gx | 0, iy = gy | 0, tx = gx - ix, ty = gy - iy, n = iy * row + ix;
        const a = (1 - tx) * (1 - ty), b = tx * (1 - ty), c = (1 - tx) * ty, d = tx * ty;
        data[at] = dx + oldX[n] * a + oldX[n + 1] * b + oldX[n + row] * c + oldX[n + row + 1] * d;
        data[at + 1] = dy + oldY[n] * a + oldY[n + 1] * b + oldY[n + row] * c + oldY[n + row + 1] * d;
      }
    }
    return {
      step({ x, y, scale, moved, pressure }) {
        cx = place.a * x + place.c * y + place.e; cy = place.b * x + place.d * y + place.f; r = radius * scale * place.grow;
        moveX = fromX === undefined ? 0 : cx - fromX; moveY = fromY === undefined ? 0 : cy - fromY; fromX = cx; fromY = cy;
        if (kind === 'push' && !moveX && !moveY) return;
        // A single touch of a brush that does not push works as if it moved a little.
        power = strength * (kind === 'push' ? 1 : moved ? min(1, moved / spacing) * (.5 + pressure) : 2);
        pad = ceil(max(abs(moveX), abs(moveY), r * .25)) + 2; left = floor(cx - r) - pad; top = floor(cy - r) - pad; side = ceil(cx + r) + pad - left;
        const tall = ceil(cy + r) + pad - top;
        if (along.length < side * tall) { along = new Float32Array(side * tall); down = new Float32Array(side * tall); }
        surface.gather(DX, left, top, side, tall, along); surface.gather(DY, left, top, side, tall, down);
        surface.each(cx - r, cy - r, cx + r, cy + r, bend); surface.touch(cx - r, cy - r, cx + r, cy + r);
      },
    };
  }
  const mixed = new Float64Array(4), tiles = new Array(4), places = new Int32Array(4);
  /** Add the picture at a point between pixels, premultiplied so see-through paint brings no color along. */
  function read(surface, x, y, weight) {
    x = min(surface.width - 1, max(0, x)); y = min(surface.height - 1, max(0, y));
    const ix = x | 0, iy = y | 0, tx = x - ix, ty = y - iy, first = surface.tileOf(ix, iy).source;
    if ((ix & 127) < 127 && (iy & 127) < 127) {
      const nw = ((iy & 127) << 7 | ix & 127) * 4, ne = nw + 4, sw = nw + TILE * 4, se = sw + 4, part = weight / 65025;
      const a = first[nw + 3] * (1 - tx) * (1 - ty) * part, b = first[ne + 3] * tx * (1 - ty) * part, c = first[sw + 3] * (1 - tx) * ty * part, d = first[se + 3] * tx * ty * part;
      mixed[0] += first[nw] * a + first[ne] * b + first[sw] * c + first[se] * d; mixed[1] += first[nw + 1] * a + first[ne + 1] * b + first[sw + 1] * c + first[se + 1] * d;
      mixed[2] += first[nw + 2] * a + first[ne + 2] * b + first[sw + 2] * c + first[se + 2] * d; mixed[3] += (a + b + c + d) * 255;
      return;
    }
    for (let i = 0; i < 4; i++) { const px = ix + (i & 1), py = iy + (i >> 1); tiles[i] = surface.tileOf(px, py).source; places[i] = surface.placeIn(px, py) * 4; }
    for (let i = 0; i < 4; i++) {
      const source = tiles[i], at = places[i], alpha = source[at + 3] * (i & 1 ? tx : 1 - tx) * (i > 1 ? ty : 1 - ty) * weight / 65025;
      mixed[0] += source[at] * alpha; mixed[1] += source[at + 1] * alpha; mixed[2] += source[at + 2] * alpha; mixed[3] += alpha * 255;
    }
  }
  function shade(tile, left, top, right, bottom, bytes, surface) {
    const { data } = tile;
    for (let y = top; y < bottom; y++) for (let x = left, n = (y * TILE + left) * FIELDS, at = (y * TILE + left) * 4; x < right; x++, n += FIELDS, at += 4) {
      const dx = data[n], dy = data[n + 1];
      if (abs(dx) < .004 && abs(dy) < .004) continue;
      // Where the picture is squeezed, one pixel covers several, so read more of them.
      const next = x < TILE - 1 ? FIELDS : -FIELDS, below = y < TILE - 1 ? TILE * FIELDS : -TILE * FIELDS, squeeze = max(abs(data[n + next] - dx), abs(data[n + next + 1] - dy), abs(data[n + below] - dx), abs(data[n + below + 1] - dy));
      mixed[0] = mixed[1] = mixed[2] = mixed[3] = 0;
      if (squeeze > 1) {
        const ax = (next > 0 ? 1 : -1) * (data[n + next] - dx) + 1, ay = (next > 0 ? 1 : -1) * (data[n + next + 1] - dy), bx = (below > 0 ? 1 : -1) * (data[n + below] - dx), by = (below > 0 ? 1 : -1) * (data[n + below + 1] - dy) + 1;
        const side = squeeze > 2.5 ? 3 : 2;
        for (let i = 0; i < side * side; i++) { const a = (i % side + .5) / side - .5, b = ((i / side | 0) + .5) / side - .5; read(surface, tile.x + x + dx + ax * a + bx * b, tile.y + y + dy + ay * a + by * b, 1 / side / side); }
      } else read(surface, tile.x + x + dx, tile.y + y + dy, 1);
      writePixel(bytes, at, mixed[0], mixed[1], mixed[2], mixed[3]);
    }
  }
  return { fields: FIELDS, spacing, directed: false, begin, shade };
}
