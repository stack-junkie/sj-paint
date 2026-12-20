// Snap shapes: hold still at the end of an SJ brush stroke to turn it into the clean line, arc, ellipse, triangle or rectangle it
// resembles. recognizeShape() finds the shape, createHoldWatch() tells when the hand is still, and createHeldShape() lets the
// hand resize and turn the shape until it lets go.
const { abs, atan2, ceil, cos, floor, hypot, max, min, round, sign, sin, sqrt, PI } = Math;
const TAU = PI * 2;
const distance = (a, b) => hypot(a[0] - b[0], a[1] - b[1]);
const mean = (values, read = value => value) => values.reduce((sum, value) => sum + read(value), 0) / values.length;
const pathLength = points => points.reduce((sum, p, i) => sum + (i ? distance(points[i - 1], p) : 0), 0);
/** The turn from one direction to another, from -PI to PI. */
const turnTo = (from, to) => atan2(sin(to - from), cos(to - from));

// A stroke is looked at as this many points with the same distance between them, so slow parts do not weigh more.
const SAMPLES = 96;
function resample(points, count) {
  const step = pathLength(points) / (count - 1), out = [[points[0][0], points[0][1]]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = distance(a, b);
    let at = step - carry;
    for (; at <= length && out.length < count - 1; at += step) out.push([a[0] + (b[0] - a[0]) * at / length, a[1] + (b[1] - a[1]) * at / length]);
    carry = length - (at - step);
  }
  out.push([points.at(-1)[0], points.at(-1)[1]]);
  return out;
}
/** Take out the tremble of the hand and the steps of whole pixels. The ends stay where they are. */
function smooth(points) {
  for (let pass = 0; pass < 3; pass++) points = points.map((p, i) => i && i < points.length - 1 ? [0, 1].map(n => (points[i - 1][n] + p[n] * 2 + points[i + 1][n]) / 4) : p);
  return points;
}
/** Solve a set of linear equations, given as rows with the right side last. Null when there is no single answer. */
function solve(rows) {
  const n = rows.length;
  for (let column = 0; column < n; column++) {
    const best = rows.slice(column).reduce((found, row) => abs(row[column]) > abs(found[column]) ? row : found);
    if (abs(best[column]) < 1e-12) return null;
    rows.splice(rows.indexOf(best), 1, rows[column]); rows[column] = best;
    for (const row of rows) if (row !== best) { const share = row[column] / best[column]; for (let i = column; i <= n; i++) row[i] -= share * best[i]; }
  }
  return rows.map((row, i) => row[n] / row[i]);
}
/** The factors for which the terms of every point add up to 1 as closely as possible. */
function leastSquares(points, terms) {
  const all = points.map(terms), n = all[0].length;
  return solve(Array.from({ length: n }, (_, row) => [...Array.from({ length: n }, (_, column) => all.reduce((sum, t) => sum + t[row] * t[column], 0)), all.reduce((sum, t) => sum + t[row], 0)]));
}

const LEVEL = 8 * PI / 180;
/** An angle that is nearly level or upright, made so. */
const levelled = angle => { const near = round(angle / (PI / 2)) * PI / 2; return abs(angle - near) < LEVEL ? near : angle; };

/** The arc from the first point to the last that lies closest to the points between them. */
function fitArc(points) {
  const a = points[0], b = points.at(-1), chord = distance(a, b), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = (b[1] - a[1]) / chord, ny = (a[0] - b[0]) / chord;
  const circle = sweep => { const radius = chord / 2 / sin(sweep / 2), off = radius * cos(sweep / 2); return { cx: mx - nx * off, cy: my - ny * off, radius: abs(radius), sweep }; };
  const error = ({ cx, cy, radius }) => mean(points, p => abs(distance(p, [cx, cy]) - radius));
  const side = sign(mean(points, p => (p[0] - mx) * nx + (p[1] - my) * ny)) || 1;
  let best = null;
  for (let step = PI / 18, middle = PI; step > .002; step /= 4) {
    for (let sweep = max(.1, middle - step * 17); sweep <= min(TAU - .1, middle + step * 17); sweep += step) {
      const found = circle(sweep * side), off = error(found);
      if (!best || off < best.error) best = { ...found, error: off };
    }
    middle = abs(best.sweep);
  }
  const start = atan2(a[1] - best.cy, a[0] - best.cx);
  // Following the circle from the first point has to end at the last one, and not go around the other way.
  return { ...best, start, sweep: best.sweep };
}
function fitEllipse(points) {
  const cx = mean(points, p => p[0]), cy = mean(points, p => p[1]), unit = max(1e-6, mean(points, p => hypot(p[0] - cx, p[1] - cy)));
  const near = points.map(([x, y]) => [(x - cx) / unit, (y - cy) / unit]);
  const conic = leastSquares(near, ([x, y]) => [x * x, x * y, y * y, x, y]);
  if (!conic || conic[1] ** 2 >= 4 * conic[0] * conic[2]) return null;
  /** The ellipse with its axes at this angle. */
  const at = angle => {
    const c = cos(angle), s = sin(angle), fit = leastSquares(near, ([x, y]) => { const u = x * c + y * s, v = y * c - x * s; return [u * u, v * v, u, v]; });
    if (!fit || fit[0] <= 0 || fit[1] <= 0) return null;
    const [A, B, C, D] = fit, u = -C / A / 2, v = -D / B / 2, whole = 1 + A * u * u + B * v * v;
    return { rx: sqrt(whole / A) * unit, ry: sqrt(whole / B) * unit, angle, cx: cx + (u * c - v * s) * unit, cy: cy + (u * s + v * c) * unit };
  };
  let found = at(levelled(atan2(conic[1], conic[0] - conic[2]) / 2));
  if (!found) return null;
  // Nearly a circle is meant as one.
  if (abs(found.rx - found.ry) < max(found.rx, found.ry) * .13) { const r = (found.rx + found.ry) / 2; found = { ...found, rx: r, ry: r, angle: 0 }; }
  const c = cos(found.angle), s = sin(found.angle);
  found.error = mean(points, ([x, y]) => {
    const u = (x - found.cx) * c + (y - found.cy) * s, v = (y - found.cy) * c - (x - found.cx) * s, reach = hypot(u / found.rx, v / found.ry);
    return reach ? abs(reach - 1) * hypot(u, v) / reach : min(found.rx, found.ry);
  });
  return found;
}
function sideDistance(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], along = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return hypot(p[0] - a[0] - dx * along, p[1] - a[1] - dy * along);
}
const polygonError = (points, corners) => mean(points, p => min(...corners.map((corner, i) => sideDistance(p, corner, corners[(i + 1) % corners.length]))));
/** The points that belong to each side of a polygon, without those near its corners, where a hand cuts them. */
function bySide(points, corners) {
  const sides = corners.map(() => []);
  for (const p of points) {
    const off = corners.map((corner, i) => sideDistance(p, corner, corners[(i + 1) % corners.length])), i = off.indexOf(min(...off)), a = corners[i], b = corners[(i + 1) % corners.length];
    const along = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / distance(a, b) ** 2;
    if (along > .12 && along < .88) sides[i].push(p);
  }
  return sides;
}
function fitRectangle(points) {
  const at = angle => {
    const c = cos(angle), s = sin(angle), turned = points.map(([x, y]) => [x * c + y * s, y * c - x * s]), us = turned.map(p => p[0]), vs = turned.map(p => p[1]);
    let left = min(...us), right = max(...us), top = min(...vs), bottom = max(...vs);
    const corners = () => [[left, top], [right, top], [right, bottom], [left, bottom]];
    for (let pass = 0; pass < 2; pass++) {
      if (right - left < 2 || bottom - top < 2) return null;
      const [up, east, down, west] = bySide(turned, corners());
      if (up.length) top = mean(up, p => p[1]); if (east.length) right = mean(east, p => p[0]); if (down.length) bottom = mean(down, p => p[1]); if (west.length) left = mean(west, p => p[0]);
    }
    return { angle, error: polygonError(turned, corners()), corners: corners().map(([u, v]) => [u * c - v * s, u * s + v * c]) };
  };
  const better = (a, b) => !a || b && b.error < a.error ? b : a;
  let best = null;
  for (let step = PI / 36, middle = 0; step > .005; step /= 4) { for (let n = -9; n <= 9; n++) best = better(best, at(middle + n * step)); if (!best) return null; middle = best.angle; }
  const level = levelled(best.angle);
  return level === best.angle ? best : at(level);
}
function fitTriangle(points) {
  const few = points.filter((_, i) => i % 2 === 0);
  let corners = null, most = 0;
  for (let i = 0; i < few.length; i++) for (let j = i + 1; j < few.length; j++) for (let k = j + 1; k < few.length; k++) {
    const area = abs((few[j][0] - few[i][0]) * (few[k][1] - few[i][1]) - (few[k][0] - few[i][0]) * (few[j][1] - few[i][1]));
    if (area > most) { most = area; corners = [few[i], few[j], few[k]]; }
  }
  if (!corners) return null;
  // The straight line through the points of each side. Where two of them meet is the corner that the hand cut.
  const lines = bySide(points, corners).map((side, i) => {
    const through = side.length > 2 ? side : [corners[i], corners[(i + 1) % 3]], x = mean(through, p => p[0]), y = mean(through, p => p[1]);
    let xx = 0, yy = 0, xy = 0; for (const p of through) { xx += (p[0] - x) ** 2; yy += (p[1] - y) ** 2; xy += (p[0] - x) * (p[1] - y); }
    const angle = atan2(2 * xy, xx - yy) / 2;
    return { x, y, dx: cos(angle), dy: sin(angle) };
  });
  const met = lines.map((b, i) => {
    const a = lines[(i + 2) % 3], cross = a.dx * b.dy - a.dy * b.dx, along = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / cross;
    return [a.x + a.dx * along, a.y + a.dy * along];
  });
  const reach = sqrt(most) * .35;
  if (met.every((p, i) => distance(p, corners[i]) < reach)) corners = met;
  return { corners, error: polygonError(points, corners) };
}

/** How far a stroke goes around a point, as the whole turn and as the sum of every step whichever way it goes. */
function winding(points, [cx, cy]) {
  const steps = points.slice(1).map((p, i) => turnTo(atan2(points[i][1] - cy, points[i][0] - cx), atan2(p[1] - cy, p[0] - cx)));
  return { turn: steps.reduce((sum, step) => sum + step, 0), all: steps.reduce((sum, step) => sum + abs(step), 0), steps };
}
/** An arc of an ellipse as points that still look round when the shape is made many times larger. */
const curvePoints = (sweep, size, at) => { const steps = max(ceil(abs(sweep) / TAU * 120), min(360, ceil(abs(sweep) * size / 3))); return Array.from({ length: steps + 1 }, (_, i) => at(sweep * i / steps)); };

/** A stroke that ends well away from its start: a line, an arc or neither. */
function openShape(points) {
  const first = points[0], last = points.at(-1), chord = distance(first, last), length = pathLength(points);
  const nx = (last[1] - first[1]) / chord, ny = (first[0] - last[0]) / chord, off = points.map(p => (p[0] - first[0]) * nx + (p[1] - first[1]) * ny);
  // How far the stroke bows to one side. A wobbly line goes to both.
  const bow = abs(mean(off)) * 1.5 / chord;
  if (bow < .075 && max(...off.map(abs)) < chord * .1 && length < chord * 1.12) return { type: 'line', points: [first, last], closed: false, center: first };
  const arc = fitArc(points), { turn, all } = winding(points, [arc.cx, arc.cy]);
  if (abs(turn - arc.sweep) > .7 || all > abs(turn) * 1.12 + .1 || arc.error > length * .02 || arc.error > chord * bow * .13) return null;
  return { type: 'arc', closed: false, center: first, points: curvePoints(arc.sweep, arc.radius, t => [arc.cx + cos(arc.start + t) * arc.radius, arc.cy + sin(arc.start + t) * arc.radius]) };
}
/** A stroke that comes back to its start: an ellipse, a triangle, a rectangle or none of them. */
function closedShape(points) {
  const middle = [mean(points, p => p[0]), mean(points, p => p[1])], { turn, all, steps } = winding(points, middle), way = sign(turn);
  if (abs(turn) < TAU * .7 || abs(turn) > TAU * 1.35 || all > abs(turn) * 1.15) return null;
  // What runs past the start would count double.
  let around = 0; const over = steps.findIndex(step => (around += step) * way > TAU), loop = over < 0 ? points : points.slice(0, over + 1);
  const diagonal = hypot(max(...loop.map(p => p[0])) - min(...loop.map(p => p[0])), max(...loop.map(p => p[1])) - min(...loop.map(p => p[1])));
  // Four or three straight sides can be laid along a wobbly ellipse, so they have to fit clearly better.
  const off = ({ error, corners }) => corners ? error * 1.2 : error;
  const fits = [['ellipse', fitEllipse(loop)], ['triangle', fitTriangle(loop)], ['rectangle', fitRectangle(loop)]].filter(([, fit]) => fit).sort(([, a], [, b]) => off(a) - off(b));
  // The sides of a polygon can follow a round stroke closely. Its corners cannot.
  const found = fits.find(([, { corners }]) => !corners || corners.every(corner => min(...loop.map(p => distance(p, corner))) < diagonal * .13));
  if (!found || found[1].error > diagonal * .026) return null;
  const [type, fit] = found, [first] = points;
  // The clean shape starts where the hand did and goes the same way, so a brush that changes along the stroke keeps its look.
  if (type === 'ellipse') {
    const { cx, cy, rx, ry, angle } = fit, c = cos(angle), s = sin(angle), x = first[0] - cx, y = first[1] - cy, start = atan2((y * c - x * s) / ry, (x * c + y * s) / rx);
    if (min(rx, ry) < 1) return null;
    const outline = curvePoints(TAU * way, max(rx, ry), t => { const u = cos(start + t) * rx, v = sin(start + t) * ry; return [cx + u * c - v * s, cy + u * s + v * c]; });
    return { type, closed: true, center: [cx, cy], points: outline.slice(0, -1) };
  }
  const { corners } = fit, center = [mean(corners, p => p[0]), mean(corners, p => p[1])];
  if (winding([...corners, corners[0]], center).turn * way < 0) corners.reverse();
  const from = corners.map(corner => distance(corner, first)), start = from.indexOf(min(...from));
  return { type, closed: true, center, points: [...corners.slice(start), ...corners.slice(0, start)] };
}
/** A stroke without the trembling at its end, where the hand waits: all that is within `still` of the last point. */
function withoutWait(stroke, still) {
  const last = stroke.at(-1); let drawn = stroke.length;
  while (drawn && distance(stroke[drawn - 1], last) <= still) drawn--;
  return { drawn: [...stroke.slice(0, drawn), last], arrived: stroke[drawn] };
}
/**
 * Recognize a freehand stroke, a list of [x, y]. Returns `{ type, points, closed, center }`, where `points` are the ends of a
 * line, the corners of a triangle or rectangle, or points along an arc or ellipse, and `center` is the point that stays in
 * place when the shape is resized. The hand trembles while it waits, so what it left within `still` of the end is not part of
 * the shape. Null when the stroke is shorter than `least` or not clearly one of the five.
 */
export function recognizeShape(stroke, { least = 12, still = HOLD.still } = {}) {
  const { drawn } = withoutWait(stroke, still);
  if (drawn.length < 2 || !(pathLength(drawn) >= least)) return null;
  const points = smooth(resample(drawn, SAMPLES)), gap = distance(points[0], points.at(-1));
  return gap > pathLength(points) * .2 ? openShape(points) : closedShape(points);
}
/** The points to feed a brush stroke so it draws the shape, at most `step` apart with corners kept. */
export function shapePath(shape, step = 3) {
  const corners = shape.closed ? [...shape.points, shape.points[0]] : shape.points, out = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i], parts = max(1, ceil(distance(a, b) / step));
    for (let j = 1; j <= parts; j++) out.push([a[0] + (b[0] - a[0]) * j / parts, a[1] + (b[1] - a[1]) * j / parts]);
  }
  return out;
}

/** How long the hand has to stay still, in milliseconds, and how far it may tremble meanwhile, in CSS pixels. */
export const HOLD = { wait: 500, still: 6 };
/**
 * Tells when the pointer has stayed in one place for long enough. A hand that waits still moves a little, so the wait counts
 * from when the pointer came to where it is now, give or take `still`, and trembling there does not start it again.
 */
export function createHoldWatch({ wait, still } = HOLD) {
  let trail = [];
  return {
    /** The pointer is at (x, y). Returns the time at which the hand has held still for long enough if it stays there. */
    move(x, y, time) {
      trail.push({ x, y, time });
      let from = trail.length - 1;
      while (from && hypot(trail[from - 1].x - x, trail[from - 1].y - y) <= still) from--;
      // What came before can no longer count, because a pointer that went back there was away in between.
      trail = trail.slice(max(0, from - 1));
      return trail[min(from, 1)].time + wait;
    },
  };
}

/** The mean pressure and speed of the hand along a stroke of [x, y, pressure, time], for a shape that looks drawn the same way. */
function handling(stroke, still) {
  const { drawn, arrived } = withoutWait(stroke, still), length = pathLength(drawn), time = arrived[3] - stroke[0][3];
  const pressed = drawn.reduce((sum, p, i) => sum + (i ? distance(drawn[i - 1], p) * p[2] : 0), 0);
  return { pressure: length ? pressed / length : stroke[0][2], speed: length && time > 0 ? length / time : .4 };
}
// A brush that takes longer than this many milliseconds to paint the shape cannot follow the hand. It paints once the hand rests.
const SLOW = 40, REST = 120;
/**
 * The shape a stroke was snapped to, for as long as it is held. It takes the place of the stroke: move() follows the hand,
 * flush() paints what changed and end() lets go. The hand turns a line or arc around its start and the others around their
 * middle. `stroke` is what was drawn, `still` is how far the hand trembles, and `paint(points)` paints the points
 * [x, y, pressure, time] in place of what it painted before. While a slow brush waits for the hand to rest, `outline` has the
 * points of the shape to show instead. `again()` is called when that changes and when it is time for another flush().
 */
export function createHeldShape(shape, { stroke, still, paint, again }) {
  const { center } = shape, grip = stroke.at(-1), { pressure, speed } = handling(stroke, still), size = max(...shape.points.map(p => distance(p, center)));
  // The hand can be close to the middle of a flat shape. It then turns and resizes as if it held on further out, or a small move would do too much.
  const held = distance(grip, center), arm = held ? [0, 1].map(n => (grip[n] - center[n]) * max(1, size / 2 / held)) : [size, 0], reach = hypot(...arm);
  const rest = createHoldWatch({ wait: REST, still });
  let turn = [1, 0], waiting = true, cost = 0, due = 0, timer = 0;
  const placed = () => shape.points.map(([x, y]) => [center[0] + (x - center[0]) * turn[0] - (y - center[1]) * turn[1], center[1] + (x - center[0]) * turn[1] + (y - center[1]) * turn[0]]);
  function draw() {
    clearTimeout(timer); if (self.outline) { self.outline = null; again(); }
    if (!waiting) return;
    waiting = false;
    const from = performance.now();
    let time = 0, last;
    paint(shapePath({ ...shape, points: placed() }).map(p => { time += last ? distance(last, p) / speed : 0; last = p; return [...p, pressure, time]; }));
    cost = performance.now() - from;
  }
  const self = {
    outline: null, closed: shape.closed,
    move(x, y, _, time) {
      due = rest.move(x, y, time);
      const dx = x - grip[0], dy = y - grip[1], moved = hypot(dx, dy);
      // A trembling hand leaves the shape alone. Past that the shape catches up with the hand bit by bit, so it never jumps.
      const share = moved <= still ? 0 : min(1, (moved - still) * 1.5 / moved), ax = arm[0] + dx * share, ay = arm[1] + dy * share;
      const next = [(ax * arm[0] + ay * arm[1]) / reach ** 2, (ay * arm[0] - ax * arm[1]) / reach ** 2];
      if (hypot(...next) < .02 || next[0] === turn[0] && next[1] === turn[1]) return;
      turn = next; waiting = true;
    },
    flush() {
      const left = due - performance.now();
      if (!waiting || cost <= SLOW || left <= 0) { draw(); return; }
      self.outline = placed(); again();
      clearTimeout(timer); timer = setTimeout(again, left);
    },
    end: draw,
  };
  return self;
}
