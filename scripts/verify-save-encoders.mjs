import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { encodeGif } from '../src/gif.js';
import { writePsd } from '../src/sj-psd.js';
import { writeBmp } from '../src/bmp.js';
import { writePaint, readPaint } from '../src/paint-format.js';

// SHA-256 of what the encoders wrote before they were sped up, on the same generated pictures.
const EXPECTED = {
  'gif 257x131-noise': 'bdfb8ede04e6f59f36d15ab66a95ef6508cbfb4a15903c733d4767741081da10',
  'gif 257x131-noiseAlpha': '8368b297e64f3c2b9c4139b3390d49a5b0f2bfcdde73f7f434f215135c25b943',
  'gif 257x131-few': '80471b1e703849fd4945c832e206bfa7710e54d5c3b48bdb7b44a3959f128dc6',
  'gif 257x131-fewOpaque': 'f642ffb71da28d861e0270ff9792fa411db2a79cbfd2198225afaf7580c164de',
  'gif 257x131-gradient': 'fa126e7cb7a438e6ec1d188c49f0cf27892781fe4ea4e7b84e300f54c1a32807',
  'gif 257x131-gradAlpha': '74e45ea3219353df431e8decc0076cc8793a4726bbfcf0128ca18c785d8f5b6e',
  'gif 700x400-noise': '8cd6eac4f9fad43d643637d6d782697df037df2daa60e54691899cb4ff2cf0af',
  'gif 700x400-runs': 'f0893c1342f38427bf5a39dc49329dfd6c5e6146c9f85ca9ced9ef1fa06c2525',
  'gif 64x3-gradient': 'e4a9e930e0aaafac680c6cc966b95bd5236b41a616fb9cafa78b619fe3225a4b',
  'gif 1x1-few': '60a9acfef52d910104782bc0bc39f4804ec73ec75ae360d506a382e2e9c8a3c4',
  'psd 257x131': '7f9afb15f6bd0b704854afb2afa7ea22bab94708427f0ea4288f465c83d373e9',
  'psd 64x3': '2862de70710a5a604e3050261f884dbbbb61fbd67f8e17baca60eac18434b4b3',
  'psd 700x400': '59cb6d1172bfc9c7b8fbf3f505272b3b13b8660e2c19c7039879cdf1deb1f5b2'
};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
let seed = 1; const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) >>> 8 & 255;
const make = (width, height, pixel) => { const data = new Uint8ClampedArray(width * height * 4); for (let i = 0; i < width * height; i++) data.set(pixel(i, i % width, (i / width) | 0), i * 4); return data; };
const kinds = {
  noise: (w, h) => make(w, h, () => [random(), random(), random(), 255]),
  noiseAlpha: (w, h) => make(w, h, () => [random(), random(), random(), random() < 100 ? 0 : random()]),
  few: (w, h) => make(w, h, (i, x, y) => [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 0], [9, 9, 200, 255]][(x >> 3) + (y >> 2) & 3]),
  fewOpaque: (w, h) => make(w, h, (i, x, y) => [(x >> 4) * 16, (y >> 4) * 8, 40, 255]),
  gradient: (w, h) => make(w, h, (i, x, y) => [x * 255 / w | 0, y * 255 / h | 0, (x + y) & 255, 255]),
  gradAlpha: (w, h) => make(w, h, (i, x, y) => [x * 255 / w | 0, y * 255 / h | 0, 128, x < w / 3 ? 0 : 255]),
  empty: (w, h) => new Uint8ClampedArray(w * h * 4),
  runs: (w, h) => make(w, h, (i, x, y) => y % 7 < 3 ? [10, 10, 10, 255] : [x % 3 * 80, 0, 0, x % 5 ? 255 : 0]),
};

test('GIF bytes are the ones the earlier encoder wrote', () => {
  for (const [key, expected] of Object.entries(EXPECTED).filter(([key]) => key.startsWith('gif '))) {
    const [, size, kind] = key.match(/^gif (\d+x\d+)-(\w+)$/), [width, height] = size.split('x').map(Number);
    seed = 7;
    assert.equal(digest(encodeGif({ width, height, rgba: kinds[kind](width, height) }, 1e9)), expected, key);
  }
});

test('PSD bytes are the ones the earlier encoder wrote', () => {
  for (const [key, expected] of Object.entries(EXPECTED).filter(([key]) => key.startsWith('psd '))) {
    const [width, height] = key.slice(4).split('x').map(Number);
    seed = 3;
    const layers = [kinds.noiseAlpha, kinds.few, kinds.empty, kinds.gradAlpha].map((make, i) => ({ name: 'L' + i + '\u2603', visible: i !== 1, opacity: 1 - i / 8, blend: 'normal', lockAlpha: !!(i & 1), clip: false, rgba: new Uint8Array(make(width, height).buffer) }));
    const composite = new Uint8Array(kinds.gradient(width, height).buffer);
    assert.equal(digest(writePsd({ width, height, resolution: { xDpi: 96, yDpi: 72 }, layers, composite })), expected, key);
  }
});

// The loop the BMP writer used before it was sped up.
function referenceBmp(width, height, rgba) {
  const stride = Math.ceil(width * 3 / 4) * 4, bytes = writeBmp({ width, height, rgba: new Uint8Array(width * height * 4) }, {});
  bytes.fill(0, 54);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const source = (y * width + x) * 4, target = 54 + (height - 1 - y) * stride + x * 3, alpha = rgba[source + 3] / 255;
    bytes[target] = Math.round(rgba[source + 2] * alpha + 255 * (1 - alpha));
    bytes[target + 1] = Math.round(rgba[source + 1] * alpha + 255 * (1 - alpha));
    bytes[target + 2] = Math.round(rgba[source] * alpha + 255 * (1 - alpha));
  }
  return bytes;
}
test('BMP pixels match the earlier per pixel loop, including partial transparency and row padding', () => {
  for (const [width, height] of [[1, 1], [5, 3], [64, 17]]) for (const kind of ['noise', 'noiseAlpha', 'gradAlpha']) {
    seed = 11; const rgba = kinds[kind](width, height);
    assert.deepEqual(writeBmp({ width, height, rgba }, {}), referenceBmp(width, height, rgba), `${width}x${height} ${kind}`);
  }
});

test('Paint pixels survive the four-bytes-at-a-time channel swap, aligned or not', async () => {
  seed = 13; const rgba = new Uint8Array(kinds.noiseAlpha(37, 11).buffer);
  const shifted = new Uint8Array(rgba.length + 1); shifted.set(rgba, 1);
  for (const pixels of [rgba, shifted.subarray(1)]) {
    const bytes = await writePaint({ width: 37, height: 11, resolution: { xDpi: null, yDpi: null }, background: [0, 0, 0, 0], layers: [{ name: 'Layer', visible: true, opacity: 1, rgba: pixels }] });
    assert.deepEqual((await readPaint(bytes)).layers[0].rgba, rgba);
  }
});
