const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The desktop process cannot load the editor's engine, so it holds its own copies of the file limits. They must match.
const source = fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');
const constant = name => {
  const match = new RegExp(`const ${name} = ([^;]+);`).exec(source);
  assert.ok(match, `${name} is declared in main.cjs`);
  return Function(`return (${match[1]})`)();
};

test('the desktop process uses the same file and project limits as the editor', async () => {
  const { PAINT_LIMITS } = await import('../src/engine.js');
  assert.equal(constant('MAX_FILE_BYTES'), PAINT_LIMITS.maxFileBytes);
  assert.equal(constant('MAX_PROJECT_BYTES'), PAINT_LIMITS.maxEncodedProjectBytes);
  assert.ok(constant('MAX_TEXT_BYTES') <= PAINT_LIMITS.maxEncodedProjectBytes);
});

test('file bytes cross as bytes, never as a list of numbers', () => {
  assert.doesNotMatch(source, /Array\.isArray\(request\.bytes\)/);
  assert.doesNotMatch(source, /Buffer\.from\(request\.bytes\)/);
});
