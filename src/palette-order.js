import { EMPTY, colorsOf, insertSwatch, lab, loose, removeSwatches, total } from './palette.js';

const hueOf = (a, b) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

// Chroma for the lightness. Slate and ink neutrals carry more blue than other grays.
function measure(v) {
  const [l, a, b] = lab(v),
    hue = hueOf(a, b),
    strength = Math.hypot(a, b) / Math.max(0.02, Math.min(1, l / 0.5, (1 - l) / 0.2));
  return { l, hue, strength, gray: l < 0.1 || strength < 0.035 || (strength < 0.06 && hue >= 220 && hue <= 300) };
}

// Degrees past 340, so reds come first and pinks last.
const turn = hue => (hue + 20) % 360;

// Give each used degree a group. Cut at gaps of 20 degrees, then cut groups wider than 50 into equal parts.
function hueGroups(used) {
  const degrees = [];
  for (let i = 0; i < 360; i++) if (used[(i + 340) % 360]) degrees.push(i);
  const spans = [];
  for (const d of degrees) {
    if (spans.length && d - spans.at(-1)[1] < 20) spans.at(-1)[1] = d;
    else spans.push([d, d]);
  }
  // Colors on both sides of the starting hue belong together.
  if (spans.length > 1 && spans[0][0] + 360 - spans.at(-1)[1] < 20) spans[0][0] = spans.pop()[0] - 360;
  const parts = spans.flatMap(([from, to]) => {
    const count = to - from > 50 ? Math.ceil((to - from) / 45) : 1,
      width = (to - from) / count;
    return Array.from({ length: count }, (_, i) => [from + i * width, from + (i + 1) * width]);
  });
  const group = new Uint8Array(360);
  for (const d of degrees) {
    const at = parts.findIndex(([from, to]) => (d >= from && d <= to) || (d - 360 >= from && d - 360 <= to));
    group[(d + 340) % 360] = at;
  }
  return { group, order: parts.map(([from, to]) => ((from + to) / 2 + 360) % 360) };
}

// Sort one numeric key per color: group, lightness, then the original position.
function ranked(count, key) {
  const keys = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const [group, l] = key(i);
    keys[i] = (group * 2 ** 20 + Math.round(Math.max(0, Math.min(1, l)) * (2 ** 20 - 1))) * 2 ** 24 + i;
  }
  return keys.sort();
}

function sortFamily(row) {
  const colors = colorsOf(row);
  if (!colors.length) return { order: -1, row };
  const from = [];
  for (let start = 0; start < row.colors.length; start++) {
    let end = row.colors.indexOf(EMPTY, start);
    if (end < 0) end = row.colors.length;
    for (const key of ranked(end - start, i => [0, lab(row.colors[start + i])[0]])) from.push(start + (key % 2 ** 24));
    if (end < row.colors.length) from.push(end);
    start = end;
  }
  const lead =
    row.base >= 0
      ? measure(row.colors[row.base])
      : Array.from(colors, measure).reduce((a, b) => (b.gray || (!a.gray && a.strength >= b.strength) ? a : b));
  return {
    order: lead.gray ? -1 : turn(lead.hue),
    row: {
      ...row,
      colors: Uint32Array.from(from, i => row.colors[i]),
      base: from.indexOf(row.base),
      ...(row.labels?.length && { labels: from.map(i => row.labels[i] || '') }),
    },
  };
}

function sortLoose(rows) {
  const count = total(rows),
    colors = new Uint32Array(count),
    labels = rows.some(row => row.labels?.some(Boolean)) ? [] : null,
    light = new Float32Array(count),
    hue = new Int16Array(count),
    used = new Uint8Array(360);
  let n = 0;
  for (const row of rows) {
    row.colors.forEach((v, i) => {
      const { l, hue: h, gray } = measure(v);
      colors[n] = v;
      light[n] = l;
      hue[n] = gray ? -1 : Math.floor(h) % 360;
      if (!gray) used[hue[n]] = 1;
      if (labels) labels[n] = row.labels?.[i] || '';
      n++;
    });
  }
  const { group, order } = hueGroups(used);
  const keys = ranked(count, i => [hue[i] < 0 ? 0 : group[hue[i]] + 1, light[i]]);
  const result = [];
  for (let start = 0; start < count; ) {
    const at = Math.floor(keys[start] / 2 ** 44);
    let end = start + 1;
    while (end < count && Math.floor(keys[end] / 2 ** 44) === at) end++;
    const from = keys.subarray(start, end);
    result.push({
      order: at ? order[at - 1] : -1,
      row: {
        name: '',
        base: -1,
        colors: Uint32Array.from(from, key => colors[key % 2 ** 24]),
        labels: labels ? Array.from(from, key => labels[key % 2 ** 24]) : [],
      },
    });
    start = end;
  }
  return result;
}

const whole = row => row.base >= 0 || row.keepRow;

// Grays, then reds around to pinks. Loose colors become one row per color. Families and kept rows stay whole.
function sortGroup(rows) {
  return [...sortLoose(rows.filter(row => !whole(row))), ...rows.filter(whole).map(sortFamily)]
    .sort((a, b) => a.order - b.order)
    .map(item => item.row);
}

// Empty slots keep groups of swatches apart, so each group is sorted on its own and the slots stay between them.
export function sortByColor(rows) {
  const result = [];
  let group = [];
  const close = () => {
    result.push(...sortGroup(group));
    group = [];
  };
  for (const row of rows) {
    if (whole(row)) {
      group.push(row);
      continue;
    }
    let from = 0;
    const part = end => {
      if (from < end) group.push({ ...row, colors: row.colors.subarray(from, end), labels: row.labels?.slice(from, end) });
      from = end + 1;
    };
    row.colors.forEach((v, j) => {
      if (v !== EMPTY) return;
      part(j);
      close();
      const last = result.at(-1);
      if (last && !whole(last)) result[result.length - 1] = insertSwatch(last, last.colors.length, EMPTY);
      else result.push(loose([EMPTY]));
    });
    part(row.colors.length);
  }
  close();
  return result;
}

// Follow a changed set of swatches without losing a custom order. New colors go at the end.
export function keepOrder(arranged, source) {
  const left = new Map();
  for (const row of source) for (const v of row.colors) left.set(v, (left.get(v) || 0) + 1);
  const drop = [];
  arranged.forEach((row, i) =>
    row.colors.forEach((v, j) => {
      if (left.get(v)) left.set(v, left.get(v) - 1);
      else drop.push(i + ',' + j);
    })
  );
  const rows = removeSwatches(arranged, drop);
  const added = source.flatMap(row =>
    Array.from(row.colors, (v, i) => [v, row.labels?.[i] || '']).filter(([v]) => left.get(v) && left.set(v, left.get(v) - 1))
  );
  if (!added.length) return rows;
  const last = rows.pop() || loose([]);
  const labels = Array.from(last.colors, (_, i) => last.labels?.[i] || '');
  rows.push({
    ...last,
    colors: Uint32Array.from([...last.colors, ...added.map(([v]) => v)]),
    labels: [...labels, ...added.map(([, label]) => label)],
  });
  return rows;
}
