// Runs every part of the full suite on a page of its own and lists each one that fails. `npm test` runs the same parts one after
// another on one page and stops at the first failure. Give names to run only those parts. PAINT_TEST_JOBS sets how many run at once.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), jobs = Math.max(1, Number(process.env.PAINT_TEST_JOBS) || 2);
const suite = await fs.readFile(path.join(root, 'scripts', 'verify.mjs'), 'utf8');
const files = new Map([...suite.matchAll(/import \{ (verify\w+) \} from '\.\/verify-([a-z-]+)\.mjs'/g)].map(([, entry, name]) => [entry, name]));
const all = [...suite.matchAll(/^ await (verify\w+)\(page,check/gm)].map(([, entry]) => {
  if (!files.has(entry)) throw new Error(`No file is known for ${entry}.`);
  return files.get(entry);
});
const asked = process.argv.slice(2), unknown = asked.filter(name => !all.includes(name));
if (!all.length || unknown.length) throw new Error(unknown.length ? `Not in the full suite: ${unknown.join(', ')}` : 'No parts were found in scripts/verify.mjs.');

// The tests leave the processor to whatever else runs. Windows gives the browser they start the same priority.
os.setPriority(os.constants.priority.PRIORITY_LOW);
const run = name => new Promise(resolve => {
  const child = spawn(process.execPath, [path.join('scripts', 'verify-text-workflows.mjs'), name], { cwd: root });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { text += data; });
  child.on('close', code => resolve({ ok: code === 0, passed: Number(/(\d+) passed/.exec(text)?.[1] ?? 0), text: text.trim() }));
});

const started = Date.now(), queue = asked.length ? asked : all, results = [];
let next = 0;
await Promise.all(Array.from({ length: jobs }, async () => {
  while (next < queue.length) {
    const name = queue[next++], from = Date.now(), first = await run(name), second = first.ok ? null : await run(name);
    const result = { name, seconds: Math.round((Date.now() - from) / 1000), passed: (second ?? first).passed, state: first.ok ? 'passed' : second.ok ? 'passed the second time' : 'failed', text: first.ok ? '' : first.text };
    results.push(result);
    console.log(`${String(results.length).padStart(3)}/${queue.length} ${name}: ${result.state}, ${result.passed} checks, ${result.seconds} s`);
  }
}));
const troubled = results.filter(result => result.text), failed = results.filter(result => result.state === 'failed');
for (const { name, state, text } of troubled) console.log(`\n== ${name}: ${state}\n${text.slice(0, 1500)}`);
console.log(`\n${results.length - failed.length} of ${results.length} parts passed with ${results.reduce((sum, { passed }) => sum + passed, 0)} checks in ${Math.round((Date.now() - started) / 1000)} s.${failed.length ? ` Failed: ${failed.map(({ name }) => name).join(', ')}` : ''}`);
process.exitCode = failed.length ? 1 : 0;
