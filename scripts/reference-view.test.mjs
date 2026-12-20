import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZOOM_MAX, actualView, fitView, hex, moveView, pixelAt, visibleBox, zoomAt, zoomMin } from '../src/reference-view.js';

test('fit shows the whole picture centered', () => {
  const v = fitView(1000, 500, 200, 200);
  assert.equal(v.zoom, 0.2);
  assert.deepEqual([v.x, v.y], [0, 50]);
});

test('100% centers the picture at one screen pixel per picture pixel', () => {
  assert.deepEqual(actualView(100, 50, 300, 200), { zoom: 1, x: 100, y: 75 });
});

test('zooming around the pointer keeps the picture point under it', () => {
  const start = { zoom: 1, x: 10, y: 20 };
  const next = zoomAt(start, 2, 110, 120, 400, 400, 300, 300);
  assert.equal(next.zoom, 2);
  assert.deepEqual(pixelAt(next, 110, 120, 400, 400), pixelAt(start, 110, 120, 400, 400));
});

test('the zoom stays between the least and the most', () => {
  const view = { zoom: 1, x: 0, y: 0 };
  assert.equal(zoomAt(view, 1e6, 0, 0, 100, 100, 100, 100).zoom, ZOOM_MAX);
  assert.equal(zoomAt(view, 1e-9, 0, 0, 100, 100, 100, 100).zoom, zoomMin(100, 100, 100, 100));
});

test('the picture cannot be moved out of the window', () => {
  const v = moveView({ zoom: 1, x: 0, y: 0 }, 5000, -5000, 100, 100, 200, 200);
  assert.ok(v.x <= 200 - 48 && v.y >= 48 - 100);
});

test('a pixel is found by floor, and outside the picture is null', () => {
  const view = { zoom: 4, x: 10, y: 10 };
  assert.deepEqual(pixelAt(view, 10, 10, 5, 5), [0, 0]);
  assert.deepEqual(pixelAt(view, 13.9, 17.9, 5, 5), [0, 1]);
  assert.deepEqual(pixelAt(view, 29.9, 29.9, 5, 5), [4, 4]);
  assert.equal(pixelAt(view, 30, 10, 5, 5), null);
  assert.equal(pixelAt(view, 9.9, 10, 5, 5), null);
});

test('only the picture pixels in the window are drawn', () => {
  const box = visibleBox({ zoom: 10, x: -25, y: 0 }, 100, 100, 50, 30);
  assert.deepEqual(box, { sx: 2, sy: 0, sw: 6, sh: 3, dx: -5, dy: 0, dw: 60, dh: 30 });
  assert.equal(visibleBox({ zoom: 1, x: 500, y: 0 }, 10, 10, 50, 50), null);
});

test('colors are written as six hex digits', () => assert.equal(hex(255, 0, 16), '#ff0010'));
