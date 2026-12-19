// The edge and area of a selection mask, as paths in the selection's own pixel space.
import { regionOf } from './pixel-region.js';

/**
 * Hands the edge and area of a selection mask to two functions: `edge(x1, y1, x2, y2)` for each straight piece and `area(x, y, length)` for
 * each run of selected pixels in a row. Any non-zero value is selected. Horizontal pieces and runs come in row order, left to right.
 * Works on the places where each row changes between selected and not (its cuts): the horizontal pieces are
 * where the cuts of two rows differ in what they cover, a vertical one runs while a cut stays at the same x, and a row equal to the one
 * above adds nothing to the edge and repeats the area runs.
 */
export const traceMask = (mask, width, height, edge, area) => traceRegion(regionOf(mask, width, height), edge, area);
function traceRegion(region, edge, area) {
  const { width, height } = region, open = new Int32Array(width + 1).fill(-1);
  let above = { cuts: new Int32Array(width + 2), count: 0 }, here = { cuts: new Int32Array(width + 2), count: 0 };
  const cut = (from, to) => { here.cuts[here.count++] = from; here.cuts[here.count++] = to; };
  for (let y = 0; y <= height; y++) {
    here.count = 0;
    if (y < height) {
      // Equal rows: the same cuts, so no piece of the edge starts or ends here.
      if (region.repeats(y)) { for (let i = 0; i < above.count; i += 2) area(above.cuts[i], y, above.cuts[i + 1] - above.cuts[i]); continue; }
      region.runs(y, cut);
    }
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
// With more pieces of edge than this the paths take too long to make and to draw.
const MOST_PIECES = 200000;
// Chromium (seen in 159) draws nothing at all of one path with a million pieces, so they are spread over several.
const IN_A_PATH = 50000;
function pathList(place) {
  const paths = [];
  let path, count = 0;
  return { paths: () => place ? paths.map(made => { const placed = new Path2D(); placed.addPath(made, place); return placed; }) : paths,
    next() { if (!(count++ % IN_A_PATH)) paths.push(path = new Path2D()); return path; } };
}
/** The edge and area of a region as lists of paths. `more(line)` can add lines to the edge. */
function outlinePaths(region, place, more) {
  const edge = pathList(place), area = pathList(place), line = (x1, y1, x2, y2) => { const path = edge.next(); path.moveTo(x1, y1); path.lineTo(x2, y2); };
  traceRegion(region, line, (x, y, length) => area.next().rect(x, y, length, 1));
  more?.(line);
  return { edge: edge.paths(), area: area.paths() };
}
/**
 * The outline of a region with very many pieces of edge, such as a color picked out of noise, as far as a screen shows it: in cells of
 * `size` pixels, and only inside `box`. A cell that is partly selected is edge all over.
 * Cells start at half a screen pixel or less, and grow while there are still too many pieces.
 */
function reducedPaths(region, box, size) {
  let { some, every } = region.reduced(box, size);
  while (some.pieces(MOST_PIECES * 2) > MOST_PIECES * 2) { size *= 2; ({ some, every } = region.reduced(box, size)); }
  const mixed = some.copy().subtract(every);
  return outlinePaths(some, new DOMMatrix([size, 0, 0, size, box.x, box.y]), line => { for (let y = 0; y < mixed.height; y++) mixed.runs(y, (from, to) => line(from, y + .5, to, y + .5)); });
}
// The paths last drawn for a mask, and what they were made for.
const cache = new WeakMap();
/** The edge and area of a selection as lists of paths. `ctx` takes the selection's own pixels, `scale` of the screen's to one of them. */
function maskOutline(ctx, { mask, canvas: { width, height } }, scale) {
  let known = cache.get(mask);
  if (!known) cache.set(mask, known = { dense: regionOf(mask, width, height).pieces(MOST_PIECES) > MOST_PIECES, made: '' });
  let box = null, size = 1;
  if (known.dense) {
    size = Math.max(1, Math.floor(.5 / scale));
    // The part of the selection that the canvas shows, from a cell on.
    const back = ctx.getTransform().inverse(), corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => back.transformPoint({ x: x * ctx.canvas.width, y: y * ctx.canvas.height }));
    const reach = (key, length) => { const at = corners.map(corner => corner[key]), from = Math.max(0, Math.floor(Math.min(...at) / size) - 2) * size; return [from, Math.min(length, (Math.ceil(Math.max(...at) / size) + 2) * size) - from]; };
    const [x, across] = reach('x', width), [y, down] = reach('y', height);
    if (across <= 0 || down <= 0) return null;
    box = { x, y, width: across, height: down };
  }
  const made = JSON.stringify([box, size]);
  if (known.made !== made) Object.assign(known, { made, paths: box ? reducedPaths(regionOf(mask, width, height), box, size) : outlinePaths(regionOf(mask, width, height)) });
  return known.paths;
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
  const unit = 1 / scale;
  ctx.save();
  ctx.transform(...selection.transform);
  const paths = maskOutline(ctx, selection, scale);
  if (!paths) { ctx.restore(); return; }
  const { edge, area } = paths;
  ctx.fillStyle = hatch(ctx, unit); for (const path of area) ctx.fill(path);
  ctx.lineCap = 'square';
  ctx.lineWidth = 3.5 * unit; ctx.strokeStyle = '#fff'; for (const path of edge) ctx.stroke(path);
  ctx.lineWidth = 1.5 * unit; ctx.strokeStyle = '#0a3d91'; for (const path of edge) ctx.stroke(path);
  ctx.restore();
}
