// The names of the test parts: the drawing parts that scripts/verify.mjs runs and the brush parts of the test:brushes script.
// A name matches scripts/verify-<name>.mjs and runs with scripts/verify-text-workflows.mjs.
import fs from 'node:fs/promises';
import path from 'node:path';

export const drawingPartsOf = suite => {
  const files = new Map([...suite.matchAll(/import \{ (verify\w+) \} from '\.\/verify-([a-z-]+)\.mjs'/g)].map(([, entry, name]) => [entry, name]));
  return [...suite.matchAll(/^ await (verify\w+)\(page,check/gm)].map(([, entry]) => {
    if (!files.has(entry)) throw new Error(`No file is known for ${entry}.`);
    return files.get(entry);
  });
};

export const brushPartsOf = packageText => {
  const command = JSON.parse(packageText).scripts?.['test:brushes'] ?? '';
  return command.replace(/^node scripts\/verify-text-workflows\.mjs\s*/, '').split(/\s+/).filter(Boolean);
};

export const readParts = async root => ({
  drawing: drawingPartsOf(await fs.readFile(path.join(root, 'scripts', 'verify.mjs'), 'utf8')),
  brush: brushPartsOf(await fs.readFile(path.join(root, 'package.json'), 'utf8')),
});
