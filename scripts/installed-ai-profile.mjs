import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

// A disposable profile that carries a copy of the AI runtime and models already installed through
// the app. The installed profile is only read. The packaged app under test gets the copy, so its
// writes cannot reach the real profile, and nothing is downloaded.
const FEATURES = ['u2net', 'efficientsam-ti'];
const slot = /^[rm]\/[a-f0-9]{16}$/;

export function installedProfilePath(environment = process.env) {
  const path = environment.SJ_PAINT_INSTALLED_PROFILE || (environment.APPDATA && join(environment.APPDATA, 'Stack Junkie Paint'));
  if (!path || !isAbsolute(path)) throw new Error('Set SJ_PAINT_INSTALLED_PROFILE to the absolute path of the installed profile.');
  return resolve(path);
}

export async function copyInstalledAi({ source = installedProfilePath(), parent = tmpdir() } = {}) {
  const registryPath = join(source, 'ai', 'active.json');
  const registry = JSON.parse(await readFile(registryPath, 'utf8'));
  const slots = new Set();
  for (const feature of FEATURES) {
    const entry = registry.features?.[feature];
    if (!entry || !slot.test(entry.runtime) || !slot.test(entry.model)) throw new Error(`The installed profile has no ${feature} installation.`);
    slots.add(entry.runtime).add(entry.model);
  }
  const profile = await mkdtemp(join(await realpath(parent), 'sj-paint-installed-ai-'));
  if (relative(await realpath(source), profile).split(sep)[0] !== '..') throw new Error('The disposable profile must be outside the installed profile.');
  try {
    await mkdir(join(profile, 'ai'));
    await writeFile(join(profile, 'ai', 'active.json'), await readFile(registryPath));
    for (const name of slots) await cp(join(source, 'ai', name), join(profile, 'ai', name), { recursive: true, errorOnExist: true });
    // The runtime's receipt records where it was probed. Point the copy at itself.
    for (const feature of FEATURES) {
      const path = join(profile, 'ai', registry.features[feature].runtime, 'ready.json');
      const receipt = JSON.parse(await readFile(path, 'utf8'));
      if (typeof receipt.probedExecutable === 'string') {
        receipt.probedExecutable = join(profile, 'ai', registry.features[feature].runtime, 'python.exe');
        await writeFile(path, JSON.stringify(receipt));
      }
    }
  } catch (error) {
    await rm(profile, { recursive: true, force: true });
    throw error;
  }
  return { profile, remove: () => rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}
