// Lists pairs of brushes whose sample strokes look nearly the same.
// npm run brush:alike -- [family or type] [--threshold n]
// The difference is how much of the ink of two pictures does not overlap, from 0 (identical) to 100 (no ink in common).
// Ink is the darkness of a pixel, so a faint stroke is judged by its own ink and not by the white around it.
import { chooseBrushes, takeOption, withBrushPage } from './brush-tools.mjs';

const DEFAULT_THRESHOLD = 15;
const WIDTH = 120, HEIGHT = 40, SIZE = 12;

const args = process.argv.slice(2);
let what, threshold;
try {
  threshold = Number(takeOption(args, '--threshold') ?? DEFAULT_THRESHOLD);
  if (!(threshold >= 0 && threshold <= 100)) throw new Error('--threshold is a difference from 0 to 100.');
  what = args.join(' ').trim();
} catch (error) { console.error(error.message); process.exit(1); }

let items;
try { items = chooseBrushes(what); } catch (error) { console.error(error.message); process.exit(1); }

// Each brush is drawn the way the library preview draws it, on an empty canvas because an eraser takes paint away, then seen on white and kept as one gray byte per pixel.
const pictures = await withBrushPage(page => page.evaluate(async ({ ids, width, height, size }) => {
  const { SJ_BRUSHES, drawBrushSample } = await import('/src/sj-brushes.js');
  const out = {};
  for (const id of ids) {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    drawBrushSample(c, SJ_BRUSHES.find(b => b.id === id), { color: '#1a1a1a', size });
    const { data } = c.getImageData(0, 0, width, height), gray = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i++) gray[i] = Math.round(255 - (255 - (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3) * data[i * 4 + 3] / 255);
    out[id] = btoa(String.fromCharCode(...gray));
  }
  return out;
}, { ids: items.map(item => item.brush.id), width: WIDTH, height: HEIGHT, size: SIZE }));

const gray = Object.fromEntries(Object.entries(pictures).map(([id, text]) => [id, Buffer.from(text, 'base64')]));
const difference = (a, b) => {
  let apart = 0, ink = 0;
  for (let i = 0; i < a.length; i++) { const x = 255 - a[i], y = 255 - b[i]; apart += Math.abs(x - y); ink += Math.max(x, y); }
  return ink ? apart / ink * 100 : 0;
};

const close = [];
for (let i = 0; i < items.length; i++)
  for (let j = i + 1; j < items.length; j++) {
    const gap = difference(gray[items[i].brush.id], gray[items[j].brush.id]);
    if (gap < threshold) close.push({ gap, a: items[i], b: items[j] });
  }
close.sort((x, y) => x.gap - y.gap);

const scope = what || 'all families';
for (const { gap, a, b } of close)
  console.log(`${gap.toFixed(2).padStart(5)}  ${a.brush.id} (${a.brush.label})  ~  ${b.brush.id} (${b.brush.label})  [${a.family}: ${a.type}${a.family !== b.family ? ` / ${b.family}: ${b.type}` : a.type === b.type ? '' : ` / ${b.type}`}]`);
console.log(`${close.length} ${close.length === 1 ? 'pair' : 'pairs'} under ${threshold} among ${items.length} brushes (${scope}).`);
