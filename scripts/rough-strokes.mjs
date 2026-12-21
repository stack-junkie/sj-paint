// Simulated freehand strokes for the checks of Snap shapes. Each is a list of [x, y, time], as the pointer of an unsteady hand
// would leave it: wandering sides, rounded corners, ends that do not meet, whole pixels, and a hand that trembles while it waits.
const TAU = Math.PI * 2;
/** Numbers from 0 to 1 that repeat for a seed. */
export function chance(seed) {
  let state = seed * 48271 % 2147483647 || 1;
  return () => (state = state * 48271 % 2147483647) / 2147483647;
}
const lengthOf = points => points.slice(1).reduce((total, p, i) => total + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
/** The way along a list of points, as a function of a share from 0 to 1. */
function along(points) {
  const total = lengthOf(points);
  return share => {
    let left = Math.min(1, Math.max(0, share)) * total;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]], step = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (left <= step && step) return [a[0] + (b[0] - a[0]) * left / step, a[1] + (b[1] - a[1]) * left / step];
      left -= step;
    }
    return points.at(-1);
  };
}
const around = (cx, cy, rx, ry, turn, from, sweep) => Array.from({ length: 181 }, (_, i) => {
  const t = from + sweep * i / 180, u = Math.cos(t) * rx, v = Math.sin(t) * ry;
  return [cx + u * Math.cos(turn) - v * Math.sin(turn), cy + u * Math.sin(turn) + v * Math.cos(turn)];
});
/** What the hand means to draw, about the middle (0, 0) and about `size` across. `mess` is how careless the hand is, 0 to 1. */
function plan(kind, size, random, mess) {
  const way = random() < .5 ? -1 : 1, start = random() * TAU, vary = amount => (random() * 2 - 1) * amount * mess, half = size / 2;
  // A loop that stops short of its start or runs past it.
  const over = TAU * (1 + vary(.1));
  const polygon = corners => {
    const moved = corners.map(([x, y]) => [x + vary(size * .07), y + vary(size * .07)]), first = Math.floor(random() * moved.length);
    const loop = Array.from({ length: moved.length }, (_, i) => moved[(first + way * i + moved.length * 4) % moved.length]);
    return [...loop, [loop[0][0] + vary(size * .1), loop[0][1] + vary(size * .1)]];
  };
  const turned = (points, angle) => points.map(([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]);
  if (kind === 'line') return turned([[-half, 0], [0, vary(size * .03)], [half, 0]], start);
  if (kind === 'arc') return around(0, 0, half, half, 0, start, way * (1.2 + random() * 3));
  if (kind === 'ellipse') return around(0, 0, half, half * (.35 + random() * .65), random() * Math.PI, start, way * over);
  if (kind === 'triangle') {
    const base = random() < .5 ? [[-half, half * .8], [half, half * .8], [half * (random() * 1.6 - .8), -half * .8]] : [[-half, half * .7], [half, half * .7], [-half, -half * .7]];
    return polygon(turned(base, start));
  }
  if (kind === 'rectangle') { const tall = half * (.35 + random() * .65); return polygon(turned([[-half, -tall], [half, -tall], [half, tall], [-half, tall]], random() < .6 ? vary(.1) : start)); }
  if (kind === 'corner') { const open = 1.05 + random() * 1.05, arm = half * (.8 + random() * .6); return turned([[arm, 0], [0, 0], [Math.cos(open) * half * 1.2, Math.sin(open) * half * 1.2]].map(([x, y]) => [x + vary(size * .04), y + vary(size * .04)]), start); }
  if (kind === 'bent line') {
    // Three to five straight parts, each at a clear angle to the one before.
    const parts = 3 + Math.floor(random() * 3), points = [[0, 0]]; let angle = start, side = way;
    for (let i = 0; i < parts; i++) { const step = size * (.45 + random() * .4), [x, y] = points.at(-1); points.push([x + Math.cos(angle) * step, y + Math.sin(angle) * step]); angle += side * (.8 + random() * .9); side = -side; }
    return points;
  }
  // A diamond, a trapezoid, a slanted box and a kite, with corners about 30 degrees from square. Nearer to square they cannot be told from a careless rectangle.
  if (kind === 'uneven four-sided') return polygon(turned([
    [[0, -half * .55], [half, 0], [0, half * .55], [-half, 0]], [[-half * .45, -half * .5], [half * .45, -half * .5], [half, half * .5], [-half, half * .5]],
    [[-half * .45, -half * .45], [half, -half * .45], [half * .45, half * .45], [-half, half * .45]], [[0, -half * .7], [half * .4, 0], [0, half], [-half * .4, 0]],
  ][Math.floor(random() * 4)], start));
  if (kind === 'pentagon' || kind === 'hexagon') { const sides = kind === 'pentagon' ? 5 : 6, flat = .75 + random() * .25; return polygon(turned(Array.from({ length: sides }, (_, i) => [Math.cos(i * TAU / sides) * half, Math.sin(i * TAU / sides) * half * flat]), start)); }
  // Strokes that are no shape.
  if (kind === 'zigzag') { const turns = 8 + Math.floor(random() * 6); return turned(Array.from({ length: turns }, (_, i) => [-half + size * i / (turns - 1), (i % 2 ? 1 : -1) * half * (.3 + random() * .5)]), start); }
  if (kind === 'hatching') { const rows = 6 + Math.floor(random() * 8); return turned(Array.from({ length: rows * 2 }, (_, i) => [((i + 1 >> 1) % 2 ? 1 : -1) * half * (.7 + random() * .3), -half + size * i / (rows * 2)]), start); }
  if (kind === 'scribble') { const [a, b, c, d] = [1, 2, 3, 4].map(() => 2 + random() * 5); return Array.from({ length: 300 }, (_, i) => { const t = i / 300 * TAU; return [half * (.6 * Math.sin(a * t) + .4 * Math.cos(b * t + 1)), half * (.6 * Math.cos(c * t) + .4 * Math.sin(d * t + 2))]; }); }
  if (kind === 'doodle') { const parts = Array.from({ length: 5 }, (_, i) => [i + .5 + random(), random() * TAU, random() * TAU, half / (i + 1.5)]); return Array.from({ length: 300 }, (_, i) => [1, 2].map(n => parts.reduce((sum, part) => sum + Math.sin(i / 299 * part[0] * TAU + part[n]) * part[3], 0))); }
  if (kind === 'wave') { const turns = 1.5 + random() * 4; return turned(Array.from({ length: 200 }, (_, i) => [-half + size * i / 199, half * .35 * Math.sin(i / 199 * turns * TAU)]), start); }
  if (kind === 'spiral') { const turns = 2 + random() * 3; return Array.from({ length: 300 }, (_, i) => { const t = i / 299; return [half * t * Math.cos(start + way * t * turns * TAU), half * t * Math.sin(start + way * t * turns * TAU)]; }); }
  if (kind === 'figure eight') return turned(Array.from({ length: 200 }, (_, i) => { const t = i / 199 * over; return [half * Math.sin(t), half * .5 * Math.sin(2 * t)]; }), start);
  if (kind === 'letter S') return turned([...around(0, -half / 2, half / 2, half / 2, 0, -.5, -Math.PI * 1.15), ...around(0, half / 2, half / 2, half / 2, 0, -Math.PI / 2, Math.PI * 1.15)], start);
  if (kind === 'star') return polygon(Array.from({ length: 10 }, (_, i) => [Math.cos(i * TAU / 10) * half * (i % 2 ? .42 : 1), Math.sin(i * TAU / 10) * half * (i % 2 ? .42 : 1)]));
  if (kind === 'heart') return turned(Array.from({ length: 200 }, (_, i) => { const t = i / 199 * TAU; return [half * Math.sin(t) ** 3, -half * (.81 * Math.cos(t) - .31 * Math.cos(2 * t) - .125 * Math.cos(3 * t) - .0625 * Math.cos(4 * t))]; }), start);
  throw new Error(`Unknown stroke: ${kind}`);
}
export const ROUGH_SHAPES = ['line', 'arc', 'ellipse', 'triangle', 'rectangle'];
/** The other strokes that snap, with the type they are recognized as. */
export const CORNERED_SHAPES = { corner: 'polyline', 'bent line': 'polyline', 'uneven four-sided': 'quad', pentagon: 'polygon', hexagon: 'polygon' };
export const OTHER_STROKES = ['zigzag', 'hatching', 'scribble', 'doodle', 'wave', 'spiral', 'figure eight', 'letter S', 'star', 'heart'];
/** One rough stroke about the middle (cx, cy), with the hand held still at its end for `hold` milliseconds. */
export function roughStroke(kind, { seed = 1, size = 200, cx = 0, cy = 0, mess = 1, hold = 500, tremble = 1 } = {}) {
  const random = chance(seed), at = along(plan(kind, size, random, mess)), total = lengthOf(Array.from({ length: 200 }, (_, i) => at(i / 199)));
  const waves = Array.from({ length: 4 }, (_, i) => [(i + 1) * (.6 + random() * .8), random() * TAU, random() * TAU, size * .012 * mess / Math.sqrt(i + 1)]);
  const soft = .012 * mess, count = Math.max(12, Math.round(total / (2.5 + random() * 5))), points = [];
  for (let i = 0; i <= count; i++) {
    // The hand starts and ends slowly.
    const t = i / count, share = t * t * (3 - 2 * t) * .6 + t * .4;
    // Corners are cut a little.
    let x = 0, y = 0; for (const off of [-1, -.5, 0, .5, 1]) { const p = at(share + off * soft * Math.min(1, share / soft, (1 - share) / soft)); x += p[0] / 5; y += p[1] / 5; }
    for (const [pace, px, py, height] of waves) { x += Math.sin(share * pace * TAU + px) * height; y += Math.sin(share * pace * TAU + py) * height; }
    points.push([Math.round(cx + x + (random() - .5) * tremble), Math.round(cy + y + (random() - .5) * tremble), i * 8]);
  }
  const [x, y, time] = points.at(-1);
  for (let passed = 16; passed < hold; passed += 16) points.push([x + Math.round((random() * 2 - 1) * tremble), y + Math.round((random() * 2 - 1) * tremble), time + passed]);
  return points;
}
