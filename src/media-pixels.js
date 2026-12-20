// Lines and edges made of whole pixels, or of larger squares that all lie on one grid over the picture.
import { TILE, shadeCover } from './media-surface.js';

const { abs, ceil, floor, hypot, max, min, round } = Math;
const FIELDS = 4;
/** A path can run right along the grid. This moves it a little to one side, the same one in every mirrored copy. */
const ASIDE = 1e-4;
/** How many pieces of at most `most` a length has. A rounding error must not add one. */
const pieces = (length, most) => max(1, ceil(length / most - 1e-6));

/** The grid of squares `side` pixels wide over a picture. It lies around the middle of it, so mirrored strokes get the same squares. */
export function createCells({ width, height }, side) {
  const left = floor(width / 2), top = floor(height / 2);
  return {
    /** A point of the stroke in pixels of the picture. */
    point: (matrix, x, y) => { x += ASIDE; y += ASIDE; return [matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f]; },
    /** Where a point of the picture lies on the grid, in squares. */
    at: ([x, y]) => [(x - left) / side, (y - top) / side],
    /** The left, top, right and bottom of a run of squares in pixels. */
    box: (column, row, across = 1, down = 1) => [left + column * side, top + row * side, left + (column + across) * side, top + (row + down) * side],
    /** The column and the row of a pixel. */
    column: x => floor((x - left) / side), row: y => floor((y - top) / side),
  };
}
/** Call `visit(column, row)` for every square a line from one point of the grid to another goes through, or nearly. */
export function walkCells([ax, ay], [bx, by], visit) {
  const steps = pieces(hypot(bx - ax, by - ay), .25);
  for (let i = 0; i <= steps; i++) visit(floor(ax + (bx - ax) * i / steps), floor(ay + (by - ay) * i / steps));
}

/**
 * Pixel line: every square of the grid is either painted or not. The line is a whole number of squares wide. One square wide, it
 * has no corners in its steps, so each square touches the next at a side or at a tip.
 */
export function createPixelLine({ brush, size, opacity, erase, ink, random }) {
  const side = max(1, brush.pixel), width = size * brush.tipSize / 100, flow = brush.flow / 100, tips = [];
  /** The rows of a round tip `count` squares wide, as [first column, row, squares] from its middle. */
  function tipRows(count) {
    if (tips[count]) return tips[count];
    const rows = [], half = count / 2, reach = half - .1, first = -floor(half), middle = count % 2 ? 0 : .5;
    for (let row = first; row < first + count; row++) {
      let from = first;
      while (from < 0 && hypot(from + middle, row + middle) > reach) from++;
      const last = count % 2 ? -from : -from - 1;
      if (last >= from) rows.push([from, row, last - from + 1]);
    }
    return tips[count] = rows;
  }

  function begin(surface, place) {
    const cells = createCells(surface, side), chance = random('pixels'), variation = chance() * 2 - 1;
    let color = ink(variation, 0, chance), last, lastCount, at, trace = [];
    function fill(column, row, across, down, paint) {
      const box = cells.box(column, row, across, down);
      surface.each(...box, (tile, left, top, right, bottom) => { for (let y = top; y < bottom; y++) for (let n = (y * TILE + left) * FIELDS, end = n + (right - left) * FIELDS; n < end; n += FIELDS) for (let i = 0; i < FIELDS; i++) tile.data[n + i] = paint[i]; });
      surface.touch(...box);
    }
    /** What lies on a square now, so it can be put back. */
    function laidOn(column, row) {
      const [left, top, right, bottom] = cells.box(column, row);
      if (right <= 0 || bottom <= 0 || left >= surface.width || top >= surface.height) return null;
      const n = surface.placeIn(left, top) * FIELDS; return surface.tileOf(left, top).data.slice(n, n + FIELDS);
    }
    function dab(x, y, count) {
      const even = count % 2 === 0, column = even ? round(x) : floor(x), row = even ? round(y) : floor(y), key = `${column},${row},${count}`;
      if (key === at) return;
      at = key;
      const paint = [color[0] * flow, color[1] * flow, color[2] * flow, flow];
      if (count > 1) { trace = []; for (const [from, down, across] of tipRows(count)) fill(column + from, row + down, across, 1, paint); return; }
      const [corner, start] = trace;
      // The square between two that touch at their tips is a corner. What was there before comes back.
      if (start && abs(start.column - column) === 1 && abs(start.row - row) === 1) { if (corner.old) fill(corner.column, corner.row, 1, 1, corner.old); trace = [start]; }
      trace = [{ column, row, old: laidOn(column, row) }, ...trace].slice(0, 2);
      fill(column, row, 1, 1, paint);
    }
    return {
      step({ x, y, scale, travel }) {
        if (ink.changes) color = ink(variation, travel / size, chance);
        const point = cells.at(cells.point(place, x, y)), count = max(1, round(width * scale * place.grow / side)), from = last ?? point, before = lastCount ?? count, steps = pieces(hypot(point[0] - from[0], point[1] - from[1]), max(.25, min(count, before) * .04));
        for (let i = 1; i <= steps; i++) { const t = i / steps; dab(from[0] + (point[0] - from[0]) * t, from[1] + (point[1] - from[1]) * t, round(before + (count - before) * t)); }
        last = point; lastCount = count;
      },
    };
  }
  return { fields: FIELDS, spacing: max(1, side * .5), directed: false, begin, shade: shadeCover({ opacity, erase }) };
}
