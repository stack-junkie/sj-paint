// A made-up scan of a drawing: ink lines on paper with a strong brightness gradient, a soft shadow and grain.
// Used by the line art checks and by the timing run. `truth` says for each pixel how much ink covers it.

function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const segments = (width, height) => {
  const w = width, h = height;
  return [
    { a: [.08 * w, .15 * h], b: [.92 * w, .15 * h], ink: [40, 40, 40], size: 2.5 },
    { a: [.1 * w, .3 * h], b: [.9 * w, .8 * h], ink: [200, 40, 40], size: 3 },
    { a: [.1 * w, .9 * h], b: [.9 * w, .45 * h], ink: [30, 60, 190], size: 3 },
    { a: [.5 * w, .05 * h], b: [.5 * w, .95 * h], ink: [25, 25, 25], size: 4 },
    { a: [.2 * w, .6 * h], b: [.45 * w, .6 * h], ink: [60, 60, 60], size: 2 },
    { a: [.7 * w, .25 * h], b: [.95 * w, .25 * h], ink: [80, 120, 40], size: 2.5 },
  ];
};

function distance(x, y, { a, b }) {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

/** Returns { image, ink, cover } where `ink` is the segment under each pixel (-1 for none) and `cover` its coverage 0 to 1. */
export function makeScan(width, height, { grain = 5, seed = 7, gradient = .5, shadow = .6 } = {}) {
  const data = new Uint8ClampedArray(width * height * 4), ink = new Int8Array(width * height).fill(-1), cover = new Float32Array(width * height);
  const next = random(seed), list = segments(width, height), reach = Math.max(width, height) * .22;
  const noise = () => (next() + next() + next() + next() - 2) * Math.sqrt(3) * grain;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x, i = p * 4;
      let light = 1 - (1 - gradient) * (x / width) - .1 * (y / height);
      const d = Math.hypot(x - .3 * width, y - .7 * height) / reach;
      if (d < 1) light *= 1 - (1 - shadow) * (1 - d * d * (3 - 2 * d));
      let r = 244 * light, g = 238 * light, b = 224 * light;
      // Pen on paper takes away a share of each channel.
      let best = -1, share = 0;
      list.forEach((segment, index) => {
        const c = Math.max(0, Math.min(1, segment.size / 2 + .5 - distance(x + .5, y + .5, segment)));
        if (c > share) { share = c; best = index; }
      });
      if (best >= 0) {
        const { ink: color } = list[best];
        r *= 1 - share * (1 - color[0] / 255); g *= 1 - share * (1 - color[1] / 255); b *= 1 - share * (1 - color[2] / 255);
        ink[p] = best; cover[p] = share;
      }
      data[i] = r + noise(); data[i + 1] = g + noise(); data[i + 2] = b + noise(); data[i + 3] = 255;
    }
  }
  return { image: { data, width, height }, ink, cover, segments: list };
}
