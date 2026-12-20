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

test('Windows query starts no process and reports no pending work', async () => {
  const owner = windows(1707, 1067, 1.5);
  assert.equal(owner.active, false);
  await owner.load();
  assert.equal(owner.active, false);
  await owner.cancel();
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
