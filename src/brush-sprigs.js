// Sprig brushes: small drawn pieces that grow a plant, a flock or a chain along a stroke.
import { randomSource } from './brushes.js';
import { makeSurface } from './stroke-surfaces.js';
import { clamp } from './math.js';
import { hexToRgb } from './hex-color.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
// Artwork is drawn in a frame where 1 is half the brush size, the stroke runs along x and the sprig leans toward y.
const VARIANTS = 8;
// Light falls from the upper right of the picture, whichever way the stroke runs.
const LIGHT = [0.55, -0.835];

/** An sRGB hex color as OKLCH, where equal steps of lightness look equal. */
function oklch(hex) {
  const [r, g, b] = hexToRgb(hex, 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, n = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, n), h: ((Math.atan2(n, a) * 180) / Math.PI + 360) % 360 };
}
const hueGap = (from, to) => ((to - from + 540) % 360) - 180;

/**
 * The colors of one drawing. `lit` is 1 on the side facing the light, -1 on the far side and 0 between them.
 * Every tone comes from the primary color, or from the palette for leaves and petals when one is sampled.
 */
function inks(color, { palette, lit, hue, random }) {
  const base = oklch(color), gray = base.c < 0.02;
  base.h += hue;
  // Black and white still need room for a lighter and a darker tone.
  const mid = { ...base, l: clamp(base.l, 0.33, 0.84) };
  const css = ({ l, c, h }, alpha = 1) => `oklch(${clamp(l, 0, 1).toFixed(4)} ${Math.max(0, c).toFixed(4)} ${h.toFixed(1)}${alpha < 1 ? ` / ${alpha.toFixed(3)}` : ''})`;
  // Lighter leaves turn a little toward yellow and darker ones away from it, as they do in daylight.
  const tone = (of, step) => ({ l: of.l + step * 0.14, c: of.c * (1 - Math.max(0, step) * 0.08), h: of.h + (gray ? 0 : clamp(hueGap(of.h, 105), -7, 7) * step) });
  const step = () => {
    const at = random() * 0.8 + 0.1 + lit * 0.28;
    return at < 0.34 ? -1 : at < 0.64 ? 0 : 1;
  };
  const sampled = () => {
    const [darker, lighter] = [0, 1].map(() => oklch(palette[Math.floor(random() * palette.length)])).sort((a, b) => a.l - b.l);
    return lit > 0 || (!lit && random() < 0.5) ? lighter : darker;
  };
  const pick = of => palette ? sampled() : tone(of, step() * (0.8 + random() * 0.4));
  const foliage = { l: clamp(mid.l - 0.14, 0.36, 0.6), c: gray ? 0 : clamp(base.c * 0.75, 0.04, 0.11), h: 138 };
  return {
    css, mid,
    /** One leaf or petal. `turn` is how many degrees its hue may stray. */
    leaf: (turn = 0) => {
      const made = pick(mid), stray = (random() * 2 - 1) * turn;
      return { ...made, h: made.h + (gray && !palette ? 0 : stray) };
    },
    /** Leaves beside flowers that already use the primary color. */
    green: () => pick(foliage),
    stem: { l: clamp(mid.l * 0.62, 0.24, 0.46), c: gray ? 0.008 : clamp(base.c * 0.5, 0.045, 0.075), h: gray ? 40 : base.h + hueGap(base.h, 32) * 0.86 },
    shift: (of, l, c = 0, h = 0) => ({ l: of.l + l, c: of.c + (gray && !palette ? 0 : c), h: of.h + h }),
  };
}

// --- Shapes, with the stalk at 0,0 and the tip at 1,0 ---

const shape = draw => {
  let path;
  return () => {
    if (!path) { path = new Path2D(); draw(path); path.closePath(); }
    return path;
  };
};
/** Pointed lobes joined by notches. Both lists run from the back of one side to the front; the other side mirrors them. */
const lobed = (tips, notches, bulge) => shape(path => {
  const points = [[0.03, 0.01]];
  tips.forEach((tip, i) => { points.push(tip); if (notches[i]) points.push(notches[i]); });
  const edge = (from, to, rise) => {
    const dx = to[0] - from[0], dy = to[1] - from[1];
    path.quadraticCurveTo((from[0] + to[0]) / 2 - dy * rise, (from[1] + to[1]) / 2 + dx * rise, to[0], to[1]);
  };
  const back = points.map(([x, y]) => [x, -y]).reverse();
  path.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) edge(points[i - 1], points[i], bulge);
  for (let i = 1; i < back.length; i++) edge(back[i - 1], back[i], bulge);
});
const IVY = [
  lobed([[-0.2, 0.36], [0.4, 0.62], [1, 0]], [[0.13, 0.36], [0.55, 0.27]], 0.1),
  lobed([[-0.14, 0.4], [0.5, 0.56], [1, 0]], [[0.16, 0.4], [0.62, 0.24]], 0.12),
  lobed([[-0.24, 0.26], [0.3, 0.6], [1.04, 0]], [[0.06, 0.32], [0.48, 0.24]], 0.12),
];
const MAPLE = [
  lobed([[-0.16, 0.3], [0.02, 0.62], [0.16, 0.54], [0.46, 0.72], [0.54, 0.46], [0.78, 0.2], [1, 0]], [[0.02, 0.3], [0.11, 0.5], [0.2, 0.36], [0.46, 0.52], [0.52, 0.17], [0.8, 0.11]], 0.04),
  lobed([[-0.1, 0.36], [0.2, 0.7], [0.3, 0.52], [0.62, 0.58], [0.72, 0.2], [1.02, 0]], [[0.06, 0.34], [0.28, 0.58], [0.34, 0.3], [0.56, 0.18], [0.78, 0.1]], 0.05),
];
const OAK = shape(path => {
  const side = [[0.04, 0.05], [0.2, 0.2], [0.27, 0.1], [0.42, 0.31], [0.5, 0.14], [0.66, 0.33], [0.74, 0.14], [0.9, 0.2], [1, 0]];
  path.moveTo(0, 0);
  path.lineTo(...side[0]);
  for (let i = 1; i < side.length; i++) path.bezierCurveTo(side[i - 1][0], side[i - 1][1] + 0.09, side[i][0] - 0.02, side[i][1] + 0.09, ...side[i]);
  for (let i = side.length - 1; i > 0; i--) path.bezierCurveTo(side[i][0] - 0.02, -side[i][1] - 0.09, side[i - 1][0], -side[i - 1][1] - 0.09, side[i - 1][0], -side[i - 1][1]);
});
const OVATE = shape(path => { path.moveTo(0, 0); path.bezierCurveTo(0.12, 0.34, 0.6, 0.4, 1, 0); path.bezierCurveTo(0.6, -0.4, 0.12, -0.34, 0, 0); });
const LANCE = shape(path => { path.moveTo(0, 0); path.bezierCurveTo(0.22, 0.2, 0.62, 0.2, 1, 0); path.bezierCurveTo(0.62, -0.2, 0.22, -0.2, 0, 0); });
const COIN = shape(path => { path.moveTo(0, 0); path.bezierCurveTo(0.02, 0.5, 0.78, 0.62, 1, 0.04); path.bezierCurveTo(0.86, -0.6, 0.06, -0.52, 0, 0); });
const TOOTHED = shape(path => {
  const at = (t, side) => [t, side * 0.36 * Math.sin(Math.PI * t ** 0.8)];
  path.moveTo(0, 0);
  for (const side of [1, -1]) for (let i = 1; i <= 7; i++) {
    const [x, y] = at(side > 0 ? i / 7 : 1 - i / 7, side);
    path.lineTo(x - side * 0.015, y + (i < 7 ? side * 0.05 : 0));
    path.lineTo(x + 0.012, y);
  }
});
const PETAL = shape(path => {
  path.moveTo(0, 0);
  path.bezierCurveTo(0.1, 0.42, 0.62, 0.56, 0.98, 0.2);
  path.quadraticCurveTo(0.96, 0.08, 0.87, 0);
  path.quadraticCurveTo(0.96, -0.08, 0.98, -0.2);
  path.bezierCurveTo(0.62, -0.56, 0.1, -0.42, 0, 0);
});

/** Drawing helpers bound to one sprite. `px` is how many pixels one unit covers, so fine lines never vanish. */
function artist(c, ink, random, px) {
  const { css, shift } = ink, hair = 1 / px;
  const rand = (low, high) => low + (high - low) * random();
  function at(x, y, angle, sx, sy, draw) {
    c.save();
    c.translate(x, y); c.rotate(angle); c.scale(sx, sy);
    draw();
    c.restore();
  }
  function trace(points) {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  }
  function line(points, width, color, alpha = 1) {
    c.strokeStyle = css(color, alpha); c.lineWidth = Math.max(width, hair * 0.55);
    trace(points); c.stroke();
  }
  /** A smooth line through points. */
  function through(points, width, color, alpha = 1) {
    c.strokeStyle = css(color, alpha); c.lineWidth = Math.max(width, hair * 0.55);
    c.beginPath(); c.moveTo(...points[0]);
    for (let i = 1; i < points.length - 1; i++) c.quadraticCurveTo(...points[i], (points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2);
    c.lineTo(...points.at(-1)); c.stroke();
  }
  function oval(x, y, a, b, angle, color, alpha = 1) {
    c.fillStyle = css(color, alpha);
    c.beginPath(); c.ellipse(x, y, a, b, angle, 0, TAU); c.fill();
  }
  function fill(points, color, alpha = 1) {
    c.fillStyle = css(color, alpha);
    trace(points); c.closePath(); c.fill();
  }
  /** Line a shape in the frame it was drawn in. `size` is the scale of that frame. */
  function rim(path, color, alpha, size = 1) {
    c.lineJoin = 'round'; c.strokeStyle = css(color, alpha); c.lineWidth = Math.max(0.012, (0.7 * hair) / size);
    c.stroke(path);
  }
  /** A shadow on what this sprite has already painted, so one leaf lies on the next without smudging the picture. */
  function shade(path, alpha = 0.3) {
    c.save();
    c.globalCompositeOperation = 'source-atop'; c.translate(-0.03, 0.06); c.scale(1.07, 1.07);
    c.fillStyle = css({ l: 0.18, c: 0.03, h: ink.mid.h }, alpha); c.fill(path);
    c.restore();
  }
  function blend(gradient, stops) {
    for (const [share, color] of stops) gradient.addColorStop(share, css(color));
    return gradient;
  }
  /** One leaf with a lit and a shaded half, veins and a thin dark edge. */
  function leaf(path, x, y, angle, size, color, { wide = 1, veins = [], gloss = 0.05 } = {}) {
    const unit = size * px;
    at(x, y, angle, size, size * wide, () => {
      shade(path);
      c.fillStyle = blend(c.createLinearGradient(0, 0, 1, 0), [[0, shift(color, -0.06)], [0.45, shift(color, gloss)], [1, shift(color, -0.01)]]);
      c.fill(path);
      c.save(); c.clip(path);
      // The half that faces away from the light once the leaf is turned.
      c.fillStyle = css(shift(color, -0.13), 0.55); c.fillRect(-0.4, Math.cos(angle) >= 0 ? 0 : -1, 1.6, 1);
      c.restore();
      if (unit > 7) {
        const thin = 0.75 / unit;
        c.lineCap = 'round'; c.strokeStyle = css(shift(color, 0.17, -0.01), unit > 14 ? 0.85 : 0.55);
        c.lineWidth = Math.max(0.026, thin);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0.9, 0); c.stroke();
        if (unit > 13 && veins.length) {
          c.lineWidth = Math.max(0.015, thin * 0.75); c.beginPath();
          for (const [ax, ay, bx, by] of veins) for (const side of [1, -1]) {
            c.moveTo(ax, ay * side); c.quadraticCurveTo((ax + bx) / 2 + 0.03, ((ay + by) / 2) * side, bx, by * side);
          }
          c.stroke();
        }
      }
      rim(path, shift(color, -0.2), 0.5, size);
    });
  }
  /** A tapering stem. Returns the point and direction a share of the way along it. */
  function twig(x0, y0, x1, y1, bend, w0, w1, color = ink.stem) {
    const dx = x1 - x0, dy = y1 - y0, mx = (x0 + x1) / 2 - dy * bend, my = (y0 + y1) / 2 + dx * bend;
    const along = t => ({ x: (1 - t) ** 2 * x0 + 2 * t * (1 - t) * mx + t * t * x1, y: (1 - t) ** 2 * y0 + 2 * t * (1 - t) * my + t * t * y1,
      a: Math.atan2((1 - t) * (my - y0) + t * (y1 - my), (1 - t) * (mx - x0) + t * (x1 - mx)) });
    const edge = side => Array.from({ length: 11 }, (_, i) => {
      const p = along(i / 10), w = (side * Math.max(mix(w0, w1, i / 10), hair * 0.5)) / 2;
      return [p.x - Math.sin(p.a) * w, p.y + Math.cos(p.a) * w];
    });
    fill([...edge(1), ...edge(-1).reverse()], color);
    if (w0 * px > 2.4) { c.lineCap = 'round'; line(edge(-0.5), w0 * 0.22, shift(color, 0.16), 0.8); }
    return along;
  }
  return { c, ink, css, shift, px, hair, rand, at, line, through, oval, fill, rim, shade, blend, leaf, twig };
}

// --- Artwork. `v` is the number of the sprig, 0 to 7. ---

const IVY_VEINS = [[0.02, 0, 0.36, 0.52], [0.02, 0, -0.1, 0.28], [0.36, 0, 0.6, 0.14], [0.56, 0, 0.76, 0.1]];
const LEAF_VEINS = [[0.14, 0, 0.36, 0.2], [0.32, 0, 0.56, 0.2], [0.5, 0, 0.73, 0.15], [0.67, 0, 0.86, 0.08]];
const MAPLE_VEINS = [[0.03, 0, 0.44, 0.62], [0.03, 0, 0.02, 0.5], [0.03, 0, -0.1, 0.24], [0.5, 0, 0.72, 0.17]];

function ivy(a, v) {
  const { ink, rand, twig, leaf } = a, count = [4, 5, 3, 6, 5, 4, 6, 5][v], leaves = [];
  const main = twig(-0.04, 0, rand(1.05, 1.4), [0.3, 0.55, 0.15, 0.7, 0.4, 0.75, 0.25, 0.5][v], rand(-0.16, 0.16), 0.062, 0.026);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.35) / count, p = main(t), side = (i + v) % 2 ? -1 : 1, away = p.a + side * rand(0.6, 1.15), stalk = rand(0.14, 0.3);
    const x = p.x + Math.cos(away) * stalk, y = p.y + Math.sin(away) * stalk;
    twig(p.x, p.y, x, y, side * 0.15, 0.03, 0.02);
    leaves.push([x, y, away + side * rand(-0.25, 0.45), mix(0.66, 0.43, t) * rand(0.86, 1.12)]);
  }
  const end = main(1);
  if (v % 3 === 1) a.through(Array.from({ length: 14 }, (_, i) => {
    const r = 0.16 * (1 - i / 16), turn = end.a - 0.6 + i * 0.55;
    return [end.x + 0.1 + Math.cos(turn) * r, end.y + 0.1 + Math.sin(turn) * r];
  }), 0.016, ink.stem);
  leaves.push([end.x, end.y, end.a + rand(-0.3, 0.3), rand(0.4, 0.52)]);
  leaves.forEach(([x, y, angle, size], i) => leaf(IVY[(i + v) % 3](), x, y, angle, size, ink.leaf(4), { wide: rand(0.72, 1.02), veins: IVY_VEINS }));
}

function blossom(a, x, y, size, turn, squash) {
  const { c, ink, css, shift, at, px, rand } = a, unit = size * px;
  const base = ink.leaf(3), petal = { ...base, l: Math.min(0.97, mix(base.l, 0.93, 0.5)), c: base.c * 0.62 }, deep = shift(ink.mid, -0.06, 0.04);
  at(x, y, turn, size, size * squash, () => {
    for (const i of [0, 2, 4, 1, 3]) at(0, 0, (i * TAU) / 5 + rand(-0.06, 0.06), 1, rand(0.92, 1.08), () => {
      const path = PETAL();
      a.shade(path, 0.16);
      c.fillStyle = a.blend(c.createLinearGradient(0, 0, 1, 0), [[0, deep], [0.28, shift(petal, -0.05, 0.03)], [0.75, petal], [1, shift(petal, -0.03, 0.02)]]);
      c.fill(path); a.rim(path, shift(deep, -0.05), 0.5, size);
      if (unit > 16) {
        c.strokeStyle = css(deep, 0.28); c.lineWidth = 0.016; c.beginPath();
        for (const s of [-0.16, 0, 0.16]) { c.moveTo(0.2, s * 0.3); c.quadraticCurveTo(0.5, s * 1.4, 0.76, s * 1.5); }
        c.stroke();
      }
    });
    const core = shift(ink.mid, -0.22, 0.04), pollen = { l: 0.86, c: deep.c < 0.05 ? 0.01 : 0.12, h: 85 };
    a.oval(0, 0, 0.1, 0.1, 0, core, 0.9);
    if (unit > 9) for (let i = 0; i < 9; i++) {
      const q = (i * TAU) / 9 + 0.2, r = 0.3 + (i % 3) * 0.06;
      a.line([[0, 0], [Math.cos(q) * r, Math.sin(q) * r]], 0.022, core, 0.75);
      a.oval(Math.cos(q) * r, Math.sin(q) * r, 0.045, 0.045, 0, pollen);
    }
  });
}
function cherry(a, v) {
  const { ink, rand, twig, oval, leaf, shift } = a, wood = shift(ink.stem, -0.03);
  const main = twig(-0.05, 0, rand(1.15, 1.45), [0.35, 0.1, 0.6, 0.25, 0.5, 0.15, 0.7, 0.4][v], rand(-0.18, 0.18), 0.1, 0.035, wood);
  for (const t of [0.25, 0.55, 0.8]) { const p = main(t); oval(p.x, p.y, 0.055, 0.045, p.a, wood); }
  const fork = main(0.4), spur = twig(fork.x, fork.y, fork.x + 0.45, fork.y - [0.45, 0.3, 0.5, 0.2, 0.4, 0.55, 0.35, 0.5][v], 0.12, 0.055, 0.025, wood);
  for (const [t, turn] of [[0.62, 0.95], [0.95, -0.5]]) { const p = main(t); leaf(OVATE(), p.x, p.y, p.a + turn, rand(0.3, 0.4), ink.green(), { wide: 0.75, veins: LEAF_VEINS }); }
  for (const p of [main(1), spur(1)]) for (const turn of [-0.35, 0.3]) {
    const q = p.a + turn, dx = Math.cos(q), dy = Math.sin(q), x = p.x + dx * 0.2, y = p.y + dy * 0.2, bud = shift(ink.mid, -0.02, 0.03);
    twig(p.x, p.y, x, y, 0.1, 0.022, 0.02, shift(wood, 0.1));
    oval(x + dx * 0.06, y + dy * 0.06, 0.1, 0.07, q, bud);
    oval(x + dx * 0.08 - 0.01, y + dy * 0.08 - 0.02, 0.05, 0.028, q, shift(bud, 0.13, -0.02));
    oval(x, y, 0.045, 0.045, q, wood);
  }
  for (const [x, y] of [[0.18, 0.2], [0.5, -0.24], [0.66, 0.3], [0.98, 0.1], [0.42, 0.42], [0.86, -0.28]].slice(0, [4, 5, 3, 5, 4, 6, 3, 5][v])) {
    const size = rand(0.28, 0.4), fx = x + rand(-0.07, 0.07), fy = y + rand(-0.06, 0.08) + x * 0.15, p = main(clamp(x / 1.2, 0, 1));
    twig(p.x, p.y, fx, fy, 0.15, 0.024, 0.02, shift(wood, 0.12));
    blossom(a, fx, fy, size, rand(0, TAU), rand(0.68, 1));
  }
}

function autumn(a, v) {
  const { ink, rand, twig, leaf, oval, shift } = a, count = [3, 4, 3, 5, 4, 3, 5, 4][v], leaves = [];
  const main = twig(-0.04, 0, rand(1, 1.3), [0.4, 0.2, 0.65, 0.35, 0.1, 0.5, 0.3, 0.7][v], rand(-0.2, 0.2), 0.065, 0.028);
  for (let i = 0; i < count; i++) {
    const p = main((i + 0.45) / count), side = (i + v) % 2 ? -1 : 1, away = p.a + side * rand(0.55, 1.05), stalk = rand(0.12, 0.24);
    const x = p.x + Math.cos(away) * stalk, y = p.y + Math.sin(away) * stalk;
    twig(p.x, p.y, x, y, side * 0.2, 0.03, 0.022);
    leaves.push([x, y, away + rand(-0.3, 0.3), rand(0.56, 0.78)]);
  }
  const end = main(1);
  leaves.push([end.x, end.y, end.a, rand(0.5, 0.66)]);
  leaves.forEach(([x, y, angle, size], i) => {
    const kind = (i * 3 + v) % 5, color = ink.leaf(20);
    if (kind < 3) leaf(MAPLE[kind % 2](), x, y, angle, size, color, { wide: rand(0.82, 1.05), veins: MAPLE_VEINS });
    else leaf(kind === 3 ? OAK() : OVATE(), x, y, angle, size * (kind === 3 ? 1.1 : 0.9), color, { veins: LEAF_VEINS });
  });
  if (v % 2) for (let i = 0; i < 3; i++) {
    const p = main(0.3 + i * 0.12), x = p.x + rand(-0.06, 0.06), y = p.y + 0.16 + rand(-0.04, 0.05), berry = shift(ink.mid, -0.1, 0.03, -18);
    a.line([[p.x, p.y], [x, y]], 0.018, ink.stem);
    oval(x, y, 0.07, 0.07, 0, berry);
    oval(x + 0.02, y - 0.025, 0.022, 0.018, 0, shift(berry, 0.3, -0.04), 0.9);
  }
}

function leaflet(a, x, y, angle, size, color, shaded) {
  const { c, css, shift, px } = a, unit = size * px, lobes = unit > 9 ? 6 : 1;
  const half = t => 0.145 * (1 - t) ** 0.6 + 0.015;
  a.at(x, y, angle, size, size, () => {
    // A row of rounded lobes that shrink toward the tip.
    c.beginPath(); c.moveTo(0, -0.1);
    for (let k = 0; k < lobes; k++) c.quadraticCurveTo((k + 0.5) / lobes + 0.05, -half((k + 0.5) / lobes) * 1.55, (k + 1) / lobes, k + 1 === lobes ? 0 : -half((k + 1) / lobes) * 0.5);
    for (let k = lobes; k > 0; k--) c.quadraticCurveTo((k - 0.5) / lobes + 0.05, half((k - 0.5) / lobes) * 1.55, (k - 1) / lobes, half((k - 1) / lobes) * 0.5);
    c.closePath();
    c.fillStyle = css(shift(color, shaded ? -0.05 : 0.03)); c.fill();
    c.strokeStyle = css(shift(color, -0.17), 0.45); c.lineWidth = 0.6 / unit; c.stroke();
    if (unit > 12) a.line([[0, 0], [0.88, 0]], 0.03, shift(color, 0.15), 0.8);
  });
}
function fern(a, v) {
  const { ink, rand, twig, shift } = a, small = [0.95, 0, 1.15, 0.8, 0, 1.05, 0, 0.9][v];
  const fronds = [[1.75, 0.62, 0.22]];
  if (small) fronds.unshift(v % 2 ? [small, -0.5, -0.25] : [small, 1.15, 0.3]);
  for (const [length, lean, bend] of fronds) {
    const angle = lean + rand(-0.12, 0.12), color = ink.leaf(5), pairs = Math.round(length * 9);
    const rib = twig(0, 0, Math.cos(angle) * length, Math.sin(angle) * length, -bend, 0.045, 0.014, shift(ink.stem, 0.04));
    for (let i = pairs; i > 0; i--) {
      const t = 0.1 + (0.9 * i) / pairs, p = rib(t), reach = 0.5 * Math.sqrt(length) * (1 - t) ** 0.85 * Math.min(1, 0.45 + t * 2) + 0.04;
      for (const side of [-1, 1]) leaflet(a, p.x, p.y, p.a + side * (mix(1.2, 0.75, t) + rand(-0.06, 0.06)), reach, shift(color, rand(-0.035, 0.035) + t * 0.05), side * Math.cos(p.a) > 0);
    }
    const tip = rib(1);
    a.leaf(LANCE(), tip.x, tip.y, tip.a, 0.12, color);
  }
  if (!small) { // A young frond, still rolled up.
    const curl = [[0, 0], [0.2, -0.28], ...Array.from({ length: 20 }, (_, i) => {
      const r = 0.15 * (1 - i / 22), q = -1.9 + i * 0.48;
      return [0.42 + Math.cos(q) * r, -0.42 + Math.sin(q) * r];
    })];
    a.through(curl, 0.06, ink.leaf()); a.through(curl, 0.018, shift(ink.mid, 0.2), 0.7);
  }
}

function eucalyptus(a, v) {
  const { ink, rand, twig, leaf, oval, shift } = a, long = v % 4 === 3, path = COIN(), pairs = [4, 5, 4, 5, 6, 4, 5, 6][v];
  // A waxy bloom lightens the leaves and cools them.
  const dusty = color => ({ l: mix(color.l, 0.8, 0.22), c: color.c * 0.72, h: color.h + (color.c > 0.02 ? 10 : 0) });
  const main = twig(-0.04, 0, rand(1.35, 1.6), [0.45, 0.2, 0.7, 0.35, 0.55, 0.1, 0.6, 0.3][v], rand(-0.18, 0.18), 0.055, 0.022);
  for (let i = pairs; i >= 0; i--) {
    const t = (i + 0.25) / (pairs + 0.25), p = main(t);
    for (const side of i % 2 ? [-1, 1] : [1, -1]) leaf(path, p.x, p.y, p.a + side * (long ? rand(0.7, 1) : rand(0.95, 1.35)), mix(long ? 0.66 : 0.56, 0.26, t) * rand(0.9, 1.1), dusty(ink.leaf(5)),
      { wide: long ? 0.58 : rand(0.74, 0.96), veins: LEAF_VEINS, gloss: 0.08 });
    oval(p.x, p.y, 0.035, 0.03, 0, shift(ink.stem, 0.06));
  }
  const end = main(1);
  leaf(path, end.x, end.y, end.a, 0.22, dusty(ink.leaf()), { wide: 0.8 });
  if (v % 3 === 2) for (let i = 0; i < 4; i++) { // Seed pods.
    const p = main(0.55), q = p.a - 0.9 + i * 0.28, dx = Math.cos(q), dy = Math.sin(q), x = p.x + dx * 0.34, y = p.y + dy * 0.34;
    a.line([[p.x, p.y], [x, y]], 0.018, ink.stem);
    oval(x, y, 0.055, 0.042, q, shift(ink.mid, 0.12, -0.02));
    oval(x + dx * 0.04, y + dy * 0.04, 0.022, 0.03, q, shift(ink.mid, -0.12));
  }
}

function wisteria(a, v) {
  const { ink, rand, twig, leaf, at, oval, shift, px } = a;
  const [length, lean] = [[1.5, 0.75], [1.25, 0.95], [1.7, 0.6], [1.35, 0.5], [1.55, 1], [1.2, 0.7], [1.6, 0.85], [1.4, 0.65]][v];
  // A feathered leaf on the other side of the vine.
  const rib = twig(0, 0, rand(0.75, 1), -rand(0.35, 0.6), -0.15, 0.03, 0.016, shift(ink.stem, 0.06));
  for (let i = 4; i >= 0; i--) { const p = rib(0.25 + i * 0.18); for (const side of [-1, 1]) leaf(LANCE(), p.x, p.y, p.a + side * rand(0.8, 1), 0.36 - i * 0.025, ink.green(), { wide: 1.25, veins: LEAF_VEINS }); }
  const last = rib(1);
  leaf(LANCE(), last.x, last.y, last.a, 0.32, ink.green(), { wide: 1.2, veins: LEAF_VEINS });
  const axis = twig(0, 0, Math.cos(lean) * length, Math.sin(lean) * length, -0.2, 0.035, 0.014, shift(ink.stem, 0.08)), florets = Math.round(length * 25);
  for (let i = florets; i >= 0; i--) {
    const t = 0.1 + (0.9 * i) / florets, p = axis(t), side = Math.sin(i * 2.4), off = side * (0.36 * (1 - t) ** 0.62 + 0.03) * rand(0.75, 1.05), size = mix(0.17, 0.07, t) * rand(0.9, 1.1);
    const color = shift(ink.leaf(8), mix(0.08, -0.1, t), mix(-0.02, 0.02, t));
    at(p.x - Math.sin(p.a) * off, p.y + Math.cos(p.a) * off, p.a + side + rand(-0.3, 0.3), size, size, () => {
      if (t > 0.86) { oval(0.3, 0, 0.75, 0.5, 0, color); return; }
      oval(0.1, 0, 1.06, 0.98, 0, shift(color, -0.17), 0.5);
      oval(-0.05, -0.5, 0.72, 0.52, -0.4, shift(color, 0.1, -0.02));
      oval(-0.05, 0.5, 0.72, 0.52, 0.4, shift(color, 0.05, -0.01));
      oval(0.48, 0, 0.6, 0.4, 0, shift(color, -0.1, 0.02));
      if (size * px > 6) oval(0, 0, 0.2, 0.26, 0, { l: 0.93, c: color.c > 0.03 ? 0.08 : 0, h: 95 }, 0.95);
    });
  }
}

function rose(a, x, y, size, turn) {
  const { c, ink, shift, rand } = a, color = ink.leaf(4);
  a.at(x, y, turn, size, size * rand(0.86, 1), () => {
    for (const [count, away, wide, step] of [[5, 0.52, 0.5, 0], [5, 0.37, 0.43, -0.05], [4, 0.22, 0.35, -0.02], [3, 0.1, 0.24, -0.1]]) for (let i = 0; i < count; i++) {
      const q = (i * TAU) / count + away * 5 + rand(-0.12, 0.12), r = wide * rand(0.94, 1.06), path = new Path2D();
      path.ellipse(Math.cos(q) * away, Math.sin(q) * away, r * 0.86, r, q, 0, TAU);
      a.shade(path, 0.34);
      c.fillStyle = a.blend(c.createRadialGradient(0, 0, away * 0.3, 0, 0, away + r), [[0, shift(color, step - 0.17, 0.01)], [0.72, shift(color, step)], [1, shift(color, step + 0.13, -0.02)]]);
      c.fill(path); a.rim(path, shift(color, -0.24), 0.5, size);
    }
    a.oval(0, 0, 0.12, 0.12, 0, shift(color, -0.22));
    if (size * a.px > 11) a.through(Array.from({ length: 16 }, (_, i) => [Math.cos(i * 0.62) * i * 0.016, Math.sin(i * 0.62) * i * 0.016]), 0.035, shift(color, 0.12), 0.85);
  });
}
function roseVine(a, v) {
  const { ink, rand, twig, leaf, fill, oval, shift } = a, green = shift(ink.stem, 0.02);
  const main = twig(-0.04, 0, rand(1.1, 1.35), [0.4, 0.65, 0.2, 0.5, 0.3, 0.7, 0.15, 0.55][v], rand(-0.15, 0.15), 0.075, 0.035, green);
  for (let i = 0; i < 5; i++) { // Thorns.
    const p = main(0.12 + i * 0.19), q = p.a + (i % 2 ? -1.75 : 1.75), dx = Math.cos(p.a) * 0.045, dy = Math.sin(p.a) * 0.045;
    fill([[p.x + dx, p.y + dy], [p.x - dx, p.y - dy], [p.x + Math.cos(q) * 0.13, p.y + Math.sin(q) * 0.13]], shift(green, 0.05, 0.01));
  }
  const toothed = (p, turn, size) => leaf(TOOTHED(), p.x, p.y, p.a + turn, size, ink.green(), { wide: 1.05, veins: LEAF_VEINS });
  for (const [t, side] of [[0.28, -1], [0.6, 1], [0.86, -1]].slice(0, v % 3 ? 3 : 2)) {
    const p = main(t), q = p.a + side * rand(0.65, 1), length = rand(0.4, 0.55), stalk = twig(p.x, p.y, p.x + Math.cos(q) * length, p.y + Math.sin(q) * length, side * 0.15, 0.028, 0.018, green);
    for (const share of [0.45, 0.8]) for (const turn of [-1.05, 1.05]) toothed(stalk(share), turn, 0.34);
    toothed(stalk(1), 0, 0.4);
  }
  for (const [t, turn] of v % 2 ? [[1, 0.1]] : [[1, -0.2], [0.7, 0.9]]) { // Buds.
    const p = main(t), q = p.a + turn, dx = Math.cos(q), dy = Math.sin(q), x = p.x + dx * 0.26, y = p.y + dy * 0.26, color = ink.leaf();
    twig(p.x, p.y, x, y, 0.1, 0.03, 0.03, green);
    oval(x + dx * 0.1, y + dy * 0.1, 0.17, 0.115, q, color);
    oval(x + dx * 0.12 + 0.01, y + dy * 0.12 - 0.03, 0.1, 0.04, q + 0.2, shift(color, 0.12, -0.01));
    oval(x, y, 0.07, 0.07, q, ink.green());
    for (const s of [-0.5, 0.5]) leaf(LANCE(), x, y, q + s, 0.22, ink.green(), { wide: 0.9 });
  }
  const blooms = [[[0.55, 0.38, 0.46]], [[0.35, -0.2, 0.4], [0.95, 0.35, 0.34]], [[0.75, 0.1, 0.5]], [[0.4, 0.4, 0.38], [0.9, -0.05, 0.36]], [[0.6, -0.15, 0.46]],
    [[0.8, 0.45, 0.44], [0.25, -0.1, 0.28]], [[0.5, 0.25, 0.5]], [[0.35, 0.3, 0.34], [0.85, 0.55, 0.3], [0.8, -0.12, 0.34]]][v];
  for (const [x, y, size] of blooms) rose(a, x, y, size, rand(0, TAU));
}

function cone(a, x, y, turn) {
  const { ink, oval, shift } = a, brown = { ...ink.stem, l: ink.stem.l + 0.1 };
  a.at(x, y, turn, 0.46, 0.46, () => {
    oval(0.42, 0, 0.56, 0.36, 0, shift(brown, -0.14));
    for (let row = 6; row >= 0; row--) {
      const r = row / 6, half = 0.32 * Math.sin(Math.PI * (0.22 + r * 0.66)), sx = 0.9 - r * 0.95;
      for (let k = -2; k <= 2; k++) {
        const sy = ((k + (row % 2) / 2) / 2.4) * half;
        if (Math.abs(sy) > half) continue;
        oval(sx + 0.06, sy, 0.14, 0.105, 0, shift(brown, -0.12));
        oval(sx + 0.03, sy - 0.012, 0.115, 0.085, 0, shift(brown, 0.05 - r * 0.03));
        oval(sx + 0.07, sy - 0.02, 0.04, 0.035, 0, shift(brown, 0.22));
      }
    }
  });
}
function pine(a, v) {
  const { c, ink, css, rand, twig, shift, line, px } = a, shoots = [[0, 0, 1.35, 0.3], v % 3 ? [0.3, 0.05, 1.15, 0.85] : [0.2, 0, 0.85, 0.95], [0.35, 0.05, 1.2, -0.5]];
  if (v % 4 === 1) shoots.push([0.6, 0.1, 1.5, 0.75]);
  for (const [x0, y0, x1, y1] of shoots.reverse()) {
    const main = twig(x0, y0, x1 + rand(-0.1, 0.1), y1 + rand(-0.1, 0.1), rand(-0.12, 0.12), 0.06, 0.028);
    const count = Math.round(Math.hypot(x1 - x0, y1 - y0) * clamp(px * 0.85, 20, 34));
    c.lineCap = 'round';
    // Dark needles first, then lighter ones that lie closer to the shoot. Needles of one tone share a path.
    for (const pass of [-1, 0, 1]) for (let tone = 0; tone < 3; tone++) {
      c.beginPath();
      for (let i = tone; i < count; i += 3) {
        const t = (i + rand(0, 1)) / count, p = main(t), side = (i + pass) % 2 ? -1 : 1, q = p.a + side * (pass > 0 ? rand(0.25, 0.75) : rand(0.5, 1.05)), reach = rand(0.28, 0.42) * (1 - t * 0.25), tip = q - side * 0.12;
        c.moveTo(p.x, p.y); c.quadraticCurveTo(p.x + Math.cos(q) * reach * 0.55, p.y + Math.sin(q) * reach * 0.55, p.x + Math.cos(tip) * reach, p.y + Math.sin(tip) * reach);
      }
      c.strokeStyle = css(shift(ink.leaf(5), pass * 0.07)); c.lineWidth = Math.max(0.032, 0.6 / px); c.stroke();
    }
    line([0, 0.3, 0.6, 0.9].map(t => [main(t).x, main(t).y]), 0.02, shift(ink.stem, 0.1), 0.8);
  }
  for (const [x, y, turn] of [[[0.45, 0.2, 0.8]], [], [[0.55, -0.1, 0.3], [0.4, 0.28, 1]], [], [[0.6, 0.3, 0.6]], [[0.4, 0.05, 1.3]], [], [[0.5, 0.25, 0.4], [0.75, -0.05, -0.1]]][v]) cone(a, x, y, turn);
}

/** Forked wrack fronds with paired air sacs. */
function wrack(a, x, y, angle, length, width, depth) {
  const { c, ink, rand, oval, shift } = a, x1 = x + Math.cos(angle) * length, y1 = y + Math.sin(angle) * length, color = ink.leaf(6);
  const mid = a.twig(x, y, x1, y1, rand(-0.2, 0.2), width, width * 0.86, color), sac = mid(0.62);
  c.lineCap = 'round';
  oval(x1, y1, width * 0.43, width * 0.43, 0, color);
  a.through([0.02, 0.5, 1].map(t => [mid(t).x, mid(t).y]), width * 0.16, shift(color, -0.14), 0.7);
  for (const side of [-1, 1]) {
    const bx = sac.x - Math.sin(sac.a) * width * 0.3 * side, by = sac.y + Math.cos(sac.a) * width * 0.3 * side;
    oval(bx, by, width * 0.36, width * 0.28, sac.a, shift(color, -0.06));
    oval(bx + 0.005, by - 0.01, width * 0.24, width * 0.17, sac.a, shift(color, 0.09));
    oval(bx + 0.015, by - 0.025, width * 0.08, width * 0.06, sac.a, shift(color, 0.26));
  }
  if (depth) for (const side of [-1, 1]) wrack(a, x1, y1, angle + side * rand(0.3, 0.55), length * 0.74, width * 0.84, depth - 1);
}
/** One wavy kelp blade with a ruffled edge. */
function kelp(a, length, angle, wide) {
  const { c, ink, rand, shift } = a, color = ink.leaf(7), phase = rand(0, TAU), wave = rand(5.5, 7.5), sway = rand(0.16, 0.24), ruffle = rand(24, 30);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const spine = t => { const along = length * t, off = Math.sin(phase + wave * t) * sway * t ** 0.6; return [cos * along - sin * off, sin * along + cos * off]; };
  const edge = side => Array.from({ length: 41 }, (_, i) => {
    const t = i / 40, [x, y] = spine(t), [x1, y1] = spine(Math.max(0, t - 0.02)), [x2, y2] = spine(Math.min(1, t + 0.02)), q = Math.atan2(y2 - y1, x2 - x1);
    const w = side * wide * (0.18 + 0.82 * Math.sin(Math.PI * (t * 0.93 + 0.04)) ** 0.7) * (1 - t ** 5) * (1 + 0.15 * Math.sin(ruffle * t + side + phase));
    return [x - Math.sin(q) * w, y + Math.cos(q) * w];
  });
  const upper = edge(-1), lower = edge(1), middle = Array.from({ length: 41 }, (_, i) => spine(i / 40)), path = new Path2D();
  for (const point of [...upper, ...lower.toReversed()]) path.lineTo(...point);
  path.closePath();
  a.shade(path);
  c.fillStyle = a.blend(c.createLinearGradient(0, 0, cos * length, sin * length), [[0, shift(color, -0.12)], [0.5, color], [1, shift(color, 0.11)]]); c.fill(path);
  a.fill([...middle, ...lower.toReversed()], shift(color, -0.12), 0.5);
  for (let i = 5; i < 38; i += 3) for (const row of [upper, lower]) a.line([middle[i - 3], row[i]], 0.012, shift(color, i % 2 ? 0.14 : -0.16), 0.4);
  a.through(middle.filter((_, i) => i % 2 === 0 && i < 39), 0.032, shift(color, 0.17), 0.9);
  a.rim(path, shift(color, -0.2), 0.5);
}
function seaweed(a, v) {
  if (v % 4 === 3) { wrack(a, 0, 0, 0.35, 0.62, 0.22, 2); return; }
  for (const [length, lean, wide] of [[1.85, 0.3, 0.13], [1.5, 0.85, 0.12], [1.3, -0.3, 0.11], [1.1, 0.55, 0.1], [0.8, 1.35, 0.09]].slice(0, [4, 5, 4, 0, 5, 4, 5][v]).reverse()) kelp(a, length, lean + a.rand(-0.15, 0.15), wide);
}

function coral(a, v) {
  const { ink, c, rand, line, oval, shift, px } = a, color = ink.leaf(5), segments = [], tips = [];
  const grow = (x, y, angle, length, width, depth) => {
    const turned = angle + rand(-0.22, 0.22), mx = x + Math.cos(angle) * length * 0.5, my = y + Math.sin(angle) * length * 0.5, x1 = mx + Math.cos(turned) * length * 0.5, y1 = my + Math.sin(turned) * length * 0.5;
    segments.push([[[x, y], [mx, my], [x1, y1]], width]);
    if (!depth) { tips.push([x1, y1, width]); return; }
    const arms = depth > 1 && (segments.length + v) % 3 === 0 ? 3 : 2;
    for (let i = 0; i < arms; i++) grow(x1, y1, turned + (i - (arms - 1) / 2) * rand(0.62, 0.95), length * rand(0.66, 0.84), width * 0.74, depth - 1);
  };
  grow(-0.05, 0, [0.55, 0.3, 0.8, 0.45, 0.65, 0.2, 0.9, 0.5][v], [0.52, 0.6, 0.48, 0.56, 0.5, 0.58, 0.46, 0.54][v], 0.2, 3);
  if (v % 2) grow(0.1, -0.02, -0.75, 0.34, 0.14, 2);
  c.lineCap = c.lineJoin = 'round';
  for (const [points, w] of segments) line(points, w + Math.max(0.03, 1.2 / px), shift(color, -0.22, 0.01));
  for (const [points, w] of segments) line(points, w, color);
  for (const [points, w] of segments) line(points.map(([x, y]) => [x + w * 0.16, y - w * 0.18]), w * 0.36, shift(color, 0.1, -0.01));
  if (px > 24) for (const [points, w] of segments) for (let i = 0; i < 5; i++) {
    const t = rand(0, 2), [p, q] = t < 1 ? points : points.slice(1);
    oval(mix(p[0], q[0], t % 1) + rand(-0.3, 0.3) * w, mix(p[1], q[1], t % 1) + rand(-0.3, 0.3) * w, 0.016, 0.016, 0, shift(color, i % 2 ? 0.22 : -0.14), 0.85);
  }
  for (const [x, y, w] of tips) { oval(x, y, w * 0.42, w * 0.42, 0, shift(color, 0.17, -0.03)); oval(x, y, w * 0.14, w * 0.14, 0, shift(color, -0.12)); }
}

const curved = points => shape(path => { const [from, ...rest] = points; path.moveTo(...from); for (const p of rest) p.length > 2 ? path.bezierCurveTo(...p) : path.lineTo(...p); });
const FOREWINGS = [
  curved([[0.1, -0.05], [0.25, -0.75, 0.62, -1.02, 0.86, -0.92], [0.95, -0.7, 0.55, -0.35, 0.4, -0.2], [0.2, -0.04]]),
  curved([[0.1, -0.05], [0.1, -0.6, 0.3, -1.05, 0.66, -1.06], [0.82, -0.86, 0.6, -0.42, 0.4, -0.22], [0.2, -0.04]]),
  curved([[0.1, -0.05], [0.3, -0.5, 0.75, -0.82, 1, -0.7], [0.98, -0.42, 0.66, -0.22, 0.36, -0.12], [0.2, -0.04]]),
];
const HINDWINGS = [
  curved([[0.06, -0.06], [0.3, -0.28, 0.42, -0.62, 0.02, -0.8], [-0.4, -0.86, -0.5, -0.4, -0.18, -0.08]]),
  curved([[0.06, -0.06], [0.32, -0.28, 0.3, -0.6, -0.08, -0.66], [-0.3, -0.68, -0.48, -1, -0.6, -0.98], [-0.5, -0.8, -0.44, -0.5, -0.4, -0.42], [-0.36, -0.2, -0.28, -0.1, -0.18, -0.08]]),
  curved([[0.06, -0.06], [0.28, -0.3, 0.3, -0.56, 0.04, -0.66], [-0.34, -0.76, -0.56, -0.44, -0.2, -0.06]]),
];
const WING_DOTS = [[[0.8, -0.86], [0.8, -0.7], [0.68, -0.53]], [[0.62, -0.97], [0.67, -0.78], [0.6, -0.58]], [[0.9, -0.64], [0.86, -0.47], [0.7, -0.34]]];
function butterfly(a, x, y, turn, size, kind, spread, color) {
  const { c, css, shift, at, oval, px } = a, dark = { l: 0.24, c: color.c * 0.3, h: color.h }, unit = size * px, thin = Math.max(0.022, 0.7 / unit);
  const half = hind => {
    const path = (hind ? HINDWINGS : FOREWINGS)[kind](), tone = shift(color, hind ? -0.07 : 0.04);
    a.shade(path);
    c.fillStyle = a.blend(c.createRadialGradient(0.05, -0.05, 0.05, 0.1, -0.1, 1), [[0, shift(tone, -0.12)], [0.35, shift(tone, 0.07)], [0.8, tone], [1, shift(tone, -0.08)]]);
    c.fill(path);
    c.save(); c.clip(path);
    c.strokeStyle = css(dark); c.lineJoin = 'round'; c.lineWidth = 0.21; c.stroke(path);
    c.lineWidth = thin; c.beginPath();
    for (const [ex, ey] of hind ? [[-0.35, -0.8], [-0.1, -0.85], [0.2, -0.7]] : [[0.95, -0.85], [0.75, -0.6], [0.55, -1.05], [0.45, -0.35]]) { c.moveTo(0.06, -0.06); c.quadraticCurveTo(ex * 0.4 + 0.05, ey * 0.55, ex, ey); }
    c.stroke(); c.restore();
    // Keeps the dark border apart from a dark picture.
    a.rim(path, shift(color, 0.06), 0.8, size);
    if (unit < 9) return;
    for (const [dx, dy] of hind ? [[-0.3, -0.66], [-0.1, -0.73], [0.1, -0.66]] : WING_DOTS[kind]) oval(dx, dy, 0.036, 0.036, 0, shift(color, 0.32, -0.06));
    if (kind === 2) { const [ex, ey] = hind ? [-0.08, -0.42] : [0.52, -0.46]; oval(ex, ey, 0.12, 0.12, 0, dark); oval(ex, ey, 0.085, 0.085, 0, shift(color, 0.25, -0.03)); oval(ex + 0.01, ey, 0.045, 0.045, 0, dark); }
  };
  at(x, y, turn, size, size, () => {
    for (const side of [-1, spread]) at(0, 0, 0, 1, -side, () => { half(true); half(false); });
    c.lineCap = 'round'; c.strokeStyle = css(dark); c.lineWidth = thin;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0.3, 0.02 * s); c.quadraticCurveTo(0.5, 0.06 * s, 0.68, 0.2 * s); c.stroke(); oval(0.69, 0.2 * s, 0.032, 0.026, 0, dark); }
    oval(-0.18, 0, 0.3, 0.055, 0, dark); oval(0.12, 0, 0.16, 0.082, 0, dark); oval(0.29, 0, 0.07, 0.065, 0, dark);
    if (unit > 9) oval(0.12, -0.02, 0.1, 0.028, 0, shift(dark, 0.22, 0.02), 0.9);
  });
}
function butterflies(a, v) {
  const { ink, rand } = a;
  if (v % 3 === 1) butterfly(a, 0.95, -0.7, rand(0.3, 0.8), 0.32, (v + 1) % 3, 0.85, ink.leaf(16));
  if (v % 4 === 2) butterfly(a, -0.75, 0.72, rand(-0.9, -0.5), 0.28, v % 3, 0.7, ink.leaf(16));
  butterfly(a, 0, 0.04, [-0.5, 0.35, -0.15, 0.6, 0.1, -0.7, 0.45, -0.3][v], [0.95, 0.82, 0.88, 0.98, 0.8, 0.94, 0.86, 0.96][v], v % 3, [1, 0.62, 0.9, 0.42, 1, 0.75, 0.5, 0.95][v], ink.leaf(14));
}

const BLACK = { l: 0.15, c: 0, h: 0 }, WHITE = { l: 0.99, c: 0, h: 0 };
function bird(a, x, y, size, turn, lift, fork, color) {
  const { c, css, shift, at, px, oval } = a, unit = size * px, dark = shift(color, -0.15), pale = { l: Math.max(0.86, color.l + 0.2), c: color.c * 0.3, h: color.h };
  const wing = (angle, length, tone, near) => at(0.08, -0.07, angle, length, length, () => {
    // The leading edge runs out to the tip, then back along a row of flight feathers.
    const path = new Path2D(), feather = t => [mix(-0.3, -0.22, t) - Math.sin(t * Math.PI) * 0.13, mix(-0.98, 0.06, t)];
    path.moveTo(0.14, 0.02); path.bezierCurveTo(0.2, -0.32, 0.1, -0.62, -0.28, -1.08);
    for (let i = 1; i <= 7; i++) { const [bx, by] = feather(i / 7); path.quadraticCurveTo(bx - 0.13 * (1 - (i / 7) * 0.6), by - 0.1, bx, by); }
    path.closePath();
    if (near) a.shade(path);
    c.fillStyle = a.blend(c.createLinearGradient(0.2, 0, -0.45, 0), [[0, shift(tone, 0.09)], [0.5, tone], [1, shift(tone, -0.13)]]); c.fill(path);
    if (unit > 14) {
      c.save(); c.clip(path);
      c.lineWidth = Math.max(0.014, 0.6 / unit); c.strokeStyle = css(shift(tone, -0.2), 0.7); c.beginPath();
      for (let i = 1; i < 7; i++) { c.moveTo(0.05, mix(-0.72, -0.02, i / 7)); c.lineTo(...feather(i / 7)); }
      c.stroke();
      c.strokeStyle = css(shift(tone, 0.18), 0.8); c.beginPath(); c.moveTo(0.1, -0.02); c.bezierCurveTo(0.1, -0.3, 0.02, -0.5, -0.16, -0.8); c.stroke();
      c.restore();
    }
    a.rim(path, shift(tone, -0.22), 0.5, size);
  });
  at(x, y, turn, size, size, () => {
    wing(0.5 + lift * 0.62, 0.86, dark, false);
    c.fillStyle = css(dark); c.beginPath(); c.moveTo(-0.42, -0.04); // Tail.
    c.quadraticCurveTo(-0.7, -0.1 - fork * 0.4, -1.08, -0.12 - fork); c.quadraticCurveTo(-0.86, 0, -0.82 + fork * 0.3, 0.02);
    c.quadraticCurveTo(-0.9, 0.06, -1.04, 0.1 + fork); c.quadraticCurveTo(-0.7, 0.12, -0.4, 0.1); c.closePath(); c.fill();
    const body = new Path2D();
    body.moveTo(0.78, -0.06); body.bezierCurveTo(0.66, -0.12, 0.64, -0.2, 0.48, -0.2); body.bezierCurveTo(0.2, -0.22, -0.2, -0.16, -0.56, -0.02);
    body.bezierCurveTo(-0.3, 0.2, 0.12, 0.24, 0.4, 0.12); body.bezierCurveTo(0.56, 0.06, 0.62, 0, 0.78, -0.06);
    c.fillStyle = css(color); c.fill(body);
    c.save(); c.clip(body); oval(0.12, 0.19, 0.5, 0.17, -0.06, pale); oval(0.44, 0.04, 0.12, 0.07, -0.2, shift(color, 0.1, 0.02, -20)); c.restore();
    a.rim(body, shift(color, -0.24), 0.45, size);
    a.fill([[0.6, -0.12], [0.84, -0.05], [0.62, -0.015]], { l: 0.3, c: 0.02, h: 60 });
    oval(0.54, -0.11, 0.032, 0.032, 0, BLACK);
    if (unit > 18) oval(0.55, -0.12, 0.01, 0.01, 0, WHITE);
    wing(lift, 1, color, true);
  });
}
function birds(a, v) {
  const { ink, rand } = a, lifts = [0.15, -2.6, 0.5, -0.25, -2.2, 0.75, -0.5, -2.9];
  const flock = [[[0, 0.1, 0.72]], [[0.1, 0, 0.6], [-0.75, 0.55, 0.34]], [[0, 0.15, 0.66], [0.75, -0.5, 0.3]], [[0, 0, 0.74]], [[-0.1, -0.05, 0.6], [0.7, 0.5, 0.36]], [[0, 0.2, 0.68]], [[0.05, 0.1, 0.62], [-0.7, -0.45, 0.32]], [[0, -0.1, 0.7]]][v];
  flock.reverse().forEach(([x, y, size], i) => bird(a, x, y, size * 1.2, rand(-0.22, 0.12), lifts[(v + i * 3) % 8], [0.12, 0.05, 0.16, 0.02][v % 4], ink.leaf(8)));
}

function fish(a, x, y, size, turn, kind, color) {
  const { c, css, shift, oval, px } = a, unit = size * px, deep = [0.34, 0.44, 0.28, 0.5][kind], dark = shift(color, -0.2), belly = { l: Math.min(0.95, color.l + 0.24), c: color.c * 0.4, h: color.h };
  const fin = ([from, ...rest], tone) => {
    const path = new Path2D(); path.moveTo(...from); for (const p of rest) path.quadraticCurveTo(...p); path.closePath();
    c.fillStyle = css(tone, 0.94); c.fill(path);
    c.save(); c.clip(path); c.strokeStyle = css(shift(tone, -0.16), 0.6); c.lineWidth = Math.max(0.014, 0.6 / unit); c.beginPath();
    for (let i = 0; i < 7; i++) { c.moveTo(from[0] + i * 0.06 - 0.06, 0); c.lineTo(from[0] + i * 0.12 - 0.5, from[1] * 2.6); }
    c.stroke(); c.restore();
  };
  a.at(x, y, turn, size, size, () => {
    fin([[0.3, -deep * 0.8], [-0.1, -deep * 1.95, -0.42, -deep * 1.3], [-0.4, -deep * 0.9, -0.5, -deep * 0.35]], shift(color, -0.06, 0.02));
    fin([[0, deep * 0.75], [-0.16, deep * 1.7, -0.42, deep * 1.25], [-0.4, deep * 0.8, -0.5, deep * 0.35]], shift(color, -0.09, 0.02));
    const tail = new Path2D(); tail.moveTo(-0.6, 0);
    for (const p of [[-0.84, -0.12, -1.06, -0.42], [-0.96, -0.12, -0.92, 0], [-0.96, 0.12, -1.06, 0.42], [-0.84, 0.12, -0.6, 0]]) tail.quadraticCurveTo(...p);
    c.fillStyle = css(shift(color, -0.07, 0.02)); c.fill(tail);
    if (unit > 10) for (const k of [-0.3, -0.15, 0.15, 0.3]) a.line([[-0.66, k * 0.1], [-0.98, k]], Math.max(0.014, 0.6 / unit), dark, 0.55);
    const body = new Path2D();
    body.moveTo(0.82, 0.02); body.bezierCurveTo(0.6, -deep * 0.8, 0.28, -deep * 1.08, -0.04, -deep * 0.92); body.bezierCurveTo(-0.34, -deep * 0.72, -0.52, -0.12, -0.7, -0.09);
    body.lineTo(-0.7, 0.09); body.bezierCurveTo(-0.5, 0.14, -0.32, deep * 0.76, 0, deep * 0.95); body.bezierCurveTo(0.32, deep * 1.05, 0.64, deep * 0.6, 0.82, 0.02); body.closePath();
    a.shade(body);
    c.fillStyle = a.blend(c.createLinearGradient(0, -deep, 0, deep), [[0, shift(color, -0.13)], [0.42, shift(color, 0.03)], [0.72, shift(color, 0.1, -0.02)], [1, belly]]); c.fill(body);
    c.save(); c.clip(body);
    if (kind % 2) for (const [bx, w] of [[0.3, 0.07], [-0.06, 0.09], [-0.4, 0.06]]) oval(bx, 0, w, deep * 1.3, 0.12, kind === 3 ? { l: 0.95, c: color.c * 0.15, h: color.h } : dark, 0.85);
    if (!kind) a.line([[0.5, -0.06], [0, -0.09], [-0.7, -0.02]], 0.07, shift(color, 0.26, -0.02), 0.9);
    if (unit > 17) {
      c.strokeStyle = css(dark, 0.36); c.lineWidth = Math.max(0.012, 0.5 / unit); c.beginPath();
      for (let col = 0; col < 8; col++) for (let row = -3; row <= 3; row++) { const sx = 0.3 - col * 0.12, sy = (row + (col % 2) / 2) * 0.115; c.moveTo(sx + 0.02, sy - 0.06); c.quadraticCurveTo(sx - 0.07, sy, sx + 0.02, sy + 0.06); }
      c.stroke();
    }
    c.restore();
    if (unit > 9) { c.strokeStyle = css(dark, 0.75); c.lineWidth = Math.max(0.018, 0.6 / unit); c.beginPath(); c.arc(0.58, 0, deep * 0.72, 2.2, 4.05); c.stroke(); }
    a.rim(body, dark, 0.5, size);
    fin([[0.24, 0.1], [0.02, 0.34, -0.14, 0.28], [-0.02, 0.12, 0.24, 0.02]], shift(color, 0.02, 0.03));
    oval(0.6, -0.08, 0.075, 0.075, 0, WHITE); oval(0.615, -0.08, 0.043, 0.043, 0, BLACK);
    if (unit > 14) oval(0.628, -0.095, 0.014, 0.014, 0, WHITE);
  });
}
function fishSchool(a, v) {
  const school = [[[0.1, 0.1, 0.56], [-0.75, -0.48, 0.32]], [[0, -0.2, 0.5], [-0.5, 0.48, 0.36], [0.75, 0.42, 0.26]], [[0.05, 0, 0.62]], [[0.2, 0.3, 0.46], [-0.45, -0.3, 0.42]], [[-0.1, 0.1, 0.54], [0.75, -0.42, 0.3]],
    [[0.15, -0.32, 0.38], [-0.4, 0.14, 0.4], [0.55, 0.38, 0.34]], [[0, 0.15, 0.6], [0.5, -0.55, 0.26]], [[0.1, 0, 0.5], [-0.7, 0.46, 0.3], [-0.55, -0.52, 0.26]]][v];
  for (const [x, y, size] of school.reverse()) fish(a, x, y, size * 1.22, a.rand(-0.12, 0.12), v % 4, a.ink.leaf(9));
}

function feather(a, length, angle, width, kind, color) {
  const { c, css, shift, line, through, rand } = a, unit = length * a.px, dark = shift(color, -0.2), rows = 46, splits = kind % 2 ? [0.42, 0.7] : [0.58];
  const spine = t => [t, -Math.sin(t * Math.PI * 0.85) * 0.16];
  const edge = side => Array.from({ length: rows + 1 }, (_, i) => {
    const t = 0.2 + (0.8 * i) / rows, [x, y] = spine(t);
    let w = width * (side < 0 ? 0.72 : 1) * Math.sin(Math.PI * ((t - 0.2) / 0.82) ** 0.62) ** 0.55 * (1 - 0.35 * t);
    // A vane parts here and there, as a used feather does.
    for (const split of splits) { const d = t - split - (side < 0 ? 0.06 : 0); if (d > -0.004 && d < 0.05) w *= 0.45 + d * 11; }
    return [x + w * 0.42, y + side * w];
  });
  a.at(-0.35, 0, angle, length, length, () => {
    const lower = edge(1), upper = edge(-1), path = new Path2D();
    for (const point of [spine(0.2), ...lower, ...upper.toReversed()]) path.lineTo(...point);
    path.closePath();
    for (let i = 0; i < 12; i++) { const [x, y] = spine(0.12 + i * 0.013), side = i % 2 ? 1 : -1; through([[x, y], [x + 0.02, y + side * 0.06], [x - 0.02 + rand(-0.02, 0.02), y + side * rand(0.09, 0.14)]], 0.009, shift(color, 0.2, -0.02), 0.85); }
    a.shade(path);
    c.fillStyle = a.blend(c.createLinearGradient(0.2, 0, 1, 0), [[0, shift(color, 0.16, -0.02)], [0.45, color], [1, shift(color, -0.1, 0.01)]]); c.fill(path);
    c.save(); c.clip(path);
    if (kind === 1 || kind === 2) for (let k = 0; k < 6; k++) { const [x, y] = spine(0.34 + k * 0.115); through([[x + 0.12, y - 0.24], [x - 0.06, y], [x + 0.12, y + 0.26]], 0.045, kind === 1 ? dark : shift(color, 0.24, -0.04), 0.8); }
    if (kind === 3) { const [x, y] = spine(0.8); for (const [r, step] of [[0.15, -0.2], [0.11, 0.2], [0.06, -0.28]]) a.oval(x, y, r * 1.1, r * 0.85, 0, shift(color, step)); }
    if (unit > 22) for (let i = 1; i < rows; i += unit > 60 ? 1 : 2) for (const side of [upper, lower]) line([spine(0.15 + (0.8 * i) / rows), side[i]], 0.0055, shift(color, i % 3 ? -0.13 : 0.16), 0.5);
    a.fill([...lower, ...Array.from({ length: 12 }, (_, i) => spine(1 - i / 14))], shift(color, -0.14), 0.3);
    c.restore();
    c.strokeStyle = css(dark, 0.5); c.lineWidth = Math.max(0.006, 0.6 / unit); c.stroke(path);
    c.lineCap = 'round';
    const quill = Array.from({ length: 13 }, (_, i) => spine(i / 12.4));
    through(quill, 0.026, shift(color, -0.16)); through(quill, 0.015, { l: 0.93, c: color.c * 0.2, h: color.h });
  });
}
function feathers(a, v) {
  const { ink, rand } = a, angle = [0.35, 0.1, 0.55, 0.25, -0.05, 0.6, 0.2, 0.45][v];
  if (v % 3 === 2) feather(a, 1.1, angle - 0.75, 0.15, (v + 2) % 4, ink.leaf(10));
  if (v % 4 === 1) feather(a, 1, angle + 0.65, 0.14, (v + 1) % 4, ink.leaf(10));
  feather(a, rand(1.75, 2), angle, rand(0.15, 0.2), v % 4, ink.leaf(8));
}

const around = (count, radius, turn = 0) => Array.from({ length: count }, (_, i) => [Math.cos((i * TAU) / count + turn) * radius, Math.sin((i * TAU) / count + turn) * radius]);
const mirrored = points => [...points, ...points.filter(([x]) => x).map(([x, y]) => [-x, y]).reverse()];
// The outline of each stone and how large its flat top is. The last cut is a brilliant seen from the side.
const CUTS = [
  [around(16, 0.7), 0.56],
  [mirrored([[0.42, -0.72], [0.58, -0.56], [0.58, 0.56], [0.42, 0.72]]), 0.58],
  [mirrored([[0, -0.86], [0.2, -0.56], [0.42, -0.2], [0.56, 0.16], [0.5, 0.46], [0.28, 0.68], [0, 0.76]]), 0.54],
  [around(6, 0.72, 0.52), 0.58],
  [mirrored([[0, -0.9], [0.24, -0.6], [0.4, -0.26], [0.44, 0], [0.4, 0.26], [0.24, 0.6], [0, 0.9]]), 0.54],
  [mirrored([[0, -0.72], [0.5, -0.66], [0.68, -0.48], [0.72, 0], [0.68, 0.48], [0.5, 0.66], [0, 0.72]]), 0.56],
  [mirrored([[0, -0.72], [0.3, -0.36], [0.56, 0.1], [0.66, 0.46], [0.46, 0.58], [0, 0.6]]), 0.52],
];
function gem(a, x, y, size, turn, cut, color) {
  const { c, css, shift, fill } = a, unit = size * a.px;
  const facet = (points, step) => {
    fill(points, shift(color, step, step > 0.1 ? -0.03 : 0.01));
    c.strokeStyle = css(shift(color, 0.26, -0.04), 0.65); c.lineWidth = Math.max(0.014, 0.5 / unit); c.lineJoin = 'round'; c.stroke();
  };
  const outlined = points => { const path = new Path2D(); for (const point of points) path.lineTo(...point); path.closePath(); return path; };
  const edge = path => { c.strokeStyle = css(shift(color, -0.26), 0.85); c.lineWidth = Math.max(0.02, 0.8 / unit); c.stroke(path); };
  // Facets face outward, so the ones turned to the light are bright and the far ones deep.
  const glow = (fx, fy) => { const q = Math.atan2(fy, fx) + turn; return Math.cos(q) * LIGHT[0] + Math.sin(q) * LIGHT[1]; };
  a.at(x, y, turn, size, size, () => {
    if (cut === CUTS.length) {
      const top = [-0.44, -0.16, 0.16, 0.44], girdle = [-0.78, -0.4, 0, 0.4, 0.78], high = -0.52, low = -0.18, point = [0, 0.78];
      for (let i = 0; i < 4; i++) {
        facet([[girdle[i], low], [girdle[i + 1], low], point], [0.05, -0.12, 0.12, -0.2][i]);
        facet([[girdle[i], low], [top[i], high], [girdle[i + 1], low]], [0.2, 0.06, 0.24, -0.06][i]);
        if (i < 3) facet([[top[i], high], [top[i + 1], high], [girdle[i + 1], low]], [0.1, 0.3, 0.02][i]);
      }
      edge(outlined([[-0.44, high], [0.44, high], [0.78, low], point, [-0.78, low]]));
      return;
    }
    const [outline, table] = CUTS[cut], scaled = by => outline.map(([px, py]) => [px * by, py * by]), inner = scaled(table), whole = outlined(outline), steps = cut === 1 || cut === 3;
    a.shade(whole);
    for (let i = 0; i < outline.length; i++) {
      const n = (i + 1) % outline.length, p = outline[i], q = outline[n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, light = glow(mx, my), odd = i % 2 ? 1 : -1;
      if (steps) { facet([p, q, inner[n], inner[i]], light * 0.2); continue; }
      const m = [(mx * (1 + table)) / 2, (my * (1 + table)) / 2];
      facet([p, q, m], light * 0.22 - 0.04); facet([p, m, inner[i]], light * 0.2 + odd * 0.06); facet([q, m, inner[n]], light * 0.2 - odd * 0.06); facet([m, inner[n], inner[i]], light * 0.14 + 0.08);
    }
    if (cut === 1) facet(scaled(0.8), 0.02);
    for (let i = 0; i < inner.length; i++) { const n = (i + 1) % inner.length; facet([inner[i], inner[n], [0, 0]], glow(-inner[i][0] - inner[n][0], -inner[i][1] - inner[n][1]) * 0.16 + (i % 2 ? 0.05 : -0.03)); }
    c.save(); c.clip(outlined(inner)); fill([[-0.5, -0.1], [0.12, -0.8], [0.34, -0.8], [-0.5, 0.2]], WHITE, 0.5); c.restore();
    edge(whole);
  });
}
function gems(a, v) {
  const { ink, rand } = a;
  if (v % 3 !== 1) gem(a, ...[[0.82, 0.5, 0.26], [0.75, -0.5, 0.3], [-0.7, 0.5, 0.24], [0.85, 0.35, 0.3]][v % 4], rand(0, 1), (v + 3) % 8, ink.leaf(12));
  gem(a, 0, 0.04, [0.82, 0.8, 0.86, 0.78, 0.86, 0.76, 0.86, 0.84][v], rand(-0.4, 0.4), v, ink.leaf(8));
  if (a.px > 14) a.at(0.12, -0.16, 0, 0.17, 0.17, () => a.fill([[0, -1], [0.13, -0.13], [1, 0], [0.13, 0.13], [0, 1], [-0.13, 0.13], [-1, 0], [-0.13, -0.13]], WHITE, 0.95));
}

const CAP_SPOTS = [[-0.55, 0.36, 0.12], [-0.16, 0.74, 0.13], [0.2, 0.36, 0.15], [0.62, 0.5, 0.1], [-0.2, 0.2, 0.08], [0.44, 0.82, 0.08], [-0.6, 0.7, 0.07], [0.78, 0.2, 0.08]];
function mushroom(a, x, height, wide, lean, kind, color) {
  const { c, css, shift, oval, px, line } = a, cream = { l: 0.91, c: Math.min(0.035, color.c * 0.3), h: 80 }, dark = shift(color, -0.2), w = wide * 0.2, tall = wide * [0.78, 0.5, 1.15, 0.64][kind], under = wide * 0.2, rise = share => -height - tall * share;
  a.at(x, 0, lean, 1, 1, () => {
    const stalk = new Path2D();
    stalk.moveTo(-w * 1.35, 0.02); stalk.bezierCurveTo(-w * 1.3, -height * 0.3, -w * 0.7, -height * 0.5, -w * 0.75, -height);
    stalk.lineTo(w * 0.75, -height); stalk.bezierCurveTo(w * 0.7, -height * 0.5, w * 1.3, -height * 0.3, w * 1.35, 0.02); stalk.quadraticCurveTo(0, 0.1, -w * 1.35, 0.02); stalk.closePath();
    a.shade(stalk);
    c.fillStyle = a.blend(c.createLinearGradient(-w, 0, w, 0), [[0, shift(cream, -0.16)], [0.6, cream], [1, shift(cream, -0.04)]]); c.fill(stalk); a.rim(stalk, shift(cream, -0.4), 0.55);
    if (px > 20) for (const s of [-0.4, 0, 0.45]) line([[s * w * 1.5, -0.04], [s * w, -height * 0.55]], 0.008, shift(cream, -0.25), 0.5);
    if (kind % 2 === 0) { // The ring left by the veil.
      const ring = new Path2D(); ring.moveTo(-w * 0.8, -height * 0.66); ring.quadraticCurveTo(-w * 1.9, -height * 0.52, -w * 1.7, -height * 0.46);
      ring.quadraticCurveTo(0, -height * 0.38, w * 1.7, -height * 0.46); ring.quadraticCurveTo(w * 1.9, -height * 0.52, w * 0.8, -height * 0.66); ring.closePath();
      c.fillStyle = css(shift(cream, 0.02)); c.fill(ring); a.rim(ring, shift(cream, -0.4), 0.45);
    }
    // The gills show below the rim.
    oval(0, -height, wide * 0.96, under, 0, shift(cream, -0.22));
    if (wide * px > 9) { c.save(); c.clip(); for (let i = -7; i <= 7; i++) line([[i * wide * 0.03, -height - under * 0.4], [i * wide * 0.15, -height + under * 1.2]], 0.01, shift(cream, -0.4), 0.7); c.restore(); }
    const cap = new Path2D(), rimY = -height + under * 0.1;
    cap.moveTo(-wide, rimY); cap.bezierCurveTo(-wide * 1.02, rise(0.72), -wide * 0.5, rise(1.1), 0, rise(kind === 2 ? 1.16 : 1.04));
    cap.bezierCurveTo(wide * 0.5, rise(1.1), wide * 1.02, rise(0.72), wide, rimY); cap.bezierCurveTo(wide * 0.7, -height - under * 0.55, -wide * 0.7, -height - under * 0.55, -wide, rimY); cap.closePath();
    a.shade(cap, 0.2);
    c.fillStyle = a.blend(c.createRadialGradient(wide * 0.32, rise(0.72), wide * 0.08, 0, rise(0.3), wide * 1.25), [[0, shift(color, 0.16, -0.01)], [0.45, color], [1, shift(color, -0.18)]]); c.fill(cap);
    c.save(); c.clip(cap);
    if (kind === 1) for (let i = -5; i <= 5; i++) a.through([[0, rise(1)], [i * wide * 0.13, rise(0.7)], [i * wide * 0.21, -height]], 0.014, i % 2 ? shift(color, 0.1) : dark, 0.4);
    else for (const [sx, sy, r] of CAP_SPOTS) { oval(sx * wide, rise(sy) + 0.012, r * wide * 1.08, r * wide * 0.82, 0, dark, 0.6); oval(sx * wide, rise(sy), r * wide, r * wide * 0.74, 0, { ...cream, l: 0.95 }); }
    c.restore();
    oval(wide * 0.34, rise(0.78), wide * 0.16, tall * 0.07, 0.35, WHITE, 0.6);
    a.rim(cap, dark, 0.7);
  });
}
function mushrooms(a, v) {
  const { ink, rand } = a;
  const grass = (count, spread, low, high) => { for (let i = 0; i < count; i++) { const x = rand(-spread, spread); a.through([[x, rand(0, 0.17)], [x + rand(-0.05, 0.05), -low * 0.5], [x + rand(-0.2, 0.2), -rand(low, high)]], 0.032, ink.green()); } };
  const clump = [[[0, 0.62, 0.46, 0.04, 0], [0.56, 0.32, 0.24, 0.22, 0]], [[-0.22, 0.5, 0.38, -0.14, 1], [0.3, 0.74, 0.36, 0.1, 1]], [[0, 0.78, 0.36, 0, 2], [-0.42, 0.42, 0.22, -0.2, 2], [0.4, 0.5, 0.24, 0.18, 2]], [[0.05, 0.66, 0.52, -0.05, 3]],
    [[0.2, 0.8, 0.4, 0.08, 0], [-0.36, 0.46, 0.3, -0.16, 0]], [[0, 0.48, 0.5, 0, 1], [0.55, 0.26, 0.2, 0.25, 1], [-0.55, 0.3, 0.22, -0.25, 1]], [[-0.1, 0.84, 0.32, -0.06, 2], [0.36, 0.54, 0.26, 0.16, 2]], [[-0.25, 0.6, 0.42, -0.1, 3], [0.42, 0.4, 0.28, 0.18, 3]]][v];
  grass(9, 0.8, 0.25, 0.46);
  for (const [x, height, wide, lean, kind] of clump.reverse()) mushroom(a, x, height, wide, lean, kind, ink.leaf(7));
  grass(6, 0.6, 0.12, 0.24);
}

// Metal keeps the primary color and adds strong lights and darks.
function barb(a, v) {
  const { ink, shift, rand, line, fill } = a, steel = ink.mid, dark = shift(steel, -0.22), bright = shift(steel, 0.26, -0.03);
  const spikes = [[0.95, -0.85, 2.2, -2.3], [1.2, -1.1, 1.9, -2.05], [0.75, -1.3, 2.45, -1.8], [1.05, -0.7, 1.75, -2.5], [1.35, -0.95, 2.3, -2.15], [0.9, -1.2, 2.05, -2.45], [1.15, -0.75, 2.5, -1.95], [0.8, -1, 1.85, -2.2]][v];
  spikes.forEach((angle, i) => a.at(i < 2 ? 0.09 : -0.09, 0, angle, 1, 1, () => {
    const long = rand(0.6, 0.78);
    fill([[0, -0.062], [long * 0.72, -0.05], [long, 0], [long * 0.72, 0.05], [0, 0.062]], dark);
    fill([[0, -0.034], [long * 0.72, -0.032], [long * 0.93, -0.002], [long * 0.7, 0.014], [0, 0.02]], shift(steel, 0.06));
    line([[0.05, -0.018], [long * 0.7, -0.016]], 0.016, bright);
  }));
  a.c.lineCap = 'round';
  const coils = v % 3 === 1 ? 4 : 3;
  for (let i = 0; i < coils; i++) {
    const x = (i - (coils - 1) / 2) * 0.115;
    for (const [w, tone, off] of [[0.125, dark, 0], [0.086, steel, 0.004], [0.026, bright, 0.018]]) a.through([[x - 0.06 + off, 0.17], [x - 0.03 + off, 0], [x + 0.06 + off, -0.17]], w, tone);
  }
}
// The chain settings hold 6 degrees of turn and 12% of size variation. At 9 and 18 the joining links ride on the rims.
// One chain step holds a link seen face on and, half a step behind it, the link seen edge on that joins it to the last one.
const CHAIN_STEP = 1.56;
// How tall and thick the open link is, how square its corners are, how far the joining link is rolled, and a bar across or a weld.
const LINKS = [[0.39, 0.23, 1, 0], [0.35, 0.21, 1, 0.1], [0.4, 0.22, 1, 0, 'bar'], [0.43, 0.2, 0.7, 0.08], [0.37, 0.25, 1, 0, 'weld'], [0.34, 0.24, 0.6, 0.12], [0.42, 0.24, 0.75, 0, 'weld'], [0.39, 0.2, 1, 0.14]];
function chain(a, v) {
  const { c, css, ink, shift, rand, line, px } = a, steel = shift(ink.mid, [0, 0.02, -0.02, 0.01, -0.01, 0.03, -0.03, 0][v]), dark = shift(steel, -0.25), bright = { l: Math.min(0.99, steel.l + 0.32), c: steel.c * 0.5, h: steel.h }, rim = Math.max(0.035, 1.4 / px);
  c.lineCap = c.lineJoin = 'round';
  const [tall, thick, corner, roll, extra] = LINKS[v];
  const link = (x, rx, ry, w, round = 1) => {
    const path = new Path2D(); path.roundRect(x - rx, -ry, rx * 2, ry * 2, ry * round);
    for (const [width, tone] of [[w + rim, dark], [w, shift(steel, -0.07)], [w * 0.62, shift(steel, 0.04)]]) { c.strokeStyle = css(tone); c.lineWidth = width; c.stroke(path); }
    line([[x - rx * 0.5, -ry - w * 0.16], [x + rx * 0.45, -ry - w * 0.16]], w * 0.2, bright, 0.95);
    line([[x - rx * 0.4, ry - w * 0.18], [x + rx * 0.3, ry - w * 0.18]], w * 0.13, bright, 0.6);
  };
  link(0, 0.62, tall, thick, corner);
  if (extra === 'weld') for (const [w, tone] of [[thick + 0.1 + rim, dark], [thick + 0.1, steel], [0.05, bright]]) line([[0.06, tall], [0.16, tall]], w, tone);
  if (extra === 'bar') { line([[0, -0.3], [0, 0.3]], 0.2, dark); line([[0, -0.28], [0, 0.28]], 0.14, steel); line([[0.03, -0.24], [0.03, 0.2]], 0.03, bright, 0.8); }
  if (v % 2 && px > 16) for (let i = 0; i < 4; i++) { const x = rand(-0.4, 0.4), y = (i % 2 ? 1 : -1) * tall + rand(-0.05, 0.05); line([[x, y], [x + rand(0.06, 0.14), y + rand(-0.03, 0.03)]], 0.012, i % 2 ? dark : bright, 0.7); }
  const x = -CHAIN_STEP / 2;
  if (roll) link(x, 0.6, roll, 0.2);
  else for (const [w, y, tone] of [[0.24 + rim, 0, dark], [0.24, 0, shift(steel, -0.06)], [0.14, -0.02, shift(steel, 0.06)], [0.045, -0.055, bright]]) line([[x - 0.6, y], [x + 0.6, y]], w, tone);
}

/**
 * The sprig brushes. `box` is the area the artwork can cover: left, top, right, bottom. `upright` keeps the top of the
 * artwork up when the stroke runs left. `turn` is how far it follows the stroke, 1 when left out. `off` is how far it
 * sits to its side of the stroke. `track` is the stem that joins one sprig to the next. `view` is the sprig shown at the pointer.
 */
const SPRIGS = {
  'sprig-ivy': { label: 'Climbing ivy', words: 'leaf leaves plant wall creeper', draw: ivy, box: [-0.6, -1.3, 2.2, 1.75], view: 5, track: ['stem', 0.066], settings: { spacing: 36 } },
  'sprig-cherry': { label: 'Cherry blossom', words: 'sakura flower tree spring branch', draw: cherry, box: [-0.5, -1.2, 2.1, 1.6], view: 2, track: ['stem', 0.12], settings: { spacing: 42 } },
  'sprig-autumn': { label: 'Autumn leaves', words: 'fall maple oak leaf season', draw: autumn, box: [-0.7, -1.4, 2.2, 1.8], track: ['stem', 0.08], settings: { spacing: 46 } },
  'sprig-fern': { label: 'Fern bank', words: 'frond leaf leaves plant forest', draw: fern, box: [-0.6, -1.3, 2.3, 2.1], view: 1, track: ['stem', 0.07], settings: { spacing: 38 } },
  'sprig-eucalyptus': { label: 'Eucalyptus', words: 'gum leaf leaves plant garland wedding', draw: eucalyptus, box: [-0.5, -0.9, 2.1, 1.6], view: 2, track: ['stem', 0.07], settings: { spacing: 42 } },
  'sprig-wisteria': { label: 'Wisteria', words: 'flower blossom vine plant', draw: wisteria, box: [-0.5, -1.2, 2.1, 2.1], view: 1, track: ['stem', 0.09], settings: { spacing: 42 } },
  'sprig-rose': { label: 'Rose vine', words: 'roses flower thorn plant', draw: roseVine, box: [-0.6, -1.3, 2.1, 1.7], view: 3, track: ['stem', 0.09], settings: { spacing: 58 } },
  'sprig-pine': { label: 'Pine garland', words: 'needle fir cone christmas winter', draw: pine, box: [-0.4, -1.1, 2.1, 1.5], track: ['stem', 0.09], settings: { spacing: 43 } },
  'sprig-seaweed': { label: 'Seaweed', words: 'kelp algae sea ocean underwater', draw: seaweed, box: [-0.5, -1, 2.2, 1.9], view: 1, track: ['plain', 0.075], settings: { spacing: 38 } },
  'sprig-coral': { label: 'Coral', words: 'reef sea ocean underwater', draw: coral, box: [-0.5, -1.2, 2.2, 1.9], view: 1, track: ['trunk', 0.17], settings: { spacing: 42 } },
  'sprig-butterflies': { label: 'Butterflies', words: 'butterfly insect moth wings', draw: butterflies, box: [-1.2, -1.25, 1.4, 1.25], view: 3, off: 0.2, settings: { spacing: 96, angleVary: 24, sizeVary: 26 } },
  'sprig-birds': { label: 'Birds', words: 'bird flock swallow flight sky', draw: birds, box: [-1.75, -1.5, 1.6, 1.5], upright: true, off: 0.24, settings: { spacing: 88, angleVary: 10, sizeVary: 28 } },
  'sprig-fish': { label: 'Fish school', words: 'sea ocean shoal underwater', draw: fishSchool, box: [-1.5, -1.2, 1.5, 1.2], upright: true, off: 0.2, settings: { spacing: 86, angleVary: 8, sizeVary: 22 } },
  'sprig-feathers': { label: 'Feathers', words: 'feather plume quill bird', draw: feathers, box: [-0.6, -1.3, 1.9, 1.5], view: 3, settings: { spacing: 50, angleVary: 12, sizeVary: 24 } },
  'sprig-gems': { label: 'Gems', words: 'gem jewel diamond crystal treasure', draw: gems, box: [-1.1, -1, 1.3, 1], view: 3, off: 0.12, turn: 0.5, settings: { spacing: 74, angleVary: 24, sizeVary: 28 } },
  'sprig-mushrooms': { label: 'Mushrooms', words: 'mushroom toadstool fungus forest', draw: mushrooms, box: [-1, -1.6, 1, 0.3], view: 4, upright: true, turn: 0.5, settings: { spacing: 56, angleVary: 6, sizeVary: 24 } },
  'sprig-wire': { label: 'Barbed wire', words: 'fence metal barb', draw: barb, box: [-0.9, -0.95, 0.9, 0.95], track: ['wire', 0.075], lit: 0, settings: { spacing: 110, angleVary: 12 } },
  'sprig-chain': { label: 'Chain', words: 'link metal links', draw: chain, box: [-1.6, -0.7, 0.9, 0.7], lit: 0, rigid: true, settings: { spacing: CHAIN_STEP * 50, angleVary: 6, sizeVary: 12 } },
};

export const isSprig = tip => Object.hasOwn(SPRIGS, tip);
/**
 * Whether small sprigs go between the others. A long taper needs them, because its newest sprigs are too small to touch
 * at full spacing. Wire already reads as one line, and sprigs spaced close or far apart stay the way they were set.
 */
export const fillsGaps = ({ tip, taper, spacing }) => isSprig(tip) && SPRIGS[tip].track && SPRIGS[tip].track[0] !== 'wire' && taper > 2 && spacing > 25 && spacing <= 100;
/** How far a sprig can paint from its middle, in tip radii. */
export const SPRIG_REACH = 3.2;
/** Tip ids and names, for the brush editor. */
export const sprigTips = Object.entries(SPRIGS).map(([id, { label }]) => [id, label]);
/** The subjects a sprig brush is also found by. */
export const sprigWords = tip => isSprig(tip) ? SPRIGS[tip].words : '';
export const sprigBrushes = preset => Object.entries(SPRIGS).map(([tip, { label, track, settings }]) => preset('Sprigs', tip, label, { tip, pressure: 0, turn: 'follow', ...(track ? { taper: 5, angleVary: 11, sizeVary: 16 } : { taper: 3 }), ...settings }));

// --- Sprites ---

// The part of its box that one sprig covers, often less than half. Found once for each drawing.
const extents = new Map();
function extent(kind, variant) {
  const key = `${kind}:${variant}`, found = extents.get(key);
  if (found) return found;
  const { draw, box: [left, top, right, bottom] } = SPRIGS[kind], radius = 64, margin = 0.06, size = { width: Math.ceil((right - left) * radius), height: Math.ceil((bottom - top) * radius) };
  const { context } = makeSurface(size, { willReadFrequently: true }), random = randomSource(key);
  context.translate(-left * radius, -top * radius); context.scale(radius, radius);
  draw(artist(context, inks('#808080', { lit: 0, hue: 0, random: randomSource(`${key}:0`) }), random, radius), variant);
  const { data } = context.getImageData(0, 0, size.width, size.height);
  let x0 = size.width, y0 = size.height, x1 = 0, y1 = 0;
  for (let y = 0, i = 3; y < size.height; y++) for (let x = 0; x < size.width; x++, i += 4) if (data[i]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = y + 1; }
  const made = [left + x0 / radius - margin, top + y0 / radius - margin, left + x1 / radius + margin, top + y1 / radius + margin];
  extents.set(key, made);
  return made;
}

// A sprig takes hundreds of paths, so each one is drawn once and stamped from then on. `look.surface` are the context options
// of the canvas it is stamped on.
const sprites = new Map(), SPRITE_PIXELS = 16e6;
let spritePixels = 0;
function sprite(kind, variant, radius, look) {
  const key = [kind, variant, radius, look.lit, look.hue, look.pale, look.colors, Boolean(look.surface)].join('|'), found = sprites.get(key);
  if (found) { sprites.delete(key); sprites.set(key, found); return found; }
  const { draw } = SPRIGS[kind], [left, top, right, bottom] = extent(kind, variant), width = Math.ceil((right - left) * radius) + 4, height = Math.ceil((bottom - top) * radius) + 4;
  const { canvas, context } = makeSurface({ width, height }, look.surface);
  if (look.pale) {
    // A wash over the finished artwork, so the same drawing serves every step of paleness.
    context.drawImage(sprite(kind, variant, radius, { ...look, pale: 0 }).canvas, 0, 0);
    const share = look.pale / PALE_STEPS, fill = (operation, style) => { context.globalCompositeOperation = operation; context.fillStyle = style; context.fillRect(0, 0, width, height); };
    fill('overlay', `rgb(255 255 255 / ${0.55 * share})`); fill('source-over', `rgb(247 249 244 / ${0.42 * share})`);
    context.globalCompositeOperation = 'destination-in'; context.drawImage(sprite(kind, variant, radius, { ...look, pale: 0 }).canvas, 0, 0);
  } else {
    // Shape and color draw from separate sources, so a sprig keeps its shape in every tone.
    const random = randomSource(`${kind}:${variant}`), colors = randomSource(`${kind}:${variant}:${look.lit}`);
    context.translate(2 - left * radius, 2 - top * radius); context.scale(radius, radius);
    draw(artist(context, inks(look.color, { ...look, random: colors }), random, radius), variant);
  }
  const made = { canvas, left: left * radius - 2, top: top * radius - 2, pixels: width * height };
  sprites.set(key, made); spritePixels += made.pixels;
  for (const [old, { pixels }] of sprites) { if (spritePixels <= SPRITE_PIXELS || old === key) break; sprites.delete(old); spritePixels -= pixels; }
  return made;
}

/** How a sprig lies on the stroke. An upright one is mirrored where the stroke runs left. `lean` is the cosine of the heading where that starts. */
function pose({ spec, heading, rotation, follow, side, toss, radius, lean = 0 }) {
  const along = follow ? heading : 0, cos = Math.cos(along), sin = Math.sin(along), back = !!spec.upright && cos < lean, off = (spec.off ?? 0) * radius * side;
  const facing = (cos * LIGHT[1] - sin * LIGHT[0]) * side, share = spec.upright ? 0.5 : 0.5 + facing * 0.9 + Math.sign(facing) * 0.18;
  return { back, offX: -sin * off, offY: cos * off, rotation: (back ? Math.atan2(-sin, -cos) : along) * (spec.turn ?? 1) + (back ? -rotation : rotation), flipX: back ? -1 : 1, flipY: spec.upright ? 1 : side,
    lit: spec.lit ?? (toss < share - 0.12 ? 1 : toss < share + 0.12 ? 0 : -1) };
}

// --- The pointer ---

/** The sprig tip a brush shows at the pointer. */
const pointerTip = ({ tip, secondTip }) => isSprig(tip) ? tip : secondTip;
/** The contour of one full sprig, black with a faint white edge. `line` is its width. */
export function sprigOutline(brush, radius, line) {
  const tip = pointerTip(brush), { draw, view = 0 } = SPRIGS[tip], [left, top, right, bottom] = extent(tip, view), squash = brush.aspect / 100, pad = Math.ceil(line * 2) + 1;
  const size = { width: Math.ceil((right - left) * radius) + pad * 2, height: Math.ceil((bottom - top) * radius * squash) + pad * 2 };
  // A small outline is made larger and then reduced, so the gaps between its leaves stay clear.
  const times = clamp(Math.ceil(120 / radius), 1, 8), large = { width: size.width * times, height: size.height * times }, width = line * times;
  const art = makeSurface(large), solid = makeSurface(large), spread = makeSurface(large), contour = makeSurface(large), outline = makeSurface(size), key = `${tip}:${view}`, random = randomSource(key);
  art.context.translate((pad - left * radius) * times, (pad - top * radius * squash) * times); art.context.scale(radius * times, radius * times * squash);
  // Colors draw from their own source, as they do in a sprite, so the outline has the shape of the painted sprig.
  draw(artist(art.context, inks('#808080', { lit: 0, hue: 0, random: randomSource(`${key}:0`) }), random, radius * times), view);
  // Soft edges inside the artwork would fill the contour with specks.
  for (let i = 0; i < 4; i++) solid.context.drawImage(art.canvas, 0, 0);
  for (const [by, color] of [[width * 2, 'rgb(255 255 255 / .75)'], [width, '#000']]) {
    const { context } = spread;
    context.globalCompositeOperation = 'source-over'; context.clearRect(0, 0, large.width, large.height);
    for (let i = 0; i < 16; i++) context.drawImage(solid.canvas, Math.cos((i * TAU) / 16) * by, Math.sin((i * TAU) / 16) * by);
    context.globalCompositeOperation = 'source-in'; context.fillStyle = color; context.fillRect(0, 0, large.width, large.height);
    contour.context.drawImage(spread.canvas, 0, 0);
  }
  contour.context.globalCompositeOperation = 'destination-out'; contour.context.drawImage(solid.canvas, 0, 0);
  outline.context.imageSmoothingQuality = 'high'; outline.context.drawImage(contour.canvas, 0, 0, size.width, size.height);
  return outline.canvas;
}
/**
 * How that contour is turned when the pointer moves toward `heading`, the same way the stroke would turn the sprig.
 * `back` says it is mirrored. Passing it on keeps a nearly vertical path from flipping it to and fro.
 */
export function sprigHeading(brush, heading, back) {
  return pose({ spec: SPRIGS[pointerTip(brush)], heading, rotation: (brush.angle * Math.PI) / 180, follow: brush.turn === 'follow', side: -1, toss: 0, radius: 1, lean: back ? 0.2 : -0.2 });
}

// Paleness moves in steps, so a growing sprig is one ready-made sprite.
// START is the size of a new sprig and FILLER the largest size of one that fills a gap, as shares of the full size.
const START = 0.2, PALE_STEPS = 4, FILLER = 0.45;
/**
 * The growing end of a stroke. A sprig keeps its place and direction from the moment it appears and grows as the stroke
 * moves on, so the newest part is always the small pale tip and lifting the pen leaves the picture as it is. Fully grown
 * sprigs are settled into the paint layer and cost nothing more. `length` is the distance a sprig takes to grow, or 0, and
 * `surface` the context options of the canvas they are drawn on.
 */
export function createSprigs({ length, color, palette, scale: deviceScale, surface }) {
  const colors = palette?.flatMap(row => Array.from(row, value => '#' + value.toString(16).padStart(6, '0'))), look = { color, surface, palette: colors?.length ? colors : null, colors: [color, ...(colors ?? [])].join() };
  const trackInks = new Map();
  let growing = [], settled = [], recent = [], last, shown, count = 0, mains = 0, aimed = false, alone = false;
  /** The share of its full size a sprig has this far from an end of the stroke. */
  const sizeAt = distance => length ? START + (1 - START) * clamp(distance / length, 0, 1) ** 0.8 : 1;
  const grownShare = (item, travel) => alone ? 1 : Math.min(item.start, sizeAt(travel - item.travel));
  const currentSize = (item, travel) => Math.min(grownShare(item, travel), item.filler ? FILLER : 1);
  const paleness = scale => clamp((1 - scale) / (1 - START), 0, 1) ** 2.2;

  /** Place a sprig. `at` is its point on the stroke and x, y the point it was scattered to. `gap` is the longest stem to the one before. */
  function add(sprig) {
    const { tip, at, travel, random, gap } = sprig;
    // The last three sprigs sit this one out, so no piece comes back while it is still in sight.
    let left = Math.floor(random() * (VARIANTS - recent.length)), variant = 0;
    while (recent.includes(variant) || left-- > 0) variant++;
    recent = [variant, ...recent.slice(0, 2)];
    const dx = at.x - (last?.at.x ?? at.x), dy = at.y - (last?.at.y ?? at.y), distance = Math.hypot(dx, dy), heading = distance ? Math.atan2(dy, dx) : last?.heading ?? 0;
    // The first sprig has no direction until the stroke reaches the next one.
    if (distance && !aimed) { aimed = true; last.heading = heading; for (const item of growing) item.heading = heading; }
    growing.push({ ...sprig, spec: SPRIGS[tip], variant, heading, from: distance && distance <= gap && last.tip === tip ? last : null,
      side: sprig.filler ? (mains % 2 ? 1 : -1) : mains++ % 2 ? 1 : -1, toss: random(), start: sizeAt(travel) });
    count++; shown = undefined;
    if (distance || !last) last = { at, heading, travel, tip };
  }
  /** How much the artwork is scaled along and across. A rigid piece narrows but keeps its length, so it still reaches the one before. */
  const stretch = ({ spec, start, squash }, scale) => spec.rigid ? [start, mix(scale, start, 0.5) * squash] : [scale, scale * squash];
  /** The control points of the stem from the last sprig to this one. */
  function stemPoints({ from, at, heading }) {
    const bend = Math.hypot(at.x - from.at.x, at.y - from.at.y) * 0.36;
    return [[from.at.x, from.at.x + Math.cos(from.heading) * bend, at.x - Math.cos(heading) * bend, at.x], [from.at.y, from.at.y + Math.sin(from.heading) * bend, at.y - Math.sin(heading) * bend, at.y]];
  }
  /** The area a sprig and its stem cover. A sprig only grows, but the first one can still turn, so the area it had before counts too. */
  function cover(item, travel) {
    const { spec, tip, variant, radius, glow, from, area } = item, { offX, offY, rotation, flipX, flipY } = pose(item), [long, wide] = stretch(item, currentSize(item, travel));
    const cos = Math.cos(rotation), sin = Math.sin(rotation), edge = glow * 2 + 3 / deviceScale, [left, top, right, bottom] = extent(tip, variant), xs = [], ys = [];
    for (const u of [left, right]) for (const v of [top, bottom]) {
      const along = u * flipX * radius * long, across = v * flipY * radius * wide;
      for (const pad of [-edge, edge]) { xs.push(item.x + offX + along * cos - across * sin + pad); ys.push(item.y + offY + along * sin + across * cos + pad); }
    }
    if (from && spec.track) { const [px, py] = stemPoints(item), pad = radius * 0.2 + edge; for (const side of [-pad, pad]) { xs.push(...px.map(x => x + side)); ys.push(...py.map(y => y + side)); } }
    if (area) { xs.push(area.left, area.right); ys.push(area.top, area.bottom); }
    return item.area = { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  }
  /** The stem from the last sprig to this one, under everything the stroke has painted. */
  function drawTrack(context, item, scale, pale) {
    const { from, at, heading, radius, hue } = item;
    if (!from || !item.spec.track) return;
    const [style, width] = item.spec.track, distance = Math.hypot(at.x - from.at.x, at.y - from.at.y), turned = Math.atan2(Math.sin(heading - from.heading), Math.cos(heading - from.heading)), w = Math.max(1 / deviceScale, width * radius * scale);
    if (!trackInks.has(hue)) trackInks.set(hue, inks(color, { lit: 0, hue }));
    const { mid, stem, css, shift } = trackInks.get(hue);
    const ink = (of, step = 0) => { const { l, c, h } = shift(of, step); return css({ l: mix(l, 0.93, pale * 0.5), c: c * (1 - pale * 0.35), h }); };
    const [xs, ys] = stemPoints(item);
    const stroke = (lineWidth, tone) => { context.lineWidth = lineWidth; context.strokeStyle = tone; context.stroke(); };
    context.save();
    // Everything goes under what is there, so the front of the stem comes first.
    context.globalAlpha = item.alpha; context.globalCompositeOperation = 'destination-over'; context.lineCap = context.lineJoin = 'round';
    if (style === 'wire') {
      // Two strands wound round each other. The winding follows the distance along the stroke, so it runs on from step to step.
      const steps = Math.max(8, Math.ceil(distance / (radius * 0.07))), point = (p, t) => (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t * t * p[2] + t ** 3 * p[3];
      const strands = [0, Math.PI].map(phase => Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps, turn = mix(from.travel, item.travel, t) / (radius * 0.15) + phase, across = from.heading + turned * t, off = Math.sin(turn) * w * 0.62;
        return { x: point(xs, t) - Math.sin(across) * off, y: point(ys, t) + Math.cos(across) * off, front: Math.cos(turn) > 0 };
      }));
      for (const front of [true, false]) {
        context.beginPath();
        for (const points of strands) for (let i = 1; i < points.length; i++) if (points[i].front === front) { context.moveTo(points[i - 1].x, points[i - 1].y); context.lineTo(points[i].x, points[i].y); }
        if (front) stroke(w * 0.28, ink(mid, 0.24));
        stroke(w, ink(mid, front ? 0 : -0.12)); stroke(w * 1.5, ink(mid, -0.25));
      }
    } else {
      const base = style === 'stem' ? stem : mid, curve = new Path2D();
      curve.moveTo(xs[0], ys[0]); curve.bezierCurveTo(xs[1], ys[1], xs[2], ys[2], xs[3], ys[3]);
      const along = (lineWidth, tone) => { context.lineWidth = lineWidth; context.strokeStyle = tone; context.stroke(curve); };
      if (w * deviceScale > 2.2) { context.save(); context.translate(w * 0.16, -w * 0.18); along(w * 0.26, ink(base, 0.15)); context.restore(); }
      along(w, ink(base, style === 'plain' ? -0.08 : 0));
      if (style === 'trunk') along(w + Math.max(0.03 * radius, 1.2 / deviceScale), ink(base, -0.22));
    }
    context.restore();
  }
  function draw(context, item, travel) {
    const scale = currentSize(item, travel), pale = paleness(grownShare(item, travel)), { radius, hue, alpha } = item, { offX, offY, rotation, flipX, flipY, lit } = pose(item);
    drawTrack(context, item, scale, pale);
    // Small sprigs have their own artwork at half the size, because shrinking the full one blurs its lines away.
    const wanted = clamp(radius * deviceScale, 4, 360), drawn = Math.ceil((scale < 0.56 ? wanted / 2 : wanted) / 4) * 4;
    const [long, wide] = stretch(item, scale);
    context.save();
    context.translate(item.x + offX, item.y + offY); context.rotate(rotation); context.scale((flipX * radius * long) / drawn, (flipY * radius * wide) / drawn);
    if (item.glow) { context.shadowColor = item.shade; context.shadowBlur = item.glow; }
    const image = sprite(item.tip, item.variant, drawn, { ...look, lit, hue, pale: Math.round(pale * PALE_STEPS) });
    context.globalAlpha = alpha; context.drawImage(image.canvas, image.left, image.top);
    context.restore();
  }
  function drawCopies(context, mirrors, item, travel) {
    for (const mirror of mirrors) {
      context.save();
      if (mirror) context.transform(mirror.a, mirror.b, mirror.c, mirror.d, mirror.e, mirror.f);
      draw(context, item, travel);
      context.restore();
    }
  }
  return {
    add, sizeAt,
    /** The sprigs that are fully grown by now, oldest first. The caller draws them on the paint layer, and they are not drawn again. */
    settle(travel) {
      const grown = [];
      while (aimed && growing.length && travel - growing[0].travel >= length) grown.push(growing.shift());
      settled.push(...grown);
      return grown;
    },
    /** Draw sprigs, or without `items` those that still grow. */
    draw(context, mirrors, travel, items = growing) { for (const item of items) drawCopies(context, mirrors, item, travel); },
    /** The areas that look different from the last time this was asked. */
    changes(travel) {
      if (shown === travel && !settled.length) return [];
      const changed = [...settled, ...growing];
      shown = travel; settled = [];
      return changed.map(item => cover(item, travel));
    },
    /** Turn a first sprig toward the pointer until the stroke is long enough for a second. */
    aim(x, y) { if (!aimed) for (const item of growing) if (x !== item.at.x || y !== item.at.y) item.heading = Math.atan2(y - item.at.y, x - item.at.x); },
    /** A tap leaves one whole sprig. */
    finish() { if (count === 1) { alone = true; shown = undefined; } },
  };
}
