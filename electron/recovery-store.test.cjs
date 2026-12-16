const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createRecoveryStore } = require('./recovery-store.cjs');
const { writeFileAtomically } = require('./atomic-write.cjs');
const PROJECT = require('../src/project-format.json');

const sample = name => ({
  name,
  project: JSON.stringify({ format: PROJECT.format, version: PROJECT.schemaVersion, layers: [{ name }] }, null, 2),
});
async function setup(t, writer) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sj-recovery-'));
  t.after(() => fs.rm(profile, { force: true, recursive: true }));
  const directory = path.join(profile, 'recovery');
  return { profile, directory, file: id => path.join(directory, id + '.draft'), store: createRecoveryStore(profile, 4096, writer) };
}

test('each session replaces only its own draft, and reopening keeps prior drawings', async t => {
  const { store, profile } = await setup(t);
  const original = await store.write(sample('First'));
  const updated = await store.write(sample('海 ✏'));
  assert.equal(original.id, updated.id);
  assert.deepEqual(await store.list(), []);
  await assert.rejects(store.read(updated.id), /identifier/);
  await assert.rejects(store.discard(updated.id), /identifier/);
  await store.startSession();
  assert.deepEqual(await store.list(), [updated]);
  const restored = await store.read(updated.id);
  assert.deepEqual(restored, { ...updated, project: sample('海 ✏').project });
  const copy = await store.write({ name: 'Recovered', project: restored.project });
  assert.notEqual(copy.id, updated.id);
  assert.deepEqual(await store.list(), [updated]);
  await store.discard(updated.id);
  const restarted = createRecoveryStore(profile, 4096);
  assert.deepEqual(await restarted.list(), [copy]);
  assert.equal((await restarted.read(copy.id)).project, restored.project);
});

test('a pending write cannot run past discard or take over the next session', async t => {
  let resume;
  const pending = new Promise(resolve => { resume = resolve; });
  const { store } = await setup(t, async (file, bytes) => {
    await pending;
    await writeFileAtomically(file, bytes);
  });
  const before = store.write(sample('Old'));
  const discard = store.discard();
  const kept = store.write(sample('Before reload'));
  const changed = store.startSession();
  const after = store.write(sample('After reload'));
  resume();
  await Promise.all([before, discard, kept, changed, after]);
  assert.notEqual((await before).id, (await kept).id);
  assert.notEqual((await kept).id, (await after).id);
  assert.deepEqual(await store.list(), [await kept]);
  assert.equal(await store.discard(), true);
  assert.equal(await store.discard(), true);
  await store.startSession();
  assert.deepEqual(await store.list(), [await kept]);
});

test('failed writes keep the previous complete drawing and later requests still work', async t => {
  let fail = false;
  const { store, directory } = await setup(t, (file, bytes) => writeFileAtomically(file, bytes,
    fail ? { open: fs.open, unlink: fs.unlink, rename: async () => { throw new Error('disk full'); } } : fs));
  const old = await store.write(sample('Keep me'));
  fail = true;
  await assert.rejects(store.write(sample('Do not replace')), /disk full/);
  await store.startSession();
  assert.deepEqual(await fs.readdir(directory), [old.id + '.draft']);
  assert.equal((await store.read(old.id)).project, sample('Keep me').project);
  fail = false;
  await store.write(sample('Next drawing'));
  await store.discard();
  assert.deepEqual(await store.list(), [old]);
});

test('unreadable or truncated drafts do not hide other recoverable work', async t => {
  const { store, file, directory } = await setup(t);
  const good = await store.write(sample('Retain this'));
  await store.startSession();
  const broken = randomUUID(), truncated = randomUUID();
  await fs.writeFile(file(broken), 'garbage');
  const text = await fs.readFile(file(good.id), 'utf8');
  await fs.writeFile(file(truncated), text.slice(0, -2));
  const unrelated = path.join(directory, 'notes.draft');
  await fs.writeFile(unrelated, 'Unrelated');
  const items = await store.list();
  assert.equal(items.length, 3);
  assert.deepEqual(items[0], good);
  for (const id of [broken, truncated]) {
    assert.equal(items.find(d => d.id === id).name, 'Unreadable drawing');
    await assert.rejects(store.read(id));
    await store.discard(id);
  }
  assert.deepEqual(await store.list(), [good]);
  assert.equal(await fs.readFile(unrelated, 'utf8'), 'Unrelated');
});

test('native recovery rejects untrusted IDs, names and oversized or unsupported data', async t => {
  const { store } = await setup(t);
  for (const id of ['../notes', '..\\draft', randomUUID() + '.draft', randomUUID() + '\n', '', 42, null, {}]) {
    await assert.rejects(store.read(id), /identifier/);
    await assert.rejects(store.discard(id), /identifier/);
  }
  await assert.rejects(store.list('unexpected'), /request/);
  const valid = sample('Valid');
  for (const req of [null, {}, { ...valid, path: 'notes' }, ...['', ' ', '../a', 'a\\b', 'x'.repeat(256), 'a\nb'].map(name => ({ ...valid, name })),
    ...[undefined, 3, 'invalid', '{}', 'null', 'é'.repeat(2100), 'x'.repeat(4097)].map(project => ({ ...valid, project }))])
    await assert.rejects(store.write(req));
  await store.startSession();
  assert.deepEqual(await store.list(), []);
});

test('a redirected recovery directory cannot receive a write or discard', async t => {
  const { profile, directory, store } = await setup(t);
  const other = path.join(profile, 'other');
  await fs.mkdir(other);
  const id = randomUUID();
  const unrelated = path.join(other, id + '.draft');
  await fs.writeFile(unrelated, 'Preserve');
  await fs.symlink(other, directory, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(store.write(sample('Wrong directory')), /directory/);
  await assert.rejects(store.discard(id), /directory/);
  await assert.rejects(store.list(), /directory/);
  assert.deepEqual(await fs.readdir(other), [id + '.draft']);
  assert.equal(await fs.readFile(unrelated, 'utf8'), 'Preserve');
});

test('a readable header cannot cause a corrupt project to reach the editor', async t => {
  const { store, file } = await setup(t);
  const old = await store.write(sample('Broken body'));
  await store.startSession();
  const bytes = await fs.readFile(file(old.id));
  bytes[bytes.length - 1] = 0xff;
  await fs.writeFile(file(old.id), bytes);
  assert.equal((await store.list())[0].name, old.name);
  await assert.rejects(store.read(old.id), TypeError);
  bytes[bytes.length - 1] = 0x20;
  await fs.writeFile(file(old.id), bytes);
  await assert.rejects(store.read(old.id), /project/);
  await store.discard(old.id);
  assert.deepEqual(await store.list(), []);
});

test('temporary files left by an interrupted write are removed when a session starts or lists', async t => {
  const { store, directory } = await setup(t);
  await store.write(sample('Kept'));
  const leftover = () => `.paint-save-${randomUUID()}.tmp`;
  const stale = [leftover(), leftover()];
  const keep = ['.paint-save-notes.tmp', `paint-save-${randomUUID()}.tmp`, `.paint-save-${randomUUID()}.tmp.bak`, 'other.tmp'];
  for (const name of [...stale, ...keep]) await fs.writeFile(path.join(directory, name), 'x');
  const folder = leftover();
  await fs.mkdir(path.join(directory, folder));
  await store.startSession();
  assert.deepEqual((await fs.readdir(directory)).sort(), [...keep, folder, (await store.list())[0].id + '.draft'].sort());
  const late = leftover();
  await fs.writeFile(path.join(directory, late), 'x');
  assert.equal((await store.list()).length, 1);
  await assert.rejects(fs.access(path.join(directory, late)));
});
