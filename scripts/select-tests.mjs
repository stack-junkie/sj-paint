// Chooses the checks a pull request needs from the files it changes. When unsure it chooses everything.
//   node scripts/select-tests.mjs --base <ref>      files changed between <ref> and HEAD
//   node scripts/select-tests.mjs --files a b c     a given list of files, for trying it out
// Prints drawing=, brush=, package= and why= lines, each of them also to $GITHUB_OUTPUT when that is set.
// drawing and brush are none, all or a list of part names. The map comes from `npm run test:map`.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brushPartsOf, drawingPartsOf } from './test-parts.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const documentation = file => file.startsWith('docs/') || file.endsWith('.md');
const partFile = file => /^scripts\/verify-([a-z-]+)\.mjs$/.exec(file)?.[1];

export const selectTests = (changed, { map, drawing, brush }) => {
  const files = changed.map(file => file.replaceAll('\\', '/')).filter(Boolean);
  const parts = new Set(), notes = [];
  let everything = '', packaged = false;
  for (const file of files) {
    if (documentation(file)) continue;
    const name = partFile(file);
    if (name && (drawing.includes(name) || brush.includes(name))) { parts.add(name); continue; }
    packaged = true;
    if (file.startsWith('src/') && Object.hasOwn(map, file)) { for (const part of map[file]) parts.add(part); continue; }
    everything ||= file.startsWith('src/') ? `${file} is not in the test map` : `${file} can change every part`;
  }
  if (everything) return { drawing: 'all', brush: 'all', package: true, why: `Everything runs: ${everything}.` };
  const pickFrom = names => { const some = names.filter(name => parts.has(name)); return some.length === names.length ? 'all' : some; };
  const chosen = { drawing: pickFrom(drawing), brush: pickFrom(brush), package: packaged };
  if (!files.length) return { drawing: 'all', brush: 'all', package: true, why: 'Everything runs: no changed files were found.' };
  const count = list => list === 'all' ? 'all' : list.length;
  const why = !chosen.drawing.length && !chosen.brush.length && !packaged ? 'Only documentation changed, so no drawing, brush or packaged app checks run.'
    : `${count(chosen.drawing)} drawing and ${count(chosen.brush)} brush parts are affected${packaged ? '' : ', and the app is not repackaged'}.`;
  return { ...chosen, why };
};

const readJson = file => { try { return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')); } catch { return null; } };

const main = () => {
  const args = process.argv.slice(2), flag = args[0];
  let changed;
  if (flag === '--files') changed = args.slice(1);
  else if (flag === '--base' && args[1]) changed = execFileSync('git', ['diff', '--name-only', args[1], 'HEAD'], { cwd: root, encoding: 'utf8' }).split('\n');
  else throw new Error('Use --base <ref> or --files <file...>.');
  const drawing = drawingPartsOf(fs.readFileSync(path.join(root, 'scripts', 'verify.mjs'), 'utf8'));
  const brush = brushPartsOf(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const choice = selectTests(changed, { map: readJson('scripts/test-map.json') ?? {}, drawing, brush });
  const word = list => list === 'all' ? 'all' : list.length ? list.join(' ') : 'none';
  const lines = [`drawing=${word(choice.drawing)}`, `brush=${word(choice.brush)}`, `package=${choice.package}`, `why=${choice.why}`];
  console.log(lines.join('\n'));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
