const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { writeFileAtomically, TEMPORARY_NAME } = require('./atomic-write.cjs');
const PROJECT = require('../src/project-format.json');

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const EXT = '.draft';
const HEADER_LIMIT = 2048;

function validName(name) {
  return typeof name === 'string' && name.length <= 255 && name.trim() &&
    !/[\u0000-\u001f\u007f/\\]/.test(name);
}

function validateProject(project, maxBytes) {
  if (typeof project !== 'string' || !project || project.length > maxBytes || Buffer.byteLength(project) > maxBytes)
    throw new Error('Invalid recovery project size.');
  let data;
  try { data = JSON.parse(project); } catch { throw new Error('Invalid recovery project.'); }
  if (!PROJECT.readableFormats.includes(data?.format) || data.version !== PROJECT.schemaVersion || !Array.isArray(data.layers))
    throw new Error('Unsupported recovery project.');
}

// app.requestSingleInstanceLock protects this profile. Rotate the private slot on each
// committed page navigation, after pending writes and before the new page lists drafts.
function createRecoveryStore(userData, maxBytes, write = writeFileAtomically) {
  const directory = path.join(userData, 'recovery');
  let current = randomUUID();
  let tail = Promise.resolve();
  function enqueue(task) {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  }
  const filename = id => path.join(directory, id + EXT);
  function priorSessionId(id) {
    if (typeof id !== 'string' || id.length !== 36 || !ID.test(id) || id === current)
      throw new Error('Invalid recovery identifier.');
    return id;
  }
  async function ensureDirectory() {
    try { await fs.mkdir(directory, { mode: 0o700 }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!(await fs.lstat(directory)).isDirectory()) throw new Error('Invalid recovery directory.');
  }
  // A crash between creating and renaming an atomic write leaves its temporary file behind.
  async function removeLeftovers() {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (entry.isFile() && TEMPORARY_NAME.test(entry.name)) await fs.unlink(path.join(directory, entry.name)).catch(() => {});
    }
  }
  async function inspect(id, withProject) {
    const file = filename(id);
    const entry = await fs.lstat(file);
    if (!entry.isFile() || entry.nlink !== 1) throw new Error('Invalid recovery file.');
    const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.ino !== entry.ino || stat.dev !== entry.dev || stat.size > maxBytes + HEADER_LIMIT)
        throw new Error('Invalid recovery file.');
      // The single atomic file starts with one JSON line. The chooser reads only
      // this small prefix, even when many large drawings survived an interruption.
      const header = Buffer.alloc(Math.min(HEADER_LIMIT, stat.size));
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      const end = header.indexOf(10);
      if (end < 1 || end >= bytesRead) throw new Error('Unreadable recovery header.');
      const metadata = JSON.parse(header.toString('utf8', 0, end));
      const size = stat.size - end - 1;
      if (metadata?.version !== 1 || !validName(metadata.name) || size < 1 || size > maxBytes || metadata.bytes !== size)
        throw new Error('Invalid recovery metadata.');
      const result = { id, name: metadata.name, updatedAt: Math.trunc(stat.mtimeMs) };
      if (withProject) {
        const bytes = Buffer.allocUnsafe(size);
        let offset = 0;
        while (offset < size) {
          const part = await handle.read(bytes, offset, size - offset, end + 1 + offset);
          if (!part.bytesRead) throw new Error('Incomplete recovery project.');
          offset += part.bytesRead;
        }
        result.project = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        validateProject(result.project, maxBytes);
      }
      return result;
    } finally { await handle.close(); }
  }
  return {
    startSession: () => enqueue(async () => {
      current = randomUUID();
      try {
        await ensureDirectory();
        await removeLeftovers();
      } catch { /* The chooser reports an unusable directory when it lists. */ }
    }),
    list: request => enqueue(async () => {
      if (request !== undefined) throw new Error('Invalid recovery list request.');
      await ensureDirectory();
      await removeLeftovers();
      const drafts = [];
      for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(EXT)) continue;
        const id = entry.name.slice(0, -EXT.length);
        if (id === current || !ID.test(id)) continue;
        try { drafts.push(await inspect(id, false)); }
        catch (error) {
          if (error.code !== 'ENOENT') drafts.push({ id, name: 'Unreadable drawing', updatedAt: 0 });
        }
      }
      return drafts.sort((a, b) => b.updatedAt - a.updatedAt);
    }),
    read: id => enqueue(async () => {
      priorSessionId(id);
      await ensureDirectory();
      return inspect(id, true);
    }),
    write: request => enqueue(async () => {
      if (!request || !validName(request.name) || Object.keys(request).some(k => k !== 'name' && k !== 'project'))
        throw new Error('Invalid recovery request.');
      const { name, project } = request;
      validateProject(project, maxBytes);
      const header = JSON.stringify({ version: 1, name, bytes: Buffer.byteLength(project) }) + '\n';
      if (Buffer.byteLength(header) > HEADER_LIMIT) throw new Error('Recovery name too long.');
      await ensureDirectory();
      await write(filename(current), header + project);
      return { id: current, name, updatedAt: Math.trunc((await fs.stat(filename(current))).mtimeMs) };
    }),
    discard: id => enqueue(async () => {
      const key = id === undefined ? current : priorSessionId(id);
      await ensureDirectory();
      try { await fs.unlink(filename(key)); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (id === undefined) current = randomUUID();
      return true;
    }),
  };
}

module.exports = { createRecoveryStore };
