// Brush textures. A texture is a field over unbounded coordinates in pixels, so it never repeats as a tile does.
import { makeSurface } from './brushes.js';
import { clamp, smooth } from './math.js';
import { hash, lattice } from './value-noise.js';

const { abs, ceil, cos, exp, floor, hypot, max, min, sin, sqrt, PI } = Math;
/** 1 above zero and 0 below, without a branch the processor would have to guess at for every pixel. */
const over = value => min(1, max(0, value * 1e12));
const mod = (value, n) => ((value % n) + n) % n;
/** Distance from the middle of a cell of width n, -n/2 to n/2. */
const cell = (value, n) => mod(value, n) - n / 2;

/**
 * Textures work on batches: they read u, v and the texture strength `share` of every pixel and write `removed`, how much
 * paint goes there, 0 to 1. Calls per pixel would make the browser allocate every number.
 */
const BATCH = 1024;
const batch = { u: new Float64Array(BATCH), v: new Float64Array(BATCH), share: new Float64Array(BATCH), removed: new Float64Array(BATCH) };

/**
 * Smooth noise from 0 to 1 at every (u, v) of a batch. Each octave is a [width, height] cell in pixels and counts half as
 * much as the one before. Turning every octave hides the square lattice.
 */
export function noise(octaves, seed, turn = .7) {
  const out = new Float64Array(BATCH), total = octaves.reduce((sum, _, index) => sum + 1 / 2 ** index, 0);
  const layers = octaves.map(([across, down], index) => ({ xu: cos(turn * (index + 1)) / across, xv: -sin(turn * (index + 1)) / across, yu: sin(turn * (index + 1)) / down, yv: cos(turn * (index + 1)) / down,
    weight: 1 / 2 ** index / total, seed: seed + index }));
  return (u, v, count) => {
    out.fill(0, 0, count);
    for (const { xu, xv, yu, yv, weight, seed } of layers) {
      // Neighboring pixels mostly share a cell, so its corners are kept.
      let column = NaN, row = NaN, a = 0, b = 0, c = 0, d = 0;
      for (let i = 0; i < count; i++) {
        const fx = u[i] * xu + v[i] * xv, fy = u[i] * yu + v[i] * yv, x = floor(fx), y = floor(fy);
        if (x !== column || y !== row) { column = x; row = y; a = hash(x, y, seed); b = hash(x + 1, y, seed); c = hash(x, y + 1, seed); d = hash(x + 1, y + 1, seed); }
        out[i] += lattice(a, b, c, d, fx - x, fy - y) * weight;
      }
    }
    return out;
  };
}

/**
 * Slow fields, worked out in squares of 16 by 16 points `step` pixels apart and blended between the points. `fill(u, v, count)`
 * returns one array per field. The result holds the fields of each pixel side by side. The squares are kept between strokes.
 */
function blended(step, fields, fill) {
  const SIDE = 17, POINTS = SIDE * SIDE, span = (SIDE - 1) * step, squares = new Map(), us = new Float64Array(POINTS), vs = new Float64Array(POINTS), out = new Float64Array(BATCH * fields);
  function squareAt(column, row) {
    const key = column * 67108864 + row;
    let square = squares.get(key);
    if (!square) {
      for (let i = 0; i < POINTS; i++) { us[i] = column * span + i % SIDE * step; vs[i] = row * span + floor(i / SIDE) * step; }
      square = new Float32Array(POINTS * fields);
      fill(us, vs, POINTS).forEach((values, field) => { for (let i = 0; i < POINTS; i++) square[i * fields + field] = values[i]; });
      if (squares.size >= 4096) squares.delete(squares.keys().next().value);
      squares.set(key, square);
    }
    return square;
  }
  return (u, v, count) => {
    let column = NaN, row = NaN, values;
    for (let i = 0; i < count; i++) {
      const fx = u[i] / step, fy = v[i] / step, x = floor(fx), y = floor(fy), sx = x >> 4, sy = y >> 4;
      if (sx !== column || sy !== row) { column = sx; row = sy; values = squareAt(sx, sy); }
      const at = ((y & 15) * SIDE + (x & 15)) * fields, below = at + SIDE * fields, tx = fx - x, ty = fy - y;
      const a = (1 - tx) * (1 - ty), b = tx * (1 - ty), c = (1 - tx) * ty, d = tx * ty;
      for (let field = 0; field < fields; field++) out[i * fields + field] = values[at + field] * a + values[at + fields + field] * b + values[below + field] * c + values[below + fields + field] * d;
    }
    return out;
  };
}

/** The same as `blended`, worked out at every pixel. For textures so small that each pixel would need new squares. */
function exact(step, fields, fill) {
  const out = new Float64Array(BATCH * fields);
  return (u, v, count) => { fill(u, v, count).forEach((values, field) => { for (let i = 0; i < count; i++) out[i * fields + field] = values[i]; }); return out; };
}

/** Distance in pixels to the nearest border between cells grown around one scattered point per `size` square. Places with nothing in `wanted` are skipped. */
function cellBorder(size, seed) {
  const out = new Float64Array(BATCH), px = new Float64Array(9), py = new Float64Array(9);
  return (u, v, count, wanted) => {
    let column = NaN, row = NaN;
    for (let at = 0; at < count; at++) {
      if (wanted && !wanted[at]) { out[at] = size; continue; }
      const x = floor(u[at] / size), y = floor(v[at] / size);
      if (x !== column || y !== row) {
        column = x; row = y;
        for (let i = 0; i < 9; i++) { const cx = x + i % 3 - 1, cy = y + floor(i / 3) - 1; px[i] = (cx + .08 + .84 * hash(cx, cy, seed)) * size; py[i] = (cy + .08 + .84 * hash(cx, cy, seed + 1)) * size; }
      }
      let near = Infinity, next = Infinity, own = 0, other = 0;
      for (let i = 0; i < 9; i++) { const dx = u[at] - px[i], dy = v[at] - py[i], d = dx * dx + dy * dy; if (d < near) { next = near; other = own; near = d; own = i; } else if (d < next) { next = d; other = i; } }
      // The border lies halfway between the two nearest points.
      const gx = px[other] - px[own], gy = py[other] - py[own];
      out[at] = (next - near) * .5 / sqrt(gx * gx + gy * gy);
    }
    return out;
  };
}

/**
 * A texture that keeps a grid. `level(x, y)` describes one 32 by 32 block of it as [base, wear, limit]. A pixel loses its
 * paint where base + wear times its own random number, or the limit, is under the strength.
 */
const grid = level => () => {
  const blocks = [0, 1, 2].map(part => Float64Array.from({ length: 1024 }, (_, i) => level(i % 32, floor(i / 32))[part] ?? (part === 2 ? 1e6 : 0))), [base, wear, limit] = blocks;
  return ({ u, v, share, removed }, count) => {
    for (let i = 0; i < count; i++) {
      const x = floor(u[i]), y = floor(v[i]), at = (y & 31) << 5 | x & 31;
      removed[i] = over(share[i] - min(limit[at], base[at] + wear[at] * hash(x, y, 7)));
    }
  };
};
/** A texture cut out of noise. `level` gets the noise, a random number for the pixel and its place. */
const cut = (level, octaves = [[32, 32], [8, 8], [4, 4]]) => () => {
  const field = noise(octaves, 31);
  return ({ u, v, share, removed }, count) => { const values = field(u, v, count); for (let i = 0; i < count; i++) removed[i] = over(share[i] - level(values[i], hash(floor(u[i]), floor(v[i]), 7), u[i], v[i])); };
};
const ORDERED = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], CLUSTER = [12, 5, 6, 13, 4, 0, 1, 7, 11, 3, 2, 8, 15, 10, 9, 14];

/** A texture: its name in the brush editor and the function that makes it. A pattern is a texture with a regular design. */
const texture = (label, make) => ({ label, make });
const pattern = (label, make) => ({ label, make, pattern: true });
/** Every texture by id, in the order the brush editor lists them. `slow` makes the fields that change little from pixel to pixel. */
const TEXTURES = {
  dots: texture('Paper', grid(() => [0, 1])),
  canvas: texture('Canvas weave', grid((x, y) => x % 4 === 0 || y % 4 === 0 ? [-1 / 6, 1 / 1.5] : [0, 4])),
  cloud: texture('Cloudy', () => {
    const field = noise([[32, 32], [16, 16], [8, 8], [4, 4]], 11);
    return ({ u, v, share, removed }, count) => { const level = field(u, v, count); for (let i = 0; i < count; i++) { const edge = .42 + (share[i] - .5) * .7; removed[i] = smooth(edge + .08, edge - .08, level[i]); } };
  }),
  fiber: texture('Fibers', slow => {
    const field = noise([[64, 4], [32, 2], [16, 1]], 21, 0), lean = noise([[90, 30]], 25), sway = slow(8, 1, (u, v, count) => [lean(u, v, count)]), bent = new Float64Array(BATCH);
    return ({ u, v, share, removed }, count) => {
      const bend = sway(u, v, count);
      for (let i = 0; i < count; i++) bent[i] = v[i] + 9 * bend[i];
      const level = field(u, bent, count);
      for (let i = 0; i < count; i++) { const edge = .5 + (share[i] - .5) * .7; removed[i] = smooth(edge + .06, edge - .06, level[i]); }
    };
  }),
  halftone: texture('Halftone dots', grid((x, y) => [(1 - hypot(x % 8 - 3.5, y % 8 - 3.5) / 5.2) / .8])),
  crackle: texture('Cracks', slow => {
    // Wide cracks around large plates, with thinner ones inside some of them. The bend stretches and squeezes both, so small and large plates mix.
    const bendX = noise([[170, 170]], 41), bendY = noise([[170, 170]], 42), rough = noise([[16, 16], [7, 7]], 43), worn = noise([[40, 40]], 46), crazed = noise([[110, 110], [45, 45]], 47);
    const plates = cellBorder(38, 50), chips = cellBorder(19, 60), x = new Float64Array(BATCH), y = new Float64Array(BATCH), fine = new Float64Array(BATCH), wide = new Float64Array(BATCH), thin = new Float64Array(BATCH);
    const shape = slow(8, 4, (u, v, count) => [bendX(u, v, count), bendY(u, v, count), worn(u, v, count), crazed(u, v, count)]);
    // Both fields hold the distance to a crack for a crack of average width, so wide cracks are nearer and missing ones far away.
    const cracks = slow(2, 2, (u, v, count) => {
      const bend = shape(u, v, count), jag = rough(u, v, count);
      for (let i = 0, at = 0; i < count; i++, at += 4) {
        x[i] = u[i] + 66 * bend[at] + 5 * jag[i]; y[i] = v[i] + 66 * bend[at + 1] - 5 * jag[i]; wide[i] = .5 + bend[at + 2];
        const width = wide[i] * smooth(.3, .62, bend[at + 3]); fine[i] = width < .65 ? 0 : width;
      }
      const plate = plates(x, y, count), chip = chips(x, y, count, fine);
      for (let i = 0; i < count; i++) { wide[i] = plate[i] / wide[i]; thin[i] = fine[i] ? chip[i] / fine[i] : 20; }
      return [wide, thin];
    });
    return ({ u, v, share, removed }, count) => {
      const near = cracks(u, v, count);
      for (let i = 0; i < count; i++) removed[i] = min(1, max(0, .5 + max(.2 + share[i] * 4.2 - near[i * 2], share[i] * 2.6 - near[i * 2 + 1])));
    };
  }),
  stone: texture('Stone', () => {
    const field = noise([[8, 8], [4, 4], [2, 2]], 71);
    return ({ u, v, share, removed }, count) => { const level = field(u, v, count); for (let i = 0; i < count; i++) removed[i] = over(max(.2 + share[i] * .6 - level[i], share[i] * .2 - hash(floor(u[i]), floor(v[i]), 7))); };
  }),
  // The bumps of drawing and watercolor paper: chalk catches on them and pigment settles between them.
  tooth: texture('Paper bumps', () => {
    const field = noise([[2.9, 2.9], [5.8, 5.8], [1.6, 1.6]], 111);
    let level;
    return ({ u, v, share, removed, again }, count) => { if (!again) level = field(u, v, count); for (let i = 0; i < count; i++) { const edge = .5 + (share[i] - .5) * .62; removed[i] = smooth(edge + .11, edge - .11, level[i]); } };
  }),
  // Threads that pass over and under each other, uneven like hand woven cloth.
  weave: texture('Woven cloth', () => {
    const uneven = noise([[5, 5], [2.4, 2.4], [12, 12]], 121);
    return ({ u, v, share, removed }, count) => {
      const level = uneven(u, v, count);
      for (let i = 0; i < count; i++) {
        const x = u[i] / 4.4 + level[i] * .5, y = v[i] / 4.4 - level[i] * .5, across = abs(sin(x * PI)), down = abs(sin(y * PI)), thread = (floor(x) + floor(y)) % 2 ? across * (.45 + .55 * down) : down * (.45 + .55 * across);
        const edge = .52 + (share[i] - .5) * .8; removed[i] = smooth(edge + .1, edge - .1, thread * .42 + level[i] * .8 - .08);
      }
    };
  }),
  wood: pattern('Knotted wood', slow => {
    const rings = noise([[32, 32], [8, 8], [4, 4]], 31), lean = noise([[110, 60]], 81), sway = slow(8, 1, (u, v, count) => [lean(u, v, count)]);
    return ({ u, v, share, removed }, count) => {
      const level = rings(u, v, count), bends = sway(u, v, count);
      let column = NaN, row = NaN, knotted = false, kx = 0, ky = 0;
      for (let i = 0; i < count; i++) {
        // At most one knot per 170 by 90 block, far enough inside that its rings end before the next block.
        const y = floor(v[i] / 90), x = floor(u[i] / 170 + hash(0, y, 82));
        if (x !== column || y !== row) { column = x; row = y; knotted = hash(x, y, 83) < .6; kx = (x + .28 + .44 * hash(x, y, 84) - hash(0, y, 82)) * 170; ky = (y + .26 + .48 * hash(x, y, 85)) * 90; }
        const dx = u[i] - kx, dy = v[i] - ky, d = knotted ? sqrt(dx * dx / 4 + dy * dy) : Infinity;
        const turn = d < 10 ? d * 1.6 + level[i] : (v[i] + 22 * bends[i] + (d < 60 ? 13 * exp(-d * d / 160) * clamp(dy / 4, -1, 1) : 0)) * PI / 3.2 + level[i];
        removed[i] = over(share[i] - .5 - .5 * cos(turn));
      }
    };
  }),
  brick: pattern('Brick', grid((x, y) => [0, 1 / .16, (min(y % 16, (x + 16 * (floor(y / 16) % 2)) % 32) - 1) / 3])),
  denim: pattern('Denim twill', grid((x, y) => [mod(x - y, 8) / 9, 2 / 9])),
  cork: pattern('Cork', cut((level, wear) => .6 * level + .4 * wear)),
  pits: pattern('Pitted metal', () => ({ u, v, share, removed }, count) => {
    for (let i = 0; i < count; i++) {
      const column = floor(u[i] / 8), row = floor(v[i] / 8), x = u[i] - column * 8 - 2.5 - 3 * hash(column, row, 91), y = v[i] - row * 8 - 2.5 - 3 * hash(column, row, 92);
      removed[i] = over(share[i] - sqrt(x * x + y * y) / (4.6 + 4.8 * hash(column, row, 93)) - hash(floor(u[i]), floor(v[i]), 7) * .12);
    }
  }),
  plaster: pattern('Chipped plaster', cut((level, wear) => .87 * level - .05 + .13 * wear)),
  koi: pattern('Koi scales', grid((x, y) => [abs(cell(hypot(cell(x + 16 * (floor(y / 16) % 2), 32), y % 16), 6)) / 3])),
  herring: pattern('Herringbone', grid((x, y) => [abs(cell(y + abs(cell(x, 32)), 8)) / 4])),
  basket: pattern('Basket weave', grid((x, y) => [abs(cell((floor(x / 8) + floor(y / 8)) % 2 ? x : y, 8)) / 4])),
  knit: pattern('Cable knit', grid((x, y) => [abs(cell(x + 3 * cos(y * PI / 8 + floor(x / 8) * PI), 8)) / 4])),
  lace: pattern('Lace', grid((x, y) => [abs(sin(hypot(cell(x, 16), cell(y, 16)) * 1.17) * cos(x * PI / 8))])),
  quilt: pattern('Quilt diamonds', grid((x, y) => [min(abs(cell(x + y, 16)), abs(cell(x - y, 16))) / 5])),
  hatch: pattern('Crosshatch', grid((x, y) => [max(abs(cell(x + y, 16)), abs(cell(x - y, 16))) / 11])),
  etch: pattern('Engraved lines', cut((level, wear, u, v) => abs(cell(v + 3 * cos(u * PI / 32) + 2 * level, 4)) / 2)),
  news: pattern('Newsprint', grid((x, y) => [hypot(cell(x + y, 8), cell(x - y, 8)) / 6, .12])),
  carve: pattern('Woodblock cuts', slow => {
    const field = noise([[32, 32], [8, 8], [4, 4]], 31), lean = noise([[70, 40]], 101), sway = slow(8, 1, (u, v, count) => [lean(u, v, count)]);
    return ({ u, v, share, removed }, count) => {
      const level = field(u, v, count), bend = sway(u, v, count);
      for (let i = 0; i < count; i++) removed[i] = over(share[i] - .5 - .5 * sin(v[i] * PI / 2 + 9 * bend[i] + level[i] * 4 + hash(floor(u[i]), floor(v[i]), 7) * .8));
    };
  }),
  contour: pattern('Contour lines', cut(level => abs(sin(level * 25)))),
  ordered: pattern('Ordered dither', grid((x, y) => [ORDERED[y % 4 * 4 + x % 4] / 16])),
  cluster: pattern('Clustered dither', grid((x, y) => [CLUSTER[y % 4 * 4 + x % 4] / 16])),
  bands: pattern('Diagonal bands', grid((x, y) => [(x + y) % 8 / 8])),
  bevel: pattern('Pixel bevel', grid((x, y) => [x % 8 === 0 || y % 8 === 0 ? 0 : x % 8 === 7 || y % 8 === 7 ? .3 : .95])),
  broken: pattern('Broken outline', grid((x, y) => ((x >> 2) + (y >> 2)) % 2 ? [0, 1] : [.85])),
  checker: pattern('Checkerboard', grid((x, y) => [((x >> 1) + (y >> 1)) % 2 ? .99 : 0])),
};
export const TEXTURE_OPTIONS = Object.entries(TEXTURES).map(([id, { label }]) => [id, label]);
export const PATTERN_OPTIONS = Object.entries(TEXTURES).filter(([, { pattern }]) => pattern).map(([id, { label }]) => [id, label]);
const ready = {};
const textureFor = (kind, scale) => ready[`${kind}:${scale < .5}`] ??= TEXTURES[kind].make(scale < .5 ? exact : blended);

/** The most a matrix lengthens any distance. */
function stretch({ a, b, c, d }) {
  const sum = a * a + b * b + c * c + d * d, area = a * d - b * c;
  return sqrt((sum + sqrt(max(0, sum * sum - 4 * area * area))) / 2);
}

const CHUNK = 128;
/**
 * What a texture removes from one stroke, kept in picture pixels. Every pixel is worked out once, when the stroke first
 * reaches it, so the cost follows the newly painted area and later dabs or pointer events change nothing.
 * `copies` are the matrices from stroke to picture coordinates, one per mirrored copy. `toTexture` turns and scales
 * picture pixels, or distances along and across the stroke when `following`, into texture coordinates.
 */
export function createRemovalMap({ width, height }, kind, { copies, toTexture, following }) {
  const texture = textureFor(kind, 1 / stretch(toTexture)), columns = ceil(width / CHUNK), chunks = [], { u, v, share, removed } = batch, runs = [];
  const { a: ua, b: va, c: ub, d: vb, e: ue, f: ve } = toTexture, widest = copies.map(stretch);
  // Reading a DOMMatrix for every pixel is slow.
  const local = copies.map(copy => { const { a, b, c, d, e, f } = copy.inverse(); return { a, b, c, d, e, f }; });
  let surface, previous = [], changed = [], waiting = 0, runCount = 0, chord = [], chordReach = 0;
  const addChunk = index => {
    const image = new ImageData(CHUNK, CHUNK);
    return chunks[index] = { image, pixels: new Uint32Array(image.data.buffer), x: index % columns * CHUNK, y: floor(index / columns) * CHUNK, left: CHUNK, top: CHUNK, right: 0, bottom: 0 };
  };
  /** Widen the part of a chunk that still has to go to the surface. */
  const change = (chunk, left, right, top, bottom) => {
    if (!chunk.right) changed.push(chunk);
    if (left < chunk.left) chunk.left = left; if (right > chunk.right) chunk.right = right;
    if (top < chunk.top) chunk.top = top; if (bottom > chunk.bottom) chunk.bottom = bottom;
  };
  /** Note that the next `length` pixels of the batch belong in a chunk from `start`. */
  function addRun(pixels, start, length) {
    const run = runs[runCount] ??= { pixels, start, length };
    run.pixels = pixels; run.start = start; run.length = length; runCount++;
  }
  function finishBatch() {
    if (!waiting) return;
    texture(batch, waiting);
    // Only the alpha byte is used for painting. The lowest bit marks the pixel as done.
    for (let n = 0, i = 0; n < runCount; n++) { const { pixels, start, length } = runs[n]; for (let at = start, end = start + length; at < end; at++, i++) pixels[at] = removed[i] * 255 + .5 << 24 | 1; }
    waiting = runCount = 0;
  }
  const squaredGap = ({ x, y, dx, dy, length }, px, py) => { const t = clamp((px - x) * dx + (py - y) * dy, 0, length); return (px - x - dx * t) ** 2 + (py - y - dy * t) ** 2; };
  const nearerCopy = (paths, copy, x, y) => { const own = squaredGap(paths[copy], x, y) - .001; for (let i = 0; i < paths.length; i++) if (i !== copy && squaredGap(paths[i], x, y) < own) return true; return false; };

  /** Put the pixels of one row that are still to do in the batch, each with the moment `t` at which the circle reached it. */
  function addRow(path, paths, copy, y, start, end) {
    const { dx, dy, inverse, from, to, into } = path, py = y + .5, wy = py - path.y, shared = paths.length > 1;
    // Without a change along the way there is no need to work out when the circle reached a pixel.
    const moving = following || inverse > 0 && abs(to.strength - from.strength) > .01, strength = to.strength, gain = strength - from.strength;
    const { x: fromX, y: fromY, travel, cos: fromCos, sin: fromSin } = from, goX = to.x - fromX, goY = to.y - fromY, far = to.travel - travel, turnCos = to.cos - fromCos, turnSin = to.sin - fromSin;
    for (let x = start; x < end;) {
      const index = floor(y / CHUNK) * columns + floor(x / CHUNK), chunk = chunks[index] ?? addChunk(index), pixels = chunk.pixels, shift = (y - chunk.y) * CHUNK - chunk.x;
      // A run of pixels that are all still to do.
      while (x < end && x < chunk.x + CHUNK && (pixels[shift + x] || shared && nearerCopy(paths, copy, x + .5, py))) x++;
      const first = x, stop = min(end, chunk.x + CHUNK, x + BATCH - waiting);
      for (; x < stop && !pixels[shift + x] && !(shared && nearerCopy(paths, copy, x + .5, py)); x++, waiting++) {
        const px = x + .5;
        let along = px, across = py;
        if (moving) {
          const wx = px - path.x, t = max(0, min(1, (wx * dx + wy * dy - chord[abs(wx * dy - wy * dx) + .5 | 0]) * inverse));
          share[waiting] = from.strength + gain * t;
          if (following) {
            const sx = into.a * px + into.c * py + into.e - fromX - goX * t, sy = into.b * px + into.d * py + into.f - fromY - goY * t, c = fromCos + turnCos * t, s = fromSin + turnSin * t;
            along = travel + far * t + sx * c + sy * s; across = sy * c - sx * s;
          }
        } else share[waiting] = strength;
        u[waiting] = ua * along + ub * across + ue; v[waiting] = va * along + vb * across + ve;
      }
      if (x > first) { addRun(pixels, shift + first, x - first); change(chunk, first - chunk.x, x - chunk.x, y - chunk.y, y + 1 - chunk.y); }
      if (waiting === BATCH) finishBatch();
    }
  }
  function cover(from, to) {
    const paths = copies.map((copy, index) => {
      const x = copy.a * from.x + copy.c * from.y + copy.e, y = copy.b * from.x + copy.d * from.y + copy.f, dx = copy.a * to.x + copy.c * to.y + copy.e - x, dy = copy.b * to.x + copy.d * to.y + copy.f - y, reach = max(from.reach, to.reach) * widest[index] + 2;
      // dx and dy are the direction in picture pixels, `inverse` one over the distance.
      const length = hypot(dx, dy);
      return { x, y, endX: x + dx, endY: y + dy, dx: length ? dx / length : 1, dy: length ? dy / length : 0, length, inverse: length ? 1 / length : 0, reach, reach2: reach * reach, from, to, into: local[index] };
    });
    paths.forEach((path, copy) => {
      const { x, y, endX, endY, dx, dy, reach, reach2, length } = path, before = previous[copy], sideX = -dy * reach, sideY = dx * reach;
      // How far the circle reaches ahead of its middle at each whole distance to the side.
      if (chordReach !== reach) { chordReach = reach; chord = Float64Array.from({ length: ceil(reach) + 3 }, (_, side) => sqrt(max(0, reach2 - side * side))); }
      for (let line = max(0, floor(min(y, endY) - reach)), last = min(height, ceil(max(y, endY) + reach)); line < last; line++) {
        // Where the row crosses the two end circles and the two straight sides between them.
        const level = line + .5, first = reach2 - (level - y) ** 2, second = reach2 - (level - endY) ** 2;
        let left = Infinity, right = -Infinity;
        if (first > 0) { const half = sqrt(first); left = x - half; right = x + half; }
        if (second > 0) { const half = sqrt(second); left = min(left, endX - half); right = max(right, endX + half); }
        if (dy) for (let side = -1; side <= 1; side += 2) { const part = (level - y - sideY * side) / dy; if (part >= 0 && part <= length) { const cross = x + sideX * side + dx * part; left = min(left, cross); right = max(right, cross); } }
        if (left >= right) continue;
        const start = max(0, ceil(left - .5)), end = min(width, floor(right + .5));
        // The circle the last call ended on is finished, so only the part of the row outside it is new.
        const gone = before ? before.reach2 - (level - before.y) ** 2 : 0;
        if (gone <= 0) addRow(path, paths, copy, line, start, end);
        else {
          const half = sqrt(gone), begun = ceil(before.x - half - .5), past = floor(before.x + half + .5);
          if (start < begun) addRow(path, paths, copy, line, start, min(end, begun));
          if (end > past) addRow(path, paths, copy, line, max(start, past), end);
        }
      }
    });
    previous = paths.map(({ endX, endY, reach2 }) => ({ x: endX, y: endY, reach2 }));
  }
  /**
   * Texture everything a circle reaches on its way from one dab to the next. A dab is { x, y, reach, strength } and, for a
   * texture that follows the stroke, also { travel, heading }: the distance painted so far and the direction in radians.
   */
  function sweep(from, to) {
    const turn = following ? to.heading - from.heading : 0, bend = Math.atan2(sin(turn), cos(turn)), steps = max(1, ceil(abs(bend) / .2));
    const at = part => {
      const mix = name => from[name] + (to[name] - from[name]) * part, heading = following ? from.heading + bend * part : 0;
      return { x: mix('x'), y: mix('y'), reach: mix('reach'), strength: mix('strength'), travel: following ? mix('travel') : 0, cos: cos(heading), sin: sin(heading) };
    };
    for (let i = 0; i < steps; i++) cover(at(i / steps), at((i + 1) / steps));
    finishBatch();
  }
  /** Forget everything, so the stroke can be textured again in another direction. */
  function clear() {
    previous = [];
    chunks.forEach(chunk => { chunk.pixels.fill(0); change(chunk, 0, CHUNK, 0, CHUNK); });
  }
  /** Take the texture out of a copy of the picture area at (left, top) drawn at the context's origin. */
  function removeFrom(context, left, top, areaWidth, areaHeight) {
    surface ??= makeSurface({ width, height, ownerDocument: globalThis.document });
    for (const chunk of changed) {
      surface.context.putImageData(chunk.image, chunk.x, chunk.y, chunk.left, chunk.top, chunk.right - chunk.left, chunk.bottom - chunk.top);
      chunk.left = chunk.top = CHUNK; chunk.right = chunk.bottom = 0;
    }
    changed = [];
    context.globalCompositeOperation = 'destination-out'; context.globalAlpha = 1;
    context.drawImage(surface.canvas, left, top, areaWidth, areaHeight, 0, 0, areaWidth, areaHeight);
  }
  function release() { if (surface) surface.canvas.width = surface.canvas.height = 0; surface = undefined; chunks.length = changed.length = 0; }
  return { sweep, clear, removeFrom, release };
}

/**
 * A texture that lies still on the picture, for brushes that work out their own pixels. The result reads a row of at most
 * 1024 pixels from (x, y): it takes the texture strength of each from `strength` and writes how much paint goes to `gone`.
 * `again` says that the last row is wanted at another strength, which saves working out its noise twice.
 */
export function paperReader(kind, scale, angle) {
  const texture = textureFor(kind, scale), turn = angle * PI / 180, across = cos(turn) / scale, down = sin(turn) / scale, { u, v, share, removed } = batch;
  return (x, y, count, strength, gone, again = false) => {
    batch.again = again;
    for (let i = 0; i < count; i++) { const px = x + i + .5, py = y + .5; u[i] = px * across + py * down; v[i] = py * across - px * down; share[i] = strength[i]; }
    texture(batch, count); batch.again = false;
    for (let i = 0; i < count; i++) gone[i] = removed[i];
  };
}

const tiles = new Map();
/** A square of texture around one stamp, for textures that move with the tip. Its opaque pixels are removed from the stamp. */
export function textureTile(kind, strength, side, scale) {
  const key = `${kind}:${strength}:${side}:${scale}`;
  let tile = tiles.get(key);
  if (!tile) {
    const texture = textureFor(kind, scale), { canvas, context } = makeSurface({ width: side, height: side, ownerDocument: globalThis.document }), image = context.createImageData(side, side), { u, v, share, removed } = batch;
    share.fill(strength);
    for (let start = 0; start < side * side; start += BATCH) {
      const count = min(BATCH, side * side - start);
      for (let i = 0; i < count; i++) { const at = start + i; u[i] = (at % side + .5 - side / 2) / scale; v[i] = (floor(at / side) + .5 - side / 2) / scale; }
      texture(batch, count);
      for (let i = 0; i < count; i++) image.data[(start + i) * 4 + 3] = removed[i] * 255 + .5;
    }
    context.putImageData(image, 0, 0);
    if (tiles.size >= 16) tiles.delete(tiles.keys().next().value);
    tiles.set(key, tile = canvas);
  }
  return tile;
}
