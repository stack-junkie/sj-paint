const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { writeFileAtomically } = require('./atomic-write.cjs');

const FILE = 'recent-files.json';

// The main process owns the paths. Callers get an opaque id, a file name and a folder name.
function createRecentFiles(directory, { write = writeFileAtomically, platform = process.platform, limit = 9 } = {}) {
  const stored = path.join(directory, FILE);
  const keyOf = filePath => platform === 'win32' ? filePath.toLowerCase() : filePath;
  const usable = value => typeof value === 'string' && value.length > 0 && value.length < 4096 &&
    !value.includes('\0') && path.isAbsolute(value);
  let entries = null;
  let loading = null;
  let tail = Promise.resolve();
  function enqueue(task) {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  }
  // A missing, unreadable or damaged file reads as an empty list.
  async function load() {
    if (entries) return entries;
    loading ??= (async () => {
      const list = [], seen = new Set();
      try {
        const data = JSON.parse(await fs.readFile(stored, 'utf8'));
        for (const item of Array.isArray(data?.files) ? data.files : []) {
          if (list.length >= limit) break;
          if (!item || typeof item.id !== 'string' || !item.id || !usable(item.path) || seen.has(keyOf(item.path))) continue;
          seen.add(keyOf(item.path));
          list.push({ id: item.id, path: item.path });
        }
      } catch { /* start empty */ }
      entries = list;
    })();
    await loading;
    return entries;
  }
  async function persist() {
    try {
      await fs.mkdir(directory, { recursive: true });
      await write(stored, JSON.stringify({ version: 1, files: entries }));
    } catch { /* The list stays correct in memory for this session. */ }
  }
  return {
    async list() {
      await tail;
      return (await load()).map(({ id, path: filePath }) =>
        ({ id, name: path.basename(filePath), folder: path.basename(path.dirname(filePath)) || path.dirname(filePath) }));
    },
    async pathFor(id) {
      await tail;
      return (await load()).find(entry => entry.id === id)?.path;
    },
    record: filePath => enqueue(async () => {
      if (!usable(filePath)) return;
      const list = await load();
      const same = list.findIndex(entry => keyOf(entry.path) === keyOf(filePath));
      const id = same >= 0 ? list[same].id : randomUUID();
      if (same >= 0) list.splice(same, 1);
      list.unshift({ id, path: filePath });
      list.length = Math.min(list.length, limit);
      await persist();
    }).catch(() => {}),
    forget: id => enqueue(async () => {
      const list = await load();
      const index = list.findIndex(entry => entry.id === id);
      if (index < 0) return;
      list.splice(index, 1);
      await persist();
    }).catch(() => {}),
  };
}

module.exports = { createRecentFiles };
