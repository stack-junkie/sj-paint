// What a brush texture removes from one stroke, pixel by pixel, and how the gaps fill in where the stroke goes again.
import { randomSource } from './brushes.js';
import { createTiles } from './stroke-surfaces.js';
import { BATCH, batch, textureFor } from './brush-textures.js';
import { smooth } from './math.js';
import { TILE as CHUNK, TILE_SHIFT as BITS } from './media-surface.js';

const { abs, ceil, cos, floor, hypot, max, min, round, sin, sqrt } = Math;
const AREA = CHUNK * CHUNK;
/**
 * Lengths in brush radii. Paint less than LASTS of travel old belongs to the same pass: a right-angled corner touches itself
 * after 2.7 and has to stay one pass. The texture moves to its next place over FADE. Wobble within SLACK does not count as
 * travel. The stroke looks for older paint every LOOK. It notes its cover every TICK, and every FADE_TICK while the texture moves.
 */
const LASTS = 3, FADE = .75, SLACK = .15, LOOK = 1 / 4, TICK = 2, FADE_TICK = 1 / 8;
/** How far the texture moves along the stroke from one place to the next, in pixels at 100% size. Its features are narrower. */
const SHIFT = 96;
/** A kept piece of surface is dropped once this many later places have not shown it, so the room does not grow with the passes. */
const KEEP = 3;
/** How near two parts of a stroke lie when they overlap, as a share of both radii together. */
const OVERLAP = .95;
/** RIM is the cover at the edge of the paint, and LEAST that of a pixel only just reached. */
const RIM = .04, LEAST = 2e-4;
/** Removal is kept as a byte: 0 for a pixel without paint at that place, and 1 to 255 for nothing to all of it. */
const STEPS = 254, SHARE = 1 / STEPS;
/** The shown pixel for each removal, where a single place has been. */
const SHOWN = Uint32Array.from({ length: 256 }, (_, gone) => max(0, gone - 1) * SHARE * 255 + .5 << 24);
/** The lowest bit of a shown pixel says that the passes left no gap there, so nothing more can change. */
const FULL = 1;
// Room to work in, which all strokes share.
const weight = new Float64Array(CHUNK), left = new Float64Array(CHUNK), all = new Float64Array(CHUNK), blend = new Float64Array(CHUNK), picked = new Uint16Array(CHUNK);
const atX = new Int32Array(BATCH), atY = new Int32Array(BATCH), unknown = new Uint16Array(BATCH), found = new Float64Array(BATCH), found2 = new Float64Array(BATCH), sum = new Float64Array(BATCH);

/**
 * The places a stroke gives its texture, in whole picture pixels. The first one comes from the seed, with chance of its own
 * so the stroke's other chance stays as it is. With `near`, each next one lies a step further along the stroke, always the
 * same way, so the next pass shows much of the surface that the one before has already worked out, at other pixels.
 */
function placesOf(seed, scale, near) {
  const random = randomSource(`${seed}:texture`), anywhere = () => ({ x: floor(random() * 1e6), y: floor(random() * 1e6) }), places = [anywhere()], step = SHIFT * max(1, scale);
  let wayX = 0, wayY = 0;
  return { at: index => places[index], add(dx, dy) {
    if (!near) { places.push(anywhere()); return; }
    const length = hypot(dx, dy) || 1, side = dx * wayX + dy * wayY < 0 ? -1 : 1, aside = (random() - .5) * step / 2, { x, y } = places.at(-1);
    wayX = dx / length * side; wayY = dy / length * side;
    places.push({ x: x + round(wayX * step - wayY * aside), y: y + round(wayY * step + wayX * aside) });
  } };
}
/** The most a matrix lengthens any distance. */
function stretch({ a, b, c, d }) {
  const squares = a * a + b * b + c * c + d * d, area = a * d - b * c;
  return sqrt((squares + sqrt(max(0, squares * squares - 4 * area * area))) / 2);
}

/**
 * The path of one pass: where the brush has been with the texture at its present place. Squares as wide as the brush keep a
 * few points each, so looking for older paint takes the same time however long the stroke is.
 */
function createTrail(radius) {
  const side = max(4, radius), apart = side / 4, squares = new Map(), square = value => floor(value / side);
  let widest = 0;
  return {
    add({ x, y, outer }) {
      const key = square(x) * 67108864 + square(y), kept = squares.get(key);
      widest = max(widest, outer);
      if (!kept) { squares.set(key, [{ x, y, outer }]); return; }
      const near = kept.find(point => hypot(point.x - x, point.y - y) < apart);
      if (near) near.outer = max(near.outer, outer); else kept.push({ x, y, outer });
    },
    /** Whether a dab lies over paint of this path. */
    meets({ x, y, outer }) {
      const far = OVERLAP * (outer + widest);
      if (!widest) return false;
      for (let column = square(x - far); column <= square(x + far); column++) for (let row = square(y - far); row <= square(y + far); row++) {
        const kept = squares.get(column * 67108864 + row);
        if (kept) for (const point of kept) if (hypot(x - point.x, y - point.y) < OVERLAP * (outer + point.outer)) return true;
      }
      return false;
    },
    clear() { squares.clear(); widest = 0; },
  };
}

/**
 * The texture of one stroke in picture pixels. Every pixel is worked out when a pass first reaches it, so the cost follows
 * the area a dab newly covers. Neither later dabs, pointer events nor the length of the stroke change it.
 *
 * With `seed`, the texture moves to a new place each time the path comes back over itself. Every place has its own removal
 * and cover for the pixels it reached. The cover is the most the brush was there: how squarely it went over the pixel times
 * how far the texture had moved to that place. What is left of a pixel is the paint that passes of that cover leave one over
 * the other, divided by what they would leave without texture. So one pass removes just its texture, a gap stays where every
 * pass left it, and there is never a step, because the cover changes smoothly across the picture. Only the present place and
 * the next one can still change. Older ones are settled into two numbers per pixel, so a pixel needs the same room after any
 * number of passes.
 *
 * `radius` is that of the brush at full size. `copies` are the matrices from stroke to picture coordinates, one per mirrored
 * copy, and `base` the one without a mirror. `following` reads the texture along and across the stroke. `depths` are fixed
 * strengths whose mean counts. With `strengthAt(x, y, count)` the strength of a pixel changes later, so the caller reads the
 * texture through read(). A strength below 0 stands for a pixel without paint. Such a caller also notes the pixels it paints
 * (see paintIn), because a pass that goes over a pixel without painting it does not count there.
 */
export function createTextureMap({ width, height }, brush, { radius, copies, base = copies[0], seed, following = false, depths, strengthAt }) {
  const passing = seed !== undefined, scale = brush.textureScale / 100, { a: ua, b: va, c: ub, d: vb } = new DOMMatrix().rotate(brush.textureAngle).scale(scale).inverse();
  const texture = textureFor(brush.texture, scale), { u, v, share, level, other, removed } = batch, columns = ceil(width / CHUNK), chunks = [], widest = copies.map(stretch), shared = copies.length > 1;
  // Reading a DOMMatrix for every pixel is slow.
  const plain = ({ a, b, c, d, e, f }) => ({ a, b, c, d, e, f }), local = copies.map(copy => plain(copy.inverse())), home = copies.map(copy => plain(base.multiply(copy.inverse())));
  // Copies that lie pixel on pixel, so not turned by part of a right angle, and a texture that does not bend with the stroke
  // show the same pieces of surface again at whole pixels.
  const whole = value => abs(value - round(value)) < 1e-6, keepable = passing && !following && home.every(({ a, b, c, d, e, f }) => [a, b, c, d, e + (a + c - 1) / 2, f + (b + d - 1) / 2].every(whole));
  const places = passing ? placesOf(seed, scale, keepable) : { at: () => ({ x: 0, y: 0 }) };
  // Cover changes slowly, so a wide brush keeps it for fewer points.
  const cell = radius * widest[0] >= 12 ? 4 : 2, side = CHUNK / cell + 1;
  const spare = [];
  let changed = [], surface;

  // The picture in squares. A chunk shows `pixels`, whose alpha is how much paint goes, blended from its layers.

  const emptyBox = () => ({ left: CHUNK, top: CHUNK, right: 0, bottom: 0 });
  function grow(box, left, top, right, bottom) {
    if (left < box.left) box.left = left; if (right > box.right) box.right = right;
    if (top < box.top) box.top = top; if (bottom > box.bottom) box.bottom = bottom;
  }
  function change(chunk, left, top, right, bottom) {
    // Where the caller reads the texture itself, it shades new paint anyway.
    if (strengthAt && !chunk.blended) return;
    if (!chunk.changed.right) changed.push(chunk);
    grow(chunk.changed, left, top, right, bottom);
  }
  function chunkAt(number) {
    if (chunks[number]) return chunks[number];
    // Where the caller reads the texture itself only the FULL bit of a pixel is needed.
    const image = strengthAt ? null : new ImageData(CHUNK, CHUNK);
    // Two layers take turns: the present place of the texture and the one before or after it.
    return chunks[number] = { x: number % columns * CHUNK, y: floor(number / columns) * CHUNK, image, pixels: image ? new Uint32Array(image.data.buffer) : new Uint8Array(AREA), layers: [null, null], whole: null, textured: null, blended: false, paint: strengthAt && new Int32Array(AREA), changed: emptyBox() };
  }
  /** The layer of one place in a chunk: its removal and cover. */
  function layerOf(chunk, place) {
    const { layers } = chunk, at = place & 1;
    if (layers[at]?.place === place) return layers[at];
    settleOld(chunk);
    const layer = layers[at] = spare.pop() ?? { gone: new Uint8Array(AREA), cover: passing && new Float32Array(side * side), reached: strengthAt && new Uint8Array(AREA), read: strengthAt && new Uint8Array(AREA) };
    layer.place = place; layer.box = emptyBox(); chunk.blended ||= Boolean(layers[1 - at]);
    return layer;
  }
  /** Settle the layers of places the texture has left, and keep their room for the next ones. */
  function settleOld(chunk) {
    for (let at = 0; at < 2; at++) {
      const layer = chunk.layers[at];
      if (!layer || layer.place >= index) continue;
      finishBatch(); settle(chunk, layer);
      const { box: { left, top, right, bottom }, gone, reached, read, cover } = layer;
      for (let y = top; y < bottom; y++) for (const values of [gone, reached, read]) values?.fill(0, y * CHUNK + left, y * CHUNK + right);
      cover.fill(0); chunk.layers[at] = null; spare.push(layer);
    }
  }
  /** Write the cover of one place for a row of pixels in a chunk to `weight`. */
  function coverRow({ cover }, x, y, count) {
    const down = (y + .5) / cell, row = floor(down), low = down - row, high = 1 - low, part = 1 / cell, end = x + count;
    for (let at = x, column = floor(x / cell), n = row * side + column, to = cover[n] * high + cover[n + side] * low; at < end; column++) {
      const from = to; n++; to = cover[n] * high + cover[n + side] * low;
      const step = (to - from) * part, stop = min(end, (column + 1) * cell);
      for (let c = from + step * (at + .5 - column * cell); at < stop; at++, c += step) weight[at - x] = c;
    }
  }
  /** Put a place the texture has left together with those before it: the paint that all of them leave, with and without texture. */
  function settle(chunk, layer) {
    const { pixels } = chunk, { gone, box } = layer, count = box.right - box.left;
    const textured = chunk.textured ??= new Float32Array(AREA).fill(1), whole = chunk.whole ??= new Float32Array(AREA).fill(1);
    chunk.blended = true;
    for (let y = box.top; y < box.bottom; y++) {
      if (strengthAt) readLayer(chunk, layer, chunk.x + box.left, chunk.y + y, count, strengthAt(chunk.x + box.left, chunk.y + y, count));
      coverRow(layer, box.left, y, count);
      for (let i = 0, at = y * CHUNK + box.left; i < count; i++, at++) {
        const g = gone[at], c = g ? max(LEAST, weight[i]) : 0, bare = textured[at] * (1 - c * (1 - (g - 1) * SHARE));
        if (bare < .004) { pixels[at] |= FULL; textured[at] = whole[at] = 0; } else { textured[at] = bare; whole[at] *= 1 - c; }
      }
    }
  }
  /** Write how much of the paint goes from a row of pixels in a chunk. */
  function blendRow({ layers, textured, whole, blended }, x, y, count, out) {
    const shift = y * CHUNK + x, only = layers[0] && layers[1] ? null : layers[0] ?? layers[1];
    if (!blended) { const { gone } = only; for (let i = 0; i < count; i++) out[i] = max(0, gone[shift + i] - 1) * SHARE; return; }
    if (textured && only) {
      // The same as below in one go, because this is by far the most common.
      const { gone } = only;
      coverRow(only, x, y, count);
      for (let i = 0; i < count; i++) {
        const at = shift + i, g = gone[at], w = weight[i], c = g === 0 ? 0 : w > LEAST ? w : LEAST, a = whole[at] * (1 - c), gap = textured[at] * (1 - c * (1 - (g - 1) * SHARE)) - a;
        out[i] = gap > 0 ? gap / (1 - a + 1e-12) : 0;
      }
      return;
    }
    if (textured) for (let i = 0; i < count; i++) { left[i] = textured[shift + i]; all[i] = whole[shift + i]; } else { left.fill(1, 0, count); all.fill(1, 0, count); }
    for (const layer of layers) if (layer) {
      const { gone } = layer;
      coverRow(layer, x, y, count);
      for (let i = 0; i < count; i++) { const g = gone[shift + i], c = g ? max(LEAST, weight[i]) : 0; left[i] *= 1 - c * (1 - (g - 1) * SHARE); all[i] *= 1 - c; }
    }
    for (let i = 0; i < count; i++) { const a = all[i]; out[i] = max(0, left[i] - a) / (1 - a + 1e-12); }
  }

  // Working out the texture of newly reached pixels, a batch at a time.

  // Once a stroke comes back it keeps the level of each piece of surface, because the next passes show it again. With `depths`
  // the removal depends on nothing else, so it keeps that.
  const kept = new Map(), two = texture.fields === 2 && !depths, result = depths ? removed : level;
  let keeping = false;
  function pageAt(column, row) {
    const key = column * 67108864 + row;
    let page = kept.get(key);
    if (!page) kept.set(key, page = { levels: new Float32Array(two ? AREA * 2 : AREA).fill(NaN), place: 0 });
    page.place = index;
    return page.levels;
  }
  function workOut(count) {
    texture.level(batch, count);
    if (!depths) return;
    sum.fill(0, 0, count);
    for (const depth of depths) { share.fill(depth, 0, count); texture.cut(batch, count); for (let n = 0; n < count; n++) sum[n] += removed[n]; }
    for (let n = 0; n < count; n++) removed[n] = sum[n] / depths.length;
  }
  /** Find the level of `count` pixels of the surface, which lie at atX, atY while `keeping` and at u, v before, or with `depths` their removal. Take what an earlier pass has kept. */
  function findLevels(count) {
    if (!keeping) { workOut(count); return; }
    let column = NaN, row = NaN, page, missing = 0;
    const open = (x, y) => { if (x >> BITS !== column || y >> BITS !== row) page = pageAt(column = x >> BITS, row = y >> BITS); return (y & CHUNK - 1) << BITS | x & CHUNK - 1; };
    for (let i = 0; i < count; i++) {
      const at = open(atX[i], atY[i]), value = page[at];
      found[i] = value;
      if (two) found2[i] = page[at + AREA];
      // Only a level that is not known yet differs from itself.
      if (value !== value) { const x = atX[i] + .5, y = atY[i] + .5; u[missing] = ua * x + ub * y; v[missing] = va * x + vb * y; unknown[missing++] = i; }
    }
    if (missing) workOut(missing);
    for (let n = 0; n < missing; n++) {
      const i = unknown[n], at = open(atX[i], atY[i]);
      found[i] = page[at] = result[n];
      if (two) found2[i] = page[at + AREA] = other[n];
    }
    for (let i = 0; i < count; i++) result[i] = found[i];
    if (two) for (let i = 0; i < count; i++) other[i] = found2[i];
  }
  const runs = [];
  let waiting = 0, runCount = 0;
  function finishBatch() {
    if (!waiting) return;
    findLevels(waiting);
    if (!depths) texture.cut(batch, waiting);
    for (let n = 0, i = 0; n < runCount; n++) {
      const { gone, pixels, start, length } = runs[n], end = start + length;
      // Where a single place has been, its removal is what shows.
      if (pixels) for (let at = start; at < end; at++, i++) { gone[at] = removed[i] * STEPS + 1.5; pixels[at] = SHOWN[gone[at]]; }
      else for (let at = start; at < end; at++, i++) gone[at] = removed[i] * STEPS + 1.5;
    }
    waiting = runCount = 0;
  }

  const squaredGap = ({ x, y, dx, dy, length }, px, py) => { const t = max(0, min(length, (px - x) * dx + (py - y) * dy)); return (px - x - dx * t) ** 2 + (py - y - dy * t) ** 2; };
  /**
   * Whether a pixel belongs to another mirrored copy than `copy`: to the nearest one. Of copies equally near, the one that reads
   * the texture furthest up or left gets it, so that the copies of the pixel choose the same piece of texture.
   */
  function belongsToOther(paths, copy, px, py) {
    const own = squaredGap(paths[copy], px, py), { home } = paths[copy];
    for (let i = 0; i < paths.length; i++) if (i !== copy) {
      const gap = squaredGap(paths[i], px, py) - own;
      if (gap < -.001) return true;
      if (gap > .001) continue;
      const other = paths[i].home, down = (other.b - home.b) * px + (other.d - home.d) * py + other.f - home.f, across = (other.a - home.a) * px + (other.c - home.c) * py + other.e - home.e;
      if (down < -.01 || down < .01 && (across < -.01 || across < .01 && i < copy)) return true;
    }
    return false;
  }
  /** The path of a circle between two dabs, for every mirrored copy. */
  const pathsOf = (from, to) => copies.map((copy, index) => {
    const x = copy.a * from.x + copy.c * from.y + copy.e, y = copy.b * from.x + copy.d * from.y + copy.f, dx = copy.a * to.x + copy.c * to.y + copy.e - x, dy = copy.b * to.x + copy.d * to.y + copy.f - y, reach = max(from.reach, to.reach) * widest[index] + 2;
    // dx and dy are the direction in picture pixels, `inverse` one over the distance.
    const length = hypot(dx, dy);
    return { x, y, endX: x + dx, endY: y + dy, dx: length ? dx / length : 1, dy: length ? dy / length : 0, length, inverse: length ? 1 / length : 0, reach, reach2: reach * reach, from, to, into: local[index], home: home[index] };
  });
  let rowLeft = 0, rowRight = 0;
  /** Find where a row crosses the area a circle passes: its two end circles and the two straight sides between them. */
  function cross({ x, y, endX, endY, dx, dy, length, reach, reach2 }, level) {
    const first = reach2 - (level - y) ** 2, second = reach2 - (level - endY) ** 2;
    rowLeft = Infinity; rowRight = -Infinity;
    if (first > 0) { const half = sqrt(first); rowLeft = x - half; rowRight = x + half; }
    if (second > 0) { const half = sqrt(second); rowLeft = min(rowLeft, endX - half); rowRight = max(rowRight, endX + half); }
    if (dy) for (let edge = -1; edge <= 1; edge += 2) { const along = (level - y - dx * reach * edge) / dy; if (along >= 0 && along <= length) { const at = x - dy * reach * edge + dx * along; rowLeft = min(rowLeft, at); rowRight = max(rowRight, at); } }
    return rowLeft < rowRight;
  }

  // Where the stroke is: the present place of the texture, and since when it is moving to the next one.
  let index = 0, fadeFrom = Infinity, fadeLength = 1, previous = [], chord = [], chordReach = 0;
  /** Put the pixels of one row that one place of the texture has not reached yet in the batch. */
  function addRow(path, paths, copy, place, y, start, end) {
    const { dx, dy, inverse, from, to, into, home } = path, py = y + .5, wy = py - path.y, turned = passing && shared && !following;
    // Without a change along the way there is no need to work out when the circle reached a pixel.
    const moving = following || inverse > 0 && abs(to.strength - from.strength) > .01, strength = to.strength, gain = strength - from.strength;
    const { fromX, fromY, travel, cos: fromCos, sin: fromSin } = from, goX = to.fromX - fromX, goY = to.fromY - fromY, far = to.travel - travel, turnCos = to.cos - fromCos, turnSin = to.sin - fromSin;
    const { x: placeX, y: placeY } = places.at(place), moveU = ua * placeX + ub * placeY, moveV = va * placeX + vb * placeY;
    for (let x = start; x < end;) {
      const chunk = chunkAt(floor(y / CHUNK) * columns + floor(x / CHUNK)), layer = layerOf(chunk, place), { gone } = layer, { pixels } = chunk, shift = (y - chunk.y) * CHUNK - chunk.x, edge = min(end, chunk.x + CHUNK);
      const seen = layer.reached ?? gone;
      while (x < edge && (seen[shift + x] || pixels[shift + x] & FULL || shared && belongsToOther(paths, copy, x + .5, py))) x++;
      if (x >= edge) continue;
      const first = x, row = y - chunk.y;
      if (strengthAt) {
        // The texture is read later, so it is enough to note which pixels the stroke reached.
        const value = copy * 2 + (place === index && fadeFrom < Infinity ? 3 : 2);
        for (; x < edge; x++) if (!seen[shift + x] && !(shared && belongsToOther(paths, copy, x + .5, py))) seen[shift + x] = value;
      } else {
        const stop = min(edge, x + BATCH - waiting);
        for (; x < stop && !gone[shift + x] && !(pixels[shift + x] & FULL) && !(shared && belongsToOther(paths, copy, x + .5, py)); x++) {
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
          if (turned) { along = home.a * px + home.c * py + home.e; across = home.b * px + home.d * py + home.f; }
          if (keeping) { atX[waiting] = floor(along + placeX); atY[waiting] = floor(across + placeY); }
          else { u[waiting] = ua * along + ub * across + moveU; v[waiting] = va * along + vb * across + moveV; }
          waiting++;
        }
        const run = runs[runCount++] ??= {};
        run.gone = gone; run.pixels = chunk.blended ? null : pixels; run.start = shift + first; run.length = x - first;
      }
      grow(layer.box, first - chunk.x, row, x - chunk.x, row + 1); change(chunk, first - chunk.x, row, x - chunk.x, row + 1);
      if (waiting === BATCH) finishBatch();
    }
  }
  /** Texture everything a circle reaches between two dabs. */
  function cover(from, to) {
    const paths = pathsOf(from, to), active = fadeFrom < Infinity ? [index, index + 1] : [index];
    paths.forEach((path, copy) => {
      const { y, endY, reach } = path, before = previous[copy];
      // How far the circle reaches ahead of its middle at each whole distance to the side.
      if (chordReach !== reach) { chordReach = reach; chord = Float64Array.from({ length: ceil(reach) + 3 }, (_, aside) => sqrt(max(0, reach * reach - aside * aside))); }
      for (let line = max(0, floor(min(y, endY) - reach)), last = min(height, ceil(max(y, endY) + reach)); line < last; line++) {
        const level = line + .5;
        if (!cross(path, level)) continue;
        const start = max(0, ceil(rowLeft - .5)), end = min(width, floor(rowRight + .5));
        // The circle the last call ended on is finished, so only the part of the row outside it is new.
        const done = before ? before.reach2 - (level - before.y) ** 2 : 0, half = done > 0 ? sqrt(done) : 0, begun = half ? ceil(before.x - half - .5) : end, past = half ? floor(before.x + half + .5) : end;
        for (const place of active) {
          if (start < begun) addRow(path, paths, copy, place, line, start, min(end, begun));
          if (end > past) addRow(path, paths, copy, place, line, max(start, past), end);
        }
      }
    });
    finishBatch();
    previous = paths.map(({ endX, endY, reach2 }) => ({ x: endX, y: endY, reach2 }));
  }

  /**
   * For a caller with `strengthAt`: the notes on the paint of one square of the picture, and the present pass. A note is the last
   * pass that painted the pixel, counted from 1, times 2, plus 1 if the pass before it did so too. The
   * first pass needs no notes: a pixel without one has its paint from there.
   */
  function paintIn(x, y) {
    const chunk = chunkAt(floor(y / CHUNK) * columns + floor(x / CHUNK));
    // A note goes back one pass, so older places are settled before it changes.
    settleOld(chunk);
    return chunk.paint;
  }
  const passNow = () => index + (fadeFrom < Infinity ? 2 : 1);
  /**
   * Whether paint landed on a pixel while the texture was at `place`. Paint that lands while the texture moves counts for the next
   * place. It counts for the present one too where the brush came only just before or during the move, which is an odd `reached`.
   */
  function isPainted(note, place, reached) {
    const later = max(1, note >> 1) - 1 - place;
    return later === 0 || later === 1 && ((note | reached) & 1) === 1;
  }
  /** Mark the pixels under the brush at the start of a move. Paint can still land there. */
  function keepOpen(dab) {
    for (const path of pathsOf(dab, dab)) for (let y = max(0, floor(path.y - path.reach)), last = min(height, ceil(path.y + path.reach)); y < last; y++) {
      if (!cross(path, y + .5)) continue;
      for (let x = max(0, ceil(rowLeft - .5)), end = min(width, floor(rowRight + .5)); x < end; x++) {
        const { layers, x: left, y: top } = chunkAt(floor(y / CHUNK) * columns + floor(x / CHUNK)), layer = layers[index & 1], at = (y - top) * CHUNK + x - left;
        if (layer?.place === index && layer.reached[at]) layer.reached[at] |= 1;
      }
    }
  }

  /** Raise the cover of one place along a stretch of the stroke, where the texture was at that place by `presence`. With `shown`, only where it makes a difference now. */
  function press(from, to, place, presence, shown = false) {
    pathsOf(from, to).forEach((path, copy) => {
      const { x, y, endX, endY, dx, dy, length, reach } = path, inner = max(from.inner, to.inner) * widest[copy], outer = max(from.outer, to.outer) * widest[copy], inner2 = inner * inner, slope = 1 / max(.01, outer - inner), tail = RIM / max(.01, reach - outer);
      const west = min(x, endX) - reach, east = max(x, endX) + reach, north = min(y, endY) - reach, south = max(y, endY) + reach;
      for (let down = max(0, floor(north / CHUNK)), last = min(ceil(height / CHUNK), floor(south / CHUNK) + 1); down < last; down++) for (let over = max(0, floor(west / CHUNK)), end = min(columns, floor(east / CHUNK) + 1); over < end; over++) {
        const chunk = chunks[down * columns + over], layer = chunk?.layers[place & 1];
        if (layer?.place !== place || shown && !chunk.blended) continue;
        settleOld(chunk);
        const { cover } = layer;
        let left = side, right = -1, top = side, bottom = -1;
        for (let row = max(0, ceil((north - chunk.y) / cell)), lowest = min(side, floor((south - chunk.y) / cell) + 1); row < lowest; row++) {
          const level = chunk.y + row * cell, wy = level - y;
          if (!cross(path, level)) continue;
          for (let column = max(0, ceil((rowLeft - chunk.x) / cell)), stop = min(side, floor((rowRight - chunk.x) / cell) + 1), n = row * side + column; column < stop; column++, n++) {
            if (cover[n] >= presence) continue;
            const wx = chunk.x + column * cell - x, t = wx * dx + wy * dy, aside = wx * dy - wy * dx, beyond = t < 0 ? t : t > length ? t - length : 0, d2 = aside * aside + beyond * beyond;
            let value = presence;
            if (d2 > inner2) { const d = sqrt(d2); if (d < outer) { const s = (outer - d) * slope; value *= RIM + (1 - RIM) * s * s * (3 - 2 * s); } else value *= max(0, (reach - d) * tail); }
            if (value <= cover[n]) continue;
            cover[n] = value;
            if (column < left) left = column; if (column > right) right = column; if (row < top) top = row; bottom = row;
          }
        }
        // With a single place the cover makes no difference.
        if (right >= 0 && chunk.blended) change(chunk, max(0, (left - 1) * cell), max(0, (top - 1) * cell), min(CHUNK, (right + 1) * cell), min(CHUNK, (bottom + 1) * cell));
      }
    });
  }

  const trail = passing && createTrail(radius);
  // `last` is the newest dab, `swept` the one the texture has been worked out up to, and `pressed` the one the cover is up to date with.
  let last, swept, pressed, string, young = [], placeFrom = 0, untold = 0, unseen = 0;
  /** Note how far the stroke is. A point dragged on a short string does not move when the hand only shakes. */
  function advance(dab) {
    string ??= { x: dab.x, y: dab.y, clock: 0 };
    const dx = dab.x - string.x, dy = dab.y - string.y, away = hypot(dx, dy), pull = away - SLACK * dab.reach;
    if (pull > 0) { string.x += dx * pull / away; string.y += dy * pull / away; string.clock += pull; }
    dab.clock = string.clock;
  }
  /** Bring the cover up to date with the stretch of the stroke since the last time. */
  function pressTo(dab) {
    const from = pressed ?? dab, moved = fadeFrom < Infinity ? smooth(0, 1, (dab.clock - fadeFrom) / fadeLength) : 0;
    sweepTo(dab);
    if (moved < 1) press(from, dab, index, 1 - moved);
    if (moved) press(from, dab, index + 1, moved);
    pressed = dab; untold = 0;
    if (moved === 1) { index++; placeFrom = fadeFrom + fadeLength / 2; fadeFrom = Infinity; }
  }
  /** Whether the brush is over paint of an earlier pass that has the texture in the same place. */
  function comesBack(dab) {
    young.push(dab);
    while (young[0].clock <= dab.clock - LASTS * dab.reach) { const point = young.shift(); if (point.clock >= placeFrom) trail.add(point); }
    return fadeFrom === Infinity && trail.meets(dab);
  }
  /** Work out the texture up to a dab. */
  function sweepTo(dab) {
    if (swept === dab) return;
    const from = swept ?? dab, turn = following ? dab.heading - from.heading : 0, bend = Math.atan2(sin(turn), cos(turn)), steps = max(1, ceil(abs(bend) / .2));
    const at = part => {
      const mix = name => from[name] + (dab[name] - from[name]) * part, heading = following ? from.heading + bend * part : 0;
      return { x: mix('x'), y: mix('y'), reach: mix('reach'), strength: mix('strength'), travel: following ? mix('travel') : 0, fromX: following ? mix('fromX') : 0, fromY: following ? mix('fromY') : 0, cos: cos(heading), sin: sin(heading) };
    };
    for (let i = 0; i < steps; i++) cover(at(i / steps), at((i + 1) / steps));
    swept = dab;
  }
  /**
   * Texture everything a circle reaches on its way to the next dab. A dab is { x, y, reach, inner, outer, strength }: nothing is
   * painted further than `reach` from its middle, and its paint is whole up to `inner` and gone at `outer`. A texture that
   * follows the stroke also needs { fromX, fromY, travel, heading }: the point its lines are measured from, how far that point
   * has gone, and the direction in radians. The lines stay whole when the point only moves in that direction.
   */
  function sweep(dab) {
    if (passing) advance(dab);
    if (!last) { last = dab; if (passing) { young.push(dab); pressTo(dab); } else sweepTo(dab); return; }
    const dx = dab.x - last.x, dy = dab.y - last.y, ahead = hypot(dx, dy), before = swept === last ? null : swept;
    // Dabs on one line are worked out together, unless the stroke turns on the way.
    if (before && (following && abs(dab.heading - last.heading) + abs(last.heading - before.heading) > .001 || hypot(last.x - before.x, last.y - before.y) > dab.reach * LOOK * 2 || abs((last.x - before.x) * dy - (last.y - before.y) * dx) > .001 * ahead)) sweepTo(last);
    if (passing) {
      // A straight line from where the cover was last brought up to date has to stand for the path, so a turn begins a new one.
      if (untold && hypot(dab.x - pressed.x, dab.y - pressed.y) < .995 * (untold + ahead)) pressTo(last);
      untold += ahead; unseen += ahead;
      const fading = fadeFrom < Infinity;
      if (unseen >= dab.reach * LOOK) {
        unseen = 0;
        if (comesBack(dab)) {
          // The string points the way the stroke goes, without its wobble.
          const dx = dab.x - string.x, dy = dab.y - string.y;
          places.add(base.a * dx + base.c * dy, base.b * dx + base.d * dy); keeping = keepable;
          for (const [key, { place }] of kept) if (place < index - KEEP) kept.delete(key);
          pressTo(dab); placeFrom = Infinity; fadeFrom = dab.clock; fadeLength = FADE * dab.reach; previous = []; trail.clear();
          if (strengthAt) keepOpen(dab);
        }
      }
      if (untold >= dab.reach * (fading ? FADE_TICK : TICK)) pressTo(dab);
    }
    last = dab;
  }
  /** Count the last stretch of the stroke. */
  function finish() { if (untold) pressTo(last); }
  /** Forget everything, so the stroke can be textured again in another direction. */
  function clear() {
    previous = []; young = []; if (trail) trail.clear(); index = untold = unseen = placeFrom = 0; fadeFrom = Infinity; last = swept = pressed = string = undefined;
    for (const chunk of chunks) if (chunk) { chunk.pixels.fill(0); chunk.layers = [null, null]; chunk.textured = chunk.whole = null; chunk.blended = false; change(chunk, 0, 0, CHUNK, CHUNK); }
  }

  /**
   * Bring the shown texture up to date, and call `visit(left, top, right, bottom)` for each area of the picture where paint
   * of an earlier pass looks different now. Call this before the texture is used.
   */
  function update(visit) {
    if (last) sweepTo(last);
    // The cover at the tip is worked out now, so that the next call does not have to show the same area again.
    if (untold && fadeFrom === Infinity) press(pressed, last, index, 1, true);
    for (const chunk of changed) {
      const { x, y, pixels, blended, changed: { left, top, right, bottom } } = chunk;
      if (!strengthAt && blended) for (let row = top; row < bottom; row++) {
        blendRow(chunk, left, row, right - left, blend);
        for (let i = 0, at = row * CHUNK + left; i < right - left; i++, at++) pixels[at] = blend[i] * 255 + .5 << 24 | pixels[at] & FULL;
      }
      if (surface) show(chunk, left, top, right, bottom);
      if (blended) visit(x + left, y + top, x + right, y + bottom);
      chunk.changed = emptyBox();
    }
    changed = [];
  }
  /** Bring part of a chunk to the surface that removeFrom() draws. */
  function show({ image, x, y }, left, top, right, bottom) {
    surface.each({ left: x + left, top: y + top, right: x + right, bottom: y + bottom }, true, tile => tile.context.putImageData(image, x - tile.x, y - tile.y, left, top, right - left, bottom - top));
  }
  /** Take the texture out of a copy of the picture area at (left, top) drawn at the context's origin. */
  function removeFrom(context, left, top, areaWidth, areaHeight) {
    if (!surface) { surface = createTiles({ width, height, ownerDocument: globalThis.document }); for (const chunk of chunks) if (chunk) show(chunk, 0, 0, CHUNK, CHUNK); }
    context.globalCompositeOperation = 'destination-out'; context.globalAlpha = 1;
    surface.put(context, { left, top, right: left + areaWidth, bottom: top + areaHeight }, -left, -top);
  }
  const chunkOf = (x, y) => chunks[floor(y / CHUNK) * columns + floor(x / CHUNK)];
  /** Write to `gone` how much paint goes from a row of pixels inside one chunk. */
  function removedFrom(x, y, count, gone) {
    const chunk = chunkOf(x, y);
    if (!chunk) { gone.fill(0, 0, count); return; }
    for (let i = 0, at = (y - chunk.y) * CHUNK + x - chunk.x; i < count; i++, at++) gone[i] = (chunk.pixels[at] >>> 24) / 255;
  }
  /** Bring the removal of one layer in a row of pixels up to date where the strength changed, in steps of 1/254. */
  function readLayer(chunk, { place, gone, reached, read }, x, y, count, strength) {
    const { x: placeX, y: placeY } = places.at(place);
    let n = 0;
    for (let i = 0, at = (y - chunk.y) * CHUNK + x - chunk.x; i < count; i++, at++) {
      const step = strength[i] * 254 + 1.5 | 0;
      if (!reached[at] || strength[i] < 0 || read[at] === step || chunk.pixels[at] & FULL || !isPainted(chunk.paint[at], place, reached[at])) continue;
      let px = x + i + .5, py = y + .5;
      if (shared) { const h = home[(reached[at] >> 1) - 1], across = h.a * px + h.c * py + h.e; py = h.b * px + h.d * py + h.f; px = across; }
      px += placeX; py += placeY;
      if (keeping) { atX[n] = floor(px); atY[n] = floor(py); } else { u[n] = ua * px + ub * py; v[n] = va * px + vb * py; }
      share[n] = (step - 1) / 254;
      read[at] = step; picked[n++] = at;
    }
    if (n) { findLevels(n); texture.cut(batch, n); }
    for (let i = 0; i < n; i++) gone[picked[i]] = removed[i] * STEPS + 1.5;
  }
  /** The same as removedFrom with the texture worked out now, at the strength of each pixel. */
  function read(x, y, count, strength, gone) {
    const chunk = chunkOf(x, y);
    if (!chunk) { gone.fill(0, 0, count); return; }
    for (const layer of chunk.layers) if (layer) readLayer(chunk, layer, x, y, count, strength);
    blendRow(chunk, x - chunk.x, y - chunk.y, count, gone);
  }
  /** Let go of everything. Returns the surfaces it used, which the caller then frees. */
  function release() { const used = surface?.surfaces() ?? []; surface = undefined; chunks.length = changed.length = 0; kept.clear(); return used; }
  return { sweep, finish, clear, update, removeFrom, removedFrom, read, paintIn, passNow, release };
}
