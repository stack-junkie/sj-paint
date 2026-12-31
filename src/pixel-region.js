// A region of a picture as one bit per pixel, and the searches and edits that work on it 32 pixels at a time. A flat area, an empty row or a
// full one then costs a word for every 32 pixels, and the pixels themselves are read once, a band of rows at a time.
// Long work is written as steps: a generator that stops now and then and returns its result. `finish` runs one in one go, `inSlices` lets
// the window respond in between.
import { resetState } from './stroke-surfaces.js';

// Rows read at a time. Bands of about this size stay in the cache of the processor, and their memory is used again for the next one.
export const BAND = 32;

/** Run steps to their end and return the result. */
export function finish(steps) {
  for (;;) { const { done, value } = steps.next(); if (done) return value; }
}
const SLICE = 30;
/** Run steps in slices of about 30 ms, with a turn of the event loop between them. `check` is called after each turn, and what it throws ends the steps. */
export async function inSlices(steps, check = () => {}) {
  try {
    for (;;) {
      const until = performance.now() + SLICE;
      do { const { done, value } = steps.next(); if (done) return value; } while (performance.now() < until);
      await new Promise(resolve => setTimeout(resolve));
      check();
    }
  } finally { steps.return(); }
}

const first = word => 31 - Math.clz32(word & -word);
export class Region {
  /** `bits` holds the rows one after the other, each from a new word, the leftmost pixel in the lowest bit. Bits past the width are 0. */
  constructor(width, height) {
    this.width = width; this.height = height; this.stride = width + 31 >>> 5;
    this.bits = new Int32Array(this.stride * height);
    // The bits of the last word of a row that are pixels.
    this.last = width & 31 ? (1 << (width & 31)) - 1 : -1;
  }
  has(x, y) { return (this.bits[y * this.stride + (x >> 5)] >>> (x & 31) & 1) === 1; }
  copy() { const next = new Region(this.width, this.height); next.bits.set(this.bits); return next; }
  /** Select every pixel that is not selected and the other way round. */
  invert() {
    const { bits, stride, last } = this;
    for (let at = 0; at < bits.length; at++) bits[at] = ~bits[at];
    if (last !== -1) for (let at = stride - 1; at < bits.length; at += stride) bits[at] &= last;
    return this;
  }
  /** Select the pixels of a box whose alpha is 128 or more, from their words. */
  take(words, { x: left, y: top, width, height }) {
    const { bits, stride } = this, right = left + width;
    for (let row = 0, at = 0; row < height; row++) for (let x = left, to = (top + row) * stride + (left >> 5); x < right; to++) {
      let word = 0;
      // Such a word is negative.
      for (const end = Math.min(right, (x | 31) + 1); x < end; x++, at++) word |= words[at] >>> 31 << (x & 31);
      bits[to] |= word;
    }
  }
  add({ bits }) { for (let at = 0; at < bits.length; at++) this.bits[at] |= bits[at]; return this; }
  subtract({ bits }) { for (let at = 0; at < bits.length; at++) this.bits[at] &= ~bits[at]; return this; }
  /** The smallest box that holds the region, or null when it is empty. */
  bounds() {
    const { bits, stride } = this, columns = new Int32Array(stride);
    let top = -1, bottom = -1;
    for (let at = 0, y = 0; at < bits.length; y++) {
      let any = 0;
      for (let column = 0; column < stride; column++, at++) { const word = bits[at]; any |= word; columns[column] |= word; }
      if (any) { if (top < 0) top = y; bottom = y; }
    }
    if (top < 0) return null;
    let low = 0, high = stride - 1;
    while (!columns[low]) low++;
    while (!columns[high]) high--;
    const x = low * 32 + first(columns[low]);
    return { x, y: top, width: high * 32 + 32 - Math.clz32(columns[high]) - x, height: bottom - top + 1 };
  }
  /** The region in a picture of another size, moved by whole pixels. */
  moved(width, height, dx, dy) {
    if (!dx && !dy && width === this.width && height === this.height) return this;
    const next = new Region(width, height), { bits, stride } = this, shift = -dx & 31, from = -dx >> 5;
    for (let y = Math.max(0, dy), end = Math.min(height, dy + this.height); y < end; y++) {
      const row = (y - dy) * stride, to = y * next.stride;
      for (let at = Math.max(0, -from - 1), stop = Math.min(next.stride, stride - from); at < stop; at++) {
        const low = at + from < 0 ? 0 : bits[row + at + from], high = shift && at + from + 1 < stride ? bits[row + at + from + 1] : 0;
        next.bits[to + at] = shift ? low >>> shift | high << 32 - shift : low;
      }
      next.bits[to + next.stride - 1] &= next.last;
    }
    return next;
  }
  /** Call visit(first, end) for each run of selected pixels in row y, from left to right. `end` is the pixel after the run. */
  runs(y, visit) {
    const { bits, stride } = this;
    let start = -1;
    for (let at = y * stride, x = 0, end = at + stride; at < end; at++, x += 32) {
      const word = bits[at];
      if (start < 0 ? !word : word === -1) continue;
      // The places where a pixel differs from the one on its left.
      let cuts = word ^ (word << 1 | (start < 0 ? 0 : 1));
      while (cuts) {
        const cut = x + first(cuts); cuts &= cuts - 1;
        if (start < 0) start = cut; else { visit(start, cut); start = -1; }
      }
    }
    if (start >= 0) visit(start, this.width);
  }
  /** Whether a row holds the same pixels as the one above it. */
  repeats(y) {
    const { bits, stride } = this;
    if (!y) return false;
    for (let at = y * stride, end = at + stride; at < end; at++) if (bits[at] !== bits[at - stride]) return false;
    return true;
  }
  /** Call visit(x, y, width, height) for rectangles that cover the region once. Stops, and returns false, when there are more than `limit`. */
  rectangles({ y: top, height }, limit, visit) {
    let count = 0;
    for (let y = top, end = top + height; y < end;) {
      let next = y + 1;
      while (next < end && this.repeats(next)) next++;
      this.runs(y, (from, to) => { count++; visit?.(from, y, to - from, next - y); });
      if (count > limit) return false;
      y = next;
    }
    return true;
  }
  /** About how many straight pieces the edge of the region has. Stops counting a while after `enough`. */
  pieces(enough) {
    const { bits, stride } = this, count = word => { word -= word >>> 1 & 0x55555555; word = (word & 0x33333333) + (word >>> 2 & 0x33333333); return Math.imul(word + (word >>> 4) & 0x0f0f0f0f, 0x01010101) >>> 24; };
    let total = 0;
    for (let y = 0, at = 0; y < this.height && total <= enough; y++) {
      // The top bit of the word to the left: of this row, of the one above, and of the places where they differ.
      for (let column = 0, left = 0, leftAbove = 0, leftDiffers = 0; column < stride; column++, at++) {
        const word = bits[at], above = y ? bits[at - stride] : 0, differs = word ^ above;
        if (!differs && left === leftAbove) { left = leftAbove = word >>> 31; leftDiffers = 0; continue; }
        // An upright piece starts where this row has a side and the one above has none, a level one where the rows begin to differ.
        const sides = word ^ (word << 1 | left), sidesAbove = above ^ (above << 1 | leftAbove);
        total += count(sides & ~sidesAbove) + count(differs & ~(differs << 1 | leftDiffers));
        left = word >>> 31; leftAbove = above >>> 31; leftDiffers = differs >>> 31;
      }
    }
    return total;
  }
  /** The region inside a box in cells of `size` by `size` pixels, as a region with a pixel to a cell: the cells in which any pixel is selected. */
  reduced(box, size) {
    const width = Math.ceil(box.width / size), height = Math.ceil(box.height / size), some = new Region(width, height);
    const { bits, stride } = this, any = new Int32Array(stride);
    for (let row = 0; row < height; row++) {
      any.fill(0);
      for (let y = box.y + row * size, end = Math.min(box.y + box.height, y + size); y < end; y++) for (let at = y * stride, column = 0; column < stride; column++, at++) any[column] |= bits[at];
      for (let cell = 0; cell < width; cell++) {
        const from = box.x + cell * size, last = Math.min(box.x + box.width, from + size) - 1;
        let found = 0;
        for (let column = from >> 5; column <= last >> 5; column++) {
          found |= any[column] & (column === from >> 5 ? -1 << (from & 31) : -1) & (column === last >> 5 ? -1 >>> 31 - (last & 31) : -1);
        }
        if (found) some.bits[row * some.stride + (cell >> 5)] |= 1 << (cell & 31);
      }
    }
    return some;
  }
  /** One byte a pixel, 1 where selected, and steps that make them. */
  *bytes() {
    const { width, height } = this, bytes = new Uint8Array(width * height);
    let row = 0;
    const set = (from, to) => { if (to - from > 24) bytes.fill(1, row + from, row + to); else for (let at = row + from, end = row + to; at < end; at++) bytes[at] = 1; };
    for (let y = 0; y < height; y++, row += width) { this.runs(y, set); if (y % BAND === BAND - 1) yield; }
    known.set(bytes, this);
    return bytes;
  }
}
// The regions of masks that were made from one or read before. A mask does not change after it is made.
const known = new WeakMap(), solid = new WeakSet();
/** The rectangular selection already tells us every pixel is selected. Avoid
 * scanning the byte mask again if the next operation needs packed rows. */
export function rectangleMask(width,height) {
  const bytes = new Uint8Array(width*height).fill(1);
  solid.add(bytes);
  return bytes;
}
/** The region of a mask with one byte a pixel, where any non-zero value is selected. */
export function regionOf(bytes, width, height) {
  let region = known.get(bytes);
  if (region?.width === width) return region;
  region = new Region(width, height);
  if (solid.has(bytes)) {
    region.bits.fill(-1);
    if (region.last !== -1) for (let i=region.stride-1;i<region.bits.length;i+=region.stride) region.bits[i]=region.last;
    known.set(bytes,region);
    return region;
  }
  const { bits } = region, aligned = !(bytes.byteOffset & 3), words = aligned ? new Int32Array(bytes.buffer, bytes.byteOffset, bytes.length >> 2) : null;
  for (let y = 0, to = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x += 32, to++) {
      if (words && !(at & 3) && x + 32 <= width) {
        // Most of a mask is all ones or all zeros.
        const w = at >> 2, word = words[w];
        if ((word === 0 || word === 0x01010101) && word === words[w + 1] && word === words[w + 2] && word === words[w + 3] && word === words[w + 4] && word === words[w + 5] && word === words[w + 6] && word === words[w + 7]) {
          bits[to] = word ? -1 : 0; at += 32; continue;
        }
      }
      let word = 0;
      for (let bit = 0, end = Math.min(32, width - x); bit < end; bit++, at++) word |= (bytes[at] !== 0 ? 1 : 0) << bit;
      bits[to] = word;
    }
  }
  known.set(bytes, region);
  return region;
}

/** Read a box of a canvas as one word a pixel and hand them to `use`. They are gone after that, so that the next read gets the same memory. */
function readWords(context, x, y, width, height, use) {
  const { buffer } = context.getImageData(x, y, width, height).data;
  use(new Int32Array(buffer));
  buffer.transfer?.(0);
}
/** Where a search gets its pixels: `read(top, rows, use)` hands `use` the words of whole rows. This one reads a canvas. */
export const canvasPixels = (canvas, context) => ({ width: canvas.width, height: canvas.height, read: (top, rows, use) => readWords(context, 0, top, canvas.width, rows, use) });
/** Pixels for a search from RGBA bytes. */
export function arrayPixels(data, width, height) {
  const aligned = data.byteOffset % 4 ? data.slice() : data, words = new Int32Array(aligned.buffer, aligned.byteOffset, width * height);
  return { width, height, read: (top, rows, use) => use(words.subarray(top * width, (top + rows) * width)) };
}

const PAIR = 0x00ff00ff, GUARD = 0x01000100;
/**
 * Which pixels are like the one at (x, y): no channel differs by more than `tolerance`, and clear pixels are like each other whatever color
 * they hold. `alike` is filled a band of rows at a time, when `ready(y)` first asks for a row of it. `ready` returns true when that took a read.
 */
function matchPixels(pixels, x, y, tolerance, allowed) {
  const { width, height } = pixels, alike = new Region(width, height), { bits, stride } = alike, done = new Uint8Array(Math.ceil(height / BAND));
  const reach = Math.floor(Math.max(0, Math.min(255, tolerance)));
  let wanted, clear, low, high, lowOdd, highOdd;
  const look = words => {
    wanted = words[x]; clear = wanted >>> 24 === 0;
    const bound = (shift, way) => Math.max(0, Math.min(255, (wanted >>> shift & 255) + way * reach));
    // Two channels to a word, with a bit above each that a subtraction clears when its channel is too small.
    low = bound(0, -1) | bound(16, -1) << 16; high = bound(0, 1) | bound(16, 1) << 16 | GUARD;
    lowOdd = bound(8, -1) | bound(24, -1) << 16; highOdd = bound(8, 1) | bound(24, 1) << 16 | GUARD;
  };
  pixels.read(y, 1, look);
  let onlyClear = clear;
  const fits = word => {
    if (clear && word >>> 24 === 0) return 1;
    const even = word & PAIR, odd = word >>> 8 & PAIR, kept = ((even | GUARD) - low) & (high - even) & ((odd | GUARD) - lowOdd) & (highOdd - odd);
    const match = kept >>> 8 & kept >>> 24 & 1;
    if (match) onlyClear = false;
    return match;
  };
  const match = (words, row, rows) => {
    for (let at = 0, to = row * stride, line = 0; line < rows; line++) {
      let last = words[at], on = -fits(last);
      for (let column = 0; column < width; column += 32, to++) {
        const end = Math.min(32, width - column);
        let word = 0, bit = 0;
        for (; bit + 8 <= end; bit += 8, at += 8) {
          if (((words[at] ^ last) | (words[at + 1] ^ last) | (words[at + 2] ^ last) | (words[at + 3] ^ last) | (words[at + 4] ^ last) | (words[at + 5] ^ last) | (words[at + 6] ^ last) | (words[at + 7] ^ last)) === 0) { word |= (on & 255) << bit; continue; }
          for (let k = 0; k < 8; k++) word |= fits(words[at + k]) << bit + k;
          last = words[at + 7]; on = -(word >>> bit + 7 & 1);
        }
        for (; bit < end; bit++, at++) word |= fits(words[at]) << bit;
        bits[to] = allowed ? word & allowed.bits[to] : word;
      }
    }
  };
  return { alike, get onlyClear() { return onlyClear; }, ready(row) {
    const band = row / BAND | 0;
    if (done[band]) return false;
    done[band] = 1;
    const top = band * BAND, rows = Math.min(BAND, height - top);
    pixels.read(top, rows, words => match(words, top, rows));
    return true;
  } };
}
/**
 * Steps that move the pixels that connect to (x, y) through `open` from there into a region of their own.
 * Returns { region, bounds }. `bounds` is null when the pixel at (x, y) is not open. `ready` is called with each row before it is looked at.
 */
export function* flood(open, x, y, ready = () => false) {
  const { width, height, stride, bits } = open, region = new Region(width, height), into = region.bits;
  const stack = [y * stride * 32 + x];
  let x0 = width, x1 = -1, y0 = height, y1 = -1, count = 0;
  ready(y);
  while (stack.length) {
    const pixel = stack.pop(), at = pixel >>> 5, bit = pixel & 31;
    if (!(++count & 8191)) yield;
    let word = bits[at];
    if (!(word >>> bit & 1)) continue;
    // The whole run that holds the pixel, from the end of the words to both sides of it.
    const row = at / stride | 0, start = row * stride, stop = start + stride - 1;
    let gaps = ~word & (1 << bit) - 1, low = at, high = at;
    while (!gaps && low > start) gaps = ~bits[--low];
    const left = gaps ? 32 - Math.clz32(gaps) : 0;
    if (left === 32) low++;
    const from = left & 31;
    gaps = ~word & -1 << bit;
    while (!gaps && high < stop) gaps = ~bits[++high];
    // `to` is the last bit of the run in word `high`.
    let to = gaps ? first(gaps) - 1 : 31;
    if (to < 0) { high--; to = 31; }
    for (let k = low; k <= high; k++) {
      const held = (k === low ? -1 << from : -1) & (k === high ? -1 >>> 31 - to : -1);
      into[k] |= held; bits[k] &= ~held;
    }
    const x2 = (low - start) * 32 + from, x3 = (high - start) * 32 + to;
    if (x2 < x0) x0 = x2;
    if (x3 > x1) x1 = x3;
    if (row < y0) y0 = row;
    if (row > y1) y1 = row;
    for (let side = -1; side < 2; side += 2) {
      const next = row + side;
      if (next < 0 || next >= height) continue;
      if (ready(next)) yield;
      const step = side * stride;
      for (let k = low, before = 0; k <= high; k++) {
        const held = bits[k + step] & (k === low ? -1 << from : -1) & (k === high ? -1 >>> 31 - to : -1);
        // One place for each run of open pixels that touches this one.
        let starts = held & ~(held << 1 | before);
        before = held >>> 31;
        while (starts) { stack.push((k + step) * 32 + first(starts)); starts &= starts - 1; }
      }
    }
  }
  return { region, bounds: x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } };
}
/**
 * Steps that find the pixels like the one at (x, y) within `tolerance` (0 to 255) a channel. `contiguous` limits them to the area that connects
 * to it, and then only the rows around that are read. `allowed` is a region that limits them further.
 * Returns { region, bounds, alike, ready }. `bounds` is null when there are none. In the rows that `ready` was called with, `alike` holds the
 * other pixels of that color.
 */
export function* findRegion(pixels, x, y, { tolerance = 0, contiguous = true, allowed = null } = {}) {
  const matches = matchPixels(pixels, x, y, tolerance, allowed), { alike, ready } = matches;
  if (contiguous) return { ...yield* flood(alike, x, y, ready), onlyClear: matches.onlyClear, alike, ready };
  for (let row = 0; row < alike.height; row += BAND) { ready(row); yield; }
  return { region: alike, bounds: alike.bounds(), onlyClear: matches.onlyClear, alike, ready };
}
/**
 * Mark the pixels of RGBA `data` that match the pixel at (x, y) within `tolerance` per channel.
 * `contiguous` limits the result to the connected area. `allowed` optionally restricts candidates.
 */
export function matchRegion(data, width, height, x, y, tolerance = 0, contiguous = true, allowed = null) {
  return finish(finish(findRegion(arrayPixels(data, width, height), x, y, { tolerance, contiguous, allowed: allowed && regionOf(allowed, width, height) })).region.bytes());
}

/** Whether the part of a region inside `box` has few enough pieces to draw it as rectangles. Otherwise it is quicker to write its pixels. */
export const isSimple = (region, box) => region.rectangles(box, box.width * box.height / 800);
/** Steps that set the pixels of a region, all of them inside `box`, to one color. */
export function* paintRegion(context, region, box, [red, green, blue, alpha]) {
  if (alpha === 255 && isSimple(region, box)) {
    context.save();
    try {
      resetState(context); context.fillStyle = `rgb(${red} ${green} ${blue})`;
      region.rectangles(box, Infinity, (x, y, width, height) => context.fillRect(x, y, width, height));
    } finally { context.restore(); }
    return;
  }
  const word = new Int32Array(Uint8Array.of(red, green, blue, alpha).buffer)[0];
  for (let y = box.y, end = box.y + box.height; y < end; y += BAND) {
    const rows = Math.min(BAND, end - y), image = context.getImageData(box.x, y, box.width, rows), words = new Int32Array(image.data.buffer);
    let row = -box.x;
    const set = (from, to) => { if (to - from > 24) words.fill(word, row + from, row + to); else for (let at = row + from, stop = row + to; at < stop; at++) words[at] = word; };
    for (let line = 0; line < rows; line++, row += box.width) region.runs(y + line, set);
    context.putImageData(image, box.x, y);
    image.data.buffer.transfer?.(0);
    yield;
  }
}
/**
 * Steps that find the pixels of a width by height picture that a polygon covers at least half of, as a region. That is the rule of the free-form selection.
 * `points` are { x, y }. `makeCanvas(width, height)` gives a scratch canvas. Only a band of rows of the polygon's box is drawn at a time, and
 * in a band only what lies near a side is read. Between the sides every pixel is like the ones next to it, so one row says what is covered.
 */
export function* polygonRegion(points, width, height, makeCanvas) {
  const region = new Region(width, height);
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const { x, y } of points) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
  x1 = Math.max(0, Math.floor(x1)); y1 = Math.max(0, Math.floor(y1)); x2 = Math.min(width, Math.ceil(x2)); y2 = Math.min(height, Math.ceil(y2));
  if (!(x2 > x1 && y2 > y1)) return region;
  const across = x2 - x1, rows = Math.max(1, Math.min(y2 - y1, Math.floor(2 ** 20 / across)));
  const canvas = makeCanvas(across, rows), ctx = canvas.getContext('2d', { willReadFrequently: true });
  for (let top = y1; top < y2; top += rows) {
    const count = Math.min(rows, y2 - top);
    ctx.resetTransform(); ctx.clearRect(0, 0, across, rows); ctx.setTransform(1, 0, 0, 1, -x1, -top);
    ctx.beginPath();
    points.forEach(({ x, y }, index) => ctx[index ? 'lineTo' : 'moveTo'](x, y));
    ctx.closePath(); ctx.fill();
    // Columns of 32 pixels, each a word of the region.
    const near = columnsNear(points, top, top + count, x1, x2), first = new Int32Array(ctx.getImageData(0, 0, across, 1).data.buffer), { bits, stride } = region;
    for (let column = x1 >> 5, end = x2 - 1 >> 5; column <= end; column++) {
      if (!near[column]) {
        if (first[Math.max(x1, column * 32) - x1] < 0) for (let row = 0, at = top * stride + column; row < count; row++, at += stride) bits[at] = column === stride - 1 ? region.last : -1;
        continue;
      }
      const left = Math.max(x1, column * 32);
      while (column < end && near[column + 1]) column++;
      const width = Math.min(x2, column * 32 + 32) - left, { buffer } = ctx.getImageData(left - x1, 0, width, count).data;
      region.take(new Int32Array(buffer), { x: left, y: top, width, height: count }); buffer.transfer?.(0);
    }
    yield;
  }
  return region;
}
/** Which columns of 32 pixels between two x a side of the polygon passes, or comes close to, between two heights. Smoothing reaches a pixel past a side. */
function columnsNear(points, top, bottom, left, right) {
  const near = new Uint8Array((right >> 5) + 1);
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length], low = Math.max(Math.min(a.y, b.y), top - 2), high = Math.min(Math.max(a.y, b.y), bottom + 2);
    if (low > high) return;
    const at = y => a.y === b.y ? a.x : a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y), ends = a.y === b.y ? [a.x, b.x] : [at(low), at(high)];
    const from = Math.max(left, Math.floor(Math.min(...ends)) - 2), to = Math.min(right, Math.ceil(Math.max(...ends)) + 2);
    if (from <= to) near.fill(1, from >> 5, (to >> 5) + 1);
  });
  return near;
}
/** Set the pixels of a region, all of them inside `box`, to a color [red, green, blue, alpha] laid over what is there, or clear them when `color` is null. `dx` and `dy` move it. */
export function drawRegion(context, region, box, color, { dx = 0, dy = 0 } = {}) {
  context.save();
  try {
    resetState(context);
    if (color) context.fillStyle = `rgb(${color[0]} ${color[1]} ${color[2]} / ${color[3] / 255})`;
    region.rectangles(box, Infinity, (x, y, width, height) => { context[color ? 'fillRect' : 'clearRect'](x + dx, y + dy, width, height); });
  } finally { context.restore(); }
}
/** Whether a pixel of the region, all of it inside `box`, has another color than this. */
export function wouldChange(context, region, box, color) {
  const word = new Int32Array(Uint8Array.from(color).buffer)[0];
  let found = false;
  for (let y = box.y, end = box.y + box.height; y < end && !found; y += BAND) {
    readWords(context, box.x, y, box.width, Math.min(BAND, end - y), words => {
      for (let line = 0, rows = words.length / box.width, row = -box.x; line < rows && !found; line++, row += box.width) {
        region.runs(y + line, (from, to) => { for (let at = row + from, stop = row + to; at < stop && !found; at++) if (words[at] !== word) found = true; });
      }
    });
  }
  return found;
}
/**
 * Steps that divide a picture over two empty canvases of their own: `picked`, the size of `box`, gets the pixels of a region inside that box, and
 * `rest`, the size of the picture, gets all others.
 */
export function* divide(source, picked, rest, region, box) {
  const { x, width } = box, { width: wide, height: high } = region, right = x + width, bottom = box.y + box.height;
  for (const [left, top, across, down] of [[0, 0, wide, box.y], [0, bottom, wide, high - bottom], [0, box.y, x, box.height], [right, box.y, wide - right, box.height]]) {
    // One copy of a large picture would hold the window up.
    if (across) for (let y = top, end = top + down; y < end; y += 1024) { const rows = Math.min(1024, end - y); rest.drawImage(source.canvas, left, y, across, rows, left, y, across, rows); yield; }
  }
  if (isSimple(region, box)) {
    for (let y = box.y; y < bottom; y += 1024) {
      const rows = Math.min(1024, bottom - y);
      for (const [to, left, top] of [[rest, x, y], [picked, 0, y - box.y]]) { to.drawImage(source.canvas, x, y, width, rows, left, top, width, rows); to.getImageData(0, 0, 1, 1); yield; }
    }
    drawRegion(rest, region, box, null); rest.getImageData(0, 0, 1, 1);
    yield;
    drawRegion(picked, region.copy().invert(), box, null, { dx: -x, dy: -box.y }); picked.getImageData(0, 0, 1, 1);
    return;
  }
  const taken = new ImageData(width, Math.min(BAND, box.height)), into = new Int32Array(taken.data.buffer);
  for (let y = box.y; y < bottom; y += BAND) {
    const rows = Math.min(BAND, bottom - y), left = source.getImageData(x, y, width, rows), words = new Int32Array(left.data.buffer);
    let row = -x;
    const move = (from, to) => {
      if (to - from > 24) { into.set(words.subarray(row + from, row + to), row + from); words.fill(0, row + from, row + to); }
      else for (let at = row + from, stop = row + to; at < stop; at++) { into[at] = words[at]; words[at] = 0; }
    };
    into.fill(0);
    for (let line = 0; line < rows; line++, row += width) region.runs(y + line, move);
    picked.putImageData(taken, 0, y - box.y, 0, 0, width, rows);
    rest.putImageData(left, x, y);
    left.data.buffer.transfer?.(0);
    yield;
  }
}
