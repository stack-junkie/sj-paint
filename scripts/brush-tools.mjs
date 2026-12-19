// Shared by brush-sheet.mjs and brush-alike.mjs: choosing brushes and drawing them with the real engine in headless Chrome.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { BRUSH_FAMILIES, BRUSH_TYPES, LEGACY_SET, brushKind } from '../src/brush-types.js';
import { SJ_BRUSHES } from '../src/sj-brushes.js';

export const root = fileURLToPath(new URL('../', import.meta.url));

/** A brush with its family, type and set. The order is the library's: types in type order, then the order of SJ_BRUSHES. */
export const filed = SJ_BRUSHES.map((brush, index) => ({ brush, index, ...brushKind(brush) }))
  .sort((a, b) => BRUSH_TYPES.findIndex(t => t.name === a.type) - BRUSH_TYPES.findIndex(t => t.name === b.type) || a.index - b.index);

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * The brushes `what` names: a family, a type, or a comma list of brush ids. Nothing means every brush.
 * `onlyNew` keeps the brushes that are not in the Legacy set. Throws when `what` names nothing.
 */
export function chooseBrushes(what, { onlyNew = false } = {}) {
  let picked;
  if (!what) picked = filed;
  else {
    const family = BRUSH_FAMILIES.find(name => same(name, what)), type = BRUSH_TYPES.find(item => same(item.name, what));
    if (family) picked = filed.filter(item => item.family === family);
    else if (type) picked = filed.filter(item => item.type === type.name);
    else {
      const wanted = what.split(',').map(id => id.trim()).filter(Boolean), unknown = wanted.filter(id => !filed.some(item => item.brush.id === id));
      if (!wanted.length || unknown.length) throw new Error(`"${unknown.length ? unknown.join(', ') : what}" is not a family, a type or a brush id.\nFamilies: ${BRUSH_FAMILIES.join(', ')}.`);
      picked = wanted.map(id => filed.find(item => item.brush.id === id));
    }
  }
  if (onlyNew) picked = picked.filter(item => item.set !== LEGACY_SET);
  return picked;
}

/** The value after a flag such as --out, or undefined. Removes both from `args`. */
export function takeOption(args, name) {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const [, value] = args.splice(at, 2);
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value.`);
  return value;
}
export function takeFlag(args, name) {
  const at = args.indexOf(name);
  if (at < 0) return false;
  args.splice(at, 1);
  return true;
}

/** Runs `work(page)` on the app in headless Chrome, served by vite on a free port. */
export async function withBrushPage(work) {
  let server, browser;
  try {
    server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/output/**', '**/release/**', '**/dist/**'] } } });
    await server.listen();
    browser = await chromium.launch({ headless: true, ...(process.env.PAINT_CHROME_PATH ?
      { executablePath: process.env.PAINT_CHROME_PATH } : { channel: process.env.PAINT_CHROME_CHANNEL || 'chrome' }) });
    const context = await browser.newContext({ viewport: { width: 1364, height: 820 }, deviceScaleFactor: 1 });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
    await page.locator('#overlay').waitFor();
    const result = await work(page);
    if (errors.length) throw new Error(`The page reported errors:\n${errors.join('\n')}`);
    return result;
  } finally { await browser?.close(); await server?.close(); }
}
