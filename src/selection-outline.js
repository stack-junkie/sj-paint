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
// The side of a cell of a reduced outline, in screen pixels. The lines are 3.5 wide.
const CELL = 4;
// Chromium (seen in 159) draws nothing at all of one path with a million pieces, so they are spread over several.
const IN_A_PATH = 50000;
function pathList(place) {
  const paths = [];
  let path, count = 0;
  return { paths: () => place ? paths.map(made => { const placed = new Path2D(); placed.addPath(made, place); return placed; }) : paths,
    next() { if (!(count++ % IN_A_PATH)) paths.push(path = new Path2D()); return path; } };
}
/** True when a transform keeps horizontal and vertical lines so, at most turned by quarters and mirrored. */
export const isStraight = ([a, b, c, d]) => Math.max(Math.abs(b), Math.abs(c)) < 1e-9 || Math.max(Math.abs(a), Math.abs(d)) < 1e-9;
/** The same as `outlinePaths`, in document coordinates for a straight selection `transform`, with every line between screen pixels as `pen` says. */
function exactPaths(region, { x: left, y: top, size }, [a, b, c, d, e, f], pen) {
  const edge = pathList(), area = pathList(), turned = Math.abs(a) < Math.abs(b);
  const along = (length, from, factor, offset) => Float64Array.from({ length: length + 1 }, (_, i) => pen.edge((from + i * size) * factor + offset));
  const columns = turned ? along(region.width, left, b, f) : along(region.width, left, a, e), rows = turned ? along(region.height, top, c, e) : along(region.height, top, d, f);
  traceRegion(region, (x1, y1, x2, y2) => {
    const path = edge.next();
    if (turned) { path.moveTo(rows[y1], columns[x1]); path.lineTo(rows[y2], columns[x2]); } else { path.moveTo(columns[x1], rows[y1]); path.lineTo(columns[x2], rows[y2]); }
  }, (x, y, length) => {
    const from = columns[x], across = columns[x + length] - from, at = rows[y], down = rows[y + 1] - at;
    if (turned) area.next().rect(at, from, down, across); else area.next().rect(from, at, across, down);
  });
  return { edge: edge.paths(), area: area.paths() };
}
/** The edge and area of a region as lists of paths. */
function outlinePaths(region, place) {
  const edge = pathList(place), area = pathList(place), line = (x1, y1, x2, y2) => { const path = edge.next(); path.moveTo(x1, y1); path.lineTo(x2, y2); };
  traceRegion(region, line, (x, y, length) => area.next().rect(x, y, length, 1));
  return { edge: edge.paths(), area: area.paths() };
}
/**
 * The outline of a region with very many pieces of edge, such as a color picked out of noise: in cells of `size` pixels, and only inside
 * `box`. A cell counts as selected when any of it is. Lines around every pixel would hide the picture, so the hatch marks such an area.
 * Cells grow while there are still too many pieces. `draw` makes the paths of the cells.
 */
function reducedPaths(region, box, size, draw) {
  let cells = region.reduced(box, size);
  while (cells.pieces(MOST_PIECES) > MOST_PIECES) { size *= 2; cells = region.reduced(box, size); }
  return draw(cells, { x: box.x, y: box.y, size });
}
// The paths last drawn for a mask, and what they were made for.
const cache = new WeakMap();
/**
 * The edge and area of a selection as lists of paths, with `scale` CSS pixels to one of its own. They are in its own pixels, or in those
 * of the document and placed with `pen` when there is one. `ctx` takes document coordinates.
 */
function maskOutline(ctx, { mask, transform, canvas: { width, height } }, scale, pen) {
  let known = cache.get(mask);
  if (!known) cache.set(mask, known = { dense: regionOf(mask, width, height).pieces(MOST_PIECES) > MOST_PIECES, made: '' });
  let box = null, size = 1;
  if (known.dense) {
    size = Math.max(1, Math.ceil(CELL / scale));
    // The part of the selection that the canvas shows, from a cell on.
    const back = ctx.getTransform().multiply(new DOMMatrix(transform)).inverse(), corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => back.transformPoint({ x: x * ctx.canvas.width, y: y * ctx.canvas.height }));
    const reach = (key, length) => { const at = corners.map(corner => corner[key]), from = Math.max(0, Math.floor(Math.min(...at) / size) - 2) * size; return [from, Math.min(length, (Math.ceil(Math.max(...at) / size) + 2) * size) - from]; };
    const [x, across] = reach('x', width), [y, down] = reach('y', height);
    if (across <= 0 || down <= 0) return null;
    box = { x, y, width: across, height: down };
  }
  const made = JSON.stringify([box, size, pen && [...transform, pen.length(1), pen.density]]);
  if (known.made !== made) {
    const region = regionOf(mask, width, height), draw = pen ? (cells, at) => exactPaths(cells, at, transform, pen) : (cells, { x, y, size }) => outlinePaths(cells, box && new DOMMatrix([size, 0, 0, size, x, y]));
    Object.assign(known, { made, paths: box ? reducedPaths(region, box, size, draw) : draw(region, { x: 0, y: 0, size: 1 }) });
  }
  return known.paths;
}
let hatchTile = null;
// Light and dark diagonal stripes, so the selected area reads on any color. `unit` is a CSS pixel and the pattern starts at `x`, `y`.
// The tile has `density` pixels to a CSS pixel, as the canvas does.
function hatch(ctx, unit, density, x, y) {
  const side = Math.round(8 * density);
  if (hatchTile?.width !== side) {
    hatchTile = document.createElement('canvas'); hatchTile.width = hatchTile.height = side;
    const tile = hatchTile.getContext('2d'); tile.scale(side / 8, side / 8); tile.lineWidth = 1.2;
    for (const [color, shift] of [['rgba(255,255,255,.8)', 0], ['rgba(0,60,140,.8)', 1.5]]) {
      tile.strokeStyle = color; tile.beginPath();
      for (const offset of [-8, 0, 8]) { tile.moveTo(offset + shift, 8); tile.lineTo(offset + shift + 8, 0); }
      tile.stroke();
    }
  }
  const pattern = ctx.createPattern(hatchTile, 'repeat');
  pattern.setTransform(new DOMMatrix().translate(x, y).scale(unit * 8 / side));
  return pattern;
}
/**
 * Hatches the selected area and draws its edge as a dark line inside a light one. `scale` is CSS pixels per selection pixel and `pen`
 * places the lines, see mark-pen.js. The edge lies between pixels, so lines of an even number of screen pixels are sharp there.
 */
export function drawMaskOutline(ctx, selection, scale, pen) {
  if (!selection?.mask) return;
  const exact = pen.exact && isStraight(selection.transform), paths = maskOutline(ctx, selection, scale, exact ? pen : null);
  if (!paths) return;
  const { edge, area } = paths, [,,,, e, f] = selection.transform, unit = exact ? pen.length(8) / 8 : 1 / scale;
  ctx.save();
  if (!exact) ctx.transform(...selection.transform);
  ctx.fillStyle = exact ? hatch(ctx, unit, pen.density, pen.edge(e), pen.edge(f)) : hatch(ctx, unit, pen.density, 0, 0); for (const path of area) ctx.fill(path);
  ctx.lineCap = 'square';
  ctx.lineWidth = exact ? 4 * pen.line : 3.5 * unit; ctx.strokeStyle = '#fff'; for (const path of edge) ctx.stroke(path);
  ctx.lineWidth = exact ? 2 * pen.line : 1.5 * unit; ctx.strokeStyle = '#0a3d91'; for (const path of edge) ctx.stroke(path);
  ctx.restore();
}
