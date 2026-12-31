// Processor use of the real editor while nothing happens, headless, over 10 seconds for each state.
// node scripts/measure-idle.mjs [--seconds 10] [--runs 3]
// Percent of one core summed over every browser process (page, graphics and the rest). Median of the runs.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const option = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const seconds = Number(option('seconds', 10)), runs = Number(option('runs', 3));
const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null } });
await server.listen();
const browser = await chromium.launch({ headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
  ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: 'chrome' }) });
const session = await browser.newBrowserCDPSession();
const cpu = async () => (await session.send('SystemInfo.getProcessInfo')).processInfo.reduce((sum, item) => sum + item.cpuTime, 0);
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } }), page = await context.newPage(), other = await context.newPage();
  page.on('pageerror', error => console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
  await page.locator('#overlay').waitFor();
  console.log('Startup (ms since navigation)', await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const nav = performance.getEntriesByType('navigation')[0];
    const files = performance.getEntriesByType('resource');
    return { document:Math.round(nav.responseEnd), parsed:Math.round(nav.domInteractive),
      modulesReady:Math.round(nav.domContentLoadedEventEnd), firstPaint:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),
      editorReady:Math.round(performance.now()), slowest:files.sort((a,b)=>b.duration-a.duration).slice(0,5).map(f=>[new URL(f.name).pathname,Math.round(f.duration)]) };
  }));
  await page.waitForTimeout(6000);
  // Counts what the page schedules while it is idle, by calling script and line, so every timer and frame loop is named.
  await page.evaluate(() => {
    const counts = window.scheduled = {}, note = kind => { const line = (new Error().stack.split('\n').slice(3).find(row => !/measure-idle/.test(row)) ?? '?').trim().replace(/^at /, '').replace(/http:\/\/[^/]+/, ''); counts[`${kind} ${line}`] = (counts[`${kind} ${line}`] ?? 0) + 1; };
    for (const kind of ['requestAnimationFrame', 'setTimeout', 'setInterval']) { const original = window[kind]; window[kind] = function (...args) { note(kind); return original.apply(this, args); }; }
  });
  const sample = async () => { const from = await cpu(), at = Date.now(); await page.waitForTimeout(seconds * 1000); return +(((await cpu()) - from) / ((Date.now() - at) / 1000) * 100).toFixed(2); };
  const results = [], schedules = {};
  const measure = async name => { await page.evaluate(() => { for (const key in window.scheduled) delete window.scheduled[key]; }); const list = []; for (let n = 0; n < runs; n++) list.push(await sample()); schedules[name] = await page.evaluate(() => ({ ...window.scheduled })); results.push({ state: name, 'percent of one core': median(list), runs: list.join(' ') }); };
  await measure('empty drawing');
  await page.evaluate(() => { paintApp.doc.newDocument(5000, 4000); paintApp.actions.fit(); });
  await page.waitForTimeout(1500); await measure('5000x4000 drawing');
  await page.evaluate(() => paintApp.doc.selectRect(500, 500, 1500, 1200)); await page.waitForTimeout(500); await measure('selection showing');
  await page.evaluate(() => { paintApp.doc.commitSelection(); paintApp.doc.newDocument(); paintApp.actions.fit(); });
  await page.evaluate(() => { paintApp.state.tool = 'text'; paintApp.actions.fit(); });
  const stage = await page.locator('#stage').boundingBox();
  await page.mouse.move(stage.x + 100, stage.y + 100); await page.mouse.down(); await page.mouse.move(stage.x + 400, stage.y + 200, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const editor = await page.evaluate(() => document.activeElement?.tagName);
  await measure(`text tool open (focus on ${editor})`);
  await page.keyboard.press('Escape'); await page.evaluate(() => { paintApp.state.tool = 'pencil'; });
  await page.evaluate(() => document.querySelector('#sj-brush-pick').click()); await page.waitForTimeout(2500);
  const picker = await page.locator('#brush-lib-list').count();
  await measure(`brush picker open (${picker ? 'shown' : 'not found'})`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await other.bringToFront(); await page.waitForTimeout(1000);
  const visibility = await page.evaluate(() => document.visibilityState);
  await measure(`another tab in front (page is ${visibility}; headless cannot hide a page)`);
  console.log(`Processor use over ${seconds} s, ${runs} runs each, median.`); console.table(results);
  for (const [name, counts] of Object.entries(schedules)) { const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6); console.log(`${name}: ${rows.length ? rows.map(([key, n]) => `${n} x ${key}`).join('; ') : 'nothing scheduled'}`); }
} catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; } finally { await browser.close(); await server.close(); }
