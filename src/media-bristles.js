// Real bristles and thick paint. Every hair paints its own line: it has its own shade, picks up color, and runs dry.
import { noise, paperReader } from './brush-textures.js';
import { clamp, smooth } from './math.js';
import { TILE, erasePixel, writePixel } from './media-surface.js';

const { abs, ceil, cos, exp, floor, hypot, max, min, round, sin, sqrt, PI } = Math;
/** Slow chance along one hair, 0 to 1. */
function waver(seed, at) {
  const cell = floor(at), part = at - cell, value = n => { const v = sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - floor(v); };
  return value(cell) + (value(cell + 1) - value(cell)) * part * part * (3 - 2 * part);
}
/** A lighter or darker version of a color, for `shade` from -1 to 1. */
function shaded(color, shade) { return color.map(v => shade > 0 ? v + (1 - v) * shade * .45 : v * (1 + shade * .5)); }
// Per pixel: premultiplied color, coverage, height of the paint, and how much of the paper shows, -1 to 1.
const R = 0, A = 3, HEIGHT = 4, OPEN = 5, FIELDS = 6, RIM = 3;

export function createBristles({ brush, size, opacity, erase, ink, random, map }) {
  const thick = brush.effect === 'thick', chance = random('hairs'), radius = max(.6, size * brush.tipSize / 200), depth = brush.aspect / 100;
  const count = clamp(round(min(brush.bristles, radius * 2.4)), 3, 160), lane = radius * 2 / count, flow = brush.flow / 100, pickup = brush.pickup / 100, relief = thick ? brush.relief / 100 : 0, bumps = thick ? brush.bumps / 100 : 0;
  const run = brush.load >= 100 ? Infinity : size * (brush.load / 100) ** 2 * 40, dry = brush.load === 0, feel = min(1, brush.pressure / 30);
  const hairs = Array.from({ length: count }, (_, i) => {
    const across = clamp((i + .5 + (chance() - .5) * .7) / count * 2 - 1, -1, 1), shade = (chance() + chance() - 1) * brush.shades / 100;
    const variation = chance() * 2 - 1;
    // The outer hairs are pushed up into a ridge on both sides of the stroke.
    return { across, along: (sqrt(1 - across * across) * (chance() < .5 ? -1 : 1) * .16 + (chance() - .5) * .18) * depth, r: max(.6, lane * (.95 + .7 * chance())), rise: .25 + 1.5 * chance() ** 2.2, shade, variation, color: ink(variation, 0, chance), stiff: chance(), carry: .25 + chance() ** 2 * 1.1, run: run * (.55 + .9 * chance()), seed: chance() * 97, edge: 1 + smooth(.82, 1, abs(across)) * .9 };
  });
  for (const hair of hairs) hair.color = shaded(hair.color, hair.shade);

  const grain = brush.grain / 100, strengths = new Float64Array(TILE);
  /** The texture strength of a row of pixels, starting at number `n` of a tile's data, and -1 where there is no paint. */
  function strengthOf(data, n, count) {
    for (let x = 0; x < count; x++, n += FIELDS) strengths[x] = data[n + A] < .004 ? -1 : grain + data[n + OPEN] / data[n + A] * grain * (1 - grain);
    return strengths;
  }
  let ground, taken = 0, pass = 0;
  const worn = map({ strengthAt: (x, y, count) => strengthOf(ground.tileOf(x, y).data, ground.placeIn(x, y) * FIELDS, count) });
  const lies = grain && !worn ? paperReader(brush.texture, brush.textureScale / 100, brush.textureAngle) : null, paper = grain ? (x, y, count, data, n, gone) => (worn ? worn.read : lies)(x, y, count, strengthOf(data, n, count), gone) : null;
  const touched = ({ scale, heading, direction, moved }) => {
    const r = radius * scale, lean = (brush.turn === 'follow' ? heading : 0) + brush.angle * PI / 180 - direction, half = moved ? hypot(sin(lean), cos(lean) * depth) : 1;
    return { reach: r * 1.15 + lane * 2.5 + size * .03 + 2, inner: r * half * .7, outer: max(1, r * half + lane) };
  };

  function begin(surface, place) {
    ground = surface;
    const states = hairs.map(hair => ({ x: 0, y: 0, down: false, r: hair.color[0], g: hair.color[1], b: hair.color[2], held: 0 }));
    const under = new Float64Array(4);
    let sr, sg, sb, sa, sh, so, sx, sy, sRise, sSoft;
    /** What lies at a point now: the stroke so far over the picture. */
    function look(x, y) {
      x = floor(x); y = floor(y);
      if (x < 0 || y < 0 || x >= surface.width || y >= surface.height) { under[3] = 0; return; }
      const tile = surface.tileOf(x, y), at = surface.placeIn(x, y), s = tile.source, d = tile.data, n = at * FIELDS, rest = (1 - d[n + A]) * s[at * 4 + 3] / 65025;
      const alpha = under[3] = d[n + A] + rest * 255;
      if (alpha < .004) { under[3] = 0; return; }
      for (let i = 0; i < 3; i++) under[i] = (d[n + i] + s[at * 4 + i] * rest) / alpha;
    }
    function stampTile(tile, left, top, right, bottom) {
      const data = tile.data, cx = sx - tile.x - .5, cy = sy - tile.y - .5, reach = sSoft * sSoft, inverse = 2 / reach, ridge = 1 / (sRise * sRise), full = sa, red = sr, green = sg, blue = sb, open = so, height = sh, now = pass;
      // The notes on the paint of a tile are ready for a whole step. Paint without a note is from the first pass, which needs none.
      if (now > 1 && tile.noted !== taken) { tile.noted = taken; tile.notes = worn.paintIn(tile.x, tile.y); }
      const notes = now > 1 && tile.notes;
      for (let y = top; y < bottom; y++) {
        const dy = y - cy, dy2 = dy * dy, half2 = reach - dy2;
        if (half2 <= 0) continue;
        const half = sqrt(half2), from = max(left, ceil(cx - half)), to = min(right, floor(cx + half) + 1);
        if (notes) for (let n = y * TILE + from, end = y * TILE + to; n < end; n++) {
          const before = notes[n] >> 1;
          if (before !== now) notes[n] = now * 2 + ((before || (data[n * FIELDS + A] > 0 ? 1 : 0)) === now - 1 ? 1 : 0);
        }
        for (let x = from, at = (y * TILE + from) * FIELDS; x < to; x++, at += FIELDS) {
          const dx = x - cx, d2 = dx * dx + dy2, body = 2 - d2 * inverse, a = body > 1 ? full : full * body, keep = 1 - a;
          data[at] = data[at] * keep + red * a; data[at + 1] = data[at + 1] * keep + green * a; data[at + 2] = data[at + 2] * keep + blue * a; data[at + 3] = data[at + 3] * keep + a;
          data[at + 5] = data[at + 5] * keep + open * a;
          if (height) { const bulge = 1 - d2 * ridge; if (bulge > 0) data[at + 4] += height * bulge * bulge; }
        }
      }
    }
    function draw(fromX, fromY, toX, toY, radius, alpha, height) {
      const length = hypot(toX - fromX, toY - fromY), gap = max(1.1, radius * .42), steps = max(1, ceil(length / gap)), spread = length / steps || gap;
      // Dabs overlap, so each lays just the share that adds up to `alpha` along the line.
      sRise = max(1, radius * .95); sSoft = radius + .5; sa = 1 - (1 - min(.995, alpha)) ** min(1, spread / (radius * 1.4)); sh = height * min(1, spread / radius * .75);
      for (let i = 1; i <= steps; i++) {
        sx = fromX + (toX - fromX) * i / steps; sy = fromY + (toY - fromY) * i / steps;
        surface.each(sx - sSoft - .5, sy - sSoft - .5, sx + sSoft + .5, sy + sSoft + .5, stampTile);
      }
    }
    function step({ x, y, heading, direction, pressure, scale, travel, moved, pace }) {
      taken++; pass = worn ? worn.passNow() : 0;
      const angle = (brush.turn === 'follow' ? heading : 0) + brush.angle * PI / 180, c = cos(angle), s = sin(angle), dirX = cos(direction), dirY = sin(direction);
      const hold = 1 - exp(-moved / (size * .5)), press = 1.3 + (pressure - .55) * 1.6 * feel - clamp(pace / 12, 0, .35) * feel;
      const cx = place.a * x + place.c * y + place.e, cy = place.b * x + place.d * y + place.f;
      let leftmost = cx, rightmost = cx, topmost = cy, lowest = cy;
      for (let i = 0; i < count; i++) {
        const hair = hairs[i], state = states[i], sway = (waver(hair.seed, travel / (size * .9)) - .5) * min(lane * 1.6, size * .05);
        const u = (hair.across * radius + sway) * scale, v = hair.along * radius * scale, px = x + u * c - v * s, py = y + u * s + v * c;
        const toX = place.a * px + place.c * py + place.e, toY = place.b * px + place.d * py + place.f;
        // A light touch leaves the stiffer hairs off the picture.
        const contact = smooth(0, .16, press - hair.stiff), fromX = state.down ? state.x : toX, fromY = state.down ? state.y : toY;
        state.x = toX; state.y = toY; state.down = true;
        const left = dry ? 0 : run === Infinity ? 1 : 1 - smooth(.35, 1.15, travel / hair.run), patchy = left >= 1 ? 1 : clamp((left * 1.3 - waver(hair.seed + 5, travel / (size * .22))) * 5, 0, 1);
        const own = ink.changes && brush.rainbow ? shaded(ink(hair.variation, travel / size, chance), hair.shade) : hair.color;
        let held = state.held;
        if (pickup) {
          const reach = hair.r * scale + 1.5; look(toX + (place.a * dirX + place.c * dirY) * reach, toY + (place.b * dirX + place.d * dirY) * reach);
          // A brush without paint of its own carries color further, and some hairs further than others.
          const rate = 1 - exp(-moved / (size * (dry ? hair.carry : .3)));
          held = state.held += (under[3] - held) * (dry && !moved ? 1 : rate);
          // An empty hair holds only what it found, so the first paint it meets decides its color.
          const mix = dry ? (held > .001 ? min(1, under[3] * (moved ? rate : 1) / held) : 0) : pickup * (1 - exp(-moved / (size * .12))) * under[3]; state.r += (under[0] - state.r) * mix; state.g += (under[1] - state.g) * mix; state.b += (under[2] - state.b) * mix;
          const back = left * hold * (1 - pickup * .75); state.r += (own[0] - state.r) * back; state.g += (own[1] - state.g) * back; state.b += (own[2] - state.b) * back;
        } else { state.r = own[0]; state.g = own[1]; state.b = own[2]; }
        const amount = flow * contact * (patchy + (1 - patchy) * pickup * held * .9);
        if (amount < .01) continue;
        sr = state.r; sg = state.g; sb = state.b;
        so = clamp((1 - left) * 1.1 + (.5 - pressure) * 1.2 + (pace / (pace + .8) - .5) * (pace ? .6 : 0), -.9, .95);
        const lump = .55 + .9 * waver(hair.seed + 9, travel / (lane * 9)), r = hair.r * max(.35, sqrt(scale)) * place.grow;
        draw(fromX, fromY, toX, toY, max(.5, r), amount, relief ? relief * (1 - bumps * .85) * lane * place.grow * .85 * hair.edge * hair.rise * lump * max(patchy, dry ? held * .7 : .15) * contact : 0);
        const pad = r + RIM;
        leftmost = min(leftmost, fromX - pad, toX - pad); rightmost = max(rightmost, fromX + pad, toX + pad); topmost = min(topmost, fromY - pad, toY - pad); lowest = max(lowest, fromY + pad, toY + pad);
      }
      surface.touch(leftmost, topmost, rightmost, lowest);
    }
    return { step };
  }
  return { fields: FIELDS, spacing: max(1, size * .03), directed: true, begin, touched, shade: createShade({ paper, opacity, erase, relief, bumps: bumps && createBumps(radius, relief * bumps) }) };
}

/** Bumps that stand up out of the paint with no direction of their own, as a plaster roller leaves. Reads the heights of a tile with a pixel around it. */
function createBumps(radius, strength) {
  const SIDE = TILE + 2, cell = max(3, radius * .3), rough = noise([[cell, cell], [cell * .42, cell * .42]], 541), u = new Float64Array(SIDE), v = new Float64Array(SIDE);
  return tile => {
    if (tile.bumps) return tile.bumps;
    const heights = tile.bumps = new Float32Array(SIDE * SIDE);
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) { u[x] = tile.x + x - 1; v[x] = tile.y + y - 1; }
      const row = rough(u, v, SIDE);
      for (let x = 0; x < SIDE; x++) heights[y * SIDE + x] = smooth(.3, .72, row[x]) * cell * .55 * strength;
    }
    return heights;
  };
}

/** The paint over the picture. Thick paint gets light from the upper left, also on ridges that were already there. */
function createShade({ paper, opacity, erase, relief, bumps }) {
  const SIDE = TILE + 2, heights = new Float32Array(SIDE * SIDE), covers = new Float32Array(SIDE * SIDE), removed = new Float64Array(TILE);
  return (tile, left, top, right, bottom, bytes, surface) => {
    const { data, source } = tile, across = right - left, stride = across + 2;
    if (relief) surface.gather(HEIGHT, tile.x + left - 1, tile.y + top - 1, stride, bottom - top + 2, heights);
    if (bumps) {
      // They end with the paint, so its edge stands up as well.
      const raised = bumps(tile); surface.gather(A, tile.x + left - 1, tile.y + top - 1, stride, bottom - top + 2, covers);
      for (let y = 0, h = 0; y < bottom - top + 2; y++) for (let x = 0, n = (top + y) * SIDE + left; x < stride; x++, h++, n++) heights[h] += raised[n] * covers[h];
    }
    for (let y = top; y < bottom; y++) {
      const start = (y * TILE + left) * FIELDS;
      if (paper) paper(tile.x + left, tile.y + y, across, data, start, removed);
      for (let x = 0, n = start, at = (y * TILE + left) * 4, h = (y - top + 1) * stride + 1; x < across; x++, n += FIELDS, at += 4, h++) {
        const covered = data[n + A];
        if (covered < .004) continue;
        const part = opacity * (paper ? 1 - removed[x] : 1), alpha = covered * part;
        if (erase) { erasePixel(bytes, at, alpha); continue; }
        let r = data[n + R] / covered, g = data[n + R + 1] / covered, b = data[n + R + 2] / covered;
        if (relief) {
          const nw = heights[h - stride - 1], se = heights[h + stride + 1], ne = heights[h - stride + 1], sw = heights[h + stride - 1];
          const gx = (2 * (heights[h + 1] - heights[h - 1]) + se - nw + ne - sw) / 8, gy = (2 * (heights[h + stride] - heights[h - stride]) + se - nw + sw - ne) / 8;
          let light = (gx + gy) / sqrt(1 + gx * gx + gy * gy) * .8;
          if (source[at + 3] > 8) light += oldRidge(surface, tile, at, x + left, y) * relief * .7;
          if (light > 0) { const shine = min(1, light) ** 3 * .4, lift = min(.75, light * .3 + shine); r += (1 - r) * lift; g += (1 - g) * lift; b += (1 - b) * lift; }
          else { const dim = max(.3, 1 + light * .62); r *= dim; g *= dim; b *= dim; }
        }
        const rest = (1 - alpha) * source[at + 3] / 65025;
        writePixel(bytes, at, r * alpha + source[at] * rest, g * alpha + source[at + 1] * rest, b * alpha + source[at + 2] * rest, alpha + rest * 255);
      }
    }
  };
}
/** How much brighter a pixel of the picture is than its surroundings. Paint laid over a dry ridge keeps its shape. */
function oldRidge(surface, tile, at, x, y) {
  const own = brightness(tile.source, at, 0);
  let away = 0;
  if (x < 2 || y < 2 || x > TILE - 3 || y > TILE - 3) {
    for (let i = 0; i < 4; i++) { const px = tile.x + x + (i === 0 ? -2 : i === 1 ? 2 : 0), py = tile.y + y + (i === 2 ? -2 : i === 3 ? 2 : 0); away += brightness(surface.tileOf(px, py).source, surface.placeIn(px, py) * 4, own); }
  } else away = brightness(tile.source, at - 8, own) + brightness(tile.source, at + 8, own) + brightness(tile.source, at - TILE * 8, own) + brightness(tile.source, at + TILE * 8, own);
  const step = own - away / 4;
  // A big step is the border between two colors, which is flat.
  return clamp(step / 60, -.6, .6) * (1 - smooth(22, 55, abs(step)));
}
const brightness = (source, at, empty) => source[at + 3] > 8 ? source[at] * .3 + source[at + 1] * .59 + source[at + 2] * .11 : empty;
