'use strict';
const { releasePackages, REPOSITORY } = require('./update-download.cjs');
const { setupPackage } = require('./update-install.cjs');

const RELEASES_API = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const RELEASE_PAGE = new RegExp(`^https://github\\.com/${REPOSITORY}/releases/tag/v\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}$`);
const MAX_RESPONSE_BYTES = 512 * 1024;

/** Read "1.2.3" or "v1.2.3". Anything else, including prerelease tags, is not a version. */
function parseVersion(value) {
  const match = typeof value === 'string' ? /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(value) : null;
  return match ? match.slice(1).map(Number) : null;
}
function isNewer(candidate, current) {
  const a = parseVersion(candidate), b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** Microsoft Store and Flatpak installs are updated by their store, never by a downloaded installer. */
function isStoreManaged(runtime = process) {
  return Boolean(runtime.windowsStore || runtime.env?.FLATPAK_ID);
}

// canInstall is an async question: can this copy install the setup package from inside the app?
function createUpdateCheck({ fetch, currentVersion, timeoutMs = 8000, storeManaged = false, canInstall = async () => false, platform = process.platform }) {
  let packages = [], pending = null;
  async function read() {
    const response = await fetch(RELEASES_API, { headers: { accept: 'application/vnd.github+json' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(`The release list answered ${response.status}.`);
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) throw new Error('The release list answer is too large.');
    const release = JSON.parse(text), version = parseVersion(release?.tag_name);
    if (!version || release.draft || release.prerelease || typeof release.html_url !== 'string' || !RELEASE_PAGE.test(release.html_url) ||
        !release.html_url.endsWith(`/v${version.join('.')}`)) throw new Error('The release list answer was not understood.');
    const available = isNewer(release.tag_name, currentVersion);
    packages = available ? releasePackages(release, version.join('.'), platform) : [];
    const installable = available && Boolean(setupPackage(packages)) && await canInstall().catch(() => false);
    return { current: currentVersion, available, version: version.join('.'), canDownload: packages.length > 0, canInstall: installable };
  }
  return {
    check() {
      if (storeManaged) return Promise.resolve({ current: currentVersion, available: false, version: currentVersion, canDownload: false, canInstall: false, storeManaged: true });
      return pending ??= read().finally(() => { pending = null; });
    },
    packages: () => storeManaged ? [] : packages,
    storeManaged,
  };
}

module.exports = { createUpdateCheck, isStoreManaged, isNewer, parseVersion, RELEASES_API };
