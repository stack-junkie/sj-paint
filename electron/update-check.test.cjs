const test = require('node:test');
const assert = require('node:assert/strict');
const { createUpdateCheck, isStoreManaged, isNewer, parseVersion, RELEASES_API } = require('./update-check.cjs');

const answer = (body, { ok = true, status = 200 } = {}) => ({ ok, status, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
const release = (tag, extra = {}) => ({ tag_name: tag, draft: false, prerelease: false, html_url: `https://github.com/stack-junkie/sj-paint/releases/tag/${tag}`, ...extra });
const checker = (body, options, current = '0.16.0') => { const calls = []; return { calls, owner: createUpdateCheck({ currentVersion: current, fetch: async (...args) => { calls.push(args); return answer(body, options); } }) }; };

test('versions compare by number, and only plain versions count', () => {
  assert.deepEqual(parseVersion('v1.20.3'), [1, 20, 3]);
  for (const bad of ['1.2', 'v1.2.3-beta', '1.2.3.4', '', null, 'latest']) assert.equal(parseVersion(bad), null);
  assert.equal(isNewer('v0.17.0', '0.16.0'), true);
  assert.equal(isNewer('v0.16.10', '0.16.9'), true);
  assert.equal(isNewer('v0.16.0', '0.16.0'), false);
  assert.equal(isNewer('v0.15.9', '0.16.0'), false);
  assert.equal(isNewer('v1.0.0-rc1', '0.16.0'), false);
});

test('a new release without a verified package is reported without offering a download', async () => {
  const { owner, calls } = checker(release('v0.17.0'));
  assert.deepEqual(owner.packages(), []);
  assert.deepEqual(await owner.check(), { current: '0.16.0', available: true, version: '0.17.0', canDownload: false, canInstall: false });
  assert.equal(calls[0][0], RELEASES_API);
  assert.equal(calls[0][1].redirect, 'error');
});

test('the same or an older release is not an update', async () => {
  for (const tag of ['v0.16.0', 'v0.15.0']) {
    const { owner } = checker(release(tag));
    assert.equal((await owner.check()).available, false);
    assert.deepEqual(owner.packages(), []);
  }
});

test('answers that are not a published release of this project are refused', async () => {
  const bad = [release('v0.17.0', { html_url: 'https://example.com/download' }), release('v0.17.0', { html_url: 'https://github.com/stack-junkie/sj-paint/releases/tag/v9.9.9' }),
    release('v0.17.0', { draft: true }), release('v0.17.0', { prerelease: true }), release('nightly'), {}, 'not json', 'x'.repeat(600 * 1024)];
  for (const body of bad) {
    const { owner } = checker(body);
    await assert.rejects(owner.check());
    assert.deepEqual(owner.packages(), []);
  }
  await assert.rejects(checker(release('v0.17.0'), { ok: false, status: 404 }).owner.check(), /404/);
});

test('checks that overlap share one request', async () => {
  const { owner, calls } = checker(release('v0.17.0'));
  await Promise.all([owner.check(), owner.check()]);
  assert.equal(calls.length, 1);
  await owner.check();
  assert.equal(calls.length, 2);
});

const { releasePackages, downloadPackage } = require('./update-download.cjs');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const packageAsset = (suffix = 'windows-x64-setup.exe') => {
  const name = 'sj-paint-0.17.0-' + suffix;
  return { name, state: 'uploaded', browser_download_url: 'https://github.com/stack-junkie/sj-paint/releases/download/v0.17.0/' + name,
    size: 4, digest: 'sha256:' + createHash('sha256').update('test').digest('hex') };
};
const packages = (assets, platform = 'win32') => releasePackages({ assets }, '0.17.0', platform, 'x64');

test('only exact release packages for this platform can be downloaded', async () => {
  const assets = ['windows-x64.zip', 'windows-x64-setup.exe', 'linux-amd64.deb', 'linux-x64.tar.gz'].map(packageAsset);
  assert.deepEqual(packages(assets).map(p => p.name), [assets[1].name, assets[0].name]);
  assert.deepEqual(packages(assets, 'linux').map(p => p.name), [assets[2].name, assets[3].name]);
  assert.equal((await checker(release('v0.17.0', { assets })).owner.check()).canDownload, true);
  assert.equal((await checker(release('v0.17.0', { assets }), {}, '0.17.0').owner.check()).canDownload, false);
  for (const patch of [{ digest: null }, { state: 'new' }, { size: 0 }, { size: 1e9 }, { name: '../installer.exe' },
    { browser_download_url: 'https://example.com/file' }]) {
    assert.deepEqual(packages([{ ...packageAsset(), ...patch }]), []);
  }
});

test('downloads verify the exact bytes before revealing a fresh file and clean up on failure or cancel', async t => {
  const downloads = await fs.mkdtemp(path.join(os.tmpdir(), 'sj-update-'));
  t.after(() => fs.rm(downloads, { recursive: true, force: true }));
  const [asset] = packages([packageAsset()]);
  const controller = new AbortController(), progress = [];
  const save = (fetch, report = value => progress.push(value)) =>
    downloadPackage(asset, { fetch, downloads, progress: report, signal: controller.signal });
  const location = 'https://release-assets.githubusercontent.com/test';
  const file = await save(async url => url === asset.url ? Response.redirect(location) : new Response('test'));
  assert.equal(await fs.readFile(file, 'utf8'), 'test');
  assert.equal(path.basename(file), asset.name);
  assert.equal(progress.at(-1), 100);
  const original = await fs.readdir(downloads);
  for (const body of ['bad!', 'te', 'tests']) await assert.rejects(save(async () => new Response(body)), /verification|larger/);
  await assert.rejects(save(async () => Response.redirect('https://example.com/')), /host/);
  await assert.rejects(save(async () => new Response('test'), () => controller.abort()), /abort/i);
  assert.deepEqual(await fs.readdir(downloads), original);
  assert.equal(await fs.readFile(file, 'utf8'), 'test');
});

test('a store install never checks for or offers a downloaded installer', async () => {
  assert.equal(isStoreManaged({ env: {} }), false);
  assert.equal(isStoreManaged({ windowsStore: true, env: {} }), true);
  assert.equal(isStoreManaged({ env: { FLATPAK_ID: 'io.github.stack_junkie.Paint' } }), true);
  const calls = [];
  const owner = createUpdateCheck({ currentVersion: '0.16.0', storeManaged: true, fetch: async (...args) => { calls.push(args); return answer(release('v0.17.0')); } });
  assert.deepEqual(await owner.check(), { current: '0.16.0', available: false, version: '0.16.0', canDownload: false, canInstall: false, storeManaged: true });
  assert.deepEqual(owner.packages(), []);
  assert.equal(owner.storeManaged, true);
  assert.equal(calls.length, 0);
});

test('the update can be installed in the app only where the installer says so and the release has the setup package', async () => {
  const setupAsset = packageAsset(), zipAsset = packageAsset('windows-x64.zip');
  const run = async (assets, canInstall, platform = 'win32') => (await createUpdateCheck({ currentVersion: '0.16.0', canInstall, platform,
    fetch: async () => answer(release('v0.17.0', { assets })) }).check());
  const yes = async () => true;
  assert.equal((await run([setupAsset, zipAsset], yes)).canInstall, true);
  assert.equal((await run([zipAsset], yes)).canInstall, false);
  assert.equal((await run([setupAsset], async () => false)).canInstall, false);
  assert.equal((await run([setupAsset], undefined)).canInstall, false);
  assert.equal((await run([setupAsset, zipAsset], yes, 'linux')).canInstall, false);
  const same = await createUpdateCheck({ currentVersion: '0.17.0', canInstall: yes, platform: 'win32', fetch: async () => answer(release('v0.17.0', { assets: [setupAsset] })) }).check();
  assert.equal(same.canInstall, false);
});
