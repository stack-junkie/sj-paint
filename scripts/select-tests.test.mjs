import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { selectTests } from './select-tests.mjs';

const known = {
  drawing: ['alpha', 'beta', 'gamma', 'delta', 'sj-lasso'],
  brush: ['small-brushes', 'brush-work'],
  map: { 'src/shared.js': ['alpha', 'beta', 'small-brushes'], 'src/only-gamma.js': ['gamma'], 'src/only-brush.js': ['brush-work'] },
};
const pick = (...changed) => selectTests(changed, known);

test('documentation changes run no checks and no packaged app', () => {
  for (const files of [['README.md'], ['docs/agents/domain.md', 'CHANGELOG.md'], ['docs/panels.png'], ['docs/showcase/a.webp', 'docs/releases/0.32.0.md']]) {
    const choice = pick(...files);
    assert.deepEqual([choice.drawing, choice.brush, choice.package], [[], [], false], files.join());
    assert.match(choice.why, /documentation/i);
  }
});

test('a change to the test file of a part runs that part and no packaged app', () => {
  assert.deepEqual(pick('scripts/verify-sj-lasso.mjs'), { drawing: ['sj-lasso'], brush: [], package: false, why: choiceWhy('scripts/verify-sj-lasso.mjs') });
});

test('a change to the test file of a brush part runs that brush part', () => {
  const choice = pick('scripts/verify-brush-work.mjs');
  assert.deepEqual([choice.drawing, choice.brush, choice.package], [[], ['brush-work'], false]);
});

test('a src file in the map runs the parts of the map, brush parts apart, and the packaged app', () => {
  const choice = pick('src/shared.js');
  assert.deepEqual([choice.drawing, choice.brush, choice.package], [['alpha', 'beta'], ['small-brushes'], true]);
  assert.deepEqual(pick('src/only-brush.js').drawing, []);
  assert.deepEqual(pick('src/only-brush.js').brush, ['brush-work']);
});

test('several files run the union of their parts, in the order of the suite', () => {
  const choice = pick('src/only-gamma.js', 'src/shared.js', 'scripts/verify-sj-lasso.mjs', 'README.md');
  assert.deepEqual([choice.drawing, choice.brush, choice.package], [['alpha', 'beta', 'gamma', 'sj-lasso'], ['small-brushes'], true]);
});

test('a src file missing from the map runs everything', () => {
  for (const file of ['src/brand-new.js', 'src/worker-only.css']) {
    const choice = pick('README.md', file);
    assert.deepEqual([choice.drawing, choice.brush, choice.package], ['all', 'all', true], file);
    assert.ok(choice.why.includes(file));
  }
});

test('files that every part depends on run everything', () => {
  for (const file of ['electron/main.cjs', 'electron/ipc/x.cjs', 'package.json', 'package-lock.json', 'index.html', 'vite.config.js', 'src/styles.css', 'scripts/verify.mjs',
    'scripts/verify-text-workflows.mjs', 'scripts/test-browser.mjs', 'scripts/verification-results.mjs', 'scripts/shape-style-controls.mjs', '.github/workflows/ci.yml']) {
    const choice = pick(file);
    assert.deepEqual([choice.drawing, choice.brush, choice.package], ['all', 'all', true], file);
  }
});

test('anything else runs everything', () => {
  for (const file of ['scripts/measure-idle.mjs', 'scripts/verify-not-a-part.mjs', 'LICENSE', 'assets/icon.png', 'build/icon.ico']) {
    const choice = pick(file);
    assert.deepEqual([choice.drawing, choice.brush, choice.package], ['all', 'all', true], file);
  }
});

test('a map entry that lists every part runs everything the usual way', () => {
  const choice = selectTests(['src/main.js'], { ...known, map: { 'src/main.js': [...known.drawing, ...known.brush] } });
  assert.deepEqual([choice.drawing, choice.brush, choice.package], ['all', 'all', true]);
});

test('no changed files runs everything', () => {
  assert.deepEqual([pick().drawing, pick().brush, pick().package], ['all', 'all', true]);
});

test('the command line takes a file list', () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('./select-tests.mjs', import.meta.url)), '--files', 'README.md'], { encoding: 'utf8' });
  assert.match(out, /^drawing=none$/m);
  assert.match(out, /^brush=none$/m);
  assert.match(out, /^package=false$/m);
});

function choiceWhy(file) { return pick(file).why; }

test('a version bump changes no part, and package files that change more than the version run everything', () => {
  const bump = ['VERSION', 'src/version.js', 'package.json', 'package-lock.json'];
  const choice = selectTests([...bump, 'src/only-gamma.js', 'CHANGELOG.md'], { ...known, versionOnly: ['package.json', 'package-lock.json'] });
  assert.deepEqual([choice.drawing, choice.brush, choice.package], [['gamma'], [], true]);
  const alone = selectTests(bump, { ...known, versionOnly: ['package.json', 'package-lock.json'] });
  assert.deepEqual([alone.drawing, alone.brush, alone.package], [[], [], true]);
  assert.equal(selectTests(['package.json', 'src/only-gamma.js'], known).drawing, 'all');
});
