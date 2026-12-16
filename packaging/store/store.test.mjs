import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { identity, manifest, packageVersion } from './msix.mjs';
import { finishArgs, id, metadata, stageDesktop } from './flatpak.mjs';
import { icon } from './common.mjs';

const parse = text => new DOMParser().parseFromString(text, 'application/xml');
const field = (node, tag) => node.getElementsByTagName(tag)[0];
const env = {
  SJ_MSIX_NAME: 'Example.SJPaint',
  SJ_MSIX_PUBLISHER: 'CN=Example, O=Example & Co',
  SJ_MSIX_PUBLISHER_DISPLAY_NAME: 'Example & Co',
  SJ_MSIX_DISPLAY_NAME: 'Paint "Demo" & More',
};

test('Store uploads reject missing identities and cannot use the local preview identity', () => {
  for (const key of Object.keys(env)) {
    assert.throws(() => identity(true, { ...env, [key]: '' }), /Partner Center/);
  }
  for (const name of ['a', 'a'.repeat(51), 'Example/SJPaint', 'Example\r\n', identity(false).name]) {
    assert.throws(() => identity(true, { ...env, SJ_MSIX_NAME: name }));
  }
  assert.notEqual(identity(false, env).name, env.SJ_MSIX_NAME);
});

test('Store versions reserve revision zero and require a nonzero major', () => {
  assert.equal(packageVersion('1.0.0', true), '1.0.0.0');
  assert.equal(packageVersion('0.19.0', false), '1.19.0.0');
  for (const text of ['0.19.0', '1.2.3.4', '1.2.3-beta', '1.65536.2', '01.0.0', '1.2.03']) {
    assert.throws(() => packageVersion(text, true));
  }
});

test('MSIX XML preserves Partner Center values and launches the desktop executable', () => {
  const document = parse(manifest(identity(true, env), '1.0.0.0'));
  const info = field(document, 'Identity');
  assert.equal(info.getAttribute('Name'), env.SJ_MSIX_NAME);
  assert.equal(info.getAttribute('Publisher'), env.SJ_MSIX_PUBLISHER);
  assert.equal(info.getAttribute('ProcessorArchitecture'), 'x64');
  assert.equal(info.getAttribute('Version'), '1.0.0.0');
  assert.equal(field(document, 'DisplayName').textContent, env.SJ_MSIX_DISPLAY_NAME);
  assert.equal(field(document, 'PublisherDisplayName').textContent, env.SJ_MSIX_PUBLISHER_DISPLAY_NAME);
  assert.equal(field(document, 'Application').getAttribute('Executable'), 'App\\Stack Junkie Paint.exe');
  assert.equal(field(document, 'Application').getAttribute('EntryPoint'), 'Windows.FullTrustApplication');
  assert.equal(field(document, 'rescap:Capability').getAttribute('Name'), 'runFullTrust');
});

test('Local Flatpak launcher, desktop entry, AppStream and icon agree', t => {
  const files = mkdtempSync(join(tmpdir(), 'sj-paint-flatpak-'));
  t.after(() => rmSync(files, { recursive: true, force: true }));
  const { desktop, metainfo, launcher } = stageDesktop(files);
  const item = readFileSync(desktop, 'utf8');
  assert.ok(item.includes('Icon=' + id + '\n'));
  assert.ok(item.includes('Exec=sj-paint\n'));
  assert.ok(finishArgs.includes('--command=sj-paint'));
  const script = readFileSync(launcher, 'utf8');
  assert.ok(script.includes('exec /app/bin/zypak-wrapper /app/sj-paint/sj-paint "$@"'));
  assert.ok(!script.includes('--no-sandbox'));
  assert.ok(!finishArgs.some(arg => arg.startsWith('--filesystem=') || /--socket=(system|session)-bus/.test(arg)));
  const xml = parse(readFileSync(metainfo, 'utf8'));
  assert.equal(field(xml, 'id').textContent, id);
  assert.equal(field(xml, 'launchable').textContent, id + '.desktop');
  assert.equal(field(xml, 'project_license').textContent, 'MIT');
  assert.deepEqual(readFileSync(join(files,'share','icons','hicolor','512x512','apps',id+'.png')), readFileSync(icon));
});

test('AppStream records dated releases only', () => {
  const xml = parse(metadata('## [1.1.0] - Unreleased\n## [1.0.0] - 2026-12-14\n## [0.19.0] - Included in 1.0.0\n'));
  assert.equal(xml.getElementsByTagName('release').length, 1);
  assert.equal(field(xml, 'release').getAttribute('version'), '1.0.0');
  assert.equal(field(xml, 'release').getAttribute('date'), '2026-12-14');
});
