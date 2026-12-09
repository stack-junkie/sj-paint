// Windows icon files: write PNG coded entries, and read PNG or bitmap coded entries.
const fail = message => { throw new Error(message); };
export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
export const isIco = bytes => bytes.length > 22 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0 && (bytes[4] | bytes[5] << 8) > 0;

/** Build an icon file from `[{ size, png }]`, where `png` holds the bytes of a square PNG of that size. */
export function writeIco(images) {
  if (!images.length || images.length > 64) fail('An icon needs between 1 and 64 sizes.');
  const header = 6 + images.length * 16, out = new Uint8Array(header + images.reduce((sum, image) => sum + image.png.length, 0)), view = new DataView(out.buffer);
  view.setUint16(2, 1, true); view.setUint16(4, images.length, true);
  let offset = header;
  images.forEach(({ size, png }, index) => {
    if (!Number.isInteger(size) || size < 1 || size > 256) fail('Icon sizes are 1 to 256 pixels.');
    const at = 6 + index * 16;
    // A stored size of 0 means 256.
    out[at] = out[at + 1] = size & 255; view.setUint16(at + 4, 1, true); view.setUint16(at + 6, 32, true);
    view.setUint32(at + 8, png.length, true); view.setUint32(at + 12, offset, true);
    out.set(png, offset); offset += png.length;
  });
  return out;
}

// A bitmap coded entry: a BITMAPINFOHEADER, an optional palette, colour rows bottom up, then a 1 bit mask.
function readBitmap(bytes, admit) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 40 || view.getUint32(0, true) < 40) fail('The icon has an unsupported bitmap.');
  const headerSize = view.getUint32(0, true), width = view.getInt32(4, true), height = Math.abs(view.getInt32(8, true)) >> 1, bits = view.getUint16(14, true), compression = view.getUint32(16, true);
  if (width < 1 || height < 1 || ![1, 4, 8, 24, 32].includes(bits) || compression !== 0) fail('The icon has an unsupported bitmap.');
  admit(width, height);
  const colors = bits <= 8 ? (view.getUint32(32, true) || 1 << bits) : 0, palette = headerSize, pixels = palette + colors * 4;
  const stride = Math.ceil(width * bits / 32) * 4, maskStride = Math.ceil(width / 32) * 4, mask = pixels + stride * height;
  if (colors > 256 || mask > bytes.length) fail('The icon bitmap is incomplete.');
  const hasMask = mask + maskStride * height <= bytes.length, rgba = new Uint8Array(width * height * 4);
  let alphaUsed = false;
  for (let y = 0; y < height; y++) {
    const row = pixels + (height - 1 - y) * stride, maskRow = mask + (height - 1 - y) * maskStride;
    for (let x = 0; x < width; x++) {
      const to = (y * width + x) * 4;
      if (bits >= 24) {
        const from = row + x * (bits >> 3);
        rgba[to] = bytes[from + 2]; rgba[to + 1] = bytes[from + 1]; rgba[to + 2] = bytes[from]; rgba[to + 3] = bits === 32 ? bytes[from + 3] : 255;
        if (bits === 32 && bytes[from + 3]) alphaUsed = true;
      } else {
        const index = bits === 8 ? bytes[row + x] : bits === 4 ? bytes[row + (x >> 1)] >> (x & 1 ? 0 : 4) & 15 : bytes[row + (x >> 3)] >> (7 - (x & 7)) & 1, from = palette + Math.min(index, colors - 1) * 4;
        rgba[to] = bytes[from + 2]; rgba[to + 1] = bytes[from + 1]; rgba[to + 2] = bytes[from]; rgba[to + 3] = 255;
      }
      if (hasMask && bytes[maskRow + (x >> 3)] >> (7 - (x & 7)) & 1 && !(bits === 32 && alphaUsed && rgba[to + 3])) rgba[to + 3] = 0;
    }
  }
  // 32 bit entries with an all zero alpha channel rely on the mask alone.
  if (bits === 32 && !alphaUsed) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const masked = hasMask && bytes[mask + (height - 1 - y) * maskStride + (x >> 3)] >> (7 - (x & 7)) & 1;
    rgba[(y * width + x) * 4 + 3] = masked ? 0 : 255;
  }
  return { width, height, rgba };
}

/**
 * Pick the largest, deepest image in an icon file. Returns `{ width, height, png }` for a PNG coded entry,
 * or `{ width, height, rgba }` for a bitmap coded one. `admit(width, height)` may throw before pixels are allocated.
 */
export function readIco(bytes, { admit = () => {} } = {}) {
  if (!isIco(bytes)) fail('This is not an icon file.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), count = view.getUint16(4, true);
  if (6 + count * 16 > bytes.length) fail('The icon file is incomplete.');
  let best = null;
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 16, width = bytes[at] || 256, height = bytes[at + 1] || 256, bits = view.getUint16(at + 6, true), size = view.getUint32(at + 8, true), offset = view.getUint32(at + 12, true);
    if (offset + size > bytes.length || size < 8) continue;
    if (!best || width * height > best.width * best.height || (width * height === best.width * best.height && bits > best.bits)) best = { width, height, bits, size, offset };
  }
  if (!best) fail('The icon file has no readable image.');
  const data = bytes.subarray(best.offset, best.offset + best.size);
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => data[index] === value)) return { width: best.width, height: best.height, png: data };
  return readBitmap(data, admit);
}
