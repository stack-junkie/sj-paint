const test = require('node:test');
const assert = require('node:assert/strict');
const { createDisplayMetrics } = require('./display-metrics.cjs');

const windows = (width, height, scaleFactor) => createDisplayMetrics({ platform: 'win32', getPrimaryDisplay: () => ({ size: { width, height }, scaleFactor }) });

test('Windows physical size is exact at 100, 125, 150 and 200 percent', async () => {
  const cases = [
    [1920, 1080, 1, 1920, 1080],
    [1536, 864, 1.25, 1920, 1080],
    [1707, 1067, 1.5, 2560, 1600],
    [1280, 720, 2, 2560, 1440],
    [1920, 1080, 2, 3840, 2160],
    [1093, 615, 1.25, 1366, 768]
  ];
  for (const [w, h, scale, width, height] of cases) {
    assert.deepEqual(await windows(w, h, scale).load(), { width, height, source: 'windows-primary-pixels' }, `${width}x${height} at ${scale}`);
  }
});

// These physical sizes share their DIP size with a more even size, so the DIP size alone cannot tell them apart.
const ambiguous = { '2.25 1366x768': '1368x768', '2.5 1680x1050': '1680x1048', '3 1366x768': '1368x768', '3 1680x1050': '1680x1048', '3.5 1366x768': '1368x768', '3.5 1680x1050': '1680x1048' };

test('Windows physical size is exact for common sizes at every common scale', async () => {
  const sizes = [[1280,720],[1366,768],[1440,900],[1600,900],[1680,1050],[1920,1080],[1920,1200],[2256,1504],[2560,1440],[2560,1600],[2736,1824],[2880,1920],[3000,2000],[3440,1440],[3840,2160],[5120,2880]];
  for (const scale of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5]) {
    for (const [width, height] of sizes) {
      // Chromium: Display bounds are ScaleToEnclosingRect(physical, 1 / scale).
      const dip = value => Math.ceil(value / scale - 1e-9);
      const metrics = await windows(dip(width), dip(height), scale).load();
      const key = `${scale} ${width}x${height}`;
      assert.equal(`${metrics.width}x${metrics.height}`, ambiguous[key] ?? `${width}x${height}`, key);
    }
  }
});

test('invalid display values fail closed', async () => {
  await assert.rejects(windows(1707, 1067, NaN).load(), /scale could not be read/);
  await assert.rejects(windows(undefined, 1067, 1.5).load(), /could not be read/);
  await assert.rejects(windows(0, 1067, 1.5).load(), /could not be read/);
  await assert.rejects(createDisplayMetrics({ platform: 'darwin', getPrimaryDisplay: () => ({}) }).load(), /unavailable on this platform/);
});

test('Linux uses its primary display boundary and rejects unknown scale', async () => {
  const owner = createDisplayMetrics({ platform: 'linux', getPrimaryDisplay: () => ({ size: { width: 1600, height: 900 }, scaleFactor: 1.5 }) });
  assert.deepEqual(await owner.load(), { width: 2400, height: 1350, source: 'electron-primary-display' });
  await assert.rejects(createDisplayMetrics({ platform: 'linux', getPrimaryDisplay: () => ({ scaleFactor: NaN }) }).load(), /scale could not be read/);
});
