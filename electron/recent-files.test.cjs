const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createRecentFiles } = require('./recent-files.cjs');

async function setup(t, options) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sj-recent-'));
  t.after(() => fs.rm(directory, { force: true, recursive: true }));
  const root = path.parse(directory).root;
  const file = (...parts) => path.join(root, 'drawings', ...parts);
  return { directory, file, recent: createRecentFiles(directory, options), again: () => createRecentFiles(directory, options) };
}

test('lists newest first with name and folder, never a path', async t => {
  const { recent, file } = await setup(t);
  await recent.record(file('a', 'one.png'));
  await recent.record(file('b', 'two.sjpaint'));
  const list = await recent.list();
  assert.deepEqual(list.map(({ name, folder }) => ({ name, folder })), [
    { name: 'two.sjpaint', folder: 'b' }, { name: 'one.png', folder: 'a' }]);
  for (const entry of list) assert.deepEqual(Object.keys(entry).sort(), ['folder', 'id', 'name']);
});

test('a repeated file moves to the top and keeps its id', async t => {
  const { recent, file } = await setup(t);
  await recent.record(file('one.png'));
  const [first] = await recent.list();
  await recent.record(file('two.png'));
  await recent.record(file('one.png'));
  const list = await recent.list();
  assert.deepEqual(list.map(entry => entry.name), ['one.png', 'two.png']);
  assert.equal(list[0].id, first.id);
});

test('keeps the nine newest files', async t => {
  const { recent, file } = await setup(t);
  for (let i = 1; i <= 12; i++) await recent.record(file(`f${i}.png`));
  const list = await recent.list();
  assert.equal(list.length, 9);
  assert.equal(list[0].name, 'f12.png');
  assert.equal(list[8].name, 'f4.png');
});

test('the list survives a restart', async t => {
  const { recent, file, again } = await setup(t);
  await recent.record(file('one.png'));
  await recent.record(file('two.png'));
  const before = await recent.list();
  const restarted = again();
  assert.deepEqual(await restarted.list(), before);
  assert.equal(await restarted.pathFor(before[0].id), file('two.png'));
});

test('a damaged or malformed list file reads as empty and recovers on the next record', async t => {
  const { recent, directory, file } = await setup(t);
  const stored = path.join(directory, 'recent-files.json');
  await fs.writeFile(stored, '{not json');
  assert.deepEqual(await recent.list(), []);
  await fs.writeFile(stored, JSON.stringify({ version: 1, files: [{ id: 5, path: 'relative.png' }, 'x', null] }));
  assert.deepEqual(await createRecentFiles(directory).list(), []);
  await recent.record(file('one.png'));
  assert.equal((await createRecentFiles(directory).list()).length, 1);
});

test('ignores unusable paths', async t => {
  const { recent } = await setup(t);
  for (const bad of ['relative.png', '', undefined, 7, '\0']) await recent.record(bad);
  assert.deepEqual(await recent.list(), []);
});

test('a failed write never throws and the entry still shows this session', async t => {
  const { recent, file } = await setup(t, { write: async () => { throw new Error('disk full'); } });
  await assert.doesNotReject(recent.record(file('one.png')));
  assert.equal((await recent.list()).length, 1);
});

test('concurrent records are all kept, in order', async t => {
  const writes = [];
  const { recent, file, again } = await setup(t, { write: async (destination, data) => {
    writes.push(destination);
    await new Promise(resolve => setTimeout(resolve, 5));
    await fs.writeFile(destination, data);
  } });
  await Promise.all(['a', 'b', 'c', 'd'].map(name => recent.record(file(`${name}.png`))));
  assert.deepEqual((await again().list()).map(entry => entry.name), ['d.png', 'c.png', 'b.png', 'a.png']);
});

test('forget removes one entry and persists', async t => {
  const { recent, file, again } = await setup(t);
  await recent.record(file('one.png'));
  await recent.record(file('two.png'));
  const [top] = await recent.list();
  await recent.forget(top.id);
  await recent.forget('unknown');
  assert.deepEqual((await again().list()).map(entry => entry.name), ['one.png']);
  assert.equal(await recent.pathFor(top.id), undefined);
});

test('windows paths that differ only by case are the same file', async t => {
  const { recent } = await setup(t, { platform: 'win32' });
  const root = path.parse(os.tmpdir()).root;
  await recent.record(path.join(root, 'Art', 'Cat.png'));
  await recent.record(path.join(root, 'art', 'cat.png'));
  assert.equal((await recent.list()).length, 1);
});

test('a file at the top of a drive shows the drive as its folder', async t => {
  const { recent } = await setup(t);
  const root = path.parse(os.tmpdir()).root;
  await recent.record(path.join(root, 'top.png'));
  assert.equal((await recent.list())[0].folder, root);
});
