// Independent GIF89a encoder: adaptive palette, one frame, binary transparency.
// https://www.w3.org/Graphics/GIF/spec-gif89a.txt (color tables and Appendix F).
import { describeBytes } from './engine.js';
// Palette work is bounded to 32768 histogram bins and 256 colors; LZW retains
// at most 4096 entries. Hidden RGB never participates in palette construction.
const rgbKey = (pixels, offset) => pixels[offset] * 65536 + pixels[offset + 1] * 256 + pixels[offset + 2];

// Sorted colors of an opaque or keyed image with at most `maximum` distinct colors, or null. A small open-addressed
// table replaces a Map: it is probed once for every pixel.
function exactColors(pixels, maximum) {
  const keys = new Int32Array(1024).fill(-1), taken = [];
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3] < 128) continue;
    const key = rgbKey(pixels, offset);
    let slot = Math.imul(key, 0x9e3779b1) >>> 22;
    while (keys[slot] !== -1 && keys[slot] !== key) slot = slot + 1 & 1023;
    if (keys[slot] === -1) { if (taken.length === 256) return null; keys[slot] = key; taken.push(key); }
  }
  return taken.length <= maximum ? taken.sort((a, b) => a - b) : null;
}

// Floyd-Steinberg diffusion over every pixel.
function diffuse(pixels, width, palette, paletteSize, indices) {
  const cache = new Int16Array(32768).fill(-1);
  let row = new Float32Array((width + 2) * 3), next = new Float32Array(row.length);
  const length = pixels.length;
  for (let offset = 0, at = 0, x = 0; offset < length; offset += 4, at++, x++) {
    if (x === width) x = 0;
    if (x === 0) { const swap = row; row = next; next = swap; next.fill(0); }
    // Transparent pixels neither receive nor relay error, including hidden RGB.
    if (pixels[offset + 3] < 128) continue;
    const slot = (x + 1) * 3;
    let red = pixels[offset] + row[slot], green = pixels[offset + 1] + row[slot + 1], blue = pixels[offset + 2] + row[slot + 2];
    red = red < 0 ? 0 : red > 255 ? 255 : red; green = green < 0 ? 0 : green > 255 ? 255 : green; blue = blue < 0 ? 0 : blue > 255 ? 255 : blue;
    const bin = (red >> 3) * 1024 + (green >> 3) * 32 + (blue >> 3);
    let selected = cache[bin];
    if (selected < 0) {
      const r = (bin >> 10) * 8 + 3.5, g = (bin >> 5 & 31) * 8 + 3.5, b = (bin & 31) * 8 + 3.5;
      let best = Infinity;
      for (let index = 0; index < paletteSize; index++) {
        const error = (r - palette[index * 3]) ** 2 + (g - palette[index * 3 + 1]) ** 2 + (b - palette[index * 3 + 2]) ** 2;
        if (error < best) { best = error; selected = index; }
      }
      cache[bin] = selected;
    }
    indices[at] = selected;
    const below = offset + width * 4, hasBelow = below < length;
    const right = x + 1 < width && pixels[offset + 7] >= 128;
    const down = hasBelow && pixels[below + 3] >= 128;
    const downLeft = x > 0 && hasBelow && pixels[below - 1] >= 128;
    const downRight = x + 1 < width && hasBelow && pixels[below + 7] >= 128;
    const errorRed = red - palette[selected * 3], errorGreen = green - palette[selected * 3 + 1], errorBlue = blue - palette[selected * 3 + 2];
    if (right) { row[slot + 3] += errorRed * 7 / 16; row[slot + 4] += errorGreen * 7 / 16; row[slot + 5] += errorBlue * 7 / 16; }
    if (downLeft) { next[slot - 3] += errorRed * 3 / 16; next[slot - 2] += errorGreen * 3 / 16; next[slot - 1] += errorBlue * 3 / 16; }
    if (down) { next[slot] += errorRed * 5 / 16; next[slot + 1] += errorGreen * 5 / 16; next[slot + 2] += errorBlue * 5 / 16; }
    if (downRight) { next[slot + 3] += errorRed / 16; next[slot + 4] += errorGreen / 16; next[slot + 5] += errorBlue / 16; }
  }
}

function paletteFor(pixels, width) {
  const count = new Uint32Array(32768), sums = [new Float64Array(32768), new Float64Array(32768), new Float64Array(32768)];
  let transparent = false;
  const [redSums, greenSums, blueSums] = sums;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3] < 128) { transparent = true; continue; }
    const red = pixels[offset], green = pixels[offset + 1], blue = pixels[offset + 2];
    const bin = (red >> 3) * 1024 + (green >> 3) * 32 + (blue >> 3); count[bin]++;
    redSums[bin] += red; greenSums[bin] += green; blueSums[bin] += blue;
  }
  const maximum = transparent ? 255 : 256;
  const exact = exactColors(pixels, maximum);
  let colors, quantize;
  if (exact) {
    colors = exact.map(key => [key >> 16, key >> 8 & 255, key & 255]);
    quantize = indices => {
      const keys = new Int32Array(1024).fill(-1), slots = new Uint16Array(1024);
      exact.forEach((key, index) => {
        let slot = Math.imul(key, 0x9e3779b1) >>> 22;
        while (keys[slot] !== -1) slot = slot + 1 & 1023;
        keys[slot] = key; slots[slot] = index;
      });
      for (let offset = 0, at = 0; offset < pixels.length; offset += 4, at++) {
        if (pixels[offset + 3] < 128) continue;
        const key = rgbKey(pixels, offset);
        let slot = Math.imul(key, 0x9e3779b1) >>> 22;
        while (keys[slot] !== key) slot = slot + 1 & 1023;
        indices[at] = slots[slot];
      }
    };
  } else {
    const bins = [];
    for (let id = 0; id < count.length; id++) if (count[id]) bins.push({ id, count: count[id], rgb: sums.map(sum => sum[id] / count[id]) });
    const box = entries => {
      const weight = entries.reduce((sum, bin) => sum + bin.count, 0), average = [0, 0, 0], variance = [0, 0, 0];
      for (const bin of entries) for (let c = 0; c < 3; c++) average[c] += bin.rgb[c] * bin.count / weight;
      for (const bin of entries) for (let c = 0; c < 3; c++) variance[c] += (bin.rgb[c] - average[c]) ** 2 * bin.count;
      return { entries, weight, average, variance, error: variance.reduce((a, b) => a + b, 0) };
    };
    const boxes = [box(bins)];
    while (boxes.length < maximum) {
      let selected = -1;
      for (let i = 0; i < boxes.length; i++) if (boxes[i].entries.length > 1 &&
        (selected < 0 || boxes[i].error > boxes[selected].error)) selected = i;
      if (selected < 0) break;
      const current = boxes[selected], axis = current.variance.indexOf(Math.max(...current.variance));
      current.entries.sort((a, b) => a.rgb[axis] - b.rgb[axis] || a.id - b.id);
      let split = 0, weight = 0;
      while (split < current.entries.length - 1 && weight < current.weight / 2) weight += current.entries[split++].count;
      boxes.splice(selected, 1, box(current.entries.slice(0, split)), box(current.entries.slice(split)));
    }
    colors = boxes.map(item => item.average.map(Math.round));
    // Floyd-Steinberg diffusion smooths gradients without changing an exact
    // source palette. Two error rows and a 32768-bin lookup bound working memory.
    // Cache by the adjusted color bin, including bins absent from the source.
    const paletteSize = colors.length, palette = Int32Array.from(colors.flat());
    quantize = indices => diffuse(pixels, width, palette, paletteSize, indices);
  }
  const transparentIndex = transparent ? colors.length : -1;
  if (transparent) colors.push([0, 0, 0]);
  // One palette index for every pixel; a transparent pixel gets the reserved index.
  const indices = new Uint8Array(pixels.length >> 2);
  if (transparent) indices.fill(transparentIndex);
  quantize(indices);
  return { colors, transparentIndex, indices };
}

/** Encode one frame. The result is a Uint8Array; throws when it would pass `maximumBytes`. */
export function encodeGif({ width, height, rgba }, maximumBytes) {
  const { colors, transparentIndex, indices } = paletteFor(rgba, width);
  const colorBits = Math.max(1, Math.ceil(Math.log2(colors.length))), minimumCodeSize = Math.max(2, colorBits);
  const tooBig = () => new Error(`The GIF exceeds the ${describeBytes(maximumBytes)} file limit.`);
  // The code stream, before it is cut into 255 byte blocks.
  let stream = new Uint8Array(Math.min(1 << 20, maximumBytes)), streamLength = 0, bits = 0, accumulator = 0, dataCodes = 0;
  const clear = 1 << minimumCodeSize, end = clear + 1;
  const emit = value => {
    // The decoder adds an entry after each data code except its first. This
    // clock also handles a width transition immediately before the final EOI.
    const size = Math.min(12, Math.max(minimumCodeSize + 1, 32 - Math.clz32(clear + dataCodes + 1)));
    accumulator |= value << bits; bits += size;
    while (bits >= 8) {
      if (streamLength === stream.length) {
        if (streamLength >= maximumBytes) throw tooBig();
        const grown = new Uint8Array(Math.min(stream.length * 2, maximumBytes + 1)); grown.set(stream); stream = grown;
      }
      stream[streamLength++] = accumulator & 255; accumulator >>>= 8; bits -= 8;
    }
    if (value === clear) dataCodes = 0; else if (value !== end) dataCodes++;
  };
  // Open-addressed dictionary of prefix * 256 + value; 8192 slots hold the 4096 entries.
  const keys = new Int32Array(8192).fill(-1), codes = new Int16Array(8192);
  let next = end + 1, prefix = indices[0];
  emit(clear);
  for (let at = 1; at < indices.length; at++) {
    const value = indices[at], key = prefix * 256 + value;
    let slot = Math.imul(key, 0x9e3779b1) >>> 19;
    while (keys[slot] !== -1 && keys[slot] !== key) slot = slot + 1 & 8191;
    if (keys[slot] === key) { prefix = codes[slot]; continue; }
    emit(prefix);
    if (next === 4096) { emit(clear); keys.fill(-1); next = end + 1; }
    else { keys[slot] = key; codes[slot] = next++; }
    prefix = value;
  }
  emit(prefix); emit(end);
  if (bits) { if (streamLength === stream.length) { const grown = new Uint8Array(streamLength + 1); grown.set(stream); stream = grown; } stream[streamLength++] = accumulator & 255; }
  const header = 6 + 7 + 3 * (1 << colorBits) + (transparentIndex >= 0 ? 8 : 0) + 10 + 1;
  const total = header + streamLength + Math.ceil(streamLength / 255) + 2;
  if (total > maximumBytes) throw tooBig();
  const out = new Uint8Array(total); let at = 0;
  const put = value => { out[at++] = value; }, word = value => { put(value & 255); put(value >> 8); };
  for (const value of 'GIF89a') put(value.charCodeAt(0));
  word(width); word(height); put(0xf0 | colorBits - 1); put(0); put(0);
  for (let color = 0; color < 1 << colorBits; color++) for (const value of colors[color] || [0, 0, 0]) put(value);
  if (transparentIndex >= 0) for (const value of [0x21, 0xf9, 4, 1, 0, 0, transparentIndex, 0]) put(value);
  put(0x2c); word(0); word(0); word(width); word(height); put(0); put(minimumCodeSize);
  for (let from = 0; from < streamLength; from += 255) {
    const size = Math.min(255, streamLength - from);
    put(size); out.set(stream.subarray(from, from + size), at); at += size;
  }
  put(0); put(0x3b);
  return out;
}

export function writeGif(image, maximumBytes) { return new Blob([encodeGif(image, maximumBytes)], { type: 'image/gif' }); }
