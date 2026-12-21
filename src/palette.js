// Palette colors are packed sRGB. A negative base means a loose collection of swatches.
// An empty slot takes the place of a color in a row. It is no color: `colorsOf` leaves it out.
export const EMPTY = 0xffffffff;
export const hex = n => '#' + n.toString(16).padStart(6, '0').toUpperCase();
/** How a swatch is called: its hex value, or Empty slot. */
export const swatchName = v => (v === EMPTY ? 'Empty slot' : hex(v));
export const pack = (r, g, b) => (r << 16) | (g << 8) | b;
export function color(value) {
  const s = String(value).trim();
  const rgb = /^rgb\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)\s*\)$/i.exec(s);
  if (rgb && rgb.slice(1).every(x => x <= 255)) return pack(...rgb.slice(1).map(Number));
  if (!/^#?([a-f0-9]{3}|[a-f0-9]{6})$/i.test(s)) throw Error('Invalid color: ' + s.slice(0, 40));
  const digits = s.replace('#', '');
  return parseInt(digits.length === 3 ? digits.replace(/./g, '$&$&') : digits, 16);
}
export const loose = (colors, labels = [], name = '') => ({ name, base: -1, colors: Uint32Array.from(colors), labels });

export function parseList(text) {
  const colors = [],
    labels = [];
  for (const line of text.trim().split(/\r?\n/)) {
    const tokens = line.match(/rgb\([^)]*\)|[^,\s;]+/gi) || [];
    let label = '';
    if (
      tokens.length > 1 &&
      /^#|^rgb\(/i.test(tokens.at(-1)) &&
      tokens.slice(0, -1).every(t => /^[\p{L}][\p{L}\d_-]*$/u.test(t) && !/^([a-f\d]{3}|[a-f\d]{6})$/i.test(t))
    ) {
      label = tokens.splice(0, tokens.length - 1).join(' ');
    }
    for (const token of tokens) {
      colors.push(color(token));
      labels.push(label);
    }
  }
  if (!colors.length) throw Error('Enter at least one color.');
  return loose(colors, labels);
}

// Interpolate in OKLab. Retain hue and reduce chroma to fit sRGB.
export function lab(n) {
  const [r, g, b] = [16, 8, 0]
    .map(k => ((n >> k) & 255) / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function gamut(t, A, B) {
  let low = 0,
    high = 1,
    best = 0;
  for (let i = 0; i < 14; i++) {
    const k = i === 0 ? 1 : i === 1 ? 0 : (high + low) / 2,
      a = A * k,
      b = B * k;
    const x = (t + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      y = (t - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      z = (t - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
      -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
      -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
    ];
    if (rgb.every(v => v >= -1e-6 && v <= 1.000001)) {
      low = k;
      best = pack(...rgb.map(v => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))));
      if (!i) break;
    } else high = k;
  }
  return best;
}

// Darker shades lose chroma in step with lightness, like the same color in less light. Lighter ones ease toward white.
// Colors stop at a dark and a light tint. Near grays run to pure black and white.
export function shades(original, name, darker, lighter, range) {
  const [L, a, b] = lab(original),
    gray = Math.hypot(a, b) < 0.02,
    darkest = Math.min(L, gray ? 0 : 0.15),
    lightest = Math.max(L, gray ? 1 : 0.97),
    colors = [];
  for (let i = -darker; i <= lighter; i++) {
    const l = i < 0 ? L + (Math.min(L - darkest, range) * i) / darker : i ? L + (Math.min(lightest - L, range) * i) / lighter : L;
    const k = l < L ? l / L : 1 - ((l - L) / (1 - L)) ** 1.5;
    const v = l === L ? original : gamut(l, a * k, b * k);
    if (v !== colors.at(-1)) colors.push(v);
  }
  return { name: name || hex(original), colors: Uint32Array.from(colors), base: colors.indexOf(original) };
}

// Supplied swatches are anchors. Only insert into gaps, never recompute an endpoint.
export function expand(row, steps) {
  const colors = [];
  let base = -1;
  row.colors.forEach((v, i) => {
    if (i && v !== EMPTY && row.colors[i - 1] !== EMPTY) {
      const left = lab(row.colors[i - 1]),
        right = lab(v);
      for (let j = 1; j <= steps; j++) {
        const mid = gamut(...left.map((x, k) => x + ((right[k] - x) * j) / (steps + 1)));
        if (mid !== colors.at(-1) && mid !== v) colors.push(mid);
      }
    }
    if (row.base === i) base = colors.length;
    colors.push(v);
  });
  return { name: row.name, colors: Uint32Array.from(colors), base, ...(row.keepRow && { keepRow: true }) };
}

// Matching colors, by the degrees each hue is turned from that of the color. Lightness stays, and chroma is reduced to fit sRGB.
export const MATCHING_SETS = [
  { id: 'complementary', label: 'Complementary', turns: [180] },
  { id: 'analogous', label: 'Analogous', turns: [-30, 30] },
  { id: 'triadic', label: 'Triadic', turns: [120, 240] },
];
export function matchingColors(value, turns) {
  const [l, a, b] = lab(value);
  return turns.map(degrees => {
    const x = Math.cos((degrees * Math.PI) / 180),
      y = Math.sin((degrees * Math.PI) / 180);
    return gamut(l, a * x - b * y, a * y + b * x);
  });
}

// A long palette is counted on every redraw, so the colors of a row are worked out once. A row never changes after it is made.
const filled = new WeakMap();
export function colorsOf({ colors }) {
  if (!filled.has(colors)) filled.set(colors, colors.includes(EMPTY) ? colors.filter(v => v !== EMPTY) : null);
  return filled.get(colors) || colors;
}
/** How many colors the rows hold, and how many places with the empty slots. */
export const total = rows => rows.reduce((n, r) => n + colorsOf(r).length, 0);
export const slots = rows => rows.reduce((n, r) => n + r.colors.length, 0);
export function appendRows(rows, incoming) {
  const taken = new Uint8Array(1 << 21);
  const mark = v => {
    const bit = 1 << (v & 7),
      p = v >> 3,
      fresh = !(taken[p] & bit);
    taken[p] |= bit;
    return fresh;
  };
  rows.forEach(row => colorsOf(row).forEach(mark));
  const result = [...rows];
  for (const row of incoming) {
    if (row.base >= 0 || row.keepRow) {
      result.push(row);
      colorsOf(row).forEach(mark);
      continue;
    }
    const labels = [],
      colors = row.colors.filter((v, i) => {
        if (v !== EMPTY && !mark(v)) return false;
        if (row.labels?.length) labels.push(row.labels[i]);
        return true;
      });
    if (colors.some(v => v !== EMPTY)) result.push({ ...row, colors, labels });
  }
  return result;
}

// Keep the original rows intact for undo. Only copy rows touched by this edit.
export function removeSwatches(rows, positions) {
  const byRow = new Map();
  for (const pos of positions) {
    const [i, j] = pos.split(',').map(Number);
    if (!byRow.has(i)) byRow.set(i, new Set());
    byRow.get(i).add(j);
  }
  return rows.flatMap((row, i) => {
    const drop = byRow.get(i);
    if (!drop) return [row];
    const keep = (_, j) => !drop.has(j);
    const colors = row.colors.filter(keep);
    const base = drop.has(row.base) ? -1 : row.base - [...drop].filter(j => j < row.base).length;
    return colors.length ? [{ ...row, colors, base, labels: row.labels?.filter(keep) }] : [];
  });
}

// Put an empty slot after a swatch.
export function addSlot(rows, [i, j]) {
  return { rows: rows.map((row, at) => (at === i ? insertSwatch(row, j + 1, EMPTY) : row)), focus: [i, j + 1] };
}

// Add a picked color after the others, or give null when the palette has it. A very long row is not copied for one pick.
export function addColor(rows, value) {
  if (rows.some(row => row.colors.includes(value))) return null;
  const result = rows.slice(),
    last = rows.at(-1);
  if (last && last.base < 0 && !last.keepRow && !last.name && last.colors.length < 1000)
    result[result.length - 1] = insertSwatch(last, last.colors.length, value);
  else result.push(loose([value]));
  return { rows: result, focus: [result.length - 1, result.at(-1).colors.length - 1] };
}

// Make shade previews against the full palette, including swatches on other
// pages. The packed bitset uses 2 MiB even for all 16 million RGB values.
export function shadePreview(rows, positions) {
  const existing = new Uint8Array(1 << 21);
  for (const row of rows) for (const v of colorsOf(row)) existing[v >> 3] |= 1 << (v & 7);
  return (dark, light, range) => {
    const added = new Set();
    const families = positions.map(([i, j]) => {
      const row = rows[i],
        original = row.colors[j];
      const group = shades(original, row.labels?.[j] || hex(original), dark, light, range);
      const colors = group.colors.filter(v => {
        if (v === original) return true;
        if (existing[v >> 3] & (1 << (v & 7)) || added.has(v)) return false;
        added.add(v);
        return true;
      });
      return { ...group, colors, base: colors.indexOf(original) };
    });
    return { families, count: added.size };
  };
}

// Insert next to the original. Keep an imported family's original marker,
// and split loose rows only at the colors that gained shades.
export function insertShades(rows, positions, families) {
  const edits = new Map();
  positions.forEach(([i, j], k) => {
    if (families[k].colors.length < 2) return;
    if (!edits.has(i)) edits.set(i, new Map());
    edits.get(i).set(j, families[k]);
  });
  const result = [];
  let focus;
  rows.forEach((row, i) => {
    const changes = edits.get(i);
    if (!changes) {
      result.push(row);
      return;
    }
    const keys = [...changes.keys()].sort((a, b) => a - b);
    if (row.base < 0 && !row.keepRow) {
      let from = 0;
      const part = end => {
        if (from < end) result.push({ ...row, colors: row.colors.slice(from, end), labels: row.labels?.slice(from, end) });
      };
      for (const j of keys) {
        part(j);
        const group = changes.get(j);
        focus ??= [result.length, group.base];
        result.push(group);
        from = j + 1;
      }
      part(row.colors.length);
    } else {
      let base = row.base,
        offset = 0;
      const colors = new Uint32Array(row.colors.length + keys.reduce((sum, j) => sum + changes.get(j).colors.length - 1, 0));
      const labels = [];
      row.colors.forEach((v, j) => {
        const group = changes.get(j);
        if (j === row.base) base = offset + (group?.base || 0);
        if (row.labels?.[j]) labels[offset + (group?.base || 0)] = row.labels[j];
        if (group) {
          focus ??= [result.length, offset + group.base];
          colors.set(group.colors, offset);
          offset += group.colors.length;
        } else colors[offset++] = v;
      });
      result.push({ ...row, colors, base, labels });
    }
  });
  return { rows: result, focus };
}

export function insertSwatch(row, k, value, label = '') {
  const colors = new Uint32Array(row.colors.length + 1);
  colors.set(row.colors.subarray(0, k));
  colors[k] = value;
  colors.set(row.colors.subarray(k), k + 1);
  const labels = row.labels?.slice() || [];
  if (label || labels.length) {
    if (labels.length < k) labels.length = k;
    labels.splice(k, 0, label);
  }
  return { ...row, colors, labels, base: row.base >= k ? row.base + 1 : row.base };
}

// Remove one swatch, or move it to the destination slot. Never mutate the
// previous snapshot, which still belongs to Undo palette edit.
export function moveSwatch(rows, [i, j], destination) {
  const result = rows.slice(),
    source = rows[i],
    value = source.colors[j],
    label = source.labels?.[j] || '';
  const removed = {
    ...source,
    colors: source.colors.filter((_, k) => k !== j),
    labels: source.labels?.filter((_, k) => k !== j),
    base: source.base === j ? -1 : source.base > j ? source.base - 1 : source.base,
  };
  result[i] = removed;
  if (destination) {
    const [r, k] = destination,
      target = result[r];
    result[r] = insertSwatch(target, k, value, label);
    if (source.base === j && (r === i || target.base < 0)) result[r].base = k;
  }
  if (!result[i].colors.length) result.splice(i, 1);
  return result;
}
