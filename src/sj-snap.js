// Snap shapes: turn a freehand stroke into a clean line, polyline, polygon or ellipse.
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pathLength = (points, closed = false) => {
  let total = closed ? distance(points.at(-1), points[0]) : 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
};
/** Points spaced `step` apart along a path, so slow parts of a stroke do not weigh more. */
export function resample(points, step, closed = false) {
  const source = closed ? [...points, points[0]] : points, out = [source[0]];
  let carry = 0;
  for (let i = 1; i < source.length; i++) {
    const a = source[i - 1], b = source[i], length = distance(a, b);
    if (!length) continue;
    let at = step - carry;
    for (; at <= length; at += step) out.push([a[0] + (b[0] - a[0]) * at / length, a[1] + (b[1] - a[1]) * at / length]);
    carry = length - (at - step);
  }
  const last = source.at(-1);
  if (!closed && distance(out.at(-1), last) > step / 4) out.push(last);
  if (closed && out.length > 1 && distance(out.at(-1), out[0]) < step / 4) out.pop();
  return out;
}
const segmentDistance = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], span = dx * dx + dy * dy;
  const t = span ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / span)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
};
// Ramer-Douglas-Peucker: the corners of an open path.
function simplify(points, tolerance) {
  const keep = new Uint8Array(points.length), stack = [[0, points.length - 1]];
  keep[0] = keep[points.length - 1] = 1;
  while (stack.length) {
    const [from, to] = stack.pop();
    let worst = 0, index = -1;
    for (let i = from + 1; i < to; i++) {
      const d = segmentDistance(points[i], points[from], points[to]);
      if (d > worst) { worst = d; index = i; }
    }
    if (worst > tolerance) { keep[index] = 1; stack.push([from, index], [index, to]); }
  }
  return points.filter((_, i) => keep[i]);
}
function corners(points, tolerance) {
  // Start a closed path at the point farthest from its centre, which is always a corner of a polygon.
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length, cy = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  let start = 0;
  for (let i = 1; i < points.length; i++) if (distance(points[i], [cx, cy]) > distance(points[start], [cx, cy])) start = i;
  const loop = [...points.slice(start), ...points.slice(0, start), points[start]];
  return prune(simplify(loop, tolerance).slice(0, -1), tolerance, true);
}
// Drop corners that sit almost on the line between their neighbours.
function prune(shape, tolerance, closed) {
  const out = shape.slice();
  for (let changed = true; changed && out.length > 3;) {
    changed = false;
    for (let i = closed ? 0 : 1; i < out.length - (closed ? 0 : 1); i++) {
      if (segmentDistance(out[i], out.at(i - 1), out[(i + 1) % out.length]) < tolerance * 1.4) { out.splice(i, 1); changed = true; break; }
    }
  }
  return out;
}
function fitEllipse(points) {
  const n = points.length, cx = points.reduce((sum, p) => sum + p[0], 0) / n, cy = points.reduce((sum, p) => sum + p[1], 0) / n;
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of points) { xx += (x - cx) ** 2; yy += (y - cy) ** 2; xy += (x - cx) * (y - cy); }
  let angle = Math.atan2(2 * xy, xx - yy) / 2;
  const spread = Math.hypot(xx - yy, 2 * xy) / (xx + yy || 1), quarter = Math.PI / 2, snapped = Math.round(angle / quarter) * quarter;
  // A near circle has no meaningful direction, and a nearly level or upright ellipse is drawn level or upright.
  if (spread < .12 || Math.abs(angle - snapped) < .14) angle = 0;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, y] of points) {
    const u = (x - cx) * cos + (y - cy) * sin, v = (y - cy) * cos - (x - cx) * sin;
    minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  const rx = (maxU - minU) / 2, ry = (maxV - minV) / 2, ou = (minU + maxU) / 2, ov = (minV + maxV) / 2;
  if (rx < 2 || ry < 2) return null;
  let error = 0;
  for (const [x, y] of points) {
    const u = (x - cx) * cos + (y - cy) * sin - ou, v = (y - cy) * cos - (x - cx) * sin - ov;
    error += Math.abs(Math.hypot(u / rx, v / ry) - 1);
  }
  const round = Math.abs(rx - ry) / Math.max(rx, ry) < .12, r = (rx + ry) / 2;
  return { error: error / n, cx: cx + ou * cos - ov * sin, cy: cy + ou * sin + ov * cos, rx: round ? r : rx, ry: round ? r : ry, angle };
}
// Least squares circle through an open path, returned as the arc from its first point to its last.
function fitArc(points) {
  const n = points.length, mx = points.reduce((sum, p) => sum + p[0], 0) / n, my = points.reduce((sum, p) => sum + p[1], 0) / n;
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const [x, y] of points) {
    const u = x - mx, v = y - my;
    suu += u * u; svv += v * v; suv += u * v; suuu += u ** 3; svvv += v ** 3; suvv += u * v * v; svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-9) return null;
  const a = (suuu + suvv) / 2, b = (svvv + svuu) / 2, uc = (a * svv - b * suv) / det, vc = (b * suu - a * suv) / det;
  const cx = mx + uc, cy = my + vc, radius = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  let error = 0, sweep = 0, previous = Math.atan2(points[0][1] - cy, points[0][0] - cx);
  const start = previous;
  for (const [x, y] of points) {
    error += Math.abs(Math.hypot(x - cx, y - cy) - radius);
    const angle = Math.atan2(y - cy, x - cx);
    let turn = angle - previous;
    if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
    sweep += turn; previous = angle;
  }
  return { error: error / n, cx, cy, radius, start, sweep };
}
const meanDistance = (points, shape, closed) => {
  let total = 0;
  for (const p of points) {
    let best = Infinity;
    for (let i = closed ? 0 : 1; i < shape.length; i++) best = Math.min(best, segmentDistance(p, shape.at(i - 1), shape[i]));
    total += best;
  }
  return total / points.length;
};
// A four cornered shape whose sides are nearly level and upright becomes a rectangle.
function squareUp(shape) {
  if (shape.length !== 4) return shape;
  const level = (a, b) => { const angle = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) % (Math.PI / 2); return Math.min(angle, Math.PI / 2 - angle) < .22; };
  if (!shape.every((p, i) => level(p, shape[(i + 1) % 4]))) return shape;
  const xs = shape.map(p => p[0]).sort((a, b) => a - b), ys = shape.map(p => p[1]).sort((a, b) => a - b);
  const left = (xs[0] + xs[1]) / 2, right = (xs[2] + xs[3]) / 2, top = (ys[0] + ys[1]) / 2, bottom = (ys[2] + ys[3]) / 2;
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  return shape.map(([x, y]) => [x < cx ? left : right, y < cy ? top : bottom]);
}
/**
 * Recognize a freehand stroke. Returns `{ type, points, closed }`, where `points` are the corners of a line,
 * polyline or polygon, or the outline of an ellipse, or null when the stroke is too small or unclear.
 */
export function recognizeShape(stroke) {
  if (!Array.isArray(stroke) || stroke.length < 2) return null;
  const length = pathLength(stroke);
  if (!(length >= 12)) return null;
  const points = resample(stroke, length / 96), first = points[0], last = points.at(-1), gap = distance(first, last);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const diagonal = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (gap > length * .22) {
    if (gap > length * .93) return { type: 'line', points: [first, last], closed: false };
    const path = prune(simplify(points, diagonal * .07), diagonal * .07, false), arc = fitArc(points);
    const cornered = path.length <= 6 ? meanDistance(points, path, false) : Infinity;
    if (arc && Math.abs(arc.sweep) > .5 && Math.abs(arc.sweep) < Math.PI * 1.9 && arc.error < arc.radius * .06 && arc.error < cornered * .8) {
      const steps = Math.max(8, Math.min(360, Math.ceil(Math.abs(arc.sweep) * arc.radius / 3))), outline = [];
      for (let i = 0; i <= steps; i++) { const t = arc.start + arc.sweep * i / steps; outline.push([arc.cx + Math.cos(t) * arc.radius, arc.cy + Math.sin(t) * arc.radius]); }
      return { type: 'arc', points: outline, closed: false };
    }
    return path.length <= 6 ? { type: 'polyline', points: path, closed: false } : null;
  }
  const loop = resample(points, length / 96, true), ellipse = fitEllipse(loop), shape = corners(loop, diagonal * .07);
  const polygonal = shape.length >= 3 && shape.length <= 6;
  const rounder = ellipse && (!polygonal || ellipse.error * (ellipse.rx + ellipse.ry) / 2 < meanDistance(loop, shape, true) * 1.25);
  if (rounder) {
    if (ellipse.error > .2) return null;
    const outline = [], cos = Math.cos(ellipse.angle), sin = Math.sin(ellipse.angle);
    const steps = Math.max(24, Math.min(360, Math.ceil(Math.PI * (ellipse.rx + ellipse.ry) / 3)));
    for (let i = 0; i < steps; i++) {
      const t = i / steps * Math.PI * 2, u = Math.cos(t) * ellipse.rx, v = Math.sin(t) * ellipse.ry;
      outline.push([ellipse.cx + u * cos - v * sin, ellipse.cy + u * sin + v * cos]);
    }
    return { type: 'ellipse', points: outline, closed: true };
  }
  if (shape.length < 3 || shape.length > 6) return null;
  const type = shape.length === 3 ? 'triangle' : shape.length === 4 ? 'quad' : 'polygon';
  return { type, points: squareUp(shape), closed: true };
}
/** The points to feed a brush stroke so it draws the shape, spaced `step` apart with corners kept. */
export function shapePath(shape, step = 3) {
  const corners = shape.closed ? [...shape.points, shape.points[0]] : shape.points, out = [];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i], parts = Math.max(1, Math.ceil(distance(a, b) / step));
    for (let j = i === 1 ? 0 : 1; j <= parts; j++) out.push([a[0] + (b[0] - a[0]) * j / parts, a[1] + (b[1] - a[1]) * j / parts]);
  }
  return out;
}
