import test from 'node:test';
import assert from 'node:assert/strict';
import { COLOR_EFFECTS } from '../src/sj-color-effects.js';

const tools = new Map(COLOR_EFFECTS.map(tool => [tool.id, tool]));
const gray = (n, a = 255) => [n, n, n, a];
const luma = ([r, g, b]) => .299 * r + .587 * g + .114 * b;
const samples = Array.from({ length: 256 }, (_, i) => [i, 255 - i, i * 13 % 256, i || 255]);
const hidden = [123, 45, 67, 0];

function run(id, pixels, overrides = {}, scale = 1) {
  const { params, apply } = tools.get(id);
  const values = Object.fromEntries(params.map(p => [p.name, p.value]));
  const data = Uint8ClampedArray.from(pixels.flat());
  apply({ data, width: pixels.length, height: 1 }, { ...values, ...overrides }, scale);
  return pixels.map((_, i) => Array.from(data.subarray(i * 4, i * 4 + 4)));
}

test('each adjustment has a distinct icon and valid controls', () => {
  assert.equal(tools.size, COLOR_EFFECTS.length);
  assert.equal(new Set(COLOR_EFFECTS.map(tool => tool.path)).size, tools.size);
  for (const { id, icon, path, params } of COLOR_EFFECTS) {
    assert.equal(icon, 'fx-' + id);
    assert.match(path, /^M/);
    assert.equal(new Set(params.map(p => p.name)).size, params.length);
    for (const p of params) {
      if (p.options) assert.ok(p.options.some(([value]) => value === p.value), id);
      else if (p.type === 'color') assert.match(p.value, /^#[0-9a-f]{6}$/i);
      else if (p.type === 'check') assert.equal(typeof p.value, 'boolean');
      else assert.ok(Number.isInteger(p.value) && p.min <= p.value && p.value <= p.max, id);
    }
  }
});

test('transparent RGB stays untouched and preview scale does not change pixel math', () => {
  const input = [hidden, gray(0), gray(255, 173), ...samples];
  for (const { id, params } of COLOR_EFFECTS) {
    for (const limit of ['min', 'value', 'max']) {
      const settings = Object.fromEntries(params.map(p => [p.name, p[limit] ?? p.value]));
      const output = run(id, input, settings);
      assert.deepEqual(output[0], hidden, id);
      if (id !== 'color-to-alpha') assert.deepEqual(output.map(p => p[3]), input.map(p => p[3]), id);
      assert.deepEqual(output, run(id, input, settings, .2), id);
    }
  }
});

test('neutral controls and zero strength are identity operations', () => {
  for (const id of ['exposure', 'levels', 'curves', 'shadows-highlights', 'vibrance',
    'color-balance', 'channel-mixer', 'selective-color']) {
    assert.deepEqual(run(id, samples), samples, id);
  }
  for (const { id, params } of COLOR_EFFECTS) {
    if (params.some(p => p.name === 'amount')) assert.deepEqual(run(id, samples, { amount: 0 }), samples, id);
  }
});

test('exposure doubles linear light per stop, levels clip per channel and gamma lifts midtones', () => {
  assert.deepEqual(run('exposure', [gray(100)], { ev: 10 }), [gray(138)]);
  assert.deepEqual(run('exposure', [gray(255)], { ev: -10 }), [gray(188)]);
  assert.deepEqual(run('levels', [gray(40), gray(125), gray(210)], { channel: 'red', black: 40, white: 210 }),
    [[0, 40, 40, 255], [128, 125, 125, 255], [255, 210, 210, 255]]);
  assert.deepEqual(run('levels', [gray(64)], { gamma: 200 }), [gray(128)]);
});

test('curves pass through all control points without reversing monotone inputs', () => {
  const ramp = Array.from({ length: 256 }, (_, i) => gray(i));
  const result = run('curves', ramp, { shadows: 20, midtones: 189, highlights: 195 });
  assert.deepEqual([0, 64, 128, 192, 255].map(i => result[i][0]), [0, 20, 189, 195, 255]);
  assert.ok(result.every(([r], i) => !i || r >= result[i - 1][0]));
});

test('histograms respect opacity, handle flat tones and allow separate RGB correction', () => {
  const flat = [gray(44), gray(44, 170), hidden];
  for (const id of ['auto-levels', 'equalize']) {
    assert.deepEqual(run(id, flat), flat);
    assert.deepEqual(run(id, [hidden]), [hidden]);
  }
  assert.deepEqual(run('auto-levels', [gray(0, 1), gray(60), gray(120), gray(255, 1)]),
    [gray(0, 1), gray(0), gray(255), gray(255, 1)]);
  assert.deepEqual(run('auto-levels', [[60, 90, 10, 255], [100, 90, 5, 255]], { mode: 'channels' }),
    [[0, 90, 255, 255], [255, 90, 0, 255]]);
  assert.deepEqual(run('equalize', [gray(20), gray(40, 100), gray(100, 200)], { amount: 100 }),
    [gray(0), gray(85, 100), gray(255, 200)]);
});

test('shadows and highlights operate independently and preserve tone order at full strength', () => {
  assert.deepEqual(run('shadows-highlights', [gray(0), gray(255)], { shadows: 20, highlights: -40 }),
    [gray(13), gray(230)]);
  const ramp = Array.from({ length: 256 }, (_, i) => gray(i));
  for (const shadows of [-100, 100]) for (const highlights of [-100, 100]) {
    const output = run('shadows-highlights', ramp, { shadows, highlights });
    assert.ok(output.every(([r], i) => i === 0 || r >= output[i - 1][0]));
  }
});

test('solarize and invert target channels', () => {
  assert.deepEqual(run('solarize', [[25, 128, 234, 225]]), [[25, 127, 21, 225]]);
  assert.deepEqual(run('invert', [[25, 128, 234, 225]], { channel: 'blue' }), [[25, 128, 21, 225]]);
});

test('vibrance boosts muted colors and protects gray and saturated tones', () => {
  const saturated = [255, 0, 0, 255];
  const [muted, red, neutral] = run('vibrance', [[140, 100, 100, 255], saturated, gray(100)], { strength: 100 });
  assert.ok(muted[0] > 140 && muted[1] < 100);
  assert.deepEqual(red, saturated);
  assert.deepEqual(neutral, gray(100));
});

test('channel controls mix RGB, isolate tones and target a color family', () => {
  assert.deepEqual(run('channel-mixer', [[45, 23, 98, 255]], { red: -100, blue: 100 }), [[98, 23, 98, 255]]);
  assert.deepEqual(run('monochrome-mixer', [[45, 23, 98, 255]], { red: 0, green: 100, blue: 0 }), [gray(23)]);
  assert.deepEqual(run('color-balance', [gray(0), gray(255)], { red: 80, range: 'shadows', preserve: false }),
    [[80, 0, 0, 255], gray(255)]);
  const blue = [0, 0, 255, 128];
  assert.deepEqual(run('selective-color', [[255, 0, 0, 255], blue, gray(80)], { range: 'red', green: 100 }),
    [[255, 255, 0, 255], blue, gray(80)]);
});

test('replace color distinguishes exact matches, soft edges and distant colors', () => {
  const settings = { from: '#000000', to: '#ff0000', tolerance: 0, feather: 0 };
  assert.deepEqual(run('replace-color', [gray(0), gray(1)], settings), [[255, 0, 0, 255], gray(1)]);
  const [edge, distant] = run('replace-color', [gray(25), gray(255)], { ...settings, feather: 20 });
  assert.ok(edge[0] > 25 && edge[0] < 255 && edge[1] < 25);
  assert.deepEqual(distant, gray(255));
  assert.deepEqual(run('replace-color', [gray(255)], { ...settings, tolerance: 100 }), [[255, 0, 0, 255]]);
});

test('color to alpha removes a matte without leaving a fringe and respects existing opacity', () => {
  assert.deepEqual(run('color-to-alpha', [gray(255), [255, 200, 200, 128]]), [gray(0, 0), [255, 0, 0, 28]]);
  const input = [[30, 120, 230, 255], [67, 122, 128, 255]];
  const output = run('color-to-alpha', input, { background: '#407a82' });
  output.forEach((pixel, i) => {
    const alpha = pixel[3] / 255;
    [64, 122, 130].forEach((base, c) => {
      assert.ok(Math.abs(pixel[c] * alpha + base * (1 - alpha) - input[i][c]) <= 1);
    });
  });
});

test('tints preserve brightness when requested and change the intended tonal range', () => {
  for (const id of ['photo-filter', 'colorize', 'split-tone', 'color-balance']) {
    const output = run(id, samples, { red: 80 });
    assert.notDeepEqual(output, samples, id);
    assert.ok(output.every((p, i) => Math.abs(luma(p) - luma(samples[i])) <= .51), id);
  }
  assert.deepEqual(run('photo-filter', [gray(150)], { tint: '#000000', amount: 100, preserve: false }), [gray(0)]);
  const [shadows, highlights] = run('split-tone', [gray(40), gray(210)]);
  assert.ok(shadows[2] > shadows[0] && highlights[0] > highlights[2]);
});

test('duotone overprints ink while gradient map honors all three chosen stops', () => {
  const inks = { dark: '#ff3333', light: '#33ffff' };
  assert.deepEqual(run('duotone', [gray(0), gray(255)], inks), [gray(51), gray(255)]);
  assert.deepEqual(run('gradient-map', [gray(0), gray(70), gray(255)], { ...inks, middle: '#ff00ff', midpoint: 70 }),
    [[255, 51, 51, 255], [255, 0, 255, 255], [51, 255, 255, 255]]);
});
