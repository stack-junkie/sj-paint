import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { color, parseList, loose, appendRows, shades, expand } from '../src/palette.js';
import { importPalette, serializePalette } from '../src/palette-import.js';
import { histogram } from '../src/palette-extract.js';
import { SJ_BRUSHES, BRUSH_TIPS, BRUSH_TEXTURES, normalizeBrush, searchBrushes } from '../src/sj-brushes.js';

const read = (data, ext = 'json') => importPalette(new File([data], 'sample.' + ext));

function zip(text) {
  const data = Buffer.from(text),
    body = deflateRawSync(data),
    name = Buffer.from('colors.json');
  const local = Buffer.alloc(30),
    central = Buffer.alloc(46),
    end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc32(data), 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  central.writeUInt32LE(0x02014b50);
  local.copy(central, 6, 4);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + body.length, 16);
  return Buffer.concat([local, name, body, central, name, end]);
}

test('ZIP import preserves ordered families, off-center bases and provenance across expansion and export', async () => {
  const text = JSON.stringify({
    colorSpace: 'sRGB',
    core: { green: { hex: '#009900', ramp: ['#008800', '#009900', '#00AA00', '#00BB00'] } },
    semanticTokens: { grass: '#009900' },
  });
  const kit = await read(zip(text), 'zip');
  assert.equal(kit.rows[0].base, 1);
  const row = expand(kit.rows[0], 2);
  assert.equal(row.base, 3);
  assert.equal(row.colors.length, 10);
  assert.deepEqual(
    row.colors.filter((v, i) => i % 3 === 0),
    kit.rows[0].colors
  );
  const restored = await read(serializePalette(kit));
  assert.deepEqual(restored.rows[0].colors, kit.rows[0].colors);
  assert.deepEqual(restored.metadata, kit.metadata);
  const bytes = zip(text);
  bytes[42] ^= 2;
  await assert.rejects(read(bytes, 'zip'));
  await assert.rejects(read('{}'));
});

test('import and validate loose colors and names', async () => {
  const input = parseList('Ocean Blue #ABC\n00ff00, rgb(255, 0, 0)');
  assert.deepEqual([...input.colors], [0xaabbcc, 65280, 16711680]);
  assert.equal(input.labels[0], 'Ocean Blue');
  assert.throws(() => parseList('#fff, #nope'));
  assert.throws(() => color('rgb(300,0,0)'));
  const css = await read(':root {--blue: #ABC; --blue-1: #aabbcc; --red: rgb(255, 0, 0);}', 'css');
  assert.deepEqual([...css.rows[0].colors], [0xaabbcc, 0xff0000]);
  const gpl = await read('GIMP Palette\nName: Moss\n0 85 0\tDeep green', 'gpl');
  assert.deepEqual([...gpl.rows[0].colors], [0x005500]);
  assert.equal(gpl.rows[0].labels[0], 'Deep green');
  assert.equal(appendRows([input], [loose([0xff0000, 0x00ff00])]).length, 1);
});

test('shade generation preserves the input even near black or white', () => {
  for (const v of [0, 0xffffff, 1, 0xb30000, 0x00ffff, 0x334455]) {
    const row = shades(v, 'Base', 6, 4, 0.4);
    assert.equal(row.colors[row.base], v);
    assert.equal(new Set(row.colors).size, row.colors.length);
  }
});
test('strips accumulate, transparency is skipped and exact colors stay distinct', () => {
  for (const exact of [false, true]) {
    const bins = histogram(exact);
    bins.add([16, 16, 16, 255, 17, 17, 17, 255, 0, 255, 0, 0]);
    bins.add([17, 17, 17, 128, 0, 0, 255, 255]);
    const all = bins.result(100);
    assert.equal(all.length, exact ? 3 : 2);
    assert.ok(all.includes(0xff));
    if (exact) assert.deepEqual([...bins.result(1)], [0x111111]);
  }
});
test('library includes normalized searchable brushes and distinct options', () => {
  assert.equal(SJ_BRUSHES.length, 154);
  assert.equal(new Set(SJ_BRUSHES.map(b => b.id)).size, 154);
  for (const b of SJ_BRUSHES) assert.deepEqual(normalizeBrush(b), b);
  for (const pairs of [BRUSH_TIPS, BRUSH_TEXTURES]) assert.equal(new Set(pairs.map(p => p[0])).size, pairs.length);
  assert.equal(searchBrushes(SJ_BRUSHES, 'garden fern')[0].tip, 'fern');
});
