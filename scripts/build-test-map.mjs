// Makes scripts/test-map.json: for each file under src/, the parts in which a function other than the top-level code of the file ran.
// Each drawing part and each brush part runs on a fresh page and its JavaScript coverage is recorded. PAINT_TEST_JOBS sets how many run at once.
// Files that run only in workers do not show up on the page, so they are left out and a change to them runs every part.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readParts } from './test-parts.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), jobs = Math.max(1, Number(process.env.PAINT_TEST_JOBS) || 2);
const { drawing, brush } = await readParts(root), parts = [...drawing, ...brush];
if (!drawing.length || !brush.length) throw new Error('No parts were found.');
os.setPriority(os.constants.priority.PRIORITY_LOW);
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'sj-test-map-'));

const run = (name, attempt) => new Promise(resolve => {
  const out = path.join(scratch, `${name}-${attempt}.json`);
  const child = spawn(process.execPath, [path.join('scripts', 'verify-text-workflows.mjs'), name], { cwd: root, env: { PAINT_TEST_NO_GPU: '1', ...process.env, PAINT_COVERAGE_OUT: out } });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { text += data; });
  child.on('close', async code => {
    const files = code === 0 ? JSON.parse(await fs.readFile(out, 'utf8').catch(() => 'null'))?.[name] : null;
    resolve({ files, text });
  });
});

const sources = new Map(), failed = [];
let next = 0, done = 0;
try {
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (next < parts.length) {
      const name = parts[next++];
      const result = await run(name, 1).then(first => first.files ? first : run(name, 2));
      if (!result.files) { failed.push(name); console.log(`${name}: failed\n${result.text.slice(0, 800)}`); continue; }
      sources.set(name, result.files);
      console.log(`${String(++done).padStart(3)}/${parts.length} ${name}: ${result.files.length} files`);
    }
  }));
} finally { await fs.rm(scratch, { recursive: true, force: true }); }
if (failed.length) throw new Error(`The map was not written. Parts that failed: ${failed.join(', ')}`);

const map = {};
for (const name of parts) for (const file of sources.get(name)) (map[file] ??= []).push(name);
const lines = Object.keys(map).sort().map(file => `  ${JSON.stringify(file)}: ${JSON.stringify(map[file].sort())}`);
await fs.writeFile(path.join(root, 'scripts', 'test-map.json'), `{\n${lines.join(',\n')}\n}\n`);
console.log(`Wrote scripts/test-map.json with ${lines.length} files from ${parts.length} parts.`);
