// These point adjustments use straight RGBA. Only Color to alpha changes coverage.
const slider = (name, label, min, max, value) => ({ name, label, min, max, value });
const color = (name, label, value) => ({ name, label, type: 'color', value });
const choice = (name, label, options) => ({ name, label, options, value: options[0][0] });
const amount = (value = 100) => slider('amount', 'Strength (%)', 0, 100, value);
const balance = (name, label) => slider(name, label, -100, 100, 0);
const rgb = [['red', 'Red'], ['green', 'Green'], ['blue', 'Blue']];
const channel = () => choice('channel', 'Channel', [['rgb', 'RGB'], ...rgb]);
const channelIndex = name => rgb.findIndex(([id]) => id === name);
const swatch = hex => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));
const mix = (a, b, t) => a + (b - a) * t;
const unit = t => Math.max(0, Math.min(1, t));
const byte = t => Math.round(Math.max(0, Math.min(255, t)));
const luma = (r, g, b) => .299 * r + .587 * g + .114 * b;
const table = fn => Uint8ClampedArray.from({ length: 256 }, (_, n) => byte(fn(n)));

function pixels({ data }, edit) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) edit(data, i, data[i], data[i + 1], data[i + 2]);
  }
}

function transfer(image, channel, fn) {
  const values = table(fn), c = channelIndex(channel);
  if (c < 0) {
    pixels(image, (d, i, r, g, b) => {
      d[i] = values[r];
      d[i + 1] = values[g];
      d[i + 2] = values[b];
    });
  } else {
    pixels(image, (d, i) => { d[i + c] = values[d[i + c]]; });
  }
}

// Reduce chroma only as far as needed to fit the requested brightness in RGB.
function setLuma(d, i, r, g, b, target) {
  const y = luma(r, g, b), low = Math.min(r, g, b), high = Math.max(r, g, b);
  const k = high === low ? 0 : Math.min(1, target / (y - low), (255 - target) / (high - y));
  d[i] = byte(target + (r - y) * k);
  d[i + 1] = byte(target + (g - y) * k);
  d[i + 2] = byte(target + (b - y) * k);
}

function exposure(image, { ev }) {
  const gain = 2 ** (ev / 10);
  transfer(image, 'rgb', n => {
    const s = n / 255;
    const linear = gain * (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
    return 255 * (linear <= .0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - .055);
  });
}

function levels(image, { channel, black, white, gamma }) {
  transfer(image, channel, n => 255 * unit((n - black) / (white - black)) ** (100 / gamma));
}

function curves(image, { channel, shadows, midtones, highlights }) {
  const x = [0, 64, 128, 192, 255], y = [0, shadows, midtones, highlights, 255];
  // Cubic Hermite interpolation. Flatten the tangent at a local extremum to avoid overshoot.
  const slope = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i]));
  const tangent = (a, b) => a * b <= 0 ? 0 : 2 * a * b / (a + b);
  const m = [slope[0], ...slope.slice(1).map((s, i) => tangent(slope[i], s)), slope[3]];
  transfer(image, channel, n => {
    const i = n >> 6, span = x[i + 1] - x[i], t = (n - x[i]) / span, u = 1 - t;
    return mix(y[i], y[i + 1], t * t * (3 - 2 * t)) + span * t * u * (m[i] * u - m[i + 1] * t);
  });
}

// Weight translucent edges by coverage so a faint fringe cannot dominate a histogram.
function histogram(image, channel) {
  const bins = new Float64Array(256);
  pixels(image, (d, i, r, g, b) => {
    const n = channel < 0 ? byte(luma(r, g, b)) : d[i + channel];
    bins[n] += d[i + 3];
  });
  for (let i = 1; i < bins.length; i++) bins[i] += bins[i - 1];
  return bins;
}

function autoLevels(image, { clip, mode, amount }) {
  function stretch(c) {
    const bins = histogram(image, c), tail = bins[255] * clip / 1000;
    const low = bins.findIndex(n => n > tail), high = bins.findIndex(n => n >= bins[255] - tail);
    if (low < 0 || high <= low) return n => n;
    return n => mix(n, 255 * unit((n - low) / (high - low)), amount / 100);
  }
  if (mode === 'channels') {
    rgb.forEach(([id], c) => transfer(image, id, stretch(c)));
  } else {
    const adjust = stretch(-1);
    pixels(image, (d, i, r, g, b) => setLuma(d, i, r, g, b, adjust(luma(r, g, b))));
  }
}

function equalize(image, { amount }) {
  const bins = histogram(image, -1), first = bins.find(count => count > 0);
  if (!first || first === bins[255]) return;
  const values = table(n => 255 * (bins[n] - first) / (bins[255] - first));
  pixels(image, (d, i, r, g, b) => {
    const y = luma(r, g, b);
    setLuma(d, i, r, g, b, mix(y, values[byte(y)], amount / 100));
  });
}

function shadowsHighlights(image, { shadows, highlights }) {
  // A quarter of the range is the largest endpoint shift that keeps these
  // fourth-degree curves monotone even at full strength.
  const dark = shadows / 100, light = highlights / 100;
  pixels(image, (d, i, r, g, b) => {
    const y = luma(r, g, b), t = y / 255, u = 1 - t;
    const low = dark * u ** 3 * (dark > 0 ? u / 4 : t);
    const high = light * t ** 3 * (light < 0 ? t / 4 : u);
    setLuma(d, i, r, g, b, y + 255 * (low + high));
  });
}

function vibrance(image, { strength }) {
  pixels(image, (d, i, r, g, b) => {
    const y = luma(r, g, b), chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const k = 1 + strength / 100 * (1 - chroma / 255);
    setLuma(d, i, mix(y, r, k), mix(y, g, k), mix(y, b, k), y);
  });
}

function colorBalance(image, { range, red, green, blue, preserve }) {
  pixels(image, (d, i, r, g, b) => {
    const y = luma(r, g, b), t = y / 255;
    const weight = range === 'shadows' ? (1 - t) ** 2 : range === 'highlights' ? t * t :
      range === 'midtones' ? 4 * t * (1 - t) : 1;
    r += red * weight; g += green * weight; b += blue * weight;
    if (preserve) setLuma(d, i, r, g, b, y);
    else { d[i] = r; d[i + 1] = g; d[i + 2] = b; }
  });
}

function channelMixer(image, { output, red, green, blue, offset }) {
  const c = channelIndex(output);
  pixels(image, (d, i, r, g, b) => {
    d[i + c] = byte(d[i + c] + (r * red + g * green + b * blue) / 100 + offset);
  });
}

function monochromeMixer(image, { red, green, blue }) {
  pixels(image, (d, i, r, g, b) => {
    d[i] = d[i + 1] = d[i + 2] = byte((r * red + g * green + b * blue) / 100);
  });
}

function mapTones(image, amount, tint) {
  const colors = rgb.map((_, c) => table(n => tint(n / 255, c)));
  pixels(image, (d, i, r, g, b) => {
    const n = byte(luma(r, g, b));
    for (let c = 0; c < 3; c++) d[i + c] = byte(mix(d[i + c], colors[c][n], amount / 100));
  });
}

function duotone(image, { dark, light, amount }) {
  const ink = swatch(dark), wash = swatch(light);
  // Two overprinted inks on white paper. The dark ink falls off faster than the wash.
  mapTones(image, amount, (t, c) => mix(255, ink[c], (1 - t) ** 2) * mix(255, wash[c], 1 - t * t) / 255);
}

function gradientMap(image, { dark, middle, light, midpoint, amount }) {
  const a = swatch(dark), b = swatch(middle), c = swatch(light), mid = midpoint / 255;
  mapTones(image, amount, (t, i) => t <= mid ? mix(a[i], b[i], t / mid) : mix(b[i], c[i], (t - mid) / (1 - mid)));
}

function splitTone(image, { dark, light, pivot, amount }) {
  const low = swatch(dark), high = swatch(light), k = amount / 100;
  pixels(image, (d, i, r, g, b) => {
    const y = luma(r, g, b), t = unit((y - pivot + 64) / 128);
    setLuma(d, i, r + mix(low[0], high[0], t) * k, g + mix(low[1], high[1], t) * k,
      b + mix(low[2], high[2], t) * k, y);
  });
}

function colorize(image, { tint, amount }) {
  const ink = swatch(tint), y = luma(...ink);
  pixels(image, (d, i, r, g, b) => {
    const brightness = luma(r, g, b);
    const k = brightness < y ? brightness / y : y < 255 ? (255 - brightness) / (255 - y) : 0;
    for (let c = 0; c < 3; c++) d[i + c] = byte(mix(d[i + c], brightness + (ink[c] - y) * k, amount / 100));
  });
}

function photoFilter(image, { tint, amount, preserve }) {
  const [red, green, blue] = swatch(tint).map(n => mix(1, n / 255, amount / 100));
  pixels(image, (d, i, r, g, b) => {
    if (preserve) setLuma(d, i, r * red, g * green, b * blue, luma(r, g, b));
    else { d[i] = r * red; d[i + 1] = g * green; d[i + 2] = b * blue; }
  });
}

function selectiveColor(image, { range, red, green, blue }) {
  const weight = {
    red: (r, g, b) => r - Math.max(g, b), yellow: (r, g, b) => Math.min(r, g) - b,
    green: (r, g, b) => g - Math.max(r, b), cyan: (r, g, b) => Math.min(g, b) - r,
    blue: (r, g, b) => b - Math.max(r, g), magenta: (r, g, b) => Math.min(r, b) - g,
    neutral: (r, g, b) => 255 - Math.max(r, g, b) + Math.min(r, g, b),
  }[range];
  pixels(image, (d, i, r, g, b) => {
    const k = Math.max(0, weight(r, g, b)) / 100;
    d[i] = byte(r + red * k); d[i + 1] = byte(g + green * k); d[i + 2] = byte(b + blue * k);
  });
}

function replaceColor(image, { from, to, tolerance, feather }) {
  const [r0, g0, b0] = swatch(from), target = swatch(to);
  const reach = Math.sqrt(3) * 255 / 100;
  pixels(image, (d, i, r, g, b) => {
    const distance = Math.sqrt((r - r0) ** 2 + (g - g0) ** 2 + (b - b0) ** 2) / reach;
    const k = distance <= tolerance ? 1 : feather ? unit(1 - (distance - tolerance) / feather) : 0;
    if (k) for (let c = 0; c < 3; c++) d[i + c] = byte(mix(d[i + c], target[c], k));
  });
}

function colorToAlpha(image, { background, amount }) {
  const backdrop = swatch(background);
  pixels(image, (d, i) => {
    // Solve painted = foreground * alpha + backdrop * (1 - alpha) for the
    // smallest coverage that keeps all three foreground channels in gamut.
    let alpha = 0;
    for (let c = 0; c < 3; c++) {
      const v = d[i + c], bg = backdrop[c];
      if (v > bg) alpha = Math.max(alpha, (v - bg) / (255 - bg));
      if (v < bg) alpha = Math.max(alpha, (bg - v) / bg);
    }
    alpha = mix(1, alpha, amount / 100);
    d[i + 3] = byte(d[i + 3] * alpha);
    for (let c = 0; c < 3; c++) d[i + c] = d[i + 3] ? byte(backdrop[c] + (d[i + c] - backdrop[c]) / alpha) : 0;
  });
}

const adjustment = group => (id, label, path, description, params, apply) =>
  ({ id, label, group, icon: 'fx-' + id, path, description, params, apply });
const tone = adjustment('Tone'), colorTool = adjustment('Color');
const axes = () => [balance('red', 'Cyan to red'), balance('green', 'Magenta to green'), balance('blue', 'Yellow to blue')];
const preserve = () => ({ type: 'check', name: 'preserve', label: 'Preserve brightness', value: true });

export const COLOR_EFFECTS = [
  tone('exposure', 'Exposure', 'M3 3h18v18H3zM3 21 21 3M6 8h5M8.5 5.5v5M14 16h4',
    'Adjust light in tenths of a stop. Add 10 to double it.',
    [slider('ev', 'Exposure (0.1 EV)', -50, 50, 0)], exposure),
  tone('levels', 'Levels', 'M3 18h18M5 15v-5M9 15V4M13 15V7M17 15v-3M3 21l2-3 2 3M17 21l2-3 2 3',
    'Set black and white points and adjust midtone gamma for RGB or one channel.',
    [channel(), slider('black', 'Black point', 0, 127, 0), slider('white', 'White point', 128, 255, 255),
      slider('gamma', 'Gamma (%)', 10, 400, 100)], levels),
  tone('curves', 'Curves', 'M3 3v18h18M3 18q8 0 9-6t9-9M10 10h4v4h-4z',
    'Bend the tonal curve by setting the output at three input levels.',
    [channel(), slider('shadows', 'Shadows (64)', 0, 255, 64), slider('midtones', 'Midtones (128)', 0, 255, 128),
      slider('highlights', 'Highlights (192)', 0, 255, 192)], curves),
  tone('auto-levels', 'Auto levels', 'M3 19h18M5 16v-5M9 16V5M13 16v-3M18 2l1 4 3 1-3 1-1 4-1-4-3-1 3-1z',
    'Stretch contrast automatically. Separate RGB channels can also correct a color cast.',
    [choice('mode', 'Adjust', [['brightness', 'Brightness'], ['channels', 'Separate RGB channels']]),
      slider('clip', 'Clip each end (per 1,000)', 0, 100, 5), amount()], autoLevels),
  tone('equalize', 'Equalize histogram', 'M3 20h18M5 17v-6M9 17V8M13 17V7M17 17V5M3 7l6-4m-3 0h3v3',
    'Redistribute brightness to bring out details in low contrast areas.',
    [amount(70)], equalize),
  tone('shadows-highlights', 'Shadows and highlights', 'M3 16a9 9 0 0 1 18 0H3zM12 7v9M6 13h6M8 10h4M4 20h16M12 2v2M3 5l2 2M21 5l-2 2',
    'Brighten dark areas or tone down the brightest parts independently.',
    [balance('shadows', 'Shadows'), balance('highlights', 'Highlights')], shadowsHighlights),
  tone('solarize', 'Solarize', 'M3 20 12 5l9 15H3M12 12v2m0 3v2M3 5l2 2M21 5l-2 2',
    'Invert channel values above a threshold for a photographic negative effect.',
    [slider('threshold', 'Threshold', 0, 255, 128), amount()],
    (image, { threshold, amount }) => transfer(image, 'rgb', n => n >= threshold ? mix(n, 255 - n, amount / 100) : n)),
  tone('invert', 'Invert colors', 'M3 4h7v16H3zM14 4h7v16h-7zM3 8h7M3 12h7M3 16h7M12 2v20',
    'Make a negative of all colors or invert just one RGB channel.',
    [channel(), amount()], (image, { channel, amount }) => transfer(image, channel, n => mix(n, 255 - n, amount / 100))),
  colorTool('vibrance', 'Vibrance', 'M12 21 3 5h18zM12 15 8 8h8zM12 2v3',
    'Adjust muted colors more strongly than saturated ones.',
    [balance('strength', 'Strength')], vibrance),
  colorTool('color-balance', 'Color balance', 'M12 3v17M6 21h12M3 7l18-3M6 7l-4 8h8zM18 5l-4 8h8z',
    'Correct a color cast across the image or within a brightness range.',
    [choice('range', 'Tones', [['all', 'All tones'], ['shadows', 'Shadows'], ['midtones', 'Midtones'], ['highlights', 'Highlights']]),
      ...axes(), preserve()], colorBalance),
  colorTool('channel-mixer', 'Channel mixer', 'M4 3v6l8 5 8-5V3M12 3v18M2 3h4M10 3h4M18 3h4M9 21h6',
    'Add or subtract a percentage of each input color from one output channel.',
    [choice('output', 'Output channel', rgb), ...rgb.map(([name, label]) => slider(name, label + ' change (%)', -200, 200, 0)),
      slider('offset', 'Offset', -255, 255, 0)], channelMixer),
  colorTool('monochrome-mixer', 'Monochrome mixer', 'M3 4h18l-7 8v7l-4 2v-9zM8 4l4 8 4-8',
    'Convert to grayscale with independent weights for red, green and blue.',
    rgb.map(([name, label], i) => slider(name, label + ' (%)', -100, 200, [30, 59, 11][i])), monochromeMixer),
  colorTool('selective-color', 'Selective color', 'M3 8V3h5M16 3h5v5M3 16v5h5M16 21h5v-5M12 6q-5 6-5 8a5 5 0 0 0 10 0q0-2-5-8z',
    'Change one color family or neutral tones while leaving other colors alone.',
    [choice('range', 'Color family', [['red', 'Reds'], ['yellow', 'Yellows'], ['green', 'Greens'], ['cyan', 'Cyans'],
      ['blue', 'Blues'], ['magenta', 'Magentas'], ['neutral', 'Neutrals']]), ...axes()], selectiveColor),
  colorTool('replace-color', 'Replace color', 'M3 3h7v7H3zM14 14h7v7h-7zM13 6h7l-3-3m3 3-3 3M11 18H4l3-3m-3 3 3 3',
    'Swap a source color for another. Feather softens the edge of the matching range.',
    [color('from', 'Source color', '#ff0000'), color('to', 'Replacement', '#0071ce'),
      slider('tolerance', 'Tolerance (%)', 0, 100, 10), slider('feather', 'Feather (%)', 0, 100, 5)], replaceColor),
  colorTool('color-to-alpha', 'Color to alpha', 'M3 3h18v18H3zM3 21 21 3M9 15v6M15 9v12M9 15h12M15 9h6',
    'Remove a background color and recover partial transparency at soft edges.',
    [color('background', 'Color to remove', '#ffffff'), amount()], colorToAlpha),
  colorTool('colorize', 'Colorize', 'M12 2C9 7 5 10 5 14a7 7 0 1 0 14 0c0-4-4-7-7-12zM8 14q0 4 4 4',
    'Tint the picture with one hue while keeping its original brightness.',
    [color('tint', 'Tint', '#3472bc'), amount()], colorize),
  colorTool('photo-filter', 'Photo filter', 'M3 4h14v14H3zM7 18v3h14V7h-4M10 7a4 4 0 1 0 .01 8A4 4 0 0 0 10 7z',
    'Simulate a colored lens filter to warm or cool existing colors.',
    [color('tint', 'Filter color', '#ff9c36'), amount(30), preserve()], photoFilter),
  colorTool('split-tone', 'Split toning', 'M7 3 2 11a5 5 0 0 0 10 0zM17 7l-5 8a5 5 0 0 0 10 0zM14 3h7M3 21h7',
    'Tint shadows and highlights separately while retaining the original colors.',
    [color('dark', 'Shadows', '#154e73'), color('light', 'Highlights', '#ffc479'),
      slider('pivot', 'Transition level', 0, 255, 128), amount(35)], splitTone),
  colorTool('duotone', 'Duotone', 'M9 5a7 7 0 1 0 0 14A7 7 0 0 0 9 5zM15 5a7 7 0 1 0 0 14A7 7 0 0 0 15 5zM10 9h4M8 12h8M10 15h4',
    'Print grayscale tones with two overlapping inks on white paper.',
    [color('dark', 'Dark ink', '#172159'), color('light', 'Light ink', '#ff936b'), amount()], duotone),
  colorTool('gradient-map', 'Gradient map', 'M2 6h20v10H2zM6 6v10M9 6v10M11 6v10M15 6v10M12 20l-2 2h4zM3 2v2M21 2v2',
    'Map shadows, midtones and highlights to a three-color gradient.',
    [color('dark', 'Shadows', '#121536'), color('middle', 'Midtones', '#b14d79'), color('light', 'Highlights', '#ffefac'),
      slider('midpoint', 'Midpoint', 1, 254, 128), amount()], gradientMap),
];
