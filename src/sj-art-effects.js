// SJ Paint artistic, texture and retouch filters. Leave the original alpha intact.
const unit = x => Math.min(1, Math.max(0, x));
const luma = (r, g, b) => (54 * r + 183 * g + 19 * b) / 256;
const tone = (d, i) => luma(d[i], d[i + 1], d[i + 2]);
const pixels = (size, scale) => Math.max(1, Math.round(size * scale));
const mix = (a, b, t) => a + (b - a) * t;

function each({ data, width, height }, paint) {
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    if (data[i + 3]) paint(data, i, x, y);
  }
}

// Coordinate noise keeps textures stable when transparent pixels or other settings change.
function noise(x, y, seed = 0) {
  let n = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ (seed + 0x3c6ef372);
  n = Math.imul(n ^ n >>> 16, 0x7feb352d);
  n = Math.imul(n ^ n >>> 15, 0x846ca68b);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}

// Slide one histogram across each row. Oil paint uses the dominant intensity bin.
// Median and dust removal pick the middle intensity, weighted by pixel coverage.
function histogram(image, radius, levels, threshold = 0) {
  const { width, height, data } = image, src = data.slice();
  const bins = new Int32Array(levels * 4), blocks = new Int32Array(16);
  const median = levels === 256;
  let total = 0;
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius), bottom = Math.min(height - 1, y + radius);
    bins.fill(0);
    blocks.fill(0);
    total = 0;
    const column = (x, sign) => {
      for (let j = (top * width + x) * 4, row = top; row <= bottom; row++, j += width * 4) {
        const weight = sign * src[j + 3];
        if (!weight) continue;
        const bucket = Math.floor(tone(src, j) * levels / 256), k = bucket * 4;
        bins[k] += weight;
        bins[k + 1] += src[j] * weight;
        bins[k + 2] += src[j + 1] * weight;
        bins[k + 3] += src[j + 2] * weight;
        if (median) {
          blocks[bucket >> 4] += weight;
          total += weight;
        }
      }
    };
    for (let x = 0; x < Math.min(radius, width); x++) column(x, 1);
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      if (x > radius) column(x - radius - 1, -1);
      if (x + radius < width) column(x + radius, 1);
      if (!src[i + 3]) continue;
      let k = 0;
      if (median) {
        let middle = total / 2, block = 0;
        while (middle > blocks[block]) middle -= blocks[block++];
        k = block * 64;
        while (middle > bins[k]) { middle -= bins[k]; k += 4; }
        if (Math.abs(tone(src, i) - k / 4) < threshold) continue;
      } else {
        k = Math.floor(tone(src, i) * levels / 256) * 4;
        for (let j = 0; j < bins.length; j += 4) if (bins[j] > bins[k]) k = j;
      }
      for (let c = 0; c < 3; c++) data[i + c] = bins[k + c + 1] / bins[k];
    }
  }
}

// Sliding column sums give every radius a linear cost. Alpha participates in both
// the color sums and the divisor so transparent neighbors cannot darken the result.
function localMean({ data, width, height }, radius, paint, cutoff = -1) {
  const src = data.slice(), sums = new Float64Array(width * 4);
  const row = (y, sign) => {
    for (let j = 0, i = y * width * 4; j < sums.length; j += 4, i += 4) {
      const weight = sign * src[i + 3];
      const light = cutoff < 0 ? weight : weight * unit((tone(src, i) - cutoff) / (255 - cutoff));
      sums[j] += src[i] * light;
      sums[j + 1] += src[i + 1] * light;
      sums[j + 2] += src[i + 2] * light;
      sums[j + 3] += weight;
    }
  };
  for (let y = 0; y < Math.min(radius, height); y++) row(y, 1);
  for (let y = 0; y < height; y++) {
    if (y > radius) row(y - radius - 1, -1);
    if (y + radius < height) row(y + radius, 1);
    let r = 0, g = 0, b = 0, a = 0;
    for (let x = -radius, i = (y * width - radius) * 4; x < width; x++, i += 4) {
      if (x > radius) {
        const j = (x - radius - 1) * 4;
        r -= sums[j]; g -= sums[j + 1]; b -= sums[j + 2]; a -= sums[j + 3];
      }
      if (x + radius < width) {
        const j = (x + radius) * 4;
        r += sums[j]; g += sums[j + 1]; b += sums[j + 2]; a += sums[j + 3];
      }
      if (x >= 0 && src[i + 3]) paint(data, i, r / a, g / a, b / a);
    }
  }
}

function denoise(image, { radius, tolerance }, scale = 1) {
  const { data, width, height } = image, src = data.slice(), size = pixels(radius, scale);
  const range = new Float32Array(766), spatial = new Float32Array(2 * size * size + 1);
  for (let j = 0; j < range.length; j++) range[j] = Math.exp(-.5 * (j / (3 * tolerance)) ** 2);
  for (let j = 0; j < spatial.length; j++) spatial[j] = Math.exp(-j / (size * size));
  each(image, (d, i, x, y) => {
    let r = 0, g = 0, b = 0, a = 0;
    for (let v = Math.max(-size, -y); v <= size && v + y < height; v++) {
      for (let u = Math.max(-size, -x); u <= size && u + x < width; u++) {
        const j = i + 4 * (u + v * width);
        const diff = Math.abs(src[i] - src[j]) + Math.abs(src[i + 1] - src[j + 1]) + Math.abs(src[i + 2] - src[j + 2]);
        const w = src[j + 3] * range[diff] * spatial[u * u + v * v];
        r += src[j] * w; g += src[j + 1] * w; b += src[j + 2] * w; a += w;
      }
    }
    d[i] = r / a; d[i + 1] = g / a; d[i + 2] = b / a;
  });
}

function clarity(image, { radius, amount }, scale = 1) {
  localMean(image, pixels(radius, scale), (d, i, r, g, b) => {
    const light = tone(d, i), mid = light / 255;
    const delta = (light - luma(r, g, b)) * amount / 100 * 4 * mid * (1 - mid);
    for (let c = 0; c < 3; c++) d[i + c] += delta;
  });
}

function highPass(image, { radius, amount }, scale = 1) {
  localMean(image, pixels(radius, scale), (d, i, r, g, b) => {
    d[i] = 128 + (d[i] - r) * amount / 100;
    d[i + 1] = 128 + (d[i + 1] - g) * amount / 100;
    d[i + 2] = 128 + (d[i + 2] - b) * amount / 100;
  });
}

function bloom(image, { radius, amount, threshold }, scale = 1) {
  const screen = (base, light) => base + (255 - base) * light * amount / 25500;
  localMean(image, pixels(radius, scale), (d, i, r, g, b) => {
    d[i] = screen(d[i], r); d[i + 1] = screen(d[i + 1], g); d[i + 2] = screen(d[i + 2], b);
  }, threshold);
}

function softFocus(image, { radius, amount }, scale = 1) {
  const soften = (base, mean) => mix(base, mean + mean * (255 - mean) / 510, amount / 100);
  localMean(image, pixels(radius, scale), (d, i, r, g, b) => {
    d[i] = soften(d[i], r); d[i + 1] = soften(d[i + 1], g); d[i + 2] = soften(d[i + 2], b);
  });
}

function pencil(image, { radius, shading }, scale = 1) {
  localMean(image, pixels(radius, scale), (d, i, r, g, b) => {
    const gray = tone(d, i), ratio = Math.min(1, (gray + 1) / (luma(r, g, b) + 1));
    d[i] = d[i + 1] = d[i + 2] = ratio ** 2 * mix(255, gray, shading / 100);
  });
}

function comic(image, { levels, sensitivity, thickness }, scale = 1) {
  const { width, height, data } = image, src = data.slice(), step = 255 / (levels - 1);
  const offset = pixels(thickness, scale);
  const contrast = (i, j) => Math.abs(tone(src, i) - tone(src, j)) * src[j + 3] / 255;
  each(image, (d, i, x, y) => {
    let edge = 0;
    if (x >= offset) edge = contrast(i, i - offset * 4);
    if (y >= offset) edge = Math.max(edge, contrast(i, i - offset * width * 4));
    if (x + offset < width) edge = Math.max(edge, contrast(i, i + offset * 4));
    if (y + offset < height) edge = Math.max(edge, contrast(i, i + offset * width * 4));
    const ink = unit((edge - (100 - sensitivity)) / 15);
    for (let c = 0; c < 3; c++) d[i + c] = mix(Math.round(src[i + c] / step) * step, 10, ink);
  });
}

function split(image, { offset, vertical }, scale = 1) {
  const { width, height, data } = image, src = data.slice();
  const shift = Math.sign(offset) * pixels(Math.abs(offset), scale), limit = vertical ? height : width;
  const step = shift * 4 * (vertical ? width : 1);
  each(image, (d, i, x, y) => {
    const p = vertical ? y : x;
    if (p - shift >= 0 && p - shift < limit) d[i] = mix(src[i], src[i - step], src[i - step + 3] / 255);
    if (p + shift >= 0 && p + shift < limit) d[i + 2] = mix(src[i + 2], src[i + step + 2], src[i + step + 3] / 255);
  });
}

// Jittered Voronoi cells. Recompute cell membership on the second pass to avoid
// a full image-sized label buffer. Borders use the two nearest sites.
function glass(image, { size, seam }, scale = 1) {
  const { width, height, data } = image, cell = Math.max(3, pixels(size, scale));
  const columns = Math.ceil(width / cell) + 2, pitch = columns * 2;
  const sites = new Float64Array(3 * pitch);
  const lead = seam * scale;
  const reset = row => {
    const start = ((row + 1) % 3) * pitch;
    for (let x = -1; x < columns - 1; x++) {
      const k = start + (x + 1) * 2;
      sites[k] = (x + .2 + noise(x, row) * .6) * cell;
      sites[k + 1] = (row + .2 + noise(x, row, 469) * .6) * cell;
    }
  };
  const bands = Math.ceil(height / cell);
  const colors = new Float64Array(columns * (bands + 2) * 4);
  for (let pass = 0; pass < 2; pass++) {
    reset(-1); reset(0);
    for (let y = 0, i = 0; y < height; y++) {
      const band = Math.floor(y / cell);
      if (y % cell === 0) reset(band + 1);
      for (let x = 0; x < width; x++, i += 4) {
        const a = data[i + 3];
        if (!a) continue;
        let best = Infinity, second = Infinity, winner = 0;
        const col = Math.floor(x / cell);
        for (let row = band; row <= band + 2; row++) {
          const start = (row % 3) * pitch;
          for (let u = col; u <= col + 2; u++) {
            const k = start + u * 2, dx = x + .5 - sites[k], dy = y + .5 - sites[k + 1];
            const distance = dx * dx + dy * dy;
            if (distance < best) {
              second = best; best = distance; winner = (row * columns + u) * 4;
            } else if (distance < second) second = distance;
          }
        }
        if (pass === 0) {
          for (let c = 0; c < 3; c++) colors[winner + c] += data[i + c] * a;
          colors[winner + 3] += a;
        } else {
          const edge = lead ? unit(lead + .5 - Math.sqrt(second) + Math.sqrt(best)) : 0;
          for (let c = 0; c < 3; c++) data[i + c] = mix(colors[winner + c] / colors[winner + 3], 16, edge);
        }
      }
    }
  }
}

function print(d, i, ink) {
  d[i] = d[i + 1] = d[i + 2] = 255 * (1 - ink);
}

function halftone(image, { spacing, angle }, scale = 1) {
  const cell = Math.max(2, spacing * scale), radians = angle * Math.PI / 180;
  const sin = Math.sin(radians), cos = Math.cos(radians);
  // The circle starts to clip at a half-cell radius. Grow it continuously into
  // the corners in deep shadows so a gradient does not switch patterns midway.
  const touch = Math.PI / 4;
  each(image, (d, i, x, y) => {
    const u = (x * cos + y * sin) / cell, v = (y * cos - x * sin) / cell;
    const dx = u - Math.round(u), dy = v - Math.round(v), ink = 1 - tone(d, i) / 255;
    const r = ink <= touch ? Math.sqrt(ink / Math.PI)
      : mix(Math.SQRT1_2, .5, Math.sqrt((1 - ink) / (1 - touch)));
    print(d, i, ink === 1 || ink === 0 ? ink : unit(.5 + cell * (r - Math.sqrt(dx * dx + dy * dy))));
  });
}

function crosshatch(image, { spacing, thickness }, scale = 1) {
  const size = Math.max(2, spacing * scale);
  const line = (position, weight) => {
    const dist = Math.abs(position - Math.round(position / size) * size);
    return unit(.5 + thickness * scale / 2 - dist) * unit(weight);
  };
  each(image, (d, i, x, y) => {
    const ink = 1 - tone(d, i) / 255;
    const hatch = Math.max(line((x + y) * Math.SQRT1_2, 4 * ink), line((x - y) * Math.SQRT1_2, 4 * ink - 1),
      line(x, 4 * ink - 2), line(y, 4 * ink - 3));
    print(d, i, mix(hatch, 1, unit(5 * ink - 4)));
  });
}

function stipple(image, { spacing, density }, scale = 1) {
  const size = Math.max(2, spacing * scale);
  each(image, (d, i, x, y) => {
    const ink = unit((1 - tone(d, i) / 255) * density / 100);
    if (!ink || ink === 1) return print(d, i, ink);
    const u = (x + .5) / size, v = (y + .5) / size;
    const cx = Math.round(u), cy = Math.round(v);
    let nearest = Infinity;
    // Sample dots across cell boundaries to keep their edges round.
    for (let ty = cy - 1; ty <= cy; ty++) for (let tx = cx - 1; tx <= cx; tx++) {
      const dx = u - tx - .25 - noise(tx, ty) / 2;
      const dy = v - ty - .25 - noise(tx, ty, 751) / 2;
      nearest = Math.min(nearest, dx * dx + dy * dy);
    }
    const dot = unit(.5 + size * (Math.sqrt(ink / Math.PI) - Math.sqrt(nearest)));
    print(d, i, mix(dot, 1, ink ** 3));
  });
}

function woodcut(image, { spacing, waviness }, scale = 1) {
  const size = Math.max(2, spacing * scale);
  each(image, (d, i, x, y) => {
    const v = y / size + waviness / 100 * (Math.sin(x / (size * 3)) + .3 * Math.sin((x + y) / size));
    const ink = 1 - tone(d, i) / 255;
    print(d, i, ink === 1 || ink === 0 ? ink : unit(.5 + size * (ink / 2 - Math.abs(v - Math.round(v)))));
  });
}

function grain(image, { amount, size }, scale = 1) {
  const cell = pixels(size, scale);
  each(image, (d, i, x, y) => {
    const tx = Math.floor(x / cell), ty = Math.floor(y / cell), mid = tone(d, i) / 255;
    const strength = (noise(tx, ty) + noise(tx, ty, 761) - 1) * amount * (.2 + 3.2 * mid * (1 - mid));
    for (let c = 0; c < 3; c++) d[i + c] += strength;
  });
}

function paper(image, { amount, size }, scale = 1) {
  const cell = Math.max(1, size * scale);
  const fiber = (x, y) => {
    const tx = Math.floor(x), ty = Math.floor(y);
    return mix(mix(noise(tx, ty), noise(tx + 1, ty), x - tx),
      mix(noise(tx, ty + 1), noise(tx + 1, ty + 1), x - tx), y - ty) - .5;
  };
  each(image, (d, i, x, y) => {
    const shade = amount * (fiber(x / cell, y / cell) + .8 * fiber(x / (cell * 3), y / cell * 2) + .5 * (noise(x, y) - .5));
    for (let c = 0; c < 3; c++) d[i + c] += shade;
  });
}

function weave(image, { amount, size }, scale = 1) {
  const cell = Math.max(2, size * scale), thread = Math.PI * 2 / cell;
  each(image, (d, i, x, y) => {
    const warp = (Math.floor(x / cell) + Math.floor(y / cell)) % 2;
    const u = Math.cos(x * thread), v = Math.cos(y * thread);
    const shade = -amount * (warp ? u + .4 * v : v + .4 * u) / 2;
    for (let c = 0; c < 3; c++) d[i + c] += shade;
  });
}

function scanlines(image, { spacing, amount }, scale = 1) {
  const interval = Math.max(2, spacing * scale);
  each(image, (d, i, x, y) => {
    const dim = 1 - amount / 100 * unit((y % interval) + 1 - interval / 2);
    for (let c = 0; c < 3; c++) d[i + c] *= dim;
  });
}

const slider = (name, label, min, max, value, unit = '') => ({ name, label, min, max, value, unit });
const radius = (max, value) => slider('radius', 'Radius', 1, max, value, 'px');
const amount = (value, max = 100) => slider('amount', 'Strength', 0, max, value, '%');
const size = (min, max, value) => slider('size', 'Size', min, max, value, 'px');
const spacing = (value, min = 3) => slider('spacing', 'Spacing', min, 48, value, 'px');
const thickness = () => slider('thickness', 'Line width', 1, 5, 1, 'px');
const effect = group => (id, label, path, description, params, apply) =>
  ({ id, label, group, icon: 'fx-' + id, path, description, params, apply });
const art = effect('Artistic'), texture = effect('Texture'), retouch = effect('Retouch');

export const ART_EFFECTS = [
  art('oil-paint', 'Oil paint', 'M10 13 18 3Q21 2 21 5L13 16ZM10 13Q5 12 5 17L3 21Q13 22 13 16',
    'Blend nearby colors into broad brush strokes.',
    [radius(10, 4), slider('levels', 'Tonal bands', 4, 48, 16)],
    (image, { radius, levels }, scale = 1) => histogram(image, pixels(radius, scale), levels)),
  art('pencil-sketch', 'Pencil sketch', 'M4 17 17 4L20 7 7 20 3 21ZM14 7 17 10M10 20H20M12 17H17',
    'Draw graphite outlines and soft gray shading.',
    [radius(50, 5), slider('shading', 'Shading', 0, 100, 28, '%')], pencil),
  art('comic', 'Comic ink', 'M3 4H21V16H12L6 21V16H3ZM8 8H16M8 12H13',
    'Simplify colors and ink high contrast edges for a cartoon look.',
    [slider('levels', 'Color levels', 2, 12, 5), slider('sensitivity', 'Edge sensitivity', 0, 100, 64), thickness()], comic),
  art('halftone', 'Halftone', 'M8 3A5 5 0 1 0 8 13A5 5 0 1 0 8 3M18 5A3 3 0 1 0 18 11A3 3 0 1 0 18 5M8 15A3 3 0 1 0 8 21A3 3 0 1 0 8 15M18 17V19',
    'Print light and dark tones as a rotated grid of dots.',
    [spacing(8), slider('angle', 'Angle', 0, 90, 30, '°')], halftone),
  art('crosshatch', 'Crosshatch', 'M3 10 10 3M4 17 17 4M10 20 20 10M4 7 17 20M10 4 20 14M3 14 9 20',
    'Build shadows from intersecting pen strokes.', [spacing(6), thickness()], crosshatch),
  art('stained-glass', 'Stained glass', 'M3 3H21V21H3ZM3 9 10 12 15 3M10 12 7 21M10 12 18 16 21 11M18 16 17 21',
    'Break the image into irregular mosaic tiles with dark seams.',
    [size(5, 128, 24), slider('seam', 'Seam width', 0, 6, 2, 'px')], glass),
  art('rgb-split', 'RGB split', 'M9 5A7 7 0 1 0 9 19A7 7 0 1 0 9 5M15 5A7 7 0 1 0 15 19A7 7 0 1 0 15 5',
    'Offset red and blue channels to create chromatic aberration.',
    [slider('offset', 'Offset', -80, 80, 5, 'px'), { name: 'vertical', label: 'Vertical', type: 'check', value: false }], split),

  texture('film-grain', 'Film grain', 'M3 4H21V20H3ZM7 4V20M17 4V20M3 9H7M3 15H7M17 9H21M17 15H21M10 9H11M13 14H14M11 16H12M14 11H15',
    'Add monochrome noise strongest in the midtones.', [amount(30), size(1, 16, 1)], grain),
  texture('paper', 'Paper fibers', 'M5 3H15L20 8V21H5ZM15 3V8H20M8 11 13 10M10 15 17 13M8 18 14 17',
    'Add fine flecks and streaks like handmade paper.', [amount(35), size(2, 32, 5)], paper),
  texture('canvas-weave', 'Canvas weave', 'M3 7H11M15 7H21M3 12H6M10 12H16M20 12H21M3 17H11M15 17H21M7 3V9M7 15V21M13 3V5M13 8V15M13 19V21M18 3V9M18 15V21',
    'Shade the surface like interlaced fabric threads.', [amount(32), size(2, 32, 4)], weave),
  texture('scanlines', 'Scanlines', 'M3 5H21V18H3ZM3 9H21M3 13H21M8 21H16',
    'Darken horizontal bands for a retro CRT display.', [spacing(4, 2), amount(32)], scanlines),
  texture('woodcut', 'Woodcut', 'M3 6Q7 2 12 6T21 6M3 12Q7 8 12 12T21 12M3 18Q7 14 12 18T21 18',
    'Carve wavy engraved lines into the highlights.', [spacing(7), slider('waviness', 'Waviness', 0, 100, 38, '%')], woodcut),
  texture('stipple', 'Stipple', 'M4 5H5M10 8H11M16 4H17M19 11H20M4 14H5M7 19H8M12 13H13M15 17H16M20 20H21',
    'Build tones from scattered ink dots.', [spacing(5), slider('density', 'Density', 25, 200, 100, '%')], stipple),

  retouch('median', 'Median', 'M3 17H7V9H11V4H15V13H20V17M3 11H21M3 20H21',
    'Replace outliers with the middle tone of neighboring pixels.', [radius(6, 2)],
    (image, { radius }, scale = 1) => histogram(image, pixels(radius, scale), 256)),
  retouch('dust-scratches', 'Dust and scratches', 'M4 8H6M9 4V6M15 3 6 19M14 15H22M18 11V19M3 13H4',
    'Remove isolated specks while keeping subtle texture.',
    [radius(6, 2), slider('threshold', 'Threshold', 1, 255, 36)],
    (image, { radius, threshold }, scale = 1) => histogram(image, pixels(radius, scale), 256, threshold)),
  retouch('denoise', 'Denoise', 'M3 6H4M7 4H8M12 7H13M17 4H18M20 8H21M4 11 12 15 20 11M5 19H19',
    'Smooth color noise while protecting edges with a bilateral filter.',
    [radius(4, 2), slider('tolerance', 'Color tolerance', 1, 100, 20)], denoise),
  retouch('clarity', 'Clarity', 'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3M12 3V21M6 12H9M15 12H19M17 10V14',
    'Adjust local contrast in the midtones.',
    [radius(100, 16), slider('amount', 'Strength', -100, 200, 48, '%')], clarity),
  retouch('high-pass', 'High pass', 'M3 13H8L11 4 14 20 17 11H21M3 5H6M18 19H21',
    'Isolate fine detail and edges on middle gray.', [radius(80, 4), amount(100, 300)], highPass),
  retouch('bloom', 'Bloom', 'M12 3V6M12 18V21M3 12H6M18 12H21M5 5 7 7M17 17 19 19M5 19 7 17M17 7 19 5M12 8A4 4 0 1 0 12 16A4 4 0 1 0 12 8',
    'Spread a luminous glow from bright highlights.',
    [radius(100, 12), amount(95, 250), slider('threshold', 'Threshold', 0, 254, 160)], bloom),
  retouch('soft-focus', 'Soft focus', 'M3 9V4H8M16 4H21V9M3 15V20H8M16 20H21V15M12 7A5 5 0 1 0 12 17A5 5 0 1 0 12 7',
    'Diffuse fine detail and gently lighten midtones.', [radius(80, 8), amount(42)], softFocus),
];
