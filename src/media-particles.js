// Particles: points that leave the brush and draw as they travel. They move only while the brush does, and land in lift().
import { TILE, writePixel } from './media-surface.js';

const { ceil, cos, exp, floor, hypot, imul, max, min, round, sin, sqrt, PI } = Math;
const R = 0, A = 3, FIELDS = 4;
const hash = (x, y, seed) => { let h = imul(x, 374761393) ^ imul(y, 668265263) ^ imul(seed, 1442695041); h = imul(h ^ (h >>> 15), -2048144777); h = imul(h ^ (h >>> 13), -1028477379); return ((h ^ (h >>> 16)) >>> 1) / 2147483648; };
function drift(x, y, seed) {
  const cx = floor(x), cy = floor(y); let tx = x - cx, ty = y - cy; tx *= tx * (3 - 2 * tx); ty *= ty * (3 - 2 * ty);
  const a = hash(cx, cy, seed), b = hash(cx + 1, cy, seed), c = hash(cx, cy + 1, seed), d = hash(cx + 1, cy + 1, seed), top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * ty;
}

export function createParticles({ brush, size, opacity, ink, random }) {
  const spacing = max(1, size * .03), motion = brush.motion, force = brush.force / 100, life = round(10 + brush.trail * .9), flow = brush.flow / 100;
  // Steps are at least a pixel long, so a tiny brush would let far more trails go than fit on it. It lets fewer go, each stronger.
  const wide = max(size, 20), strong = motion === 'spring' ? flow : 1 - (1 - flow) ** sqrt(wide / size);
  const width = max(.35, size * brush.tipSize / 400), spread = size * brush.scatter / 200, field = floor(random('field')() * 1e6), shades = brush.shades / 100;

  function begin(surface, place) {
    const chance = random('particles'), alive = [];
    // Thick lines cost the most to draw. Many of them at once only cover each other, so fewer are let go.
    const most = max(4, ceil((motion === 'spring' ? 600 : 1000) / (width * place.grow)));
    let due = 0, sx, sy, sr, sa, color, box, under = false;
    function dot(tile, left, top, right, bottom) {
      const data = tile.data, cx = sx - tile.x - .5, cy = sy - tile.y - .5, edge = sr + .5;
      for (let y = top; y < bottom; y++) for (let x = left, at = (y * TILE + left) * FIELDS; x < right; x++, at += FIELDS) {
        const dx = x - cx, dy = y - cy, gap = edge - sqrt(dx * dx + dy * dy);
        if (gap <= 0) continue;
        const a = sa * (gap < 1 ? gap : 1), keep = 1 - a;
        data[at] = data[at] * keep + color[0] * a; data[at + 1] = data[at + 1] * keep + color[1] * a; data[at + 2] = data[at + 2] * keep + color[2] * a; data[at + 3] = data[at + 3] * keep + a;
      }
    }
    /**
     * Wet paint flows together: overlaps do not add up, so the line and its drops are one even film with smooth edges.
     * A drop keeps the color of paint it runs across, which is what `under` asks for.
     */
    function film(tile, left, top, right, bottom) {
      const data = tile.data, cx = sx - tile.x - .5, cy = sy - tile.y - .5, edge = sr + .5, [red, green, blue] = color;
      for (let y = top; y < bottom; y++) for (let x = left, at = (y * TILE + left) * FIELDS; x < right; x++, at += FIELDS) {
        const dx = x - cx, dy = y - cy, gap = edge - sqrt(dx * dx + dy * dy);
        if (gap <= 0) continue;
        const share = gap < 1 ? gap : 1, old = data[at + 3], a = max(old, share * sa), mix = under ? (a - old) / a : old ? share : 1, keep = old ? (1 - mix) * a / old : 0, add = mix * a;
        data[at] = data[at] * keep + red * add; data[at + 1] = data[at + 1] * keep + green * add; data[at + 2] = data[at + 2] * keep + blue * add; data[at + 3] = a;
      }
    }
    function blot(x, y, r, tint) {
      sx = place.a * x + place.c * y + place.e; sy = place.b * x + place.d * y + place.f; sr = max(.5, r * place.grow); sa = flow * min(1, r * place.grow / .5); color = tint;
      surface.each(sx - sr - 1, sy - sr - 1, sx + sr + 1, sy + sr + 1, film); surface.touch(sx - sr - 1, sy - sr - 1, sx + sr + 1, sy + sr + 1);
    }
    /** Run a drop further down. It starts wide where it leaves the line, thins out, slows, and swells to a bead where it stops. */
    function run(p) {
      const left = p.far - p.gone, next = min(p.far, p.gone + max(size * .004, min(p.pace, left * .12)));
      const gapless = max(.5 / place.grow, p.r * .18), steps = max(1, ceil((next - p.gone) / gapless));
      under = true;
      for (let i = 1; i <= steps; i++) {
        const s = p.gone + (next - p.gone) * i / steps, neck = max(0, 1 - s / (p.r * 7)), near = max(0, 1 - (p.far - s) / (p.r * 4.2)), swell = near * near * (3 - 2 * near);
        const x = p.x + (drift(s / (size * .45), p.seed * 99, field) - p.start) * p.sway, dark = 1 - shades * .35 * swell;
        blot(x, p.y + s, p.r * (.62 + .9 * neck * neck + swell), dark < 1 ? p.color.map(v => v * dark) : p.color);
      }
      p.gone = next; under = false;
    }
    /** A soft curve through the middles of the particle's last two moves, so fast turns stay round. */
    function trace(p, thick, strength) {
      const ax = (p.bx + p.ax) / 2, ay = (p.by + p.ay) / 2, ex = (p.ax + p.x) / 2, ey = (p.ay + p.y) / 2, length = hypot(p.ax - ax, p.ay - ay) + hypot(ex - p.ax, ey - p.ay);
      const r = max(.5, thick * place.grow), thin = min(1, thick * place.grow / .5), steps = max(1, ceil(length * place.grow / max(.5, r * .5))), each = length * place.grow / steps;
      if (!each) return;
      sr = r; sa = (1 - (1 - min(.99, strength)) ** (each / (r * 1.6))) * thin; color = p.color;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t, x = a * ax + b * p.ax + c * ex, y = a * ay + b * p.ay + c * ey;
        sx = place.a * x + place.c * y + place.e; sy = place.b * x + place.d * y + place.f;
        surface.each(sx - r - 1, sy - r - 1, sx + r + 1, sy + r + 1, dot);
        box ??= [sx, sy, sx, sy]; if (sx < box[0]) box[0] = sx; if (sy < box[1]) box[1] = sy; if (sx > box[2]) box[2] = sx; if (sy > box[3]) box[3] = sy;
      }
    }
    function release(x, y, vx, vy, travel, extra) {
      const variation = chance() * 2 - 1, shade = (chance() * 2 - 1) * shades, tint = ink(variation, travel / size, chance).map(v => shade > 0 ? v + (1 - v) * shade * .6 : v * (1 + shade * .6));
      alive.push({ x, y, ax: x, ay: y, bx: x, by: y, vx, vy, age: 0, life: round(life * (.45 + .75 * chance())), width: width * (1 - brush.sizeVary / 100 * chance()), color: tint, seed: chance(), ...extra });
    }
    /** Move every particle one tick and draw where it went. */
    function tick(at) {
      for (const p of alive) {
        if (motion === 'flow') {
          // A slow field of directions, so neighbors travel together and curl apart.
          const bend = drift(p.x / (size * 1.3), p.y / (size * 1.3), field) * 2 + drift(p.x / (size * .6), p.y / (size * .6), field + 1) * .6 - 1.3;
          const turn = p.course + bend * PI * (.4 + force * 1.6), pull = .03 + force * .06, speed = size * (.018 + force * .022) * (.6 + p.seed * .8);
          p.vx += (cos(turn + p.lean) * speed - p.vx) * pull; p.vy += (sin(turn + p.lean) * speed - p.vy) * pull;
        } else if (motion === 'fall') {
          p.vy += size * (.0004 + .0022 * force); p.vx *= .985; p.vx += size * .0011 * (drift(p.y / (size * .5), p.seed * 99, field) - .5);
        } else {
          // Each hangs from its own point, which circles the brush, so the trails wind around each other.
          const c = cos(p.age * p.spin), s = sin(p.age * p.spin);
          p.vx = (p.vx + (at.x + p.ox * c - p.oy * s - p.x) * p.pull) * p.drag; p.vy = (p.vy + (at.y + p.ox * s + p.oy * c - p.y) * p.pull) * p.drag;
        }
        p.bx = p.ax; p.by = p.ay; p.ax = p.x; p.ay = p.y; p.x += p.vx; p.y += p.vy; p.age++;
        const part = p.age / p.life, fade = motion === 'spring' ? min(1, p.age / 6) * p.fade : min(1, p.age / 4) * (1 - part) ** .7;
        if (p.age > 1) trace(p, p.width * (motion === 'spring' ? .5 + .5 * p.fade : 1 - .65 * part), strong * fade);
      }
      if (motion !== 'spring') for (let i = alive.length - 1; i >= 0; i--) if (alive[i].age >= alive[i].life) { alive[i] = alive.at(-1); alive.pop(); }
    }
    function show() { if (box) surface.touch(box[0] - width * place.grow - 3, box[1] - width * place.grow - 3, box[2] + width * place.grow + 3, box[3] + width * place.grow + 3); box = undefined; }
    let wet, aim, nextColor = 0;
    /** The painted line stays as a band of wet paint, and drops gather along its lower edge. */
    function drip({ x, y, scale, moved, travel, pressure }) {
      if (travel >= nextColor) { nextColor = travel + size * .8; aim = ink(chance() * 2 - 1, travel / size, chance); wet ??= aim; }
      const mix = 1 - exp(-moved / (size * .4)); if (wet !== aim) wet = wet.map((v, i) => v + (aim[i] - v) * mix);
      const band = size * brush.tipSize / 200 * scale;
      blot(x, y, band, wet);
      due += moved ? brush.trails * moved / wide * (.5 + pressure) : .75;
      for (; due >= 1; due -= .5 + chance()) {
        const seed = chance(), r = max(min(.6, band), size * .055 * (1 - brush.sizeVary / 100 * chance() * .8)), across = (chance() * 2 - 1) * .6, low = band * sqrt(1 - across * across);
        // Most drops stop early and a few run far. A heavy drop runs faster.
        alive.push({ x: x + across * band, y: y + low - r * 1.2, r, far: r * 3 + size * brush.trail / 100 * (.25 + 3 * chance() ** 2.2), gone: 0, pace: size * .03 * (.5 + r / (size * .055)), seed, start: drift(0, seed * 99, field), sway: size * force * .35, color: wet });
      }
      for (let i = alive.length - 1; i >= 0; i--) { run(alive[i]); if (alive[i].gone >= alive[i].far) { alive[i] = alive.at(-1); alive.pop(); } }
    }
    const inDisc = () => { const a = chance() * PI * 2, d = sqrt(chance()) * spread; return [cos(a) * d, sin(a) * d]; };
    return {
      step(at) {
        if (motion === 'drip') { drip(at); return; }
        const { x, y, direction, moved, travel, pressure, scale } = at;
        if (motion === 'spring') {
          if (!alive.length) for (let i = 0; i < min(brush.trails, most); i++) {
            const [ox, oy] = inDisc(), away = size * (.1 + .4 * chance()), turn = chance() * PI * 2;
            release(x + cos(turn) * away, y + sin(turn) * away, 0, 0, 0, { ox, oy, pull: (.006 + .06 * force) * (.35 + 1.3 * chance()), drag: .84 + .14 * brush.trail / 100 * (.75 + .25 * chance()), spin: (chance() < .5 ? -1 : 1) * (.05 + .13 * chance()), fade: 1 });
          }
          if (ink.changes && brush.rainbow) for (const p of alive) p.color = ink(p.seed * 2 - 1, travel / size, chance);
        } else {
          // `trails` is how many leave over one brush width. A single touch lets a small burst go.
          due += moved ? brush.trails * moved / wide * (.4 + 1.2 * pressure) : max(1, brush.trails * .25);
          for (; due >= 1; due--) {
            if (alive.length >= most) continue;
            const [ox, oy] = inDisc(), turn = direction + (chance() - .5) * PI * (motion === 'fall' ? 2 : .7), push = size * (motion === 'fall' ? .018 * chance() : .012 + .02 * chance());
            release(x + ox * scale, y + oy * scale, cos(turn) * push, sin(turn) * push - (motion === 'fall' ? size * .008 * chance() : 0), travel, { course: direction, lean: (chance() - .5) * .4 });
          }
        }
        tick(at); show();
      },
      lift(at) {
        if (motion === 'drip') { for (const p of alive) while (p.gone < p.far) run(p); return; }
        if (motion === 'spring') for (let i = 0; i < 90; i++) { for (const p of alive) p.fade = (1 - i / 90) ** 1.5; tick(at); }
        else while (alive.length) tick(at);
        show();
      },
    };
  }
  function shade(tile, left, top, right, bottom, bytes) {
    const { data, source } = tile;
    for (let y = top; y < bottom; y++) for (let x = left, n = (y * TILE + left) * FIELDS, at = (y * TILE + left) * 4; x < right; x++, n += FIELDS, at += 4) {
      if (data[n + A] < .004) continue;
      const rest = (1 - data[n + A] * opacity) * source[at + 3] / 65025;
      writePixel(bytes, at, data[n + R] * opacity + source[at] * rest, data[n + R + 1] * opacity + source[at + 1] * rest, data[n + R + 2] * opacity + source[at + 2] * rest, data[n + A] * opacity + rest * 255);
    }
  }
  return { fields: FIELDS, spacing, directed: false, begin, shade };
}
