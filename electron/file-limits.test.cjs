const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readBounded } = require('./read-file.cjs');
const { limits } = require('../src/project-format.json');

test('the editor uses the file and project limits of the desktop process', async () => {
  const { PAINT_LIMITS } = await import('../src/engine.js');
  assert.equal(PAINT_LIMITS.maxFileBytes, limits.maxFileBytes);
  assert.equal(PAINT_LIMITS.maxEncodedProjectBytes, limits.maxProjectBytes);
  // A project is one string in the editor, and V8 holds at most this many characters in one.
  assert.ok(limits.maxProjectBytes < 2 ** 29 - 24);
});

test('a file over the limit of its type is refused before any of it is read', async () => {
  const opened = (bytes) => {
    const file = { reads: 0, closed: false, stat: async () => ({ isFile: () => true, size: bytes }),
      read: async () => { file.reads++; return { bytesRead: 0 }; }, close: async () => { file.closed = true; } };
    return file;
  };
  for (const [name, bytes, message] of [
    ['large.sjpaint', limits.maxProjectBytes + 1, /project file of at most 500 MiB/],
    ['large.LINUXPAINT', limits.maxProjectBytes + 1, /project file of at most 500 MiB/],
    ['large.png', limits.maxFileBytes + 1, /regular file of at most 1 GiB/],
    ['large.paint', limits.maxFileBytes + 1, /regular file of at most 1 GiB/],
  ]) {
    const file = opened(bytes);
    await assert.rejects(readBounded(path.join('folder', name), { open: async () => file }), message, name);
    assert.deepEqual([file.reads, file.closed], [0, true], name);
  }
});

test('a file within its limit is read whole', async () => {
  assert.deepEqual(await readBounded(__filename), fs.readFileSync(__filename));
});

test('file bytes cross as bytes, never as a list of numbers', () => {
  const source = fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');
  assert.doesNotMatch(source, /Array\.isArray\(request\.bytes\)/);
  assert.doesNotMatch(source, /Buffer\.from\(request\.bytes\)/);
});
