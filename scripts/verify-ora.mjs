// OpenRaster: the zip and XML reader against files built by Python's zipfile, damaged and hostile files, and the writer
// against Python's zipfile and xml readers. The browser side (decoding PNG layers, export, open) is in verify-sj-files.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readOra, readZip, writeZip, writeOra, parseXml, oraLosses, thumbnailSize, crc32, crc32Async } from '../src/sj-ora.js';

const fixture = name => new Uint8Array(readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))));
const text = value => new TextEncoder().encode(value);
const admit = (width, height) => { if (!(width >= 1 && height >= 1 && width <= 65535 && height <= 65535 && width * height <= 256 * 1024 * 1024)) throw new Error('Images must fit.'); };
const png = (width = 2, height = 2) => {
  const chunk = (kind, data) => { const body = Buffer.concat([Buffer.from(kind), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.alloc((width * 4 + 1) * height))), chunk('IEND', Buffer.alloc(0))]));
};
const MIME = { name: 'mimetype', data: text('image/openraster') };
const stackXml = (body, attributes = 'w="4" h="4"') => `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.6" ${attributes}><stack>${body}</stack></image>`;
const oraOf = (xml, extra = [{ name: 'data/a.png', data: png() }], mime = MIME) => writeZip([mime, { name: 'stack.xml', data: text(xml) }, ...extra, { name: 'mergedimage.png', data: png(4, 4) }]);
const layerXml = '<layer name="A" src="data/a.png"/>';
const refuses = async (bytes, pattern, options = {}) => {
  await assert.rejects(async () => { const ora = await readOra(bytes, { admit, ...options }); for (let i = 0; i < ora.layers.length; i++) await ora.layerImage(i); }, pattern);
};

test('a file made by Python zipfile opens with layers, offsets, nesting, visibility and opacity', async () => {
  const ora = await readOra(fixture('ora-independent.ora'), { admit });
  assert.deepEqual([ora.width, ora.height, ora.resolution], [40, 30, { xDpi: 144, yDpi: 144 }]);
  // Bottom first. The hidden folder and the open group are groups; the stack inside the folder is folded into its layer.
  const summary = ora.layers.map(layer => [layer.name, layer.visible, +layer.opacity.toFixed(4), layer.blend, layer.x, layer.y, layer.group ?? 'none'].join('|'));
  assert.deepEqual(summary, ['Base|true|1|normal|0|0|none', 'Big|true|1|normal|-10|-10|none', 'Open two|true|1|normal|9|9|ora-group-0', 'Open one|true|1|screen|5|5|ora-group-0',
    'Deep plus|true|0.5|add|1|1|ora-group-1', 'Inner hidden|false|1|normal|2|2|ora-group-1', 'Top & <red> \u00e9|true|0.5|multiply|30|-3|none']);
  assert.deepEqual(ora.groups.map(group => [group.id, group.name, group.visible, group.opacity]), [['ora-group-0', 'Open group', true, 0.8], ['ora-group-1', 'Folder', false, 0.75]]);
  const image = await ora.layerImage(1);
  assert.deepEqual([image.width, image.height], [60, 50]);
  assert.deepEqual([...(await ora.mergedImage()).png.subarray(0, 4)], [137, 80, 78, 71]);
});

test('every composite-op of the specification maps to a blend mode; others read as Normal', async () => {
  const ora = await readOra(fixture('ora-blends.ora'), { admit });
  const blends = Object.fromEntries(ora.layers.map(layer => [layer.name, layer.blend]));
  assert.deepEqual(blends, { 'svg:src-over': 'normal', 'svg:multiply': 'multiply', 'svg:screen': 'screen', 'svg:overlay': 'overlay', 'svg:darken': 'darken', 'svg:lighten': 'lighten',
    'svg:color-dodge': 'color-dodge', 'svg:color-burn': 'color-burn', 'svg:hard-light': 'hard-light', 'svg:soft-light': 'soft-light', 'svg:difference': 'difference', 'svg:color': 'color',
    'svg:luminosity': 'luminosity', 'svg:hue': 'hue', 'svg:saturation': 'saturation', 'svg:plus': 'add', 'svg:dst-in': 'normal', 'svg:dst-out': 'normal', 'svg:src-atop': 'normal',
    'svg:dst-atop': 'normal', 'svg:exclusion': 'exclusion', 'x-unknown:op': 'normal' });
});

test('a file with more layers than allowed opens as its merged picture', async () => {
  const ora = await readOra(fixture('ora-independent.ora'), { admit, maxLayers: 3 });
  assert.equal(ora.layers.length, 0);
  assert.equal((await ora.mergedImage()).width, 40);
  const noMerged = writeZip([MIME, { name: 'stack.xml', data: text(stackXml('')) }]);
  await refuses(noMerged, /no layers and no merged/);
});

test('the writer output reads back, and Python reads it as an OpenRaster archive', async () => {
  const layers = [{ name: 'Back "x" & <y>', visible: true, opacity: 1, blend: 'normal', group: null, png: png(8, 6) },
    { name: 'In group', visible: false, opacity: 0.57, blend: 'exclusion', group: 'g', png: png(8, 6) }, { name: 'Also', visible: true, opacity: 0.5, blend: 'add', group: 'g', png: png(8, 6) },
    { name: 'Top', visible: true, opacity: 0.3, blend: 'color', group: null, png: png(8, 6) }];
  const groups = [{ id: 'g', name: 'Group \u00e9', visible: false, opacity: 0.25 }];
  const bytes = writeOra({ width: 8, height: 6, resolution: { xDpi: 96, yDpi: 72 }, groups, layers, merged: png(8, 6), thumbnail: png(8, 6) });
  const back = await readOra(bytes, { admit });
  assert.deepEqual(back.layers.map(layer => [layer.name, layer.visible, layer.opacity, layer.blend, layer.group]), [['Back "x" & <y>', true, 1, 'normal', null], ['In group', false, 0.57, 'exclusion', 'ora-group-0'],
    ['Also', true, 0.5, 'add', 'ora-group-0'], ['Top', true, 0.3, 'color', null]]);
  assert.deepEqual(back.groups.map(group => [group.name, group.visible, group.opacity]), [['Group \u00e9', false, 0.25]]);
  assert.deepEqual(back.resolution, { xDpi: 96, yDpi: 72 });
  const names = readZip(bytes).names;
  assert.deepEqual([names[0], names[1], names.at(-2), names.at(-1)], ['mimetype', 'stack.xml', 'mergedimage.png', 'Thumbnails/thumbnail.png']);
  const dir = mkdtempSync(path.join(tmpdir(), 'ora-'));
  try {
    writeFileSync(path.join(dir, 'out.ora'), bytes);
    const script = `import sys, zipfile, xml.etree.ElementTree as ET
sys.stdout.reconfigure(encoding='utf-8'); z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
first = z.infolist()[0]; assert first.filename == 'mimetype' and first.compress_type == 0 and z.read('mimetype') == b'image/openraster'
assert all(i.flag_bits & 0x800 for i in z.infolist())
root = ET.fromstring(z.read('stack.xml')); assert root.tag == 'image' and root.get('w') == '8'
for layer in root.iter('layer'): assert z.read(layer.get('src'))[:8] == b'\\x89PNG\\r\\n\\x1a\\n'
assert z.read('mergedimage.png')[:4] == b'\\x89PNG' and z.read('Thumbnails/thumbnail.png')[:4] == b'\\x89PNG'
print(len(list(root.iter('layer'))), [s.get('name') for s in root.iter('stack')][1:])`;
    const run = spawnSync('python', ['-I', '-c', script, path.join(dir, 'out.ora')], { encoding: 'utf8' });
    if (run.error) return;
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout.trim(), "4 ['Group \u00e9']");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('thumbnails fit 256 by 256 without enlarging', () => {
  assert.deepEqual(thumbnailSize(100, 50), [100, 50]);
  assert.deepEqual(thumbnailSize(12000, 9000), [256, 192]);
  assert.deepEqual(thumbnailSize(1, 5000), [1, 256]);
});

test('what the format cannot keep is listed', () => {
  const plain = { blend: 'normal' };
  assert.deepEqual(oraLosses([plain, { ...plain, blend: 'multiply' }]), []);
  const losses = oraLosses([{ ...plain, mask: {} }, { ...plain, clip: true }, { ...plain, clip: true }, { ...plain, lockAlpha: true }, { blend: 'exclusion' }]);
  assert.equal(losses.length, 4);
  assert.match(oraLosses([plain], '#ffffff').at(-1), /background color/);
  assert.deepEqual(oraLosses([plain], null), []);
  const inside = { ...plain, group: 'g' }, group = opacity => [{ id: 'g', opacity }];
  assert.match(oraLosses([inside, inside], null, group(.5)).join(), /a group that is not fully opaque/);
  assert.match(oraLosses([{ ...inside, blend: 'multiply' }], null, group(.5)).join(), /a group that is not fully opaque/);
  assert.deepEqual(oraLosses([inside, plain], null, group(.5)), []);
  assert.deepEqual(oraLosses([inside, { ...inside, blend: 'multiply' }], null, group(1)), []);
  assert.match(oraLosses([{ ...plain, tag: 'red' }]).join(), /Color tags/);
  assert.match(oraLosses([plain], null, [{ tag: 'red' }]).join(), /Color tags/);
  assert.match(losses[0], /1 layer mask is/); assert.match(losses[1], /2 layers are not kept/); assert.match(losses[2], /Alpha lock/); assert.match(losses[3], /Exclusion/);
});

test('XML with entity declarations, doctypes, CDATA or unknown entities is refused', () => {
  const billion = '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;">]><image w="1" h="1" a="&lol2;"/>';
  assert.throws(() => parseXml(billion), /not allowed/);
  assert.throws(() => parseXml('<image a="&xxe;"/>'), /entity/);
  assert.throws(() => parseXml('<image><![CDATA[x]]></image>'), /not allowed/);
  assert.throws(() => parseXml('<image><?php x ?></image>'), /not allowed/);
  assert.throws(() => parseXml('<image a="&#0;"/>'), /valid XML/);
  assert.throws(() => parseXml('<image><a></image>'), /valid XML/);
  assert.throws(() => parseXml('<a/><b/>'), /valid XML/);
  assert.equal(parseXml('<image a="&lt;&#x41;&#66;&amp;"/>').attributes.a, '<AB&');
});

test('damaged and hostile archives give a message', async () => {
  const base = oraOf(stackXml(layerXml)), good = await readOra(base, { admit });
  assert.equal(good.layers.length, 1);
  await refuses(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]), /not an OpenRaster/);
  await refuses(base.subarray(0, base.length >> 1), /not an OpenRaster|damaged/);
  await refuses(oraOf(stackXml(layerXml), undefined, { name: 'mimetype', data: text('image/png') }), /not an OpenRaster/);
  await refuses(writeZip([MIME]), /not an OpenRaster/);
  for (const name of ['../evil.png', '/abs.png', 'C:/x.png', 'a\\b.png', 'data/../../x.png', 'a//b.png', './a.png'])
    await refuses(oraOf(stackXml(layerXml), [{ name: 'data/a.png', data: png() }, { name, data: png() }]), /unsafe file name/);
  await refuses(oraOf(stackXml(layerXml), [{ name: 'data/a.png', data: png() }, { name: 'data/a.png', data: png() }]), /twice/);
  await refuses(oraOf(stackXml(layerXml), Array.from({ length: 1100 }, (_, i) => ({ name: `data/x${i}.png`, data: new Uint8Array(1) }))), /more than 1024/);
  await refuses(oraOf(stackXml(layerXml)), /more than the file size limit/, { maxBytes: 20 });
  await refuses(oraOf(stackXml(layerXml, 'w="0" h="4"')), /Images must fit|picture size/);
  await refuses(oraOf(stackXml(layerXml, 'w="70000" h="70000"')), /Images must fit/);
  await refuses(oraOf(stackXml(layerXml, 'w="x" h="4"')), /picture size/);
  await refuses(oraOf('<image w="1" h="1"/>'), /no layers/);
  await refuses(oraOf('<stack/>'), /does not start with an image/);
  await refuses(oraOf(stackXml('<!DOCTYPE x>' + layerXml)), /not allowed/);
  await refuses(oraOf(stackXml('<layer name="A" src="data/a.png" opacity="abc"/>')), /opacity/);
  await refuses(oraOf(stackXml('<layer name="A" src="data/a.png" visibility="maybe"/>')), /visibility/);
  await refuses(oraOf(stackXml('<layer name="A" src="data/a.png" x="99999999999"/>')), /out of range/);
  await refuses(oraOf(stackXml('<layer name="A" src="../a.png"/>')), /cannot use/);
  await refuses(oraOf(stackXml('<layer name="A" src="data/missing.png"/>')), /lacks a picture/);
  await refuses(oraOf(stackXml('<layer name="A" src="data/a.svg"/>'), [{ name: 'data/a.svg', data: text('<svg/>') }]), /not a PNG/);
  await refuses(oraOf(stackXml(layerXml), [{ name: 'data/a.png', data: text('not a png at all, just text') }]), /not a PNG/);
  await refuses(oraOf(stackXml(layerXml), [{ name: 'data/a.png', data: png(70000, 70000) }]), /Images must fit/);
  await refuses(oraOf(stackXml('<stack>'.repeat(40) + layerXml + '</stack>'.repeat(40))), /nested too deeply/);
  await refuses(oraOf(stackXml(layerXml.repeat(9000))), /too large/);
  await refuses(oraOf(`<image w="1" h="1">${' '.repeat(2 * 1024 * 1024 + 1)}</image>`), /too large/);
});

test('entries whose sizes, checksums, flags or positions lie are refused', async () => {
  const stored = oraOf(stackXml(layerXml));
  const central = (bytes, name) => { const view = new DataView(bytes.buffer, bytes.byteOffset); for (let at = bytes.length - 22; at >= 0; at--) if (view.getUint32(at, true) === 0x06054b50) { let p = view.getUint32(at + 16, true); for (;;) { if (view.getUint32(p, true) !== 0x02014b50) break; const length = view.getUint16(p + 28, true); if (new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + length)) === name) return p; p += 46 + length + view.getUint16(p + 30, true) + view.getUint16(p + 32, true); } } throw new Error('no entry'); };
  const copy = () => stored.slice(), dataAt = bytes => { const view = new DataView(bytes.buffer); const p = central(bytes, 'data/a.png'), local = view.getUint32(p + 42, true); return local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true); };
  const flipped = copy(); flipped[dataAt(flipped) + 20] ^= 255;
  await refuses(flipped, /damaged/);
  const encrypted = copy(); encrypted[central(encrypted, 'data/a.png') + 8] |= 1;
  await refuses(encrypted, /encrypted/);
  const overlapping = copy(), view = new DataView(overlapping.buffer);
  view.setUint32(central(overlapping, 'mergedimage.png') + 42, view.getUint32(central(overlapping, 'data/a.png') + 42, true), true);
  await refuses(overlapping, /overlapping|damaged/);
  const zip64 = copy(); new DataView(zip64.buffer).setUint16(zip64.length - 22 + 10, 0xffff, true);
  await refuses(zip64, /Zip64|damaged/);
  const unknownMethod = copy(); new DataView(unknownMethod.buffer).setUint16(central(unknownMethod, 'data/a.png') + 10, 99, true);
  await refuses(unknownMethod, /compression method/);
  const sizeLie = copy(); new DataView(sizeLie.buffer).setUint32(central(sizeLie, 'data/a.png') + 24, 5, true);
  await refuses(sizeLie, /damaged/);
  // A deflated entry that holds more than the directory says it does.
  const real = fixture('ora-independent.ora'), bomb = real.slice(), bombView = new DataView(bomb.buffer);
  bombView.setUint32(central(bomb, 'data/base.png') + 24, 10, true);
  await refuses(bomb, /damaged/);
  // An archive that claims a huge unpacked size is refused by the limit and nothing is inflated.
  const huge = real.slice(); new DataView(huge.buffer).setUint32(central(huge, 'data/base.png') + 24, 2 ** 31, true);
  await refuses(huge, /more than the file size limit/, { maxBytes: 1024 ** 3 });
});

test('what opens differently from the file is reported, and a file that opens as written reports nothing', async () => {
  const notes = async (body, files) => (await readOra(oraOf(stackXml(body), files), { admit })).notes;
  const two = [{ name: 'data/a.png', data: png() }, { name: 'data/b.png', data: png() }];
  const layerB = '<layer name="B" src="data/b.png"/>';
  assert.deepEqual(await notes(layerXml), []);
  assert.deepEqual(await notes('<layer name="A" src="data/a.png" composite-op="svg:dst-in"/>'), ['a blend mode this editor does not have read as Normal']);
  assert.deepEqual(await notes(`<layer name="A" src="data/a.png" composite-op="svg:dst-in"/><layer name="B" src="data/b.png" composite-op="vendor:x"/>`, two), ['2 blend modes this editor does not have read as Normal']);
  assert.deepEqual(await notes(`<stack isolation="auto" opacity="0.5"><stack opacity="0.5">${layerXml}${layerB}</stack></stack>`, two), ['the opacity of nested stacks was applied to their layers one by one']);
  assert.deepEqual(await notes(`<stack opacity="0.5"><stack opacity="0.5">${layerXml}</stack></stack>`), []);
  assert.deepEqual(await notes(`<stack composite-op="svg:multiply">${layerXml}</stack>`), ['blend modes on stacks were dropped']);
  assert.deepEqual(await notes(`<stack composite-op="svg:src-over">${layerXml}</stack>`), []);
  // A group is blended as one picture unless its isolation is auto. Here its layers blend one by one.
  const apart = ['groups that were blended as one picture now blend layer by layer'], blended = '<layer name="B" src="data/b.png" composite-op="svg:multiply"/>';
  assert.deepEqual(await notes(`<stack opacity="0.5">${layerXml}${layerB}</stack>`, two), apart);
  assert.deepEqual(await readOra(fixture('ora-independent.ora'), { admit }).then(ora => ora.notes), apart);
  assert.deepEqual(await notes(`<stack isolation="isolate">${layerXml}${blended}</stack>`, two), apart);
  assert.deepEqual(await notes(`<stack isolation="auto">${layerXml}${blended}</stack>`, two), []);
  assert.deepEqual(await notes(`<stack>${layerXml}${layerB}</stack>`, two), []);
  assert.deepEqual((await readOra(oraOf(stackXml(layerXml)), { admit, maxLayers: 0 })).notes, ['it has more layers than this document can hold, so it opened as one picture']);
});

test('the checksum matches zlib, whole and in pauses', async () => {
  const { crc32: zlibCrc } = await import('node:zlib');
  const data = new Uint8Array(9 * 1024 * 1024 + 5); for (let i = 0; i < data.length; i++) data[i] = i * 31 + (i >> 9) & 255;
  for (const size of [0, 1, 7, 8, 9, 1000]) assert.equal(crc32(data.subarray(0, size)), zlibCrc(data.subarray(0, size)));
  let pauses = 0;
  assert.equal(await crc32Async(data, async () => { pauses++; }), zlibCrc(data));
  assert.equal(crc32(data), zlibCrc(data));
  assert.equal(pauses, 2);
});
