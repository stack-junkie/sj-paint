const test = require('node:test');
const assert = require('node:assert/strict');
const { createUpdateCheck, isNewer, parseVersion, RELEASES_API } = require('./update-check.cjs');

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

test('a newer release is reported and its page is remembered', async () => {
  const { owner, calls } = checker(release('v0.17.0'));
  assert.equal(owner.page(), null);
  assert.deepEqual(await owner.check(), { current: '0.16.0', available: true, version: '0.17.0' });
  assert.equal(owner.page(), 'https://github.com/stack-junkie/sj-paint/releases/tag/v0.17.0');
  assert.equal(calls[0][0], RELEASES_API);
  assert.equal(calls[0][1].redirect, 'error');
});

test('the same or an older release is not an update', async () => {
  for (const tag of ['v0.16.0', 'v0.15.0']) {
    const { owner } = checker(release(tag));
    assert.equal((await owner.check()).available, false);
    assert.equal(owner.page(), null);
  }
});

test('answers that are not a published release of this project are refused', async () => {
  const bad = [release('v0.17.0', { html_url: 'https://example.com/download' }), release('v0.17.0', { html_url: 'https://github.com/stack-junkie/sj-paint/releases/tag/v9.9.9' }),
    release('v0.17.0', { draft: true }), release('v0.17.0', { prerelease: true }), release('nightly'), {}, 'not json', 'x'.repeat(600 * 1024)];
  for (const body of bad) {
    const { owner } = checker(body);
    await assert.rejects(owner.check());
    assert.equal(owner.page(), null);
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
