// The edge and area of a selection mask, as paths in the selection's own pixel space.
const sameWords = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
/**
 * Hands the edge and area of a selection mask to two functions: `edge(x1, y1, x2, y2)` for each straight piece and `area(x, y, length)` for
 * each run of selected pixels in a row. Any non-zero value is selected. Horizontal pieces and runs come in row order, left to right.
 * Works on the places where each row changes between selected and not (its cuts), found four pixels at a time: the horizontal pieces are
 * where the cuts of two rows differ in what they cover, a vertical one runs while a cut stays at the same x, and a row equal to the one
 * above adds nothing to the edge and repeats the area runs.
 */
export function traceMask(mask, width, height, edge, area) {
  const open = new Int32Array(width + 1).fill(-1), padded = (width + 3 >> 2) << 2, runs = [];
  let above = { bytes: new Uint8Array(padded), cuts: new Int32Array(width + 2), count: 0 }, here = { bytes: new Uint8Array(padded), cuts: new Int32Array(width + 2), count: 0 };
  above.words = new Uint32Array(above.bytes.buffer); here.words = new Uint32Array(here.bytes.buffer);
  // Cuts of a row: the x where its cell differs from the one on its left, a cell outside the row being unselected.
  const cut = row => {
    const { bytes, words, cuts } = row;
    let count = 0, inside = false;
    for (let at = 0; at < words.length; at++) {
      const word = words[at];
      if (inside ? !((word - 0x01010101) & ~word & 0x80808080) : !word) continue;
      for (let x = at << 2, end = x + 4; x < end; x++) if ((bytes[x] !== 0) !== inside) { inside = !inside; cuts[count++] = x; }
    }
    if (inside) cuts[count++] = width;
    row.count = count;
  };
  for (let y = 0; y <= height; y++) {
    if (y < height) {
      here.bytes.set(mask.subarray(y * width, y * width + width));
      // Equal rows: the same cuts, so no piece of the edge starts or ends here.
      if (y && sameWords(here.words, above.words)) { for (let i = 0; i < above.count; i += 2) area(above.cuts[i], y, above.cuts[i + 1] - above.cuts[i]); continue; }
      cut(here);
    } else here.count = 0;
    const a = above.cuts, b = here.cuts, an = above.count, bn = here.count;
    // Horizontal: the places where exactly one of the two rows has a cut bound a stretch where the rows differ.
    let i = 0, j = 0, start = -1;
    while (i < an || j < bn) {
      let at;
      if (j >= bn || i < an && a[i] < b[j]) at = a[i++];
      else if (i >= an || b[j] < a[i]) at = b[j++];
      else { i++; j++; continue; }
      if (start < 0) start = at; else { edge(start, y, at, y); start = -1; }
    }
    // Vertical: a cut that continues from the row above extends its piece, one that stops ends it, one that starts begins one.
    i = j = 0;
    while (i < an || j < bn) {
      if (j >= bn || i < an && a[i] < b[j]) { const x = a[i++]; edge(x, open[x], x, y); open[x] = -1; }
      else if (i >= an || b[j] < a[i]) open[b[j++]] = y;
      else { i++; j++; }
    }
    for (let k = 0; k < bn; k += 2) area(b[k], y, b[k + 1] - b[k]);
    [above, here] = [here, above];
  }
}
const cache = new WeakMap();
/** `mask` is a width x height array where non-zero pixels are selected. Paths are cached per mask. */
export function maskOutline(mask, width, height) {
  let paths = cache.get(mask);
  if (paths) return paths;
  const edge = new Path2D(), area = new Path2D();
  traceMask(mask, width, height, (x1, y1, x2, y2) => { edge.moveTo(x1, y1); edge.lineTo(x2, y2); }, (x, y, length) => area.rect(x, y, length, 1));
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
