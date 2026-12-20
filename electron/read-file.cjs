const fs = require('node:fs/promises');
const path = require('node:path');
const { limits, readableExtensions } = require('../src/project-format.json');

const size = bytes => bytes >= 1024 ** 3 ? `${+(bytes / 1024 ** 3).toFixed(2)} GiB` : `${+(bytes / 1024 ** 2).toFixed(2)} MiB`;

/** The bytes of a file the user chose. A file over the limit of its type is refused before any of it is read. */
async function readBounded(filePath, filesystem = fs) {
  const project = readableExtensions.includes(path.extname(filePath).slice(1).toLowerCase());
  const limit = project ? limits.maxProjectBytes : limits.maxFileBytes;
  const file = await filesystem.open(filePath, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit) throw new Error(`Choose a ${project ? 'project' : 'regular'} file of at most ${size(limit)}.`);
    // Never pooled, so the buffer's own memory holds the file and nothing else.
    const bytes = Buffer.allocUnsafeSlow(stat.size);
    let total = 0;
    while (total < bytes.length) {
      const result = await file.read(bytes, total, bytes.length - total, total);
      if (!result.bytesRead) break;
      total += result.bytesRead;
    }
    if (total !== stat.size || (await file.read(Buffer.alloc(1), 0, 1, stat.size)).bytesRead) throw new Error('The file changed while being opened. Try again.');
    return bytes;
  } finally { await file.close(); }
}

module.exports = { readBounded, size };
