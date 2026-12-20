import test from 'node:test';
import assert from 'node:assert/strict';
import { LINE_ART_EFFECTS, close } from '../src/sj-line-art.js';
import { makeScan } from './line-art-scan.mjs';

const effect = LINE_ART_EFFECTS[0];
const defaults = Object.fromEntries(effect.params.map(p => [p.name, p.value]));
const copy = ({ data, width, height }) => ({ data: new Uint8ClampedArray(data), width, height });
const scan = makeScan(900, 600);

function run(source, overrides = {}, scale = 1) {
  const image = copy(source);
  effect.apply(image, { ...defaults, ...overrides }, scale);
  return image;
}

// Pixels far from any line, and pixels in the middle of a line.
function groups({ ink, cover, segments }, width, height) {
  const paper = [], core = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = y * width + x;
    if (cover[p] === 0) {
      let near = false;
      for (let dy = -4; dy <= 4 && !near; dy++) for (let dx = -4; dx <= 4; dx++) {
        const px = x + dx, py = y + dy;
        if (px >= 0 && py >= 0 && px < width && py < height && cover[py * width + px] > 0) { near = true; break; }
      }
      if (!near) paper.push(p);
    } else if (cover[p] === 1 && segments[ink[p]].size >= 2.5) core.push(p);
  }
  return { paper, core };
}
const parts = groups(scan, 900, 600);

test('the effect has an icon, a distinct id and valid controls', () => {
  assert.equal(effect.icon, 'fx-line-art');
  assert.equal(effect.newLayer, true);
  assert.match(effect.path, /^M/);
  assert.equal(new Set(effect.params.map(p => p.name)).size, effect.params.length);
  for (const p of effect.params) {
    if (p.options) assert.ok(p.options.some(([value]) => value === p.value));
    else assert.ok(Number.isInteger(p.value) && p.min <= p.value && p.value <= p.max, p.name);
  }
});

test('closing removes thin dark lines and keeps a step edge and a wide shadow', () => {
  const width = 60, height = 12, grid = new Float32Array(width * height);
  const level = x => x < 25 ? 200 : 100;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) grid[y * width + x] = x === 8 || x === 9 || y === 5 && x < 20 ? 60 : x >= 40 && x < 50 ? 30 : level(x);
  close(grid, width, height, 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) assert.equal(grid[y * width + x], x >= 40 && x < 50 ? 30 : level(x), `${x},${y}`);
});

test('closing leaves a slope alone away from the border', () => {
  const width = 80, height = 9, grid = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) grid[y * width + x] = 100 + x;
  close(grid, width, height, 3);
  for (let y = 3; y < 6; y++) for (let x = 3; x < width - 3; x++) assert.equal(grid[y * width + x], 100 + x);
});

test('uneven lighting, a shadow and grain: the paper is fully transparent and the lines stay', () => {
  const { data } = run(scan.image), { paper, core } = parts;
  assert.ok(paper.length > 100000 && core.length > 1000);
  const opaque = paper.filter(p => data[p * 4 + 3] !== 0).length;
  assert.equal(opaque, 0, 'paper pixels that are not transparent');
  const weak = core.filter(p => data[p * 4 + 3] < 200).length;
  assert.equal(weak, 0, 'line pixels that faded');
});

test('the lines keep their look on white, or turn black', () => {
  const kept = run(scan.image), black = run(scan.image, { lines: 'black' });
  // The ink that comes back, laid on white paper, should look like the scan, which has the ink as a share of the paper brightness.
  const errors = [];
  for (const p of parts.core) {
    const ink = scan.segments[scan.ink[p]].ink, a = kept.data[p * 4 + 3] / 255;
    errors.push(Math.max(...[0, 1, 2].map(c => Math.abs(kept.data[p * 4 + c] * a + 255 * (1 - a) - ink[c]))));
    assert.deepEqual([...black.data.subarray(p * 4, p * 4 + 3)], [0, 0, 0]);
  }
  errors.sort((a, b) => a - b);
  // The grain of the scan shows most in the darkest ink, so the middle and the 95th percentile are judged.
  assert.ok(errors[errors.length >> 1] <= 12 && errors[Math.floor(errors.length * .95)] <= 40, `${errors[errors.length >> 1]}, ${errors[Math.floor(errors.length * .95)]}`);
  // Red stays red and blue stays blue.
  const hue = index => { const p = parts.core.find(q => scan.ink[q] === index); return [...kept.data.subarray(p * 4, p * 4 + 3)]; };
  assert.ok(hue(1)[0] > hue(1)[2] + 80 && hue(2)[2] > hue(2)[0] + 80);
});

test('without evening out the paper, the dim side stays opaque', () => {
  const { data } = run(scan.image, { even: 0 });
  const opaque = parts.paper.filter(p => data[p * 4 + 3] !== 0).length;
  assert.ok(opaque > parts.paper.length * .1, opaque + ' of ' + parts.paper.length);
});

test('a higher threshold keeps less, and softness gives half covered edges', () => {
  const total = image => { let sum = 0; for (let i = 3; i < image.data.length; i += 4) sum += image.data[i]; return sum; };
  assert.ok(total(run(scan.image, { threshold: 60 })) < total(run(scan.image, { threshold: 15 })));
  const half = image => { let n = 0; for (let i = 3; i < image.data.length; i += 4) if (image.data[i] > 20 && image.data[i] < 235) n++; return n; };
  assert.ok(half(run(scan.image, { softness: 100 })) > half(run(scan.image, { softness: 0 })) * 1.5);
});

test('transparent pixels of the scan stay transparent and the preview scale keeps lines', () => {
  const source = copy(scan.image);
  for (let i = 0; i < 4 * 900 * 20; i += 4) source.data[i + 3] = 0;
  const out = run(source);
  for (let i = 0; i < 4 * 900 * 20; i += 4) assert.equal(out.data[i + 3], 0);
  // A preview is a smaller picture, and the thickest line is smaller with it.
  const small = makeScan(300, 200);
  const preview = run(small.image, {}, 1 / 3);
  const { paper, core } = groups(small, 300, 200);
  assert.equal(paper.filter(p => preview.data[p * 4 + 3] !== 0).length, 0);
  assert.ok(core.length > 100 && core.filter(p => preview.data[p * 4 + 3] >= 150).length > core.length * .9);
});

test('the time per pixel does not grow with the thickest line', () => {
  const big = makeScan(1500, 1000);
  const time = thickest => { const runs = []; for (let n = 0; n < 3; n++) { const t = performance.now(); run(big.image, { thickest }); runs.push(performance.now() - t); } return Math.min(...runs); };
  const small = time(4), wide = time(200);
  assert.ok(wide < small * 3, `${small.toFixed(0)} ms at 4 px, ${wide.toFixed(0)} ms at 200 px`);
});
