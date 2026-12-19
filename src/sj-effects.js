// SJ Paint adjustments and filters. Each effect edits RGBA pixels in place.
// Adjustments leave alpha alone. Outline and Drop shadow add pixels around what is there.
// `image` is an ImageData-like object: { data, width, height }.
import { slider, color, check } from './effect-params.js';
import { luma } from './luma.js';
import { hexToRgb } from './hex-color.js';
import { COLOR_EFFECTS } from './sj-color-effects.js';
import { ART_EFFECTS } from './sj-art-effects.js';
import { SPATIAL_EFFECTS } from './sj-spatial-effects.js';
const clamp = value => value < 0 ? 0 : value > 255 ? 255 : value;
const perPixel = (image, change) => {
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) change(data, i);
};

function hueSaturation(image, { hue, saturation, lightness }) {
  const shift = hue / 360, sat = 1 + saturation / 100, light = lightness / 100;
  const channel = (p, q, t) => {
    t -= Math.floor(t);
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  perPixel(image, (data, i) => {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    let h = 0, l = (max + min) / 2, s = delta ? delta / (1 - Math.abs(2 * l - 1)) : 0;
    if (delta) h = (max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4) / 6;
    h += shift; s = Math.min(1, s * sat); l = light < 0 ? l * (1 + light) : l + (1 - l) * light;
    const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    data[i] = Math.round(channel(p, q, h + 1 / 3) * 255);
    data[i + 1] = Math.round(channel(p, q, h) * 255);
    data[i + 2] = Math.round(channel(p, q, h - 1 / 3) * 255);
  });
}

/** Pick up to `count` colors with median cut. Returns [[r, g, b], ...]. */
export function buildPalette(image, count) {
  const bins = new Map(), { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const key = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | data[i + 2] >> 3;
    let bin = bins.get(key);
    if (!bin) bins.set(key, bin = [0, 0, 0, 0]);
    bin[0] += data[i]; bin[1] += data[i + 1]; bin[2] += data[i + 2]; bin[3]++;
  }
  const average = box => {
    const sum = [0, 0, 0, 0];
    for (const bin of box) for (let c = 0; c < 4; c++) sum[c] += bin[c];
    return [0, 1, 2].map(c => Math.round(sum[c] / sum[3]));
  };
  const measure = box => {
    let axis = 0, range = -1, weight = 0;
    for (let c = 0; c < 3; c++) {
      let min = 255, max = 0;
      for (const bin of box) { const value = bin[c] / bin[3]; if (value < min) min = value; if (value > max) max = value; }
      if (max - min > range) { range = max - min; axis = c; }
    }
    for (const bin of box) weight += bin[3];
    return { box, axis, range, weight };
  };
  const boxes = bins.size ? [measure([...bins.values()])] : [];
  while (boxes.length < count) {
    let pick = -1, score = 0;
    boxes.forEach((entry, index) => { const value = entry.range * Math.sqrt(entry.weight); if (entry.box.length > 1 && value > score) { score = value; pick = index; } });
    if (pick < 0) break;
    const { box, axis, weight } = boxes[pick];
    box.sort((a, b) => a[axis] / a[3] - b[axis] / b[3]);
    let cut = 0, seen = 0;
    while (cut < box.length - 1 && seen + box[cut][3] <= weight / 2) seen += box[cut++][3];
    cut = Math.max(1, cut);
    boxes.splice(pick, 1, measure(box.slice(0, cut)), measure(box.slice(cut)));
  }
  return boxes.map(entry => average(entry.box));
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Repaint `image` with the nearest colors of `palette`. `dither` is 'none', 'diffusion' or 'pattern'. */
export function mapToPalette(image, palette, dither = 'none') {
  if (!palette.length) return;
  const { data, width, height } = image, cache = new Map();
  const nearest = (r, g, b) => {
    const key = (r >> 2) << 12 | (g >> 2) << 6 | b >> 2;
    let best = cache.get(key);
    if (best === undefined) {
      let distance = Infinity;
      for (let index = 0; index < palette.length; index++) {
        const dr = r - palette[index][0], dg = g - palette[index][1], db = b - palette[index][2], d = dr * dr * 3 + dg * dg * 4 + db * db * 2;
        if (d < distance) { distance = d; best = index; }
      }
      cache.set(key, best);
    }
    return palette[best];
  };
  const spread = dither === 'pattern' ? 255 / Math.max(2, Math.cbrt(palette.length)) / 2 : 0;
  let errors = new Float32Array((width + 2) * 3), next = new Float32Array((width + 2) * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, e = (x + 1) * 3;
      if (!data[i + 3]) continue;
      const offset = spread ? (BAYER[(y & 3) * 4 + (x & 3)] / 16 - .5) * spread : 0;
      const r = clamp(Math.round(data[i] + errors[e] + offset)), g = clamp(Math.round(data[i + 1] + errors[e + 1] + offset)), b = clamp(Math.round(data[i + 2] + errors[e + 2] + offset));
      const color = nearest(r, g, b);
      if (dither === 'diffusion') for (let c = 0; c < 3; c++) {
        const error = [r, g, b][c] - color[c];
        errors[e + 3 + c] += error * 7 / 16; next[e - 3 + c] += error * 3 / 16; next[e + c] += error * 5 / 16; next[e + 3 + c] += error / 16;
      }
      data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2];
    }
    [errors, next] = [next, errors]; next.fill(0);
  }
}

// Filters work on premultiplied floats so that transparent pixels do not bleed color.
const premultiplied = ({ data }) => {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) { const a = data[i + 3] / 255; out[i] = data[i] * a; out[i + 1] = data[i + 1] * a; out[i + 2] = data[i + 2] * a; out[i + 3] = data[i + 3]; }
  return out;
};
const store = (image, values) => {
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = values[i + 3], a = alpha / 255;
    data[i] = a ? values[i] / a : 0; data[i + 1] = a ? values[i + 1] / a : 0; data[i + 2] = a ? values[i + 2] / a : 0; data[i + 3] = alpha;
  }
};
/** Box blur `values` (`channels` floats per pixel) `passes` times. Three passes are close to a Gaussian. */
function blurValues(values, width, height, radius, passes = 3, channels = 4) {
  radius = Math.round(radius);
  if (radius < 1) return values;
  let source = values, target = new Float32Array(values.length);
  const span = radius * 2 + 1, stride = width * channels, sums = new Float64Array(stride);
  const across = () => {
    for (let line = 0; line < height; line++) for (let c = 0; c < channels; c++) {
      const start = line * stride + c;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += source[start + Math.max(0, Math.min(width - 1, k)) * channels];
      for (let k = 0; k < width; k++) {
        target[start + k * channels] = sum / span;
        sum += source[start + Math.min(width - 1, k + radius + 1) * channels] - source[start + Math.max(0, k - radius) * channels];
      }
    }
  };
  // The columns go down side by side, one row at a time. One column at a time jumps a row ahead in memory for every pixel.
  const down = () => {
    sums.fill(0);
    for (let k = -radius; k <= radius; k++) for (let i = 0, row = Math.max(0, Math.min(height - 1, k)) * stride; i < stride; i++) sums[i] += source[row + i];
    for (let k = 0; k < height; k++) {
      const row = k * stride, enters = Math.min(height - 1, k + radius + 1) * stride, leaves = Math.max(0, k - radius) * stride;
      for (let i = 0; i < stride; i++) { target[row + i] = sums[i] / span; sums[i] += source[enters + i] - source[leaves + i]; }
    }
  };
  for (let n = 0; n < passes; n++) for (const pass of [across, down]) { pass(); [source, target] = [target, source]; }
  return source;
}
function convolve(image, kernel, bias = 0) {
  const { data, width, height } = image, source = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (!source[i + 3]) continue;
    for (let c = 0; c < 3; c++) {
      let sum = bias;
      for (let ky = -1; ky <= 1; ky++) for (let kx = -1; kx <= 1; kx++) {
        const j = (Math.max(0, Math.min(height - 1, y + ky)) * width + Math.max(0, Math.min(width - 1, x + kx))) * 4;
        sum += (source[j + 3] ? source[j + c] : source[i + c]) * kernel[(ky + 1) * 3 + kx + 1];
      }
      data[i + c] = sum;
    }
  }
}
// Distance sliders are in picture pixels. `scale` shrinks them for a scaled-down preview.
const px = (value, scale) => value * scale;

/** The two passes of the 3-4 chamfer, in place: `distance` holds 0 at seeds and a large number elsewhere. */
export function chamferPasses(distance, width, height) {
  for (let y = 0, row = 0; y < height; y++, row += width) {
    for (let x = 0; x < width; x++) {
      const p = row + x;
      let d = distance[p];
      if (x > 0) { const v = distance[p - 1] + 3; if (v < d) d = v; }
      if (y > 0) {
        let v = distance[p - width] + 3; if (v < d) d = v;
        if (x > 0) { v = distance[p - width - 1] + 4; if (v < d) d = v; }
        if (x < width - 1) { v = distance[p - width + 1] + 4; if (v < d) d = v; }
      }
      distance[p] = d;
    }
  }
  for (let y = height - 1, row = y * width; y >= 0; y--, row -= width) {
    for (let x = width - 1; x >= 0; x--) {
      const p = row + x;
      let d = distance[p];
      if (x < width - 1) { const v = distance[p + 1] + 3; if (v < d) d = v; }
      if (y < height - 1) {
        let v = distance[p + width] + 3; if (v < d) d = v;
        if (x < width - 1) { v = distance[p + width + 1] + 4; if (v < d) d = v; }
        if (x > 0) { v = distance[p + width - 1] + 4; if (v < d) d = v; }
      }
      distance[p] = d;
    }
  }
}
/**
 * Distance from every pixel to the nearest seed pixel, in thirds of a pixel (3-4 chamfer). `seed` is a function of the pixel index, or an
 * array whose non-zero entries are seeds (zero entries when `inverted`). Everything is 1e9 when there is no seed.
 */
export function chamfer(width, height, seed, inverted = false) {
  const distance = new Float32Array(width * height);
  let any = false;
  if (typeof seed === 'function') for (let p = 0; p < distance.length; p++) { const on = seed(p); distance[p] = on ? 0 : 1e9; if (on) any = true; }
  else for (let p = 0; p < distance.length; p++) { const on = (seed[p] !== 0) !== inverted; distance[p] = on ? 0 : 1e9; if (on) any = true; }
  if (any) chamferPasses(distance, width, height);
  return distance;
}
const FILTERS = [
  { id: 'blur', label: 'Blur', group: 'Blur', icon: 'fx-blur', params: [slider('radius', 'Radius', 1, 60, 4, 'px')],
    apply(image, { radius }, scale = 1) { store(image, blurValues(premultiplied(image), image.width, image.height, px(radius, scale) / 2)); } },
  { id: 'motion-blur', label: 'Motion blur', group: 'Blur', icon: 'fx-motion', params: [slider('distance', 'Distance', 2, 60, 12, 'px'), slider('angle', 'Angle', 0, 180, 0, '°')],
    apply(image, { distance, angle }, scale = 1) {
      const { width, height } = image, source = premultiplied(image), out = new Float32Array(source.length);
      const steps = Math.max(1, Math.round(px(distance, scale))), dx = Math.cos(angle * Math.PI / 180), dy = -Math.sin(angle * Math.PI / 180);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        for (let n = 0; n <= steps; n++) {
          const t = n - steps / 2, sx = Math.max(0, Math.min(width - 1, Math.round(x + dx * t))), sy = Math.max(0, Math.min(height - 1, Math.round(y + dy * t))), j = (sy * width + sx) * 4;
          out[i] += source[j]; out[i + 1] += source[j + 1]; out[i + 2] += source[j + 2]; out[i + 3] += source[j + 3];
        }
        for (let c = 0; c < 4; c++) out[i + c] /= steps + 1;
      }
      store(image, out);
    } },
  { id: 'sharpen', label: 'Sharpen', group: 'Retouch', icon: 'fx-sharpen', params: [slider('amount', 'Amount', 0, 300, 100, '%'), slider('radius', 'Radius', 1, 20, 2, 'px')],
    apply(image, { amount, radius }, scale = 1) {
      const { data } = image, soft = { data: new Uint8ClampedArray(data), width: image.width, height: image.height };
      store(soft, blurValues(premultiplied(soft), image.width, image.height, Math.max(1, px(radius, scale) / 2)));
      const k = amount / 100;
      perPixel(image, (d, i) => { for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (d[i + c] - (soft.data[i + 3] ? soft.data[i + c] : d[i + c])) * k; });
    } },
  { id: 'noise', label: 'Add noise', group: 'Texture', icon: 'fx-noise', params: [slider('amount', 'Amount', 0, 100, 20, '%'), check('color', 'Colored noise', false)],
    apply(image, { amount, color: colored }) {
      let seed = 0x9e3779b9;
      const random = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const range = amount * 2.55;
      perPixel(image, (d, i) => {
        const shared = (random() - .5) * 2 * range;
        for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (colored ? (random() - .5) * 2 * range : shared);
      });
    } },
  { id: 'pixelate', label: 'Pixelate', group: 'Artistic', icon: 'fx-pixelate', params: [slider('size', 'Block size', 2, 100, 8, 'px')],
    apply(image, { size }, scale = 1) {
      const { width, height } = image, block = Math.max(1, Math.round(px(size, scale))), values = premultiplied(image);
      if (block < 2) return;
      for (let by = 0; by < height; by += block) for (let bx = 0; bx < width; bx += block) {
        const sum = [0, 0, 0, 0]; let count = 0;
        for (let y = by; y < Math.min(height, by + block); y++) for (let x = bx; x < Math.min(width, bx + block); x++) { const i = (y * width + x) * 4; for (let c = 0; c < 4; c++) sum[c] += values[i + c]; count++; }
        for (let y = by; y < Math.min(height, by + block); y++) for (let x = bx; x < Math.min(width, bx + block); x++) { const i = (y * width + x) * 4; for (let c = 0; c < 4; c++) values[i + c] = sum[c] / count; }
      }
      store(image, values);
    } },
  { id: 'emboss', label: 'Emboss', group: 'Artistic', icon: 'fx-emboss', params: [slider('strength', 'Strength', 1, 10, 3)],
    apply(image, { strength }) { const k = strength / 2; convolve(image, [-k, -k / 2, 0, -k / 2, 0, k / 2, 0, k / 2, k], 128); perPixel(image, (d, i) => { d[i] = d[i + 1] = d[i + 2] = luma(d[i], d[i + 1], d[i + 2]); }); } },
  { id: 'edges', label: 'Find edges', group: 'Artistic', icon: 'fx-edges', params: [slider('strength', 'Strength', 1, 10, 2), check('invert', 'Dark lines on white', true)],
    apply(image, { strength, invert }) {
      const { data, width, height } = image, gray = new Float32Array(width * height);
      for (let p = 0; p < gray.length; p++) gray[p] = luma(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
      const at = (x, y) => gray[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (!data[i + 3]) continue;
        const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
        const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
        const edge = Math.min(255, Math.hypot(gx, gy) * strength / 4);
        data[i] = data[i + 1] = data[i + 2] = invert ? 255 - edge : edge;
      }
    } },
  { id: 'coloring-book', label: 'Coloring book', group: 'Artistic', icon: 'fx-coloring',
    params: [slider('detail', 'Detail', 1, 100, 50), slider('smoothing', 'Smoothing', 0, 20, 3, 'px'), slider('thickness', 'Line thickness', 1, 12, 2, 'px'), check('clear', 'Transparent paper', false)],
    apply(image, { detail, smoothing, thickness, clear }, scale = 1) {
      const { data, width, height } = image, values = new Float32Array(width * height);
      // Lightness over white paper, so the edge of a shape on a transparent layer is a line too.
      for (let i = 0; i < data.length; i += 4) { const a = data[i + 3] / 255; values[i / 4] = luma(data[i], data[i + 1], data[i + 2]) * a + 255 * (1 - a); }
      const gray = blurValues(values, width, height, px(smoothing, scale) / 2, 3, 1);
      const at = (x, y) => gray[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))];
      const edge = new Uint8Array(width * height), level = (101 - detail) * 1.2;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
        const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
        if (Math.hypot(gx, gy) > level) edge[y * width + x] = 1;
      }
      const distance = chamfer(width, height, p => edge[p]), reach = Math.max(0, px(thickness, scale) - 1) * 1.5;
      for (let p = 0; p < distance.length; p++) {
        // One third of a pixel of falloff softens the stair steps.
        const ink = Math.max(0, Math.min(1, (reach + 3 - distance[p]) / 3)), i = p * 4;
        data[i] = data[i + 1] = data[i + 2] = clear ? 0 : 255 * (1 - ink); data[i + 3] = clear ? 255 * ink : 255;
      }
    } },
  { id: 'outline', label: 'Outline', group: 'Layer style', icon: 'fx-outline', params: [slider('width', 'Width', 1, 40, 4, 'px'), color('color', 'Color', '#000000')],
    apply(image, { width: thickness, color: hex }, scale = 1) {
      const { data, width, height } = image, limit = Math.max(1, px(thickness, scale)) * 3, distance = chamfer(width, height, p => data[p * 4 + 3] >= 128);
      const [r, g, b] = hexToRgb(hex);
      for (let p = 0; p < distance.length; p++) {
        if (distance[p] > limit) continue;
        const i = p * 4, a = data[i + 3] / 255;
        data[i] = data[i] * a + r * (1 - a); data[i + 1] = data[i + 1] * a + g * (1 - a); data[i + 2] = data[i + 2] * a + b * (1 - a); data[i + 3] = 255;
      }
    } },
  { id: 'shadow', label: 'Drop shadow', group: 'Layer style', icon: 'fx-shadow',
    params: [slider('x', 'Offset right', -100, 100, 8, 'px'), slider('y', 'Offset down', -100, 100, 8, 'px'), slider('blur', 'Softness', 0, 60, 6, 'px'), slider('opacity', 'Opacity', 0, 100, 60, '%'), color('color', 'Color', '#000000')],
    apply(image, { x, y, blur, opacity, color: hex }, scale = 1) {
      const { data, width, height } = image, dx = Math.round(px(x, scale)), dy = Math.round(px(y, scale));
      let shade = new Float32Array(width * height);
      for (let py = 0; py < height; py++) for (let qx = 0; qx < width; qx++) {
        const sx = qx - dx, sy = py - dy;
        if (sx >= 0 && sy >= 0 && sx < width && sy < height) shade[py * width + qx] = data[(sy * width + sx) * 4 + 3];
      }
      shade = blurValues(shade, width, height, px(blur, scale) / 2, 3, 1);
      const [r, g, b] = hexToRgb(hex), strength = opacity / 100;
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3] / 255, s = shade[i / 4] / 255 * strength * (1 - a), total = a + s;
        if (!total) continue;
        data[i] = (data[i] * a + r * s) / total; data[i + 1] = (data[i + 1] * a + g * s) / total; data[i + 2] = (data[i + 2] * a + b * s) / total; data[i + 3] = Math.round(total * 255);
      }
    } },
  { id: 'vignette', label: 'Vignette', group: 'Layer style', icon: 'fx-vignette', params: [slider('amount', 'Amount', 0, 100, 50, '%'), slider('size', 'Clear area', 0, 100, 50, '%')],
    apply(image, { amount, size }) {
      const { data, width, height } = image, cx = (width - 1) / 2, cy = (height - 1) / 2, reach = Math.hypot(cx, cy) || 1, inner = size / 100, k = amount / 100;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (!data[i + 3]) continue;
        let t = (Math.hypot(x - cx, y - cy) / reach - inner) / Math.max(.001, 1 - inner);
        t = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
        const keep = 1 - k * t;
        data[i] *= keep; data[i + 1] *= keep; data[i + 2] *= keep;
      }
    } },
];

const ADJUSTMENTS = [
  { id: 'brightness', label: 'Brightness and contrast', group: 'Tone', icon: 'fx-brightness',
    params: [slider('brightness', 'Brightness', -100, 100, 0), slider('contrast', 'Contrast', -100, 100, 0)],
    apply(image, { brightness, contrast }) {
      const add = brightness * 2.55, factor = (259 * (contrast * 2.55 + 255)) / (255 * (259 - contrast * 2.55));
      const table = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(factor * (v + add - 128) + 128));
      perPixel(image, (data, i) => { data[i] = table[data[i]]; data[i + 1] = table[data[i + 1]]; data[i + 2] = table[data[i + 2]]; });
    } },
  { id: 'hue', label: 'Hue and saturation', group: 'Color', icon: 'fx-hue',
    params: [slider('hue', 'Hue', -180, 180, 0, '°'), slider('saturation', 'Saturation', -100, 100, 0), slider('lightness', 'Lightness', -100, 100, 0)],
    apply: hueSaturation },
  { id: 'temperature', label: 'Temperature and tint', group: 'Color', icon: 'fx-temperature',
    params: [slider('temperature', 'Temperature', -100, 100, 0), slider('tint', 'Tint', -100, 100, 0)],
    apply(image, { temperature, tint }) {
      const warm = temperature * .6, green = tint * .6;
      perPixel(image, (data, i) => { data[i] = clamp(data[i] + warm); data[i + 1] = clamp(data[i + 1] - green); data[i + 2] = clamp(data[i + 2] - warm); });
    } },
  { id: 'black-white', label: 'Black and white', group: 'Color', icon: 'fx-bw',
    params: [slider('amount', 'Amount', 0, 100, 100, '%')],
    apply(image, { amount }) {
      const mix = amount / 100;
      perPixel(image, (data, i) => {
        const gray = luma(data[i], data[i + 1], data[i + 2]);
        for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] + (gray - data[i + c]) * mix);
      });
    } },
  { id: 'sepia', label: 'Sepia', group: 'Color', icon: 'fx-sepia',
    params: [slider('amount', 'Amount', 0, 100, 100, '%')],
    apply(image, { amount }) {
      const mix = amount / 100;
      perPixel(image, (data, i) => {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const tone = [.393 * r + .769 * g + .189 * b, .349 * r + .686 * g + .168 * b, .272 * r + .534 * g + .131 * b];
        for (let c = 0; c < 3; c++) data[i + c] = clamp(Math.round(data[i + c] + (tone[c] - data[i + c]) * mix));
      });
    } },
  { id: 'threshold', label: 'Threshold', group: 'Tone', icon: 'fx-threshold',
    params: [slider('level', 'Level', 1, 255, 128)],
    apply(image, { level }) {
      perPixel(image, (data, i) => { data[i] = data[i + 1] = data[i + 2] = luma(data[i], data[i + 1], data[i + 2]) >= level ? 255 : 0; });
    } },
  { id: 'posterize', label: 'Posterize', group: 'Color', icon: 'fx-posterize',
    params: [slider('levels', 'Levels per channel', 2, 32, 4)],
    apply(image, { levels }) {
      const table = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(Math.round(v / 255 * (levels - 1)) * 255 / (levels - 1)));
      perPixel(image, (data, i) => { data[i] = table[data[i]]; data[i + 1] = table[data[i + 1]]; data[i + 2] = table[data[i + 2]]; });
    } },
  { id: 'reduce-colors', label: 'Reduce colors', group: 'Color', icon: 'fx-reduce',
    params: [slider('colors', 'Colors', 2, 256, 16),
      { name: 'dither', label: 'Dither', value: 'none', options: [['none', 'None'], ['diffusion', 'Diffusion'], ['pattern', 'Pattern']] }],
    apply(image, { colors, dither }) { mapToPalette(image, buildPalette(image, colors), dither); } },
];

// Tabs of the effect list, in order.
const GROUPS = ['Tone', 'Color', 'Blur', 'Retouch', 'Layer style', 'Transform', 'Distort', 'Artistic', 'Texture'];
const effects = [...ADJUSTMENTS, ...FILTERS, ...COLOR_EFFECTS, ...ART_EFFECTS, ...SPATIAL_EFFECTS];
export const EFFECTS = GROUPS.flatMap(group => effects.filter(effect => effect.group === group));
if (effects.length !== EFFECTS.length) throw new Error('Unrecognized SJ effect group.');
