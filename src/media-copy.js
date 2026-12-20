// Brushes that read the picture at another place than where they paint: clone, and pixelize, which averages the cells of a grid.
import { createCover } from './media-cover.js';
import { TILE, TILE_MASK, TILE_SHIFT, writePixel } from './media-surface.js';

const { abs, floor, max, min, round } = Math;

const mixed = new Float64Array(4);
/** Read the old picture between pixels, premultiplied and from 0 to 1. Outside it there is nothing. */
function readBetween(surface, x, y) {
  x -= .5; y -= .5;
  const ix = floor(x), iy = floor(y), tx = x - ix, ty = y - iy;
  mixed.fill(0);
  for (let i = 0; i < 4; i++) {
    const px = ix + (i & 1), py = iy + (i >> 1);
    if (px < 0 || py < 0 || px >= surface.width || py >= surface.height) continue;
    const { source } = surface.tileOf(px, py), at = surface.placeIn(px, py) * 4, alpha = (i & 1 ? tx : 1 - tx) * (i > 1 ? ty : 1 - ty) * source[at + 3] / 255;
    mixed[0] += source[at] / 255 * alpha; mixed[1] += source[at + 1] / 255 * alpha; mixed[2] += source[at + 2] / 255 * alpha; mixed[3] += alpha;
  }
}

/**
 * Clone: copy the picture from a place `from` ({ dx, dy }) away, as it was when the stroke began. It moves by whole pixels, so a
 * copy is as sharp as what it was made from. Every mirrored copy of the stroke copies the same source, turned the way the copy is.
 * Where the source is empty or outside the picture nothing is painted. Without `from` the brush paints nothing at all.
 */
export function createClone(options) {
  const { from, base, copies } = options;
  const ways = from && copies.map(place => {
    const whole = value => abs(value - round(value)) < 1e-9 ? round(value) : value, { a, b, c, d, e, f } = base.multiply(DOMMatrix.fromMatrix(place).inverse());
    const way = { a: whole(a), b: whole(b), c: whole(c), d: whole(d), e: e + round(base.a * from.dx + base.c * from.dy), f: f + round(base.b * from.dx + base.d * from.dy) };
    return { ...way, straight: [way.a, way.b, way.c, way.d].every(Number.isInteger) };
  });
  return createCover({ even: true, owned: true, row(tile, y, left, right, powers, bytes, surface) {
    if (!ways) return;
    const { source, data } = tile, { width, height } = surface;
    let column = -1, row = -1, near;
    for (let x = left, at = (y * TILE + left) * 4; x < right; x++, at += 4) {
      const power = powers[x - left];
      if (!power) continue;
      const way = ways[data[at / 2 + 1]], px = tile.x + x + .5, py = tile.y + y + .5, fromX = way.a * px + way.c * py + way.e, fromY = way.b * px + way.d * py + way.f;
      let alpha, r, g, b;
      if (way.straight) {
        const sx = floor(fromX), sy = floor(fromY);
        if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
        if (sx >> TILE_SHIFT !== column || sy >> TILE_SHIFT !== row) { near = surface.tileOf(sx, sy).source; column = sx >> TILE_SHIFT; row = sy >> TILE_SHIFT; }
        const n = ((sy & TILE_MASK) << TILE_SHIFT | sx & TILE_MASK) * 4;
        alpha = near[n + 3] / 255 * power;
        if (!alpha) continue;
        if (alpha === 1) { bytes[at] = near[n]; bytes[at + 1] = near[n + 1]; bytes[at + 2] = near[n + 2]; bytes[at + 3] = 255; continue; }
        r = near[n] / 255 * alpha; g = near[n + 1] / 255 * alpha; b = near[n + 2] / 255 * alpha;
      } else {
        readBetween(surface, fromX, fromY);
        if (!mixed[3]) continue;
        alpha = mixed[3] * power; r = mixed[0] * power; g = mixed[1] * power; b = mixed[2] * power;
      }
      const rest = source[at + 3] / 255 * (1 - alpha);
      writePixel(bytes, at, r + source[at] / 255 * rest, g + source[at + 1] / 255 * rest, b + source[at + 2] / 255 * rest, alpha + rest);
    }
  } }, options);
}

/**
 * Pixelize: give every cell of a grid the average of the colors in it. The grid lies still on the picture, around its middle. A
 * cell changes as a whole, as much as the stroke covers the middle of it.
 */
export function createPixelize(options) {
  const { brush, size, opacity } = options, side = max(2, round(size * brush.cell / 100)), cells = new Map();
  const start = (length, index) => floor(length / 2) + index * side;
  function average(surface, column, row) {
    const key = `${column},${row}`;
    let cell = cells.get(key);
    if (cell) return cell;
    const left = max(0, start(surface.width, column)), top = max(0, start(surface.height, row)), right = min(surface.width, start(surface.width, column + 1)), bottom = min(surface.height, start(surface.height, row + 1));
    let r = 0, g = 0, b = 0, a = 0;
    surface.each(left, top, right, bottom, ({ source }, x0, y0, x1, y1) => {
      for (let y = y0; y < y1; y++) for (let x = x0, at = (y * TILE + x0) * 4; x < x1; x++, at += 4) { const alpha = source[at + 3]; r += source[at] * alpha; g += source[at + 1] * alpha; b += source[at + 2] * alpha; a += alpha; }
    });
    const count = (right - left) * (bottom - top) * 255, x = min(surface.width - 1, left + right >> 1), y = min(surface.height - 1, top + bottom >> 1);
    cells.set(key, cell = { r: r / count / 255, g: g / count / 255, b: b / count / 255, a: a / count, tile: surface.tileOf(x, y), at: surface.placeIn(x, y) });
    return cell;
  }
  return createCover({ even: true, spread: side, row(tile, y, left, right, powers, bytes, surface) {
    const { source } = tile, row = floor((tile.y + y - floor(surface.height / 2)) / side);
    for (let x = left; x < right;) {
      const column = floor((tile.x + x - floor(surface.width / 2)) / side), end = min(right, start(surface.width, column + 1) - tile.x), cell = average(surface, column, row), cover = cell.tile.data[cell.at], power = cover < .002 ? 0 : cover * opacity;
      if (power) for (let at = (y * TILE + x) * 4, to = (y * TILE + end) * 4; at < to; at += 4) {
        const rest = source[at + 3] / 255 * (1 - power);
        writePixel(bytes, at, cell.r * power + source[at] / 255 * rest, cell.g * power + source[at + 1] / 255 * rest, cell.b * power + source[at + 2] / 255 * rest, cell.a * power + rest);
      }
      x = end;
    }
  } }, options);
}
