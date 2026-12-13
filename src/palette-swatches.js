import { pack, loose } from './palette.js';

// The picture dialog supplies a nearest-neighbor copy, at most 2048 px per side.
// Flood flat fills so separate swatches can share a color without merging.
export function detectSwatches(data, width, height) {
  const area = width * height;
  const seen = new Uint8Array(area);
  const queue = new Uint32Array(area);
  const min = Math.max(6, Math.floor(Math.min(width, height) / 100));
  const candidates = [];
  const rgb = i => pack(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
  let fill, length;
  function visit(i) {
    if (seen[i] || !data[4 * i + 3] || rgb(i) !== fill) return;
    seen[i] = 1;
    queue[length++] = i;
  }
  for (let start = 0; start < area; start++) {
    if (seen[start] || !data[start * 4 + 3]) continue;
    fill = rgb(start);
    length = 0;
    visit(start);
    let left = width, top = height, right = 0, bottom = 0;
    for (let n = 0; n < length; n++) {
      const i = queue[n], x = i % width, y = Math.floor(i / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x) visit(i - 1);
      if (x + 1 < width) visit(i + 1);
      if (y) visit(i - width);
      if (y + 1 < height) visit(i + width);
    }
    const w = right - left + 1, h = bottom - top + 1;
    if (w < min || h < min || w > 12 * h || h > 12 * w) continue;
    if (w === width && h === height && length > area * 0.88) continue;
    const density = length / (w * h);
    const circle = density < 0.9;
    if (circle && (density < 0.7 || w / h < 0.85 || w / h > 1.18)) continue;
    // A circular fill must reach the four midpoints and leave its corners empty.
    const matches = (u, v) => {
      const i = (top + Math.round((h - 1) * v)) * width + left + Math.round((w - 1) * u);
      return data[i * 4 + 3] && rgb(i) === fill;
    };
    if (![0.1, 0.9].every(t => matches(t, 0.5) && matches(0.5, t))) continue;
    if (circle && [0.05, 0.95].some(u => [0.05, 0.95].some(v => matches(u, v)))) continue;
    candidates.push({ x: left + w / 2, y: top + h / 2, w, h, circle, color: fill });
  }

  // A repeated grid takes precedence over larger summaries of the same colors.
  const rows = groupRows(candidates);
  const grid = rows.filter(row => row.length >= 2 && row.every(s => similar(s, row[0]))
    && rows.some(other => other !== row && other.length === row.length && similar(other[0], row[0])));
  if (grid.length >= 2) {
    const colors = new Set(grid.flat().map(s => s.color));
    const repeated = new Set(grid);
    for (const row of rows) {
      if (!repeated.has(row) && row.every(s => colors.has(s.color) && grid.some(r => s.h > 1.5 * r[0].h))) {
        for (const s of row) s.skip = true;
      }
    }
  }
  for (const row of rows) {
    if (row.length < 3) continue;
    // A unique inset on all four sides indicates a highlighted original.
    const ref = row.reduce((a, b) => a.h > b.h ? a : b);
    const inset = row.filter(s => similar(s, ref) && ref.h - s.h >= 2 && ref.w - s.w >= 2 && Math.abs(ref.h - s.h - (ref.w - s.w)) <= 2);
    if (inset.length === 1 && row.every(s => similar(s, ref))) inset[0].original = true;
  }
  return rows.flat().filter(s => !s.skip);
}

function similar(a, b) {
  return Math.abs(a.w - b.w) <= 0.2 * b.w && Math.abs(a.h - b.h) <= 0.2 * b.h;
}

function groupRows(items) {
  const rows = [];
  for (const item of [...items].sort((a, b) => a.y - b.y)) {
    const last = rows.at(-1);
    if (!last || item.y - last[0].y > 0.45 * Math.max(item.h, last[0].h)) rows.push([item]);
    else last.push(item);
  }
  return rows.map(row => row.sort((a, b) => a.x - b.x));
}

export function swatchRows(items, keepRows) {
  const groups = groupRows(items.filter(s => !s.excluded));
  if (!groups.length) return [];
  if (!keepRows) return [loose(groups.flat().map(s => s.color))];
  return groups.map(group => ({
    name: '',
    keepRow: true,
    base: group.findIndex(s => s.original),
    colors: Uint32Array.from(group, s => s.color),
  }));
}
