'use strict';
// Looks for a newer published release. It only reads the release list and never downloads or installs anything.

const RELEASES_API = 'https://api.github.com/repos/stack-junkie/sj-paint/releases/latest';
const RELEASE_PAGE = /^https:\/\/github\.com\/stack-junkie\/sj-paint\/releases\/tag\/v\d{1,4}\.\d{1,4}\.\d{1,4}$/;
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

/**
 * `check()` resolves to { current, available, version } and remembers the release page of a newer version.
 * `page()` returns that page, so the renderer never supplies a URL to open.
 */
function createUpdateCheck({ fetch, currentVersion, timeoutMs = 8000 }) {
  let page = null, pending = null;
  async function read() {
    const response = await fetch(RELEASES_API, { headers: { accept: 'application/vnd.github+json' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(`The release list answered ${response.status}.`);
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) throw new Error('The release list answer is too large.');
    const release = JSON.parse(text), version = parseVersion(release?.tag_name);
    if (!version || release.draft || release.prerelease || typeof release.html_url !== 'string' || !RELEASE_PAGE.test(release.html_url) ||
        !release.html_url.endsWith(`/v${version.join('.')}`)) throw new Error('The release list answer was not understood.');
    const available = isNewer(release.tag_name, currentVersion);
    page = available ? release.html_url : null;
    return { current: currentVersion, available, version: version.join('.') };
  }
  return {
    check() { return pending ??= read().finally(() => { pending = null; }); },
    page: () => page,
  };
}

module.exports = { createUpdateCheck, isNewer, parseVersion, RELEASES_API };
