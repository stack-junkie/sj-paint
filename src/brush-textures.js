// Brush textures. A texture is a field over unbounded coordinates in pixels, so it never repeats as a tile does.
import { makeSurface } from './brushes.js';
import { clamp, smooth } from './math.js';
import { hash } from './value-noise.js';

const { abs, cos, exp, floor, hypot, max, min, sin, sqrt, PI } = Math;
/** 1 above zero and 0 below, without a branch the processor would have to guess at for every pixel. */
const over = value => min(1, max(0, value * 1e12));
const mod = (value, n) => ((value % n) + n) % n;
/** Distance from the middle of a cell of width n, -n/2 to n/2. */
const cell = (value, n) => mod(value, n) - n / 2;

/**
 * Textures work on batches, because calls per pixel would make the browser allocate every number. A texture is two
 * functions. `level(batch, count)` reads the places u, v of the pixels and writes what the surface is like there to `level`,
 * and to `other` if its `fields` are 2. That is the slow part, and it never changes. `cut(batch, count)` writes how much paint
 * goes from each pixel to `removed`, 0 to 1, for its level and the texture strength in `share`.
 */
export const BATCH = 1024;
const numbers = () => new Float64Array(BATCH);
export const batch = { u: numbers(), v: numbers(), share: numbers(), level: numbers(), other: numbers(), removed: numbers() };
/** A surface that loses its paint where its level is under the strength. */
const hard = level => ({ fields: 1, level, cut({ share, level, removed }, count) { for (let i = 0; i < count; i++) removed[i] = over(share[i] - level[i]); } });
/** The same with a soft border `width` to both sides. At half strength it lies at `middle`, and `reach` is how far the strength moves it. */
const soft = (middle, reach, width, level) => ({ fields: 1, level, cut({ share, level, removed }, count) {
  const slope = .5 / width, from = (middle - .5 * reach + width) * slope, gain = reach * slope;
  for (let i = 0; i < count; i++) { const t = min(1, max(0, from + share[i] * gain - level[i] * slope)); removed[i] = t * t * (3 - 2 * t); }
} });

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
      // Neighboring pixels mostly share a cell, so what its corners add is kept: from one side to the other, down, and both.
      let column = NaN, row = NaN, base = 0, side = 0, below = 0, both = 0;
      for (let i = 0; i < count; i++) {
        const fx = u[i] * xu + v[i] * xv, fy = u[i] * yu + v[i] * yv, x = floor(fx), y = floor(fy);
        if (x !== column || y !== row) { column = x; row = y; base = hash(x, y, seed) * weight; side = hash(x + 1, y, seed) * weight - base; below = hash(x, y + 1, seed) * weight - base; both = hash(x + 1, y + 1, seed) * weight - base - side - below; }
        const tx = fx - x, ty = fy - y, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        out[i] += base + side * sx + (below + both * sx) * sy;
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
  return hard(({ u, v, level }, count) => {
    for (let i = 0; i < count; i++) {
      const x = floor(u[i]), y = floor(v[i]), at = (y & 31) << 5 | x & 31;
      level[i] = min(limit[at], base[at] + wear[at] * hash(x, y, 7));
    }
  });
};
/** A texture cut out of noise. `shape` gets the noise, a random number for the pixel and its place. */
const cut = (shape, octaves = [[32, 32], [8, 8], [4, 4]]) => () => {
  const field = noise(octaves, 31);
  return hard(({ u, v, level }, count) => { const values = field(u, v, count); for (let i = 0; i < count; i++) level[i] = shape(values[i], hash(floor(u[i]), floor(v[i]), 7), u[i], v[i]); });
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
    return soft(.42, .7, .08, ({ u, v, level }, count) => level.set(field(u, v, count)));
  }),
  fiber: texture('Fibers', slow => {
    const field = noise([[64, 4], [32, 2], [16, 1]], 21, 0), lean = noise([[90, 30]], 25), sway = slow(8, 1, (u, v, count) => [lean(u, v, count)]), bent = new Float64Array(BATCH);
    return soft(.5, .7, .06, ({ u, v, level }, count) => {
      const bend = sway(u, v, count);
      for (let i = 0; i < count; i++) bent[i] = v[i] + 9 * bend[i];
      level.set(field(u, bent, count));
    });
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
    return { fields: 2,
      level({ u, v, level, other }, count) { const near = cracks(u, v, count); for (let i = 0; i < count; i++) { level[i] = near[i * 2]; other[i] = near[i * 2 + 1]; } },
      cut({ share, level, other, removed }, count) { for (let i = 0; i < count; i++) removed[i] = min(1, max(0, .5 + max(.2 + share[i] * 4.2 - level[i], share[i] * 2.6 - other[i]))); } };
  }),
  stone: texture('Stone', () => {
    const field = noise([[8, 8], [4, 4], [2, 2]], 71);
    return { fields: 2,
      level({ u, v, level, other }, count) { level.set(field(u, v, count)); for (let i = 0; i < count; i++) other[i] = hash(floor(u[i]), floor(v[i]), 7); },
      cut({ share, level, other, removed }, count) { for (let i = 0; i < count; i++) removed[i] = over(max(.2 + share[i] * .6 - level[i], share[i] * .2 - other[i])); } };
  }),
  // The bumps of drawing and watercolor paper: chalk catches on them and pigment settles between them.
  tooth: texture('Paper bumps', () => {
    const field = noise([[2.9, 2.9], [5.8, 5.8], [1.6, 1.6]], 111);
    return soft(.5, .62, .11, ({ u, v, level }, count) => level.set(field(u, v, count)));
  }),
  // Threads that pass over and under each other, uneven like hand woven cloth.
  weave: texture('Woven cloth', () => {
    const uneven = noise([[5, 5], [2.4, 2.4], [12, 12]], 121);
    return soft(.52, .8, .1, ({ u, v, level }, count) => {
      const bend = uneven(u, v, count);
      for (let i = 0; i < count; i++) {
        const x = u[i] / 4.4 + bend[i] * .5, y = v[i] / 4.4 - bend[i] * .5, across = abs(sin(x * PI)), down = abs(sin(y * PI)), thread = (floor(x) + floor(y)) % 2 ? across * (.45 + .55 * down) : down * (.45 + .55 * across);
        level[i] = thread * .42 + bend[i] * .8 - .08;
      }
    });
  }),
  wood: pattern('Knotted wood', slow => {
    const rings = noise([[32, 32], [8, 8], [4, 4]], 31), lean = noise([[110, 60]], 81), sway = slow(8, 1, (u, v, count) => [lean(u, v, count)]);
    return hard(({ u, v, level }, count) => {
      const ring = rings(u, v, count), bends = sway(u, v, count);
      let column = NaN, row = NaN, knotted = false, kx = 0, ky = 0;
      for (let i = 0; i < count; i++) {
        // At most one knot per 170 by 90 block, far enough inside that its rings end before the next block.
        const y = floor(v[i] / 90), x = floor(u[i] / 170 + hash(0, y, 82));
        if (x !== column || y !== row) { column = x; row = y; knotted = hash(x, y, 83) < .6; kx = (x + .28 + .44 * hash(x, y, 84) - hash(0, y, 82)) * 170; ky = (y + .26 + .48 * hash(x, y, 85)) * 90; }
        const dx = u[i] - kx, dy = v[i] - ky, d = knotted ? sqrt(dx * dx / 4 + dy * dy) : Infinity;
        const turn = d < 10 ? d * 1.6 + ring[i] : (v[i] + 22 * bends[i] + (d < 60 ? 13 * exp(-d * d / 160) * clamp(dy / 4, -1, 1) : 0)) * PI / 3.2 + ring[i];
        level[i] = .5 + .5 * cos(turn);
      }
    });
  }),
  brick: pattern('Brick', grid((x, y) => [0, 1 / .16, (min(y % 16, (x + 16 * (floor(y / 16) % 2)) % 32) - 1) / 3])),
  denim: pattern('Denim twill', grid((x, y) => [mod(x - y, 8) / 9, 2 / 9])),
  cork: pattern('Cork', cut((level, wear) => .6 * level + .4 * wear)),
  pits: pattern('Pitted metal', () => hard(({ u, v, level }, count) => {
    for (let i = 0; i < count; i++) {
      const column = floor(u[i] / 8), row = floor(v[i] / 8), x = u[i] - column * 8 - 2.5 - 3 * hash(column, row, 91), y = v[i] - row * 8 - 2.5 - 3 * hash(column, row, 92);
      level[i] = sqrt(x * x + y * y) / (4.6 + 4.8 * hash(column, row, 93)) + hash(floor(u[i]), floor(v[i]), 7) * .12;
    }
  })),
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
    return hard(({ u, v, level }, count) => {
      const rough = field(u, v, count), bend = sway(u, v, count);
      for (let i = 0; i < count; i++) level[i] = .5 + .5 * sin(v[i] * PI / 2 + 9 * bend[i] + rough[i] * 4 + hash(floor(u[i]), floor(v[i]), 7) * .8);
    });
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
/** Designs with a direction of their own, which a stamp must not turn over. The others are surfaces, which can lie any way round. */
const REGULAR = new Set(['canvas', 'halftone', 'brick', 'denim', 'koi', 'herring', 'basket', 'knit', 'lace', 'quilt', 'hatch', 'news', 'ordered', 'cluster', 'bands', 'bevel', 'broken', 'checker']);
/**
 * Whether a texture lies in a new place each time it is used. With a new place each pass every texture does, and a regular
 * design is moved whole, so it keeps its shape. Fixed on the picture none does. Otherwise only a surface does.
 */
export const changesPlace = (kind, lock) => lock === 'pass' || lock !== 'picture' && !REGULAR.has(kind);
const ready = {};
/** The level and cut of one texture at a scale. */
export const textureFor = (kind, scale) => ready[`${kind}:${scale < .5}`] ??= TEXTURES[kind].make(scale < .5 ? exact : blended);

/**
 * A texture that lies still on the picture, for brushes that work out their own pixels. The result reads a row of at most
 * 1024 pixels from (x, y): it takes the texture strength of each from `strength` and writes how much paint goes to `gone`.
 * `again` says that the last row is wanted at another strength, which saves working out its level twice.
 */
export function paperReader(kind, scale, angle) {
  const texture = textureFor(kind, scale), turn = angle * PI / 180, across = cos(turn) / scale, down = sin(turn) / scale, { u, v, share, removed } = batch;
  return (x, y, count, strength, gone, again = false) => {
    for (let i = 0; i < count; i++) { const px = x + i + .5, py = y + .5; u[i] = px * across + py * down; v[i] = py * across - px * down; share[i] = strength[i]; }
    if (!again) texture.level(batch, count);
    texture.cut(batch, count);
    for (let i = 0; i < count; i++) gone[i] = removed[i];
  };
}

/** How many different squares a stamp can get, so that stamps next to each other do not show the same gaps. */
export const TILE_PLACES = 4;
const tiles = new Map(), TILE_PIXELS = 24e6;
/** A square of texture around one stamp, for textures that move with the tip. Its opaque pixels are removed from the stamp. */
export function textureTile(kind, strength, side, scale, place = 0) {
  const key = `${kind}:${strength}:${side}:${scale}:${place}`;
  let tile = tiles.get(key);
  if (!tile) {
    const texture = textureFor(kind, scale), { canvas, context } = makeSurface({ width: side, height: side, ownerDocument: globalThis.document }), image = context.createImageData(side, side), { u, v, share, removed } = batch;
    share.fill(strength);
    for (let start = 0; start < side * side; start += BATCH) {
      const count = min(BATCH, side * side - start);
      for (let i = 0; i < count; i++) { const at = start + i; u[i] = (at % side + .5 - side / 2) / scale + place * 7919; v[i] = (floor(at / side) + .5 - side / 2) / scale + place * 6007; }
      texture.level(batch, count); texture.cut(batch, count);
      for (let i = 0; i < count; i++) image.data[(start + i) * 4 + 3] = removed[i] * 255 + .5;
    }
    context.putImageData(image, 0, 0);
    let kept = side * side; for (const { width } of tiles.values()) kept += width * width;
    for (const [old, { width }] of tiles) { if (tiles.size < 48 && kept <= TILE_PIXELS) break; tiles.delete(old); kept -= width * width; }
    tiles.set(key, tile = canvas);
  }
  return tile;
}
