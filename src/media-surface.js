// The working surface of a natural media stroke: the picture as it was, and what the stroke has laid on it, in tiles.
import { isOnCard, makeSurface } from './stroke-surfaces.js';

const { ceil, floor, max, min } = Math;
export const TILE = 128;
/** How many tiles across and down are read together from the graphics card. */
const BLOCK = 4;
/** Shift and mask that turn a pixel position into its tile and its place in the tile. */
export const TILE_SHIFT = Math.log2(TILE), TILE_MASK = TILE - 1;

/**
 * A stroke only works out the tiles it reaches, so its cost follows the painted area and not the size of the picture.
 * `fields` is how many numbers a stroke keeps per pixel. A tile holds them side by side in `data`, and the untouched
 * picture as bytes in `source`. A tile is read from `ctx` before anything can be written to it. `kept`, when the caller needs
 * the old pixels too, hears of each change before it is made.
 */
export function createMediaSurface(ctx, fields, kept) {
  const { width, height } = ctx.canvas, columns = ceil(width / TILE), rows = ceil(height / TILE), tiles = [], changed = [];
  let scratch, image;

  const blocks = isOnCard(ctx.canvas) ? new Map() : null;
  /** The picture in one tile as bytes. A block is read before any of its tiles exists, so nothing has been painted there yet. */
  function readTile(column, row) {
    if (!blocks) return ctx.getImageData(column * TILE, row * TILE, TILE, TILE).data;
    const side = BLOCK * TILE, over = column % BLOCK, down = row % BLOCK, number = (row - down) * columns + column - over;
    let block = blocks.get(number);
    if (!block) blocks.set(number, block = { left: BLOCK * BLOCK, data: ctx.getImageData((column - over) * TILE, (row - down) * TILE, side, side).data });
    const bytes = new Uint8ClampedArray(TILE * TILE * 4);
    for (let y = 0, from = (down * side + over) * TILE * 4; y < TILE; y++, from += side * 4) bytes.set(block.data.subarray(from, from + TILE * 4), y * TILE * 4);
    if (!--block.left) blocks.delete(number);
    return bytes;
  }
  function tileAt(column, row) {
    const index = row * columns + column;
    return tiles[index] ??= { x: column * TILE, y: row * TILE, source: readTile(column, row), data: new Float32Array(TILE * TILE * fields), left: TILE, top: TILE, right: 0, bottom: 0 };
  }
  /** One more number per pixel of a tile, number `n`, for what reaches few tiles. A tile has it from the first time it is asked for. */
  const extra = (tile, n) => (tile.extras ??= [])[n] ??= new Float32Array(TILE * TILE);
  /** The tile of a pixel and the pixel's place in it. Pixels outside the picture count as the nearest one inside. */
  const tileOf = (x, y) => tileAt((x < 0 ? 0 : x >= width ? width - 1 : x) >> TILE_SHIFT, (y < 0 ? 0 : y >= height ? height - 1 : y) >> TILE_SHIFT);
  const placeIn = (x, y) => ((y < 0 ? 0 : y >= height ? height - 1 : y) & TILE_MASK) << TILE_SHIFT | (x < 0 ? 0 : x >= width ? width - 1 : x) & TILE_MASK;

  /** Call `visit(tile, left, top, right, bottom)` for the part of an area in each tile, in pixels of that tile. */
  function each(left, top, right, bottom, visit) {
    left = max(0, floor(left)); top = max(0, floor(top)); right = min(width, ceil(right)); bottom = min(height, ceil(bottom));
    if (left >= right || top >= bottom) return;
    for (let row = top >> TILE_SHIFT; row <= bottom - 1 >> TILE_SHIFT; row++) for (let column = left >> TILE_SHIFT; column <= right - 1 >> TILE_SHIFT; column++) {
      const tile = tileAt(column, row);
      visit(tile, max(0, left - tile.x), max(0, top - tile.y), min(TILE, right - tile.x), min(TILE, bottom - tile.y));
    }
  }
  function mark(tile, left, top, right, bottom) {
    if (!tile.right) changed.push(tile);
    if (left < tile.left) tile.left = left; if (right > tile.right) tile.right = right;
    if (top < tile.top) tile.top = top; if (bottom > tile.bottom) tile.bottom = bottom;
  }
  /** Note an area whose look has to be worked out again. */
  const touch = (left, top, right, bottom) => each(left, top, right, bottom, mark);

  /** Copy one field of an area into `out`, row by row. Outside the picture the nearest pixel counts. */
  function gather(field, left, top, across, down, out) {
    for (let y = 0, at = 0; y < down; y++) for (let x = 0; x < across;) {
      const px = left + x, py = top + y, tile = tileOf(px, py), start = placeIn(px, py), run = px < 0 || px >= width ? 1 : min(across - x, TILE - (px & TILE_MASK), width - px);
      for (let i = 0, from = start * fields + field; i < run; i++, from += fields) out[at++] = tile.data[from];
      x += run;
    }
    return out;
  }
  /** Copy every field of an area into `out`, row by row, like gather(). */
  function copy(left, top, across, down, out) {
    for (let y = 0, at = 0; y < down; y++) for (let x = 0; x < across;) {
      const px = left + x, py = top + y, tile = tileOf(px, py), run = px < 0 || px >= width ? 1 : min(across - x, TILE - (px & TILE_MASK), width - px), length = run * fields;
      for (let i = 0, from = placeIn(px, py) * fields; i < length; i++) out[at++] = tile.data[from++];
      x += run;
    }
    return out;
  }
  /** Copy the untouched picture of an area into `out` as bytes, row by row, like gather(). */
  function copySource(left, top, across, down, out) {
    for (let y = 0, at = 0; y < down; y++) for (let x = 0; x < across;) {
      const px = left + x, py = top + y, { source } = tileOf(px, py), from = placeIn(px, py) * 4, run = px < 0 || px >= width ? 1 : min(across - x, TILE - (px & TILE_MASK), width - px);
      for (let i = 0; i < run * 4; i++) out[at++] = source[from + i];
      x += run;
    }
    return out;
  }
  /** Put changed areas on the picture. `shade(tile, left, top, right, bottom, bytes, surface)` overwrites the pixels the stroke changes. */
  function flush(shade, report) {
    if (!changed.length) return;
    if (!scratch) { scratch = makeSurface({ width: TILE, height: TILE, ownerDocument: ctx.canvas.ownerDocument }, { willReadFrequently: true }); image = scratch.context.createImageData(TILE, TILE); }
    ctx.save();
    try {
      ctx.resetTransform(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.shadowColor = 'transparent';
      for (const tile of changed) {
        const { x, y, left, top, right, bottom } = tile, across = min(right, width - x) - left, down = min(bottom, height - y) - top;
        tile.left = tile.top = TILE; tile.right = tile.bottom = 0;
        image.data.set(tile.source);
        shade(tile, left, top, left + across, top + down, image.data, surface);
        kept?.keep({ left: x + left, top: y + top, right: x + left + across, bottom: y + top + down });
        scratch.context.putImageData(image, 0, 0, left, top, across, down);
        ctx.clearRect(x + left, y + top, across, down);
        ctx.drawImage(scratch.canvas, left, top, across, down, x + left, y + top, across, down);
        report?.({ left: x + left, top: y + top, right: x + left + across, bottom: y + top + down });
      }
    } finally { ctx.restore(); changed.length = 0; }
  }
  /** Let go of everything. Returns the surface it used, if any, which the caller then frees. */
  function release() { const used = scratch; scratch = image = undefined; tiles.length = changed.length = 0; blocks?.clear(); return used; }
  const surface = { width, height, each, touch, tileOf, extra, placeIn, gather, copy, copySource, flush, release };
  return surface;
}

/** Take a share of the picture's own paint away, from 0 to 1. The color stays. */
export function erasePixel(bytes, at, share) { bytes[at + 3] *= 1 - share; }

/** Write a color given as premultiplied numbers from 0 to 1. Dividing here, once, keeps see-through edges free of fringes. */
export function writePixel(bytes, at, r, g, b, a) {
  if (a < .002) { bytes[at] = bytes[at + 1] = bytes[at + 2] = bytes[at + 3] = 0; return; }
  const scale = 255 / a;
  bytes[at] = r * scale; bytes[at + 1] = g * scale; bytes[at + 2] = b * scale; bytes[at + 3] = a * 255;
}

/** Read the old picture between pixels into `mixed`, premultiplied and from 0 to 1. Outside it there is nothing. */
export function readBetween(surface, x, y, mixed) {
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

/** The look of a surface with four fields, premultiplied color and cover, laid over the picture or taken out of it with `erase`. */
export const shadeCover = ({ opacity, erase }) => function shade(tile, left, top, right, bottom, bytes) {
  const { data, source } = tile;
  for (let y = top; y < bottom; y++) for (let x = left, n = (y * TILE + left) * 4, at = n; x < right; x++, n += 4, at += 4) {
    if (data[n + 3] < .004) continue;
    if (erase) { erasePixel(bytes, at, data[n + 3] * opacity); continue; }
    const rest = (1 - data[n + 3] * opacity) * source[at + 3] / 65025;
    writePixel(bytes, at, data[n] * opacity + source[at] * rest, data[n + 1] * opacity + source[at + 1] * rest, data[n + 2] * opacity + source[at + 2] * rest, data[n + 3] * opacity + rest * 255);
  }
};
