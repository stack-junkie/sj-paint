// 24-bit bottom-up BMP writer. Transparent pixels are flattened onto white.
import { PAINT_LIMITS, describeBytes } from './engine.js';
import { normalizeResolution, resolutionPixelsPerMetre } from './image-metadata.js';

export function writeBmp({ width, height, rgba }, { resolution: requestedResolution } = {}) {
  const stride = Math.ceil(width * 3 / 4) * 4;
  const imageBytes = stride * height;
  if (54 + imageBytes > PAINT_LIMITS.maxFileBytes) throw new Error(`The BMP exceeds the ${describeBytes(PAINT_LIMITS.maxFileBytes)} file limit.`);
  const bytes = new Uint8Array(54 + imageBytes);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4d;
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, imageBytes, true);
  const resolution = normalizeResolution(requestedResolution);
  view.setInt32(38, resolutionPixelsPerMetre(resolution.xDpi, 0x7fffffff), true);
  view.setInt32(42, resolutionPixelsPerMetre(resolution.yDpi, 0x7fffffff), true);
  for (let y = 0; y < height; y++) {
    let source = y * width * 4, target = 54 + (height - 1 - y) * stride;
    for (let x = 0; x < width; x++, source += 4, target += 3) {
      const a = rgba[source + 3];
      if (a === 255) { bytes[target] = rgba[source + 2]; bytes[target + 1] = rgba[source + 1]; bytes[target + 2] = rgba[source]; continue; }
      const alpha = a / 255;
      bytes[target] = Math.round(rgba[source + 2] * alpha + 255 * (1 - alpha));
      bytes[target + 1] = Math.round(rgba[source + 1] * alpha + 255 * (1 - alpha));
      bytes[target + 2] = Math.round(rgba[source] * alpha + 255 * (1 - alpha));
    }
  }
  return bytes;
}
