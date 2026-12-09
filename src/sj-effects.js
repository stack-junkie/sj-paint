// SJ Paint adjustments. Each effect edits RGBA pixels in place and leaves alpha alone.
// `image` is an ImageData-like object: { data, width, height }.
const clamp = value => value < 0 ? 0 : value > 255 ? 255 : value;
const perPixel = (image, change) => {
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) change(data, i);
};
const slider = (name, label, min, max, value, unit = '') => ({ name, label, min, max, value, unit });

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

export const EFFECTS = [
  { id: 'brightness', label: 'Brightness and contrast', icon: 'fx-brightness',
    params: [slider('brightness', 'Brightness', -100, 100, 0), slider('contrast', 'Contrast', -100, 100, 0)],
    apply(image, { brightness, contrast }) {
      const add = brightness * 2.55, factor = (259 * (contrast * 2.55 + 255)) / (255 * (259 - contrast * 2.55));
      const table = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(factor * (v + add - 128) + 128));
      perPixel(image, (data, i) => { data[i] = table[data[i]]; data[i + 1] = table[data[i + 1]]; data[i + 2] = table[data[i + 2]]; });
    } },
  { id: 'hue', label: 'Hue and saturation', icon: 'fx-hue',
    params: [slider('hue', 'Hue', -180, 180, 0, '°'), slider('saturation', 'Saturation', -100, 100, 0), slider('lightness', 'Lightness', -100, 100, 0)],
    apply: hueSaturation },
  { id: 'temperature', label: 'Temperature and tint', icon: 'fx-temperature',
    params: [slider('temperature', 'Temperature', -100, 100, 0), slider('tint', 'Tint', -100, 100, 0)],
    apply(image, { temperature, tint }) {
      const warm = temperature * .6, green = tint * .6;
      perPixel(image, (data, i) => { data[i] = clamp(data[i] + warm); data[i + 1] = clamp(data[i + 1] - green); data[i + 2] = clamp(data[i + 2] - warm); });
    } },
  { id: 'black-white', label: 'Black and white', icon: 'fx-bw',
    params: [slider('amount', 'Amount', 0, 100, 100, '%')],
    apply(image, { amount }) {
      const mix = amount / 100;
      perPixel(image, (data, i) => {
        const gray = .299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2];
        for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] + (gray - data[i + c]) * mix);
      });
    } },
  { id: 'sepia', label: 'Sepia', icon: 'fx-sepia',
    params: [slider('amount', 'Amount', 0, 100, 100, '%')],
    apply(image, { amount }) {
      const mix = amount / 100;
      perPixel(image, (data, i) => {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const tone = [.393 * r + .769 * g + .189 * b, .349 * r + .686 * g + .168 * b, .272 * r + .534 * g + .131 * b];
        for (let c = 0; c < 3; c++) data[i + c] = clamp(Math.round(data[i + c] + (tone[c] - data[i + c]) * mix));
      });
    } },
  { id: 'threshold', label: 'Threshold', icon: 'fx-threshold',
    params: [slider('level', 'Level', 1, 255, 128)],
    apply(image, { level }) {
      perPixel(image, (data, i) => { data[i] = data[i + 1] = data[i + 2] = .299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2] >= level ? 255 : 0; });
    } },
  { id: 'posterize', label: 'Posterize', icon: 'fx-posterize',
    params: [slider('levels', 'Levels per channel', 2, 32, 4)],
    apply(image, { levels }) {
      const table = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(Math.round(v / 255 * (levels - 1)) * 255 / (levels - 1)));
      perPixel(image, (data, i) => { data[i] = table[data[i]]; data[i + 1] = table[data[i + 1]]; data[i + 2] = table[data[i + 2]]; });
    } },
  { id: 'reduce-colors', label: 'Reduce colors', icon: 'fx-reduce',
    params: [slider('colors', 'Colors', 2, 256, 16),
      { name: 'dither', label: 'Dither', value: 'none', options: [['none', 'None'], ['diffusion', 'Diffusion'], ['pattern', 'Pattern']] }],
    apply(image, { colors, dither }) { mapToPalette(image, buildPalette(image, colors), dither); } },
];
