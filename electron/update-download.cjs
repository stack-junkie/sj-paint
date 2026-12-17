'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pipeline } = require('node:stream/promises');

// The GitHub project that publishes releases.
const REPOSITORY = 'stack-junkie/sj-paint';

// Every folder a download makes starts with this, so a later clean-up can tell its own folders apart.
const FOLDER_PREFIX = 'SJ Paint Update-';

const formats = {
  win32: [['Windows setup', 'windows-x64-setup.exe'], ['Portable ZIP', 'windows-x64.zip']],
  linux: [['Debian / Ubuntu', 'linux-amd64.deb'], ['Portable tar.gz', 'linux-x64.tar.gz']],
};

function releasePackages(release, version, platform = process.platform, arch = process.arch) {
  if (arch !== 'x64' || !Array.isArray(release.assets)) return [];
  const packages = [];
  for (const [label, suffix] of formats[platform] ?? []) {
    const name = `sj-paint-${version}-${suffix}`;
    const url = `https://github.com/${REPOSITORY}/releases/download/v${version}/${name}`;
    const asset = release.assets.find(item => item?.name === name);
    if (asset?.state !== 'uploaded' || asset.browser_download_url !== url ||
        !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > 512 * 1024 * 1024 ||
        typeof asset.digest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) continue;
    packages.push({ label, name, url, size: asset.size, digest: asset.digest.slice(7) });
  }
  return packages;
}

async function fetchPackage(fetch, url, signal) {
  const response = await fetch(url, { redirect: 'manual', signal });
  if (response.status !== 302) return response;
  await response.body?.cancel();
  const target = new URL(response.headers.get('location'));
  if (target.origin !== 'https://release-assets.githubusercontent.com' || target.username || target.password) {
    throw new Error('Unexpected update host.');
  }
  return fetch(target.href, { redirect: 'error', signal });
}

// Reserve a fresh folder so a previous download is never overwritten. Only a
// verified package gets its final extension and can be revealed in the shell.
async function downloadPackage(asset, { fetch, downloads, signal, progress }) {
  const response = await fetchPackage(fetch, asset.url, signal);
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Error('The download failed.');
  }
  const folder = await fs.mkdtemp(path.join(downloads, FOLDER_PREFIX));
  const partial = path.join(folder, 'download.part');
  const file = path.join(folder, asset.name);
  let created = false;
  try {
    const hash = createHash('sha256');
    let total = 0, last = -1;
    const handle = await fs.open(partial, 'wx', 0o600);
    created = true;
    try {
      await pipeline(response.body, async function* (chunks) {
        for await (const chunk of chunks) {
          total += chunk.length;
          if (total > asset.size) throw new Error('Update is larger than expected.');
          hash.update(chunk);
          const percent = Math.floor(total * 100 / asset.size);
          if (percent !== last) { last = percent; progress(percent); }
          yield chunk;
        }
      }, handle.createWriteStream(), { signal });
    } finally {
      await handle.close();
    }
    if (total !== asset.size || hash.digest('hex') !== asset.digest) throw new Error('Update verification failed.');
    if (process.platform === 'win32') {
      await fs.writeFile(partial + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=' + asset.url + '\r\n');
    }
    signal.throwIfAborted();
    await fs.rename(partial, file);
    return file;
  } catch (error) {
    if (created) await fs.unlink(partial).catch(() => {});
    await fs.rmdir(folder).catch(() => {});
    throw error;
  }
}

module.exports = { releasePackages, downloadPackage, REPOSITORY, FOLDER_PREFIX };
