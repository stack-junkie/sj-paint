// Shape builder: the outline the hand has drawn so far, filled, with a straight side from the newest point back to the first.
import { createBoxes } from './media-boxes.js';
import { lineWeight, touchLine, walkLine } from './media-lines.js';
import { createCells, walkCells } from './media-pixels.js';
import { TILE, TILE_MASK, TILE_SHIFT, erasePixel, writePixel } from './media-surface.js';

const { abs, ceil, floor, hypot, max, min } = Math;
/** Changed areas are noted this many rows at a time. */
const ROWS = 16;
const NOTHING = new Float32Array(TILE * TILE);

/**
 * Adds closed outlines to a surface as winding numbers: how often they go around each pixel, with a fraction at their edges.
 * Outlines that share a side in opposite directions cancel along it, so a shape can grow piece by piece without a seam and a
 * piece can be taken away again. The work follows the area between the outlines given together.
 */
function createWinding(surface) {
  const { width, height } = surface, row = new Float64Array(width + 2);
  let low, high;
  /** Add one side's part of a row. It covers all pixels to its right, and the ones it crosses by the share that lies right of it. */
  function side(from, to, share) {
    const x0 = max(0, min(width, min(from, to))), x1 = max(0, min(width, max(from, to))), first = floor(x0), last = ceil(x1);
    if (first < low) low = first;
    if (last <= first + 1) {
      const right = share * ((x0 + x1) / 2 - first);
      row[first] += share - right; row[first + 1] += right;
      if (first + 1 > high) high = first + 1;
      return;
    }
    const slope = 1 / (x1 - x0), into = first + 1 - x0, out = x1 - last + 1, start = slope * into * into / 2, rest = slope * out * out / 2;
    row[first] += share * start;
    if (last === first + 2) row[first + 1] += share * (1 - start - rest);
    else {
      const second = slope * (into + .5);
      row[first + 1] += share * (second - start);
      for (let x = first + 2; x < last - 1; x++) row[x] += share * slope;
      row[last - 1] += share * (1 - second - (last - first - 3) * slope - rest);
    }
    row[last] += share * rest;
    if (last > high) high = last;
  }
  return function add(outlines, field) {
    const sides = [];
    for (const points of outlines) for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
      if (ay !== by) sides.push(ay < by ? { top: ay, bottom: by, x: ax, slope: (bx - ax) / (by - ay), way: 1 } : { top: by, bottom: ay, x: bx, slope: (bx - ax) / (by - ay), way: -1 });
    }
    if (!sides.length) return;
    sides.sort((a, b) => a.top - b.top);
    let lowest = 0;
    for (const { bottom } of sides) lowest = max(lowest, bottom);
    const first = max(0, floor(sides[0].top)), last = min(height, ceil(lowest));
    let active = [], next = 0, left = Infinity, right = -1, from = first;
    // Noted a few rows at a time, so a long narrow piece does not count as the whole box around it.
    const note = y => { if (right >= left) surface.touch(left, from, right + 1, y); left = Infinity; right = -1; from = y; };
    for (let y = first; y < last; y++) {
      while (next < sides.length && sides[next].top < y + 1) active.push(sides[next++]);
      if (y % ROWS === 0) note(y);
      low = width + 1; high = 0;
      let done = 0;
      for (const { top, bottom, x, slope, way } of active) {
        const start = max(y, top), end = min(y + 1, bottom);
        if (bottom <= y + 1) done++;
        if (end > start) side(x + (start - top) * slope, x + (end - top) * slope, (end - start) * way);
      }
      let sum = 0, winding, until = -1;
      for (let at = low; at <= high; at++) {
        sum += row[at]; row[at] = 0;
        if (at >= width || abs(sum) < 1e-7) continue;
        if (at > until) { winding = surface.extra(surface.tileOf(at, y), field); until = at | TILE_MASK; }
        winding[(y & TILE_MASK) << TILE_SHIFT | at & TILE_MASK] += sum;
        if (at < left) left = at; if (at > right) right = at;
      }
      if (done) active = active.filter(({ bottom }) => bottom > y + 1);
    }
    note(last);
  };
}

/** The share of a pixel that is filled, from its winding number. */
const FILLS = {
  solid: winding => winding >= 1 || winding <= -1 ? 1 : abs(winding),
  // Every second time around is empty again.
  holes: winding => { const part = winding < 0 ? -winding : winding; return part <= 1 ? part : part <= 2 ? 2 - part : FILLS.holes(part % 2); },
};

export function createShape(medium) {
  const { brush, size, opacity, erase, ink, random } = medium;
  if (brush.shape === 'boxes') return createBoxes(medium);
  const chance = random('shape'), color = ink(chance() * 2 - 1, 0, chance), width = size * brush.tipSize / 100, flow = brush.flow / 100, path = brush.pathLine / 100;
  // Nodes lie this far apart along the path. The outline runs through the middles between them, so it turns its corners in a curve.
  const apart = size * brush.smoothing / 50, filled = FILLS[brush.shape] ?? FILLS.solid, takes = erase || brush.shape === 'cut', copies = [], live = new Float32Array(TILE * TILE);

  // In whole pixels, a change anywhere in a square of the grid changes all of it, and each square on the path is filled too.
  const side = brush.pixel;
  let cells;
  const snapped = surface => ({ ...surface, touch(left, top, right, bottom) {
    const [x0, y0] = cells.box(cells.column(left), cells.row(top)), [, , x1, y1] = cells.box(cells.column(right), cells.row(bottom)); surface.touch(x0, y0, x1, y1);
  } });

  function begin(surface, place) {
    if (side) cells ??= createCells(surface, side);
    const field = copies.length + 1, add = createWinding(side ? snapped(surface) : surface), middle = ([ax, ay], [bx, by]) => [(ax + bx) / 2, (ay + by) / 2];
    // `pieces` are outlines to add for good. `shown` is the one from the last middle to the pointer, which goes again with the next.
    let start, node, from, along = 0, tail = [], pieces = [], shown = [], half = 0, share = 1;
    const copy = { lines: [] }; copies.push(copy);
    /** Draw a part of the outline that stays. */
    function keep(points) {
      if (side) for (let i = 1; i < points.length; i++) walkCells(cells.at(points[i - 1]), cells.at(points[i]), (column, row) => {
        const box = cells.box(column, row);
        surface.each(...box, (tile, left, top, right, bottom) => { const line = surface.extra(tile, 0); for (let y = top; y < bottom; y++) line.fill(1, y * TILE + left, y * TILE + right); }); surface.touch(...box);
      });
      else if (path) for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1], [bx, by] = points[i];
        walkLine(ax, ay, bx, by, half, true, 0, 0, surface.width, surface.height, (x, y, cover) => {
          const line = surface.extra(surface.tileOf(x, y), 0), at = (y & TILE_MASK) << TILE_SHIFT | x & TILE_MASK;
          line[at] = max(line[at], cover * share);
        });
        touchLine(surface, ax, ay, bx, by, half);
      }
    }
    const loop = points => [start, ...points];
    /** A node takes the outline on to the middle before it, in a curve that the node before pulls. */
    function turn(next) {
      const to = middle(node, next), steps = max(2, min(24, ceil(apart * place.grow / 3))), curve = [from];
      for (let i = 1; i <= steps; i++) { const t = i / steps, s = 1 - t; curve.push([0, 1].map(n => s * s * from[n] + 2 * s * t * node[n] + t * t * to[n])); }
      pieces.push(loop(curve)); keep(curve); node = next; from = to; tail = [to, next];
    }
    function show() {
      if (!start) return;
      const next = tail.length > 1 ? loop(tail) : [];
      if (apart) { add([...pieces, shown.toReversed(), next], field); shown = next; }
      else if (next.length) { add([next], field); tail = tail.slice(-1); }
      pieces = [];
      if (!path || side) return;
      for (const line of copy.lines) touchLine(surface, ...line);
      // With smoothing the last bit of the outline can still change, so it is only shown.
      const ends = apart ? [...tail, start] : [tail.at(-1), start];
      copy.lines = ends.slice(1).map((end, i) => [...ends[i], ...end, half]); copy.share = share;
      for (const line of copy.lines) touchLine(surface, ...line);
    }
    return {
      step({ x, y, scale, moved }) {
        const point = side ? cells.point(place, x, y) : [place.a * x + place.c * y + place.e, place.b * x + place.d * y + place.f];
        ({ half, share } = lineWeight(width * scale * place.grow));
        if (!start) { start = node = from = point; tail = [point]; keep([point, point]); return; }
        if (!apart) keep([tail.at(-1), point]);
        tail.push(point); along += moved;
        // Steps can add up to exactly the distance, so a rounding error must not decide.
        if (apart && along >= apart - 1e-6) { along = 0; turn(point); }
      },
      show,
      lift() { if (apart) keep(tail); if (!side) keep([tail.at(-1), start]); show(); for (const line of copy.lines) touchLine(surface, ...line); copy.lines = []; },
    };
  }

  function shade(tile, left, top, right, bottom, bytes) {
    const { source, extras = [] } = tile, line = extras[0] ?? NOTHING, windings = copies.map((_, n) => extras[n + 1]).filter(Boolean);
    let moving = false;
    for (const { lines, share } of copies) for (const [ax, ay, bx, by, half] of lines) {
      const x0 = ax - tile.x, y0 = ay - tile.y, x1 = bx - tile.x, y1 = by - tile.y;
      if (max(x0, x1) + half + 1 < left || min(x0, x1) - half - 1 > right || max(y0, y1) + half + 1 < top || min(y0, y1) - half - 1 > bottom) continue;
      if (!moving) { moving = true; live.fill(0); }
      walkLine(x0, y0, x1, y1, half, true, left, top, right, bottom, (x, y, cover) => { const at = y << TILE_SHIFT | x; live[at] = max(live[at], cover * share); });
    }
    // Most pixels of a shape are all in or all out, so those are settled first.
    const [only = NOTHING] = windings, several = windings.length > 1, [red, green, blue] = color;
    for (let y = top; y < bottom; y++) for (let x = left, n = y << TILE_SHIFT | left; x < right; x++, n++) {
      let cover = only[n];
      if (cover) cover = filled(cover);
      if (several) for (const winding of windings) if (winding[n]) cover = max(cover, filled(winding[n]));
      let a = cover * flow;
      if (line[n] * path > a) a = line[n] * path;
      if (moving && live[n] * path > a) a = live[n] * path;
      a *= opacity;
      if (a < .002) continue;
      const at = n * 4;
      if (takes) { if (a === 1) bytes[at + 3] = 0; else erasePixel(bytes, at, a); continue; }
      if (a === 1) { bytes[at] = red * 255; bytes[at + 1] = green * 255; bytes[at + 2] = blue * 255; bytes[at + 3] = 255; continue; }
      const rest = (1 - a) * source[at + 3] / 65025;
      writePixel(bytes, at, red * a + source[at] * rest, green * a + source[at + 1] * rest, blue * a + source[at + 2] * rest, a + rest * 255);
    }
  }
  /** The same in whole squares. A square is filled when its middle is. */
  function shadeCells(tile, left, top, right, bottom, bytes, surface) {
    const [red, green, blue] = color, line = tile.extras?.[0], middle = side / 2, odd = side % 2, held = (field, x, y) => surface.tileOf(x, y).extras?.[field]?.[surface.placeIn(x, y)] ?? 0;
    for (let row = cells.row(tile.y + top); row <= cells.row(tile.y + bottom - 1); row++) for (let column = cells.column(tile.x + left); column <= cells.column(tile.x + right - 1); column++) {
      const [x0, y0, x1, y1] = cells.box(column, row), fromX = max(left, x0 - tile.x), fromY = max(top, y0 - tile.y), toX = min(right, x1 - tile.x), toY = min(bottom, y1 - tile.y), x = floor(x0 + middle), y = floor(y0 + middle);
      let a = line?.[fromY * TILE + fromX] ? 1 : 0;
      for (let n = 1; n <= copies.length && !a; n++) if (filled(odd ? held(n, x, y) : (held(n, x, y) + held(n, x - 1, y) + held(n, x, y - 1) + held(n, x - 1, y - 1)) / 4) >= .5) a = 1;
      a *= flow * opacity;
      if (!a) continue;
      for (let py = fromY; py < toY; py++) for (let at = (py * TILE + fromX) * 4, end = (py * TILE + toX) * 4; at < end; at += 4) {
        if (takes) { erasePixel(bytes, at, a); continue; }
        const rest = (1 - a) * tile.source[at + 3] / 65025;
        writePixel(bytes, at, red * a + tile.source[at] * rest, green * a + tile.source[at + 1] * rest, blue * a + tile.source[at + 2] * rest, a + rest * 255);
      }
    }
  }
  return { fields: 0, spacing: max(1, min(3, size * .08)), directed: false, begin, shade: side ? shadeCells : shade };
}
