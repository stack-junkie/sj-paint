import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleSize, pixelBudget } from '../src/brush-previews.js';

test('The usual preview is the 120 by 40 sample drawn with a 12 pixel brush', () => {
  assert.deepEqual(sampleSize(120, 40), { width: 120, height: 40, size: 12 });
});

test('A larger preview is drawn at its own pixel size with the brush grown to match', () => {
  assert.deepEqual(sampleSize(360, 120), { width: 360, height: 120, size: 36 });
  assert.deepEqual(sampleSize(72, 24), { width: 72, height: 24, size: 7 });
  // A wider box makes the stroke longer and leaves its thickness alone.
  assert.deepEqual(sampleSize(365, 80), { width: 365, height: 80, size: 24 });
});

test('A preview on a dense screen is drawn with more pixels', () => {
  assert.deepEqual(sampleSize(120, 40, 2), { width: 240, height: 80, size: 24 });
  assert.deepEqual(sampleSize(172.5, 48, 1.5), { width: 259, height: 72, size: 22 });
});

test('A preview box with no size gives nothing to draw', () => {
  assert.equal(sampleSize(0, 0), null);
  assert.equal(sampleSize(120, 0), null);
});

test('Kept pictures are let go oldest first once they pass the budget', () => {
  const kept = pixelBudget(100);
  kept.use('a', 40); kept.use('b', 40);
  assert.deepEqual(kept.trim(), []);
  kept.use('c', 40);
  assert.equal(kept.total, 120);
  assert.deepEqual(kept.trim(), ['a']);
  assert.equal(kept.total, 80);
});

test('A picture that was just shown again is kept longer', () => {
  const kept = pixelBudget(100);
  kept.use('a', 40); kept.use('b', 40);
  kept.touch('a');
  kept.use('c', 40);
  assert.deepEqual(kept.trim(), ['b']);
  kept.touch('gone');
  assert.equal(kept.total, 80);
});

test('Pictures in use are never let go, and a redrawn picture is counted once', () => {
  const kept = pixelBudget(100);
  kept.use('a', 60); kept.use('b', 60); kept.use('c', 60);
  assert.deepEqual(kept.trim(key => key !== 'b'), ['b']);
  assert.equal(kept.total, 120);
  kept.use('a', 10);
  assert.equal(kept.total, 70);
  assert.deepEqual(kept.trim(), []);
});

test('A picture that was cleared no longer counts', () => {
  const kept = pixelBudget(100);
  kept.use('a', 60); kept.use('b', 60);
  kept.forget('a'); kept.forget('never kept');
  assert.equal(kept.total, 60);
  assert.deepEqual(kept.trim(), []);
});
