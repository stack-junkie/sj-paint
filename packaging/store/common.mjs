import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractFile } from '@electron/asar';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const release = join(root, 'release');
export const product = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
export const version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
export const icon = join(root, 'assets', 'sj-paint.png');

export function validateVersion(text) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(text))
    throw new Error('Store builds require a numeric major.minor.patch version.');
  return text.split('.').map(Number);
}

export function packagedApp(os) {
  validateVersion(version);
  const windows = os === 'win32';
  const directory = join(release, windows ? 'win-unpacked' : 'linux-unpacked');
  const executable = windows ? product.build.productName + '.exe' : product.build.linux.executableName;
  const asar = join(directory, 'resources', 'app.asar');
  const hint = 'Run npm run package:' + (windows ? 'windows' : 'linux') + ' first.';
  if (!existsSync(join(directory, executable)) || !existsSync(asar)) throw new Error(hint);
  const packaged = JSON.parse(extractFile(asar, 'package.json'));
  if (packaged.name !== product.name || packaged.version !== version || product.version !== version)
    throw new Error('The packaged application does not match the project and VERSION. ' + hint);
  return { directory, executable };
}

export function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, windowsHide: true, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' failed with ' + (result.signal ?? result.status));
}

export async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// A failed build must not leave a partial package in the distribution directory.
export async function buildArtifact(name, build) {
  const output = join(release, 'store');
  mkdirSync(output, { recursive: true });
  const work = mkdtempSync(join(output, '.build-'));
  try {
    const artifact = join(work, name);
    await build(work, artifact);
    const hash = await digest(artifact);
    const destination = join(output, name);
    writeFileSync(artifact + '.sha256', hash + '  ' + basename(destination) + '\n');
    renameSync(artifact, destination);
    renameSync(artifact + '.sha256', destination + '.sha256');
    console.log('Created ' + destination + ' and its SHA-256 checksum');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
