// Paints brushes with the real engine and saves labelled sample sheets.
// npm run brush:sheet -- <family, type or comma list of brush ids> [--new] [--out file.png] [--size n]
import fs from 'node:fs/promises';
import path from 'node:path';
import { chooseBrushes, root, takeFlag, takeOption, withBrushPage } from './brush-tools.mjs';

const PER_SHEET = 60;

const args = process.argv.slice(2);
let what, onlyNew, out, size;
try {
  onlyNew = takeFlag(args, '--new');
  out = takeOption(args, '--out');
  size = Number(takeOption(args, '--size') ?? 36);
  if (!(size >= 2 && size <= 200)) throw new Error('--size is the brush size in pixels, from 2 to 200.');
  what = args.join(' ').trim();
  if (!what) throw new Error('Usage: npm run brush:sheet -- <family, type or comma list of brush ids> [--new] [--out file.png] [--size n]');
  if (args.some(arg => arg.startsWith('--'))) throw new Error(`Unknown option ${args.find(arg => arg.startsWith('--'))}.`);
} catch (error) { console.error(error.message); process.exit(1); }

let items;
try { items = chooseBrushes(what, { onlyNew }); } catch (error) { console.error(error.message); process.exit(1); }
if (!items.length) { console.error(`No brushes to show for "${what}"${onlyNew ? ' with --new' : ''}.`); process.exit(1); }

const slug = what.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) + (onlyNew ? '-new' : '');
const base = out ? path.resolve(out) : path.join(root, 'output', 'sheets', `${slug}.png`);
const pages = Array.from({ length: Math.ceil(items.length / PER_SHEET) }, (_, i) => items.slice(i * PER_SHEET, (i + 1) * PER_SHEET));
const fileFor = index => pages.length === 1 ? base : base.replace(/(\.png)?$/, `-${index + 1}.png`);

const sheets = await withBrushPage(page => page.evaluate(async ({ pages, size }) => {
  const { SJ_BRUSHES, drawBrushSample } = await import('/src/sj-brushes.js');
  const W = 520, H = 120, GAP = 20, LABEL = 24, HEAD = 34, COLUMNS = 2, ROW = LABEL + H + GAP;
  const font = (weight, px) => `${weight} ${px}px "Segoe UI", system-ui, sans-serif`;
  const made = [];
  for (const items of pages) {
    // Rows: a heading for each type, then its brushes two across.
    const rows = [];
    for (const item of items) {
      if (rows.at(-1)?.type !== item.type) rows.push({ type: item.type, family: item.family, cells: [] });
      rows.at(-1).cells.push(item);
    }
    const height = GAP + rows.reduce((sum, row) => sum + HEAD + Math.ceil(row.cells.length / COLUMNS) * ROW, 0);
    const sheet = document.createElement('canvas');
    sheet.width = GAP + COLUMNS * (W + GAP); sheet.height = height;
    const g = sheet.getContext('2d');
    g.fillStyle = '#e9e9ec'; g.fillRect(0, 0, sheet.width, sheet.height);
    let y = GAP;
    for (const row of rows) {
      g.fillStyle = '#202124'; g.font = font(700, 20); g.textBaseline = 'alphabetic';
      g.fillText(row.type, GAP, y + 22);
      const typeWidth = g.measureText(row.type).width;
      g.fillStyle = '#5f6368'; g.font = font(400, 14); g.fillText(`${row.family}, ${row.cells.length} ${row.cells.length === 1 ? 'brush' : 'brushes'}`, GAP + typeWidth + 14, y + 22);
      y += HEAD;
      row.cells.forEach((item, index) => {
        const x = GAP + (index % COLUMNS) * (W + GAP), top = y + Math.floor(index / COLUMNS) * ROW;
        const brush = SJ_BRUSHES.find(b => b.id === item.id);
        g.fillStyle = '#202124'; g.font = font(600, 14); g.fillText(brush.label, x, top + 16);
        const nameWidth = g.measureText(brush.label).width;
        g.fillStyle = '#5f6368'; g.font = font(400, 12);
        g.fillText(`${row.type} | ${brush.id}${item.set ? '' : ' | new'}`, x + nameWidth + 12, top + 16);
        // The sample is painted on a white card of its own, so a brush that changes paint finds its bars there.
        const card = document.createElement('canvas'); card.width = W; card.height = H;
        const c = card.getContext('2d'); c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
        drawBrushSample(c, brush, { color: '#1a1a1a', size });
        g.drawImage(card, x, top + LABEL);
        g.strokeStyle = '#b8b8bd'; g.lineWidth = 1; g.strokeRect(x - .5, top + LABEL - .5, W + 1, H + 1);
      });
      y += Math.ceil(row.cells.length / COLUMNS) * ROW;
    }
    made.push(sheet.toDataURL('image/png'));
  }
  return made;
}, { pages: pages.map(list => list.map(({ brush, type, family, set }) => ({ id: brush.id, type, family, set }))), size }));

await fs.mkdir(path.dirname(base), { recursive: true });
for (const [index, url] of sheets.entries()) {
  const file = fileFor(index);
  await fs.writeFile(file, Buffer.from(url.replace(/^data:image\/png;base64,/, ''), 'base64'));
  console.log(file);
}
console.log(`${items.length} ${items.length === 1 ? 'brush' : 'brushes'} on ${sheets.length} ${sheets.length === 1 ? 'sheet' : 'sheets'}.`);
