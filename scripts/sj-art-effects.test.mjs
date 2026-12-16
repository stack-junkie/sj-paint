import test from 'node:test';
import assert from 'node:assert/strict';
import { ART_EFFECTS } from '../src/sj-art-effects.js';

function fixture(width = 29, height = 17, hidden = 0) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const alpha = p % 5 ? (p % 3 ? 255 : 30) : 0;
    data.set(alpha ? [p * 17 % 256, p * 29 % 256, p * 7 % 256, alpha] : [hidden, hidden, hidden, 0], i);
  }
  return { data, width, height };
}

function apply(id, image, values = {}, scale = 1) {
  const effect = ART_EFFECTS.find(e => e.id === id);
  const defaults = Object.fromEntries(effect.params.map(p => [p.name, p.value]));
  effect.apply(image, { ...defaults, ...values }, scale);
  return image.data;
}

function grays(id, samples, values = {}, scale = 1) {
  const data = new Uint8ClampedArray(samples.flatMap(v => [v, v, v, 255]));
  apply(id, { data, width: samples.length, height: 1 }, values, scale);
  return Array.from(data.filter((_, i) => i % 4 === 0));
}

test('Art effects have distinct icons and sensible slider defaults', () => {
  assert.deepEqual(new Set(ART_EFFECTS.map(e => e.group)), new Set(['Artistic', 'Texture', 'Retouch']));
  for (const field of ['id', 'path', 'label']) {
    assert.equal(new Set(ART_EFFECTS.map(e => e[field])).size, ART_EFFECTS.length, field);
  }
  for (const { id, icon, params, description, path } of ART_EFFECTS) {
    assert.equal(icon, 'fx-' + id);
    assert.ok(description && path.startsWith('M'), id);
    assert.equal(new Set(params.map(p => p.name)).size, params.length, id);
    for (const p of params) if (!p.type) {
      assert.ok(Number.isInteger(p.value) && p.min <= p.value && p.value <= p.max, id);
    }
  }
});

test('Defaults give distinct, stable results and isolate hidden RGB', () => {
  const original = fixture().data;
  const seen = new Set();
  for (const { id } of ART_EFFECTS) {
    const a = apply(id, fixture()), b = apply(id, fixture(29, 17, 255));
    assert.deepEqual(a, apply(id, fixture()), id);
    assert.notDeepEqual(a, original, id);
    assert.ok(!seen.has(a.join()), id);
    seen.add(a.join());
    for (let i = 0; i < a.length; i += 4) {
      assert.equal(a[i + 3], original[i + 3], id);
      if (original[i + 3]) assert.deepEqual(a.slice(i, i + 4), b.slice(i, i + 4), id);
      else {
        assert.deepEqual(a.slice(i, i + 4), new Uint8ClampedArray(4), id);
        assert.deepEqual(b.slice(i, i + 4), Uint8ClampedArray.of(255, 255, 255, 0), id);
      }
    }
  }
});

test('Extreme settings handle thin images, transparent selections and scaled previews', () => {
  for (const { id, params } of ART_EFFECTS) for (const end of ['min', 'max']) {
    const values = Object.fromEntries(params.map(p => [p.name, p.type === 'check' ? end === 'max' : p[end]]));
    for (const [width, height] of [[1, 1], [1, 19], [18, 1], [7, 11]]) {
      const image = fixture(width, height), before = image.data.slice();
      const d = apply(id, image, values, end === 'max' ? 1 : .15);
      for (let i = 0; i < d.length; i++) {
        if (i % 4 === 3 || !before[i - i % 4 + 3]) assert.equal(d[i], before[i], id);
      }
    }
  }
});

test('Median rejects isolated specks and dust removal keeps detail below threshold', () => {
  const samples = [100, 100, 250, 100, 100, 115, 100];
  assert.deepEqual(grays('median', samples, { radius: 1 }), samples.map(() => 100));
  assert.deepEqual(grays('dust-scratches', samples, { radius: 1 }), [100, 100, 100, 100, 100, 115, 100]);
  assert.equal(grays('oil-paint', [80, 87, 250, 81], { radius: 4 })[2], 83);
  const data = Uint8ClampedArray.of(20, 20, 20, 1, 180, 180, 180, 255, 20, 20, 20, 1);
  assert.equal(apply('median', { data, width: 3, height: 1 })[4], 180);
});

test('Denoise smooths small variations while preserving a strong edge', () => {
  const result = grays('denoise', [40, 50, 40, 230, 230], { tolerance: 15 });
  assert.ok(result[1] > 40 && result[1] < 50);
  assert.equal(result[3], 230);
});

test('Retouch local means use clipped neighborhoods and respect coverage', () => {
  assert.deepEqual(grays('high-pass', [50, 150, 100, 50, 50], { radius: 1 }), [78, 178, 128, 111, 128]);
  const data = Uint8ClampedArray.of(0, 0, 0, 255, 255, 255, 255, 85);
  assert.equal(apply('high-pass', { data, width: 2, height: 1 })[0], 64);
  assert.deepEqual(grays('bloom', [10, 80, 20]), [10, 80, 20]);
  assert.deepEqual(grays('bloom', [0, 255, 0, 0], { radius: 1, amount: 100 }), [128, 255, 85, 0]);
  assert.ok(grays('clarity', [50, 180, 50])[1] > 180);
  assert.ok(grays('soft-focus', [50, 180, 50])[1] < 180);
  assert.deepEqual(grays('pencil-sketch', [64, 64], { shading: 0 }), [255, 255]);
});

test('Print filters keep solid white and black and render neutral ink', () => {
  for (const id of ['halftone', 'crosshatch', 'stipple', 'woodcut']) {
    const extremes = [0, 255, 0, 255];
    assert.deepEqual(grays(id, extremes), extremes, id);
    const d = apply(id, fixture());
    for (let i = 0; i < d.length; i += 4) assert.ok(d[i] === d[i + 1] && d[i] === d[i + 2], id);
  }
  assert.deepEqual(grays('comic', [0, 0, 255, 255]), [0, 10, 10, 255]);
  const solid = Array(100).fill(153);
  assert.deepEqual(grays('stained-glass', solid, { seam: 0 }), solid);
});

test('A halftone dot grows continuously as ink increases through the midtones', () => {
  let previous = Array(64).fill(255);
  for (let gray = 255; gray >= 0; gray -= 5) {
    const current = grays('halftone', Array(64).fill(gray));
    assert.ok(current.every((v, i) => v <= previous[i]), 'gray ' + gray);
    previous = current;
  }
});

test('RGB split takes opposing channels without wrapping across row boundaries', () => {
  const data = Uint8ClampedArray.of(10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 90, 60, 30, 255);
  const image = { width: 2, height: 2, data };
  const vertical = apply('rgb-split', { ...image, data: data.slice() }, { offset: -1, vertical: true });
  assert.deepEqual([...vertical.slice(0, 4)], [70, 20, 30, 255]);
  assert.deepEqual([...apply('rgb-split', image, { offset: 2 }, .5)],
    [10, 20, 60, 255, 10, 50, 60, 255, 70, 80, 30, 255, 70, 60, 30, 255]);
});

test('Scaled distances match equivalent integer settings and zero strength restores the original', () => {
  for (const { id, params } of ART_EFFECTS) {
    const distances = params.filter(p => p.unit === 'px');
    const full = Object.fromEntries(distances.map(p => [p.name, Math.min(p.max - p.max % 2, 12)]));
    const half = Object.fromEntries(distances.map(p => [p.name, full[p.name] / 2]));
    assert.deepEqual(apply(id, fixture(), full, .5), apply(id, fixture(), half), id);
    if (params.some(p => p.name === 'amount') && id !== 'high-pass') {
      assert.deepEqual(apply(id, fixture(), { amount: 0 }), fixture().data, id);
    }
  }
});

test('Gray uses one set of weights across the filter groups', async () => {
  const { luma } = await import('../src/luma.js');
  const { EFFECTS } = await import('../src/sj-effects.js');
  assert.equal(luma(255, 0, 0), .299 * 255);
  assert.equal(luma(10, 10, 10), 10);
  const pixel = [200, 40, 90, 255];
  const gray = id => {
    const effect = EFFECTS.find(e => e.id === id), data = new Uint8ClampedArray(pixel);
    effect.apply({ data, width: 1, height: 1 }, Object.fromEntries(effect.params.map(p => [p.name, p.value])));
    return data[0];
  };
  assert.equal(gray('black-white'), Math.round(luma(200, 40, 90)));
  assert.equal(gray('threshold'), luma(200, 40, 90) >= 128 ? 255 : 0);
});
