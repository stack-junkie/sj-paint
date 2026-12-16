// Spatial effects read from the original pixels, including when the target is a selection.
const tau = Math.PI * 2;
const radians = degrees => degrees * Math.PI / 180;
const wrap = (x, n) => x < 0 ? (x % n + n) % n : x % n;
const clamp = (x, max) => Math.max(0, Math.min(x, max));
const range = (name, label, min, max, value, unit = '') => ({ name, label, min, max, value, unit });
const choice = (name, label, options) => ({ name, label, options, value: options[0][0] });
const center = () => [range('cx', 'Center X', 0, 100, 50, '%'), range('cy', 'Center Y', 0, 100, 50, '%')];
const axis = () => choice('axis', 'Direction', [['x', 'Horizontal'], ['y', 'Vertical']]);
const rotation = (value = 0) => range('angle', 'Angle', -180, 180, value, '°');
const boundary = () => choice('edge', 'Outside edges', [['clear', 'Transparent'], ['extend', 'Extend'], ['wrap', 'Wrap']]);

// Accumulate bilinear samples in premultiplied space. Blur passes include
// the original pixel plus one or two transformed copies.
function remap({ data, width, height }, project, edge = 'extend', samples = 1, source = new Uint8ClampedArray(data)) {
  const wrapX = edge === 'wrap' || edge === 'wrap-x', wrapY = edge === 'wrap';
  let red, green, blue, alpha;
  function sample(x, y) {
    let weight = 1;
    if (edge === 'clear') {
      if (x <= -1 || x >= width || y <= -1 || y >= height) return;
      weight = Math.min(1, x + 1, width - x) * Math.min(1, y + 1, height - y);
    }
    x = wrapX ? wrap(x, width) : clamp(x, width - 1);
    y = wrapY ? wrap(y, height) : clamp(y, height - 1);
    const left = Math.floor(x), top = Math.floor(y), u = x - left, v = y - top;
    const right = left + 1 < width ? left + 1 : wrapX ? 0 : left;
    const bottom = top + 1 < height ? top + 1 : wrapY ? 0 : top;
    const a = (top * width + left) * 4, b = (top * width + right) * 4;
    const c = (bottom * width + left) * 4, d = (bottom * width + right) * 4;
    const wa = source[a + 3] * (1 - u) * (1 - v) * weight, wb = source[b + 3] * u * (1 - v) * weight;
    const wc = source[c + 3] * (1 - u) * v * weight, wd = source[d + 3] * u * v * weight;
    alpha += wa + wb + wc + wd;
    red += source[a] * wa + source[b] * wb + source[c] * wc + source[d] * wd;
    green += source[a + 1] * wa + source[b + 1] * wb + source[c + 1] * wc + source[d + 1] * wd;
    blue += source[a + 2] * wa + source[b + 2] * wb + source[c + 2] * wc + source[d + 2] * wd;
  }
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (samples === 1) red = green = blue = alpha = 0;
      else {
        alpha = source[i + 3];
        red = source[i] * alpha;
        green = source[i + 1] * alpha;
        blue = source[i + 2] * alpha;
      }
      project(x, y, sample);
      data[i + 3] = alpha / samples;
      const factor = data[i + 3] ? 1 / alpha : 0;
      data[i] = red * factor;
      data[i + 1] = green * factor;
      data[i + 2] = blue * factor;
    }
  }
}

function around(image, { cx, cy }, project, edge, samples, source) {
  const ox = (image.width - 1) * cx / 100, oy = (image.height - 1) * cy / 100;
  remap(image, (x, y, sample) => project(x - ox, y - oy, ox, oy, sample), edge, samples, source);
}

const distort = [
  {
    id: 'twirl', label: 'Twirl', path: 'M21 11a9 9 0 1 1-9-9c9 0 10 14 1 14-6 0-6-9 0-8 3 .5 3 5 0 4',
    description: 'Twist the picture around a point, fading to the original at the radius.',
    params: [range('angle', 'Twist', -720, 720, 120, '°'), range('radius', 'Radius', 5, 150, 50, '%'), ...center()],
    apply(image, p) {
      if (!p.angle) return;
      const radius = Math.min(image.width, image.height) * p.radius / 100;
      around(image, p, (x, y, ox, oy, sample) => {
        const t = Math.max(0, 1 - Math.sqrt(x * x + y * y) / radius);
        const a = -radians(p.angle) * t * t, c = Math.cos(a), s = Math.sin(a);
        sample(ox + x * c - y * s, oy + x * s + y * c);
      });
    },
  },
  {
    id: 'pinch', label: 'Pinch and bulge', path: 'M3 3Q12 11 21 3M3 21Q12 13 21 21M3 3Q11 12 3 21M21 3Q13 12 21 21M9 12h6m-3-3v6',
    description: 'Pull pixels inward or use a negative amount to swell the center.',
    params: [range('amount', 'Pinch', -100, 100, 50, '%'), range('radius', 'Radius', 5, 150, 50, '%'), ...center()],
    apply(image, p) {
      if (!p.amount) return;
      const radius = Math.min(image.width, image.height) * p.radius / 100;
      around(image, p, (x, y, ox, oy, sample) => {
        const t = Math.max(0, 1 - Math.sqrt(x * x + y * y) / radius);
        const k = 1 / (1 - .9 * p.amount / 100 * t * t);
        sample(ox + k * x, oy + k * y);
      });
    },
  },
  {
    id: 'wave', label: 'Wave', path: 'M3 6q4-5 9 0t9 0M3 12q4-5 9 0t9 0M3 18q4-5 9 0t9 0',
    description: 'Bend rows or columns into a repeating sine wave.',
    params: [axis(), range('amount', 'Amplitude', 0, 160, 14, 'px'), range('wavelength', 'Wavelength', 4, 600, 100, 'px'), range('phase', 'Phase', 0, 360, 0, '°'), boundary()],
    apply(image, { axis, amount, wavelength, phase, edge }, scale = 1) {
      if (!amount) return;
      const shifts = Float64Array.from({ length: axis === 'x' ? image.height : image.width },
        (_, i) => amount * scale * Math.sin(i * tau / (wavelength * scale) + radians(phase)));
      remap(image, axis === 'x' ? (x, y, sample) => sample(x - shifts[y], y) : (x, y, sample) => sample(x, y - shifts[x]), edge);
    },
  },
  {
    id: 'ripple', label: 'Ripple', path: 'M3 12a9 6 0 1 0 18 0 9 6 0 1 0-18 0M7 12a5 3 0 1 0 10 0 5 3 0 1 0-10 0M11 12h2',
    description: 'Send circular water ripples outward from a chosen point.',
    params: [range('amount', 'Amplitude', 0, 60, 6, 'px'), range('wavelength', 'Wavelength', 4, 400, 48, 'px'), ...center()],
    apply(image, p, scale = 1) {
      if (!p.amount) return;
      const frequency = tau / (p.wavelength * scale);
      around(image, p, (x, y, ox, oy, sample) => {
        const r = Math.sqrt(x * x + y * y);
        const k = r ? 1 + p.amount * scale * Math.sin(r * frequency) / r : 1;
        sample(ox + x * k, oy + y * k);
      });
    },
  },
  {
    id: 'lens', label: 'Lens distortion', path: 'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M8 3Q3 12 8 21M16 3q5 9 0 18M2 12h20',
    description: 'Adjust barrel or pincushion distortion and zoom to crop the borders.',
    params: [range('amount', 'Distortion', -100, 100, 30, '%'), range('zoom', 'Zoom', 50, 200, 100, '%'), boundary()],
    apply(image, { amount, zoom, edge }) {
      if (!amount && zoom === 100) return;
      const r2 = (image.width ** 2 + image.height ** 2) / 4;
      around(image, { cx: 50, cy: 50 }, (x, y, ox, oy, sample) => {
        const k = 100 / zoom / (1 + .85 * amount / 100 * (x * x + y * y) / r2);
        sample(ox + x * k, oy + y * k);
      }, edge);
    },
  },
  {
    id: 'glass', label: 'Reeded glass', path: 'M4 3h16v18H4zM8 3q-3 9 0 18M12 3q-3 9 0 18M16 3q-3 9 0 18',
    description: 'Refract the image through repeating glass ridges.',
    params: [axis(), range('size', 'Ridge width', 2, 160, 24, 'px'), range('amount', 'Refraction', -100, 100, 75, '%')],
    apply(image, { axis, size, amount }, scale = 1) {
      if (!amount) return;
      const period = size * scale;
      const lookup = Float64Array.from({ length: axis === 'x' ? image.width : image.height }, (_, i) => {
        const t = ((i + .5) % period) / period - .5;
        return i - t * period * amount / 100;
      });
      remap(image, axis === 'x' ? (x, y, sample) => sample(lookup[x], y) : (x, y, sample) => sample(x, lookup[y]));
    },
  },
  {
    id: 'polar', label: 'Polar coordinates', path: 'M12 2v20M2 12h20M12 3a9 9 0 1 1-9 9M12 7a5 5 0 1 1-5 5m5 0 7-7',
    description: 'Wrap a rectangle into a disc or unwrap a circular image into a strip.',
    params: [choice('direction', 'Mapping', [['disc', 'Rectangle to disc'], ['strip', 'Disc to rectangle']]), rotation()],
    apply(image, { direction, angle }) {
      const { width, height } = image, rx = width / 2, ry = height / 2, phase = radians(angle);
      if (direction === 'disc') {
        remap(image, (x, y, sample) => {
          const u = (x + .5) / rx - 1, v = (y + .5) / ry - 1, r = Math.sqrt(u * u + v * v);
          if (r <= 1) sample((Math.atan2(u, -v) - phase) * width / tau - .5, r * height - .5);
        }, 'wrap-x');
      } else {
        remap(image, (x, y, sample) => {
          const a = (x + .5) * tau / width + phase, r = (y + .5) / height;
          sample(rx * (1 + r * Math.sin(a)) - .5, ry * (1 - r * Math.cos(a)) - .5);
        });
      }
    },
  },
  {
    id: 'kaleidoscope', label: 'Kaleidoscope', path: 'M12 2l9 5v10l-9 5-9-5V7zM12 2v20M3 7l18 10M3 17l18-10M12 6l5 9H7z',
    description: 'Reflect a wedge into a symmetrical radial pattern.',
    params: [range('sectors', 'Repeats', 2, 24, 6), rotation(), ...center()],
    apply(image, p) {
      const sector = tau / p.sectors, angle = radians(p.angle);
      around(image, p, (x, y, ox, oy, sample) => {
        const a = angle + Math.abs(wrap(Math.atan2(y, x) - angle + sector / 2, sector) - sector / 2);
        const r = Math.sqrt(x * x + y * y);
        sample(ox + Math.cos(a) * r, oy + Math.sin(a) * r);
      }, 'wrap');
    },
  },
];

const transform = [
  {
    id: 'mirror', label: 'Mirror symmetry', path: 'M12 2v20M9 5 2 16l7 3zM15 5l7 11-7 3z',
    description: 'Copy one half of the picture onto the other as a reflection.',
    params: [choice('side', 'Keep', [['left', 'Left half'], ['right', 'Right half'], ['top', 'Top half'], ['bottom', 'Bottom half']])],
    apply({ data, width, height }, { side }) {
      const horizontal = side === 'left' || side === 'right';
      const forward = side === 'left' || side === 'top';
      const span = horizontal ? width : height, stride = horizontal ? 4 : width * 4;
      for (let y = 0; y < (horizontal ? height : 1); y++) {
        for (let i = 0; i < Math.floor(span / 2); i++) {
          const a = y * width * 4 + i * stride, b = y * width * 4 + (span - 1 - i) * stride;
          if (forward) data.copyWithin(b, a, a + stride);
          else data.copyWithin(a, b, b + stride);
        }
      }
    },
  },
  {
    id: 'offset', label: 'Offset and wrap', path: 'M5 9V4h14v5M5 15v5h14v-5M2 12h8m-3-3 3 3-3 3m7-3h8m-3-3 3 3-3 3',
    description: 'Shift pixels across the opposite edge to inspect and repair texture seams.',
    params: [range('dx', 'Horizontal', -100, 100, 50, '%'), range('dy', 'Vertical', -100, 100, 50, '%')],
    apply(image, { dx, dy }) {
      const { data, width, height } = image;
      const sx = Math.round(width * Math.abs(dx) / 100) * Math.sign(dx);
      const sy = Math.round(height * Math.abs(dy) / 100) * Math.sign(dy);
      const split = wrap(-sx, width) * 4, stride = width * 4;
      const source = new Uint8ClampedArray(data);
      for (let y = 0; y < height; y++) {
        const row = wrap(y - sy, height) * stride;
        data.set(source.subarray(row + split, row + stride), y * stride);
        data.set(source.subarray(row, row + split), (y + 1) * stride - split);
      }
    },
  },
  {
    id: 'tiles', label: 'Repeat tiles', path: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8zM5 9l4-4m6 4 4-4M5 19l4-4m6 4 4-4',
    description: 'Fill the target with a tiled pattern. Mirror alternating tiles for continuous edges.',
    params: [range('columns', 'Columns', 1, 24, 3), range('rows', 'Rows', 1, 24, 3),
      { name: 'reflect', label: 'Mirror alternate tiles', type: 'check', value: false }],
    apply(image, { columns, rows, reflect }) {
      if (columns === 1 && rows === 1) return;
      const tile = (count, size) => Float64Array.from({ length: size }, (_, i) => {
        const pos = (i + .5) * count, odd = Math.floor(pos / size) % 2;
        return (reflect && odd ? size - pos % size : pos % size) - .5;
      });
      const xs = tile(columns, image.width), ys = tile(rows, image.height);
      remap(image, (x, y, sample) => sample(xs[x], ys[y]), reflect ? 'extend' : 'wrap');
    },
  },
  {
    id: 'perspective', label: 'Perspective', path: 'M3 20 8 4h8l5 16zM12 4v16M7 8h10M5 14h14',
    description: 'Taper one edge to make a flat image recede into the distance.',
    params: [choice('side', 'Far edge', [['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']]),
      range('amount', 'Taper', 0, 95, 40, '%')],
    apply(image, { side, amount }) {
      if (!amount) return;
      const horizontal = side === 'left' || side === 'right', reverse = side === 'right' || side === 'bottom';
      const span = horizontal ? image.height : image.width, depth = horizontal ? image.width : image.height;
      const taper = amount / 100;
      remap(image, (x, y, sample) => {
        const t = ((horizontal ? x : y) + .5) / depth;
        const d = reverse ? 1 - t : t;
        const width = 1 - taper * (1 - d);
        const u = ((horizontal ? y : x) - (span - 1) / 2) / width + (span - 1) / 2;
        const v = clamp((reverse ? 1 - d / width : d / width) * depth - .5, depth - 1);
        if (horizontal) sample(v, u);
        else sample(u, v);
      }, 'clear');
    },
  },
  {
    id: 'shear', label: 'Shear', path: 'M3 19 9 5h12l-6 14zM4 3h5m-2-2 2 2-2 2M20 21h-5m2-2-2 2 2 2',
    description: 'Slant the picture around its center without resizing the canvas.',
    params: [axis(), range('angle', 'Slant', -75, 75, 15, '°'), boundary()],
    apply(image, { axis, angle, edge }) {
      if (!angle) return;
      const slope = Math.tan(radians(angle));
      remap(image, axis === 'x' ? (x, y, sample) => sample(x - (y - (image.height - 1) / 2) * slope, y)
        : (x, y, sample) => sample(x, y - (x - (image.width - 1) / 2) * slope), edge);
    },
  },
  {
    id: 'rotate-free', label: 'Rotate by angle', path: 'M4 9l10-4 5 11-10 4zM3 6a10 10 0 0 1 18 4m-4-2 4 2 1-5',
    description: 'Rotate clockwise in the current bounds. Use a negative angle for counterclockwise.',
    params: [rotation(15), ...center(), boundary()],
    apply(image, p) {
      if (!p.angle) return;
      const angle = -radians(p.angle), c = Math.cos(angle), s = Math.sin(angle);
      around(image, p, (x, y, ox, oy, sample) => sample(ox + x * c - y * s, oy + x * s + y * c), p.edge);
    },
  },
];

// Keep a sliding sum of premultiplied rows, then slide across each row.
// This costs one image copy and two small accumulators regardless of radius.
function focusBlur({ data, width, height }, radius, mix) {
  if (!radius) return;
  const source = new Uint8ClampedArray(data);
  const columns = new Float64Array(width * 4), total = new Float64Array(4);
  const area = (radius * 2 + 1) ** 2;
  const row = (y, sign) => {
    const start = clamp(y, height - 1) * width * 4;
    for (let x = 0; x < columns.length; x += 4) {
      const i = start + x, a = sign * source[i + 3];
      columns[x] += source[i] * a;
      columns[x + 1] += source[i + 1] * a;
      columns[x + 2] += source[i + 2] * a;
      columns[x + 3] += a;
    }
  };
  for (let y = -radius; y <= radius; y++) row(y, 1);
  for (let y = 0; y < height; y++) {
    total.fill(0);
    for (let x = -radius; x <= radius; x++) {
      const col = clamp(x, width - 1) * 4;
      for (let k = 0; k < 4; k++) total[k] += columns[col + k];
    }
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, t = mix(x, y);
      if (t > 0) {
        const a = source[i + 3] * (1 - t), b = t / area, alpha = a + total[3] * b;
        data[i + 3] = alpha;
        for (let k = 0; k < 3; k++) data[i + k] = data[i + 3] ? (source[i + k] * a + total[k] * b) / alpha : 0;
      }
      const left = Math.max(0, x - radius) * 4, right = Math.min(width - 1, x + radius + 1) * 4;
      for (let k = 0; k < 4; k++) total[k] += columns[right + k] - columns[left + k];
    }
    row(y - radius, -1);
    row(y + radius + 1, 1);
  }
}

const focus = () => [range('radius', 'Blur radius', 0, 80, 12, 'px'),
  range('sharp', 'In focus', 0, 100, 30, '%'), range('feather', 'Transition', 1, 100, 40, '%')];
function falloff(distance, p) {
  const t = clamp((distance * 100 - p.sharp) / p.feather, 1);
  return t * t * (3 - 2 * t);
}

// Each pass extends the existing streak by blending adjacent copies of it.
// Three spin passes, for example, cover 27 angles with six interpolations.
function radialBlur(image, p, copies, distance, transform) {
  const source = new Uint8ClampedArray(image.data.length);
  const span = Math.max(image.width, image.height) * distance;
  let count = copies;
  while (count < span && count < 512) count *= copies;
  for (let step = 1; step < count; step *= copies) {
    source.set(image.data);
    around(image, p, transform(step / (count - 1)), 'extend', copies, source);
  }
}

const blur = [
  {
    id: 'zoom-blur', label: 'Zoom blur', path: 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M3 3l5 5m8 8 5 5M3 21l5-5m8-8 5-5M12 2v4m0 12v4M2 12h4m12 0h4',
    description: 'Draw radial streaks outward from the focus point.',
    params: [range('amount', 'Strength', 0, 75, 12, '%'), ...center()],
    apply(image, p) {
      if (!p.amount) return;
      radialBlur(image, p, 2, p.amount / 100, step => {
        const factor = (1 - p.amount / 100) ** step;
        return (x, y, ox, oy, sample) => sample(ox + factor * x, oy + factor * y);
      });
    },
  },
  {
    id: 'spin-blur', label: 'Spin blur', path: 'M3 12a9 9 0 0 1 12-8M21 12a9 9 0 0 1-12 8M7 13a5 5 0 0 1 7-6m3 4a5 5 0 0 1-7 6M12 12h.1',
    description: 'Blur along circular arcs like a spinning wheel.',
    params: [range('angle', 'Sweep', 0, 45, 8, '°'), ...center()],
    apply(image, p) {
      if (!p.angle) return;
      const angle = radians(p.angle);
      radialBlur(image, p, 3, angle, step => {
        const c = Math.cos(angle * step), s = Math.sin(angle * step);
        return (x, y, ox, oy, sample) => {
          sample(ox + x * c - y * s, oy + x * s + y * c);
          sample(ox + x * c + y * s, oy - x * s + y * c);
        };
      });
    },
  },
  {
    id: 'tilt-shift', label: 'Tilt shift', path: 'M3 5h5m3 0h3m3 0h4M3 9h18M3 15h18M3 19h3m3 0h3m3 0h5M9 12h6',
    description: 'Keep a strip sharp and soften both sides for a miniature scene.',
    params: [...focus(), range('position', 'Position', 0, 100, 50, '%'), rotation()],
    apply(image, p, scale = 1) {
      const s = Math.sin(radians(p.angle)), c = Math.cos(radians(p.angle));
      const extent = Math.max(1, Math.abs(s) * (image.width - 1) + Math.abs(c) * (image.height - 1));
      const offset = (p.position / 100 - .5) * extent;
      const ox = (image.width - 1) / 2, oy = (image.height - 1) / 2;
      focusBlur(image, Math.round(p.radius * scale), (x, y) =>
        falloff(Math.abs((y - oy) * c - (x - ox) * s - offset) * 2 / extent, p));
    },
  },
  {
    id: 'iris-blur', label: 'Iris blur', path: 'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M12 7l4 2v6l-4 2-4-2V9zM12 7V2M16 9l5-1M16 15l3 4M8 15l-3 4M8 9 3 8',
    description: 'Keep an elliptical subject sharp and soften the surrounding background.',
    params: [...focus(), ...center()],
    apply(image, p, scale = 1) {
      const ox = (image.width - 1) * p.cx / 100, oy = (image.height - 1) * p.cy / 100;
      const rx = Math.max(1, (image.width - 1) / 2), ry = Math.max(1, (image.height - 1) / 2);
      focusBlur(image, Math.round(p.radius * scale), (x, y) => {
        const dx = (x - ox) / rx, dy = (y - oy) / ry;
        return falloff(Math.sqrt(dx * dx + dy * dy), p);
      });
    },
  },
];

export const SPATIAL_EFFECTS = Object.entries({ Distort: distort, Transform: transform, Blur: blur })
  .flatMap(([group, effects]) => effects.map(effect => ({ ...effect, group, icon: 'fx-' + effect.id })));
