// The edge and area of a selection mask, as paths in the selection's own pixel space.
/**
 * The edge and area of a selection mask as flat number lists: `edge` holds x1, y1, x2, y2 for each straight piece, `area` holds x, y, width, 1
 * for each run of selected pixels in a row. Any non-zero value is selected. A row equal to the one above adds nothing to the edge and
 * repeats the area runs, so it costs a comparison of whole 32-bit words.
 */
export function traceMask(mask, width, height) {
  const edge = [], area = [], zero = new Uint8Array(width), open = new Int32Array(width + 1).fill(-1), columns = [];
  const words = mask.byteOffset % 4 === 0 && width % 4 === 0 ? new Uint32Array(mask.buffer, mask.byteOffset, mask.length >> 2) : null;
  const alike = (a, b) => {
    if (words) { for (let i = a >> 2, j = b >> 2, end = i + (width >> 2); i < end; i++, j++) if (words[i] !== words[j]) return false; return true; }
    for (let i = 0; i < width; i++) if (mask[a + i] !== mask[b + i]) return false;
    return true;
  };
  let rowFrom = 0, rowTo = 0;
  for (let y = 0; y <= height; y++) {
    const here = y < height ? y * width : -1, above = y ? (y - 1) * width : -1;
    if (here >= 0 && above >= 0 && alike(above, here)) {
      for (let i = rowFrom; i < rowTo; i += 4) area.push(area[i], y, area[i + 2], 1);
      rowFrom = rowTo; rowTo = area.length;
      continue;
    }
    const B = here >= 0 ? mask : zero, bo = here >= 0 ? here : 0, A = above >= 0 ? mask : zero, ao = above >= 0 ? above : 0;
    const firstArea = area.length;
    let across = -1, run = -1, left = false;
    for (let x = 0; x <= width; x++) {
      const cur = x < width && B[bo + x] !== 0, differs = cur !== (x < width && A[ao + x] !== 0);
      if (differs) { if (across < 0) across = x; } else if (across >= 0) { edge.push(across, y, x, y); across = -1; }
      if (cur) { if (run < 0) run = x; } else if (run >= 0) { area.push(run, y, x - run, 1); run = -1; }
      const side = left !== cur;
      if (side) { if (open[x] < 0) open[x] = y; } else if (open[x] >= 0) { columns.push(x, open[x], y); open[x] = -1; }
      left = cur;
    }
    rowFrom = firstArea; rowTo = area.length;
  }
  // Vertical pieces go in column order, and within a column from the top, as a pass down each column would give them.
  const starts = new Int32Array(width + 2);
  for (let i = 0; i < columns.length; i += 3) starts[columns[i] + 1]++;
  for (let x = 0; x <= width; x++) starts[x + 1] += starts[x];
  const order = new Int32Array(columns.length / 3);
  for (let i = 0; i < columns.length; i += 3) order[starts[columns[i]]++] = i;
  for (const i of order) edge.push(columns[i], columns[i + 1], columns[i], columns[i + 2]);
  return { edge, area };
}
const cache = new WeakMap();
/** `mask` is a width x height array where non-zero pixels are selected. Paths are cached per mask. */
export function maskOutline(mask, width, height) {
  let paths = cache.get(mask);
  if (paths) return paths;
  const { edge: pieces, area: runs } = traceMask(mask, width, height), edge = new Path2D(), area = new Path2D();
  for (let i = 0; i < pieces.length; i += 4) { edge.moveTo(pieces[i], pieces[i + 1]); edge.lineTo(pieces[i + 2], pieces[i + 3]); }
  for (let i = 0; i < runs.length; i += 4) area.rect(runs[i], runs[i + 1], runs[i + 2], 1);
  paths = { edge, area };
  cache.set(mask, paths);
  return paths;
}
let hatchTile = null;
// Light and dark diagonal stripes, so the selected area reads on any color.
function hatch(ctx, unit) {
  if (!hatchTile) {
    hatchTile = document.createElement('canvas'); hatchTile.width = hatchTile.height = 8;
    const tile = hatchTile.getContext('2d'); tile.lineWidth = 1.2;
    for (const [color, shift] of [['rgba(255,255,255,.8)', 0], ['rgba(0,60,140,.8)', 1.5]]) {
      tile.strokeStyle = color; tile.beginPath();
      for (const offset of [-8, 0, 8]) { tile.moveTo(offset + shift, 8); tile.lineTo(offset + shift + 8, 0); }
      tile.stroke();
    }
  }
  const pattern = ctx.createPattern(hatchTile, 'repeat');
  pattern.setTransform(new DOMMatrix().scale(unit));
  return pattern;
}
/** Hatches the selected area and draws its edge as a dark line inside a light one. `scale` is screen pixels per selection pixel. */
export function drawMaskOutline(ctx, selection, scale) {
  if (!selection?.mask) return;
  const { edge, area } = maskOutline(selection.mask, selection.canvas.width, selection.canvas.height);
  const unit = 1 / scale;
  ctx.save();
  ctx.transform(...selection.transform);
  ctx.fillStyle = hatch(ctx, unit); ctx.fill(area);
  ctx.lineCap = 'square';
  ctx.lineWidth = 3.5 * unit; ctx.strokeStyle = '#fff'; ctx.stroke(edge);
  ctx.lineWidth = 1.5 * unit; ctx.strokeStyle = '#0a3d91'; ctx.stroke(edge);
  ctx.restore();
}
