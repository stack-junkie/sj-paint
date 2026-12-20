import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPATIAL_EFFECTS } from '../src/sj-spatial-effects.js';
import { blendPart, radialBlurShared } from '../src/radial-blur.js';

function grid(width, height, pixel = (x, y) => [1 + x + y * width, 0, 0, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}

function run(id, image, values = {}, scale = 1) {
  const effect = SPATIAL_EFFECTS.find(effect => effect.id === id);
  const defaults = Object.fromEntries(effect.params.map(p => [p.name, p.value]));
  effect.apply(image, { ...defaults, ...values }, scale);
  return image;
}

const reds = ({ data }) => Array.from(data.filter((_, i) => i % 4 === 0));
function at({ data, width }, x, y) {
  const i = (y * width + x) * 4;
  return Array.from(data.slice(i, i + 4));
}

test('spatial effects have distinct commands, icons and valid defaults', () => {
  for (const key of ['id', 'label', 'path']) {
    assert.equal(new Set(SPATIAL_EFFECTS.map(f => f[key])).size, SPATIAL_EFFECTS.length, key);
  }
  for (const effect of SPATIAL_EFFECTS) {
    assert.equal(effect.icon, 'fx-' + effect.id);
    assert.ok(effect.description && effect.path.startsWith('M'));
    assert.equal(new Set(effect.params.map(p => p.name)).size, effect.params.length);
    for (const p of effect.params) {
      if (p.options) assert.ok(p.options.some(([key]) => key === p.value));
      else if (p.type === 'check') assert.equal(typeof p.value, 'boolean');
      else assert.ok(Number.isInteger(p.value) && p.min <= p.value && p.max >= p.value);
    }
  }
});

test('mirror copies the chosen side and keeps the center line intact', () => {
  const expected = {
    left: [1,2,1,4,5,4,7,8,7], right: [3,2,3,6,5,6,9,8,9],
    top: [1,2,3,4,5,6,1,2,3], bottom: [7,8,9,4,5,6,7,8,9],
  };
  for (const [side, values] of Object.entries(expected)) {
    assert.deepEqual(reds(run('mirror', grid(3, 3), { side })), values, side);
  }
});

test('offset wraps both axes and the inverse restores even hidden color and odd sizes', () => {
  assert.deepEqual(reds(run('offset', grid(4, 2))), [7,8,5,6,3,4,1,2]);
  const image = grid(7, 5, (x, y) => [x, y, 145, x * y]);
  const before = image.data.slice();
  run('offset', image, { dx: 50, dy: -50 });
  run('offset', image, { dx: -50, dy: 50 });
  assert.deepEqual(image.data, before);
});

test('tiling samples pixel centers and optionally reflects alternating tiles', () => {
  const tiles = reflect => reds(run('tiles', grid(6, 1, x => [20 * x, 0, 0, 255]), { rows: 1, columns: 2, reflect }));
  assert.deepEqual(tiles(false), [10,50,90,10,50,90]);
  assert.deepEqual(tiles(true), [10,50,90,90,50,10]);
});

test('rotation is clockwise, shear respects all three edge modes, perspective keeps the base opaque', () => {
  assert.deepEqual(reds(run('rotate-free', grid(3, 3), { angle: 90 })), [7,4,1,8,5,2,9,6,3]);
  const shear = edge => reds(run('shear', grid(3, 3), { angle: 45, edge }));
  assert.deepEqual(shear('clear'), [2,3,0,4,5,6,0,7,8]);
  assert.deepEqual(shear('wrap'), [2,3,1,4,5,6,9,7,8]);
  assert.deepEqual(shear('extend'), [2,3,3,4,5,6,7,7,8]);
  const tapered = run('perspective', grid(9, 9), { amount: 60 });
  assert.equal(at(tapered, 0, 0)[3], 0);
  for (let y = 0; y < 9; y++) assert.equal(at(tapered, 4, y)[3], 255);
});

test('wave scales wavelength and amplitude with the preview and blends only visible colors', () => {
  const params = { amount: 2, wavelength: 8, phase: 90, edge: 'wrap' };
  assert.deepEqual(reds(run('wave', grid(3, 3), params, .5)), [3,1,2,4,5,6,8,9,7]);
  const image = grid(2, 1, x => x ? [0, 0, 255, 0] : [255, 0, 0, 255]);
  run('wave', image, { ...params, edge: 'clear' }, .25);
  for (let x = 0; x < 2; x++) assert.deepEqual(at(image, x, 0), [255, 0, 0, 128]);
});

test('polar mapping wraps the top seam, clears corners and can unwrap the disc', () => {
  const strip = grid(5, 5, x => [x * 50, 0, 0, 255]);
  const disc = run('polar', strip);
  assert.deepEqual(at(disc, 2, 0), [100, 0, 0, 255]);
  assert.equal(at(disc, 0, 0)[3], 0);
  assert.equal(at(run('polar', grid(5, 5), { direction: 'strip' }), 0, 0)[3], 255);
});

test('radial filters preserve the center and kaleidoscope reflects a single sector', () => {
  for (const id of ['twirl', 'pinch', 'ripple', 'lens', 'zoom-blur', 'spin-blur', 'kaleidoscope']) {
    assert.deepEqual(at(run(id, grid(9, 9)), 4, 4), [41, 0, 0, 255], id);
  }
  const pattern = run('kaleidoscope', grid(9, 9), { sectors: 4 });
  for (const [x, y] of [[1,4], [4,1], [4,7]]) assert.deepEqual(at(pattern, x, y), at(pattern, 7, 4));
});

test('zoom blur streaks outward and spin blur spreads symmetrically along an arc', () => {
  const point = () => grid(41, 41, (x, y) => [x === 30 && y === 20 ? 255 : 0, 0, 0, 255]);
  const zoom = run('zoom-blur', point(), { amount: 40 });
  assert.ok(at(zoom, 34, 20)[0] > 0);
  assert.equal(at(zoom, 29, 20)[0], 0);
  assert.ok(at(zoom, 34, 20)[0] > at(zoom, 34, 21)[0]);
  assert.equal(at(zoom, 34, 25)[0], 0);
  const spin = run('spin-blur', point(), { angle: 45 });
  assert.ok(at(spin, 30, 22)[0] > 0);
  assert.deepEqual(at(spin, 30, 22), at(spin, 30, 18));
});

test('selective blur uses a scaled, edge-extended kernel and leaves the focus point sharp', () => {
  for (const id of ['iris-blur', 'tilt-shift']) {
    const image = grid(5, 5, (x, y) => [x === 2 && y === 2 ? 255 : x === 0 && y === 0 ? 90 : 0, 0, 0, 255]);
    run(id, image, { radius: 2, sharp: 0, feather: 1 }, .5);
    assert.equal(at(image, 2, 2)[0], 255, id);
    assert.equal(at(image, 0, 0)[0], 40, id);
    assert.equal(at(image, 2, 3)[0], 28, id);
  }
});

test('neutral settings preserve exact bytes, including transparent pixels', () => {
  const settings = {
    twirl: { angle: 0 }, pinch: { amount: 0 }, wave: { amount: 0 }, ripple: { amount: 0 },
    lens: { amount: 0 }, glass: { amount: 0 }, offset: { dx: 0, dy: 0 }, tiles: { rows: 1, columns: 1 },
    perspective: { amount: 0 }, shear: { angle: 0 }, 'rotate-free': { angle: 0 }, 'zoom-blur': { amount: 0 },
    'spin-blur': { angle: 0 }, 'tilt-shift': { radius: 0 }, 'iris-blur': { radius: 0 },
  };
  const image = grid(4, 3, (x, y) => [x, y, 122, x * 55]);
  const before = image.data.slice();
  for (const [id, values] of Object.entries(settings)) assert.deepEqual(run(id, image, values).data, before, id);
});

test('every effect handles thin selections deterministically without mixing in invisible blue', () => {
  for (const { id } of SPATIAL_EFFECTS) {
    for (const [width, height] of [[1, 1], [7, 1], [1, 7], [17, 11]]) {
      const render = () => run(id, grid(width, height, (x, y) =>
        (x + y) % 3 ? [0, 0, 255, 0] : [240, 96, 0, 153]), {}, .5).data;
      const data = render();
      assert.deepEqual(data, render(), id);
      if (width * height === 1) assert.deepEqual([...data], [240, 96, 0, 153], id);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]) assert.deepEqual([...data.slice(i, i + 3)], [240, 96, 0], id);
      }
    }
  }
});

// The plain way to do a pass: one sample at a time, in color multiplied by alpha, with the sides extended.
function plainPass({ data, width, height }, { cx, cy }, copies) {
  const source = data.slice(), ox = (width - 1) * cx / 100, oy = (height - 1) * cy / 100, limit = (value, most) => Math.max(0, Math.min(value, most));
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    let alpha = source[i + 3];
    const sums = [0, 1, 2].map(k => source[i + k] * alpha);
    for (const [ax, bx, ay, by] of copies) {
      const sx = limit(ox + ax * (x - ox) + bx * (y - oy), width - 1), sy = limit(oy + ay * (x - ox) + by * (y - oy), height - 1);
      const left = Math.floor(sx), top = Math.floor(sy), right = Math.min(left + 1, width - 1), bottom = Math.min(top + 1, height - 1), u = sx - left, v = sy - top;
      const places = [[top, left], [top, right], [bottom, left], [bottom, right]].map(([row, column]) => (row * width + column) * 4), parts = [[1 - u, 1 - v], [u, 1 - v], [1 - u, v], [u, v]];
      const weights = places.map((at, index) => source[at + 3] * parts[index][0] * parts[index][1]);
      alpha += weights[0] + weights[1] + weights[2] + weights[3];
      for (const k of [0, 1, 2]) sums[k] += source[places[0] + k] * weights[0] + source[places[1] + k] * weights[1] + source[places[2] + k] * weights[2] + source[places[3] + k] * weights[3];
    }
    data[i + 3] = alpha / (copies.length + 1);
    const factor = data[i + 3] ? 1 / alpha : 0;
    for (const k of [0, 1, 2]) data[i + k] = sums[k] * factor;
  }
}

test('zoom and spin blur give the same bytes a sample at a time, in one go and shared over workers', async () => {
  let seed = 7;
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const noise = (width, height) => grid(width, height, () => [random() * 256, random() * 256, random() * 256, random() < .3 ? 0 : random() < .5 ? 255 : random() * 256]);
  // Workers that answer later and in the opposite order.
  const workers = count => Array.from({ length: count }, (_, index) => ({ postMessage({ part }) { setTimeout(() => this.onmessage({ data: { rows: blendPart(part) } }), (count - index) * 2); } }));
  for (const [width, height, count] of [[97, 61, 5], [40, 130, 3], [64, 3, 8], [1, 9, 2]]) for (const [id, values] of [
    ['zoom-blur', { amount: 60, cx: 50, cy: 50 }], ['zoom-blur', { amount: 12, cx: 0, cy: 100 }],
    ['spin-blur', { angle: 45, cx: 50, cy: 50 }], ['spin-blur', { angle: 8, cx: 100, cy: 20 }], ['spin-blur', { angle: 0, cx: 50, cy: 50 }],
  ]) {
    const image = noise(width, height), copy = () => ({ ...image, data: image.data.slice() }), effect = SPATIAL_EFFECTS.find(item => item.id === id), passes = effect.passes(image, values), name = `${id} ${JSON.stringify(values)} at ${width} x ${height}`;
    const plain = copy(), whole = run(id, copy(), values), shared = copy();
    for (const copies of passes) plainPass(plain, values, copies);
    await radialBlurShared(shared, values, passes, workers(count));
    assert.deepEqual(whole.data, plain.data, name);
    assert.deepEqual(shared.data, plain.data, `${name}, shared`);
  }
});
