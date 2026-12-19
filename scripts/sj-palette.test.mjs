import { nearEdge, splitSizes } from '../src/panel-layout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { color, parseList, loose, appendRows, shades, expand, moveSwatch, shadePreview, insertShades, removeSwatches } from '../src/palette.js';
import { importPalette, serializePalette } from '../src/palette-import.js';
import { histogram } from '../src/palette-extract.js';
import { detectSwatches, swatchRows } from '../src/palette-swatches.js';
import { brushKind, LEGACY_SET } from '../src/brush-types.js';
import { BRUSH_SETS } from '../src/brush-sets/index.js';
import { SJ_BRUSHES, BRUSH_TIPS, BRUSH_TEXTURES, normalizeBrush, searchBrushes } from '../src/sj-brushes.js';

const read = (data, ext = 'json') => importPalette(new File([data], 'sample.' + ext));

test('Swatch detection separates touching fills, ignores text strokes and keeps a repeated grid over its summary', async () => {
  const data = new Uint8ClampedArray(160 * 120 * 4);
  const rect = (x, y, w, h, red) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++)
      data.set([red, 42, 21, 255], 4 * (j * 160 + i));
  };
  rect(0, 0, 90, 36, 80);
  rect(90, 0, 70, 36, 160);
  rect(6, 42, 2, 10, 190);
  rect(14, 55, 36, 20, 202);
  rect(64, 57, 32, 16, 80);
  rect(110, 55, 36, 20, 45);
  rect(14, 94, 36, 20, 240);
  rect(62, 94, 36, 20, 160);
  rect(110, 94, 36, 20, 45);
  const items = detectSwatches(data, 160, 120);
  const rows = swatchRows(items, true);
  assert.deepEqual(rows.map(row => Array.from(row.colors, v => v >> 16)), [[202, 80, 45], [240, 160, 45]]);
  assert.deepEqual(rows.map(row => row.base), [1, -1]);
  const imported = await read(serializePalette({ name: 'Grid', rows }));
  assert.ok(imported.rows.every(row => row.keepRow));
  assert.equal(expand(imported.rows[1], 1).keepRow, true);
  items[1].excluded = true;
  assert.equal(swatchRows(items, true)[0].base, -1);
  assert.deepEqual(Array.from(swatchRows(items, false)[0].colors, v => v >> 16), [202, 45, 240, 160, 45]);
});

test('Circles, transparent selections and manual additions use visible colors in position order', () => {
  const data = new Uint8ClampedArray(90 * 40 * 4);
  assert.deepEqual(detectSwatches(data, 90, 40), []);
  for (let i = 0; i < 90 * 40; i++) {
    if (Math.hypot(i % 90 - 65, Math.floor(i / 90) - 20) <= 14) data.set([22, 33, 44, 255], i * 4);
  }
  const items = detectSwatches(data, 90, 40);
  assert.equal(items.length, 1);
  assert.ok(items[0].circle);
  items.push({ x: 15, y: 21, h: 8, w: 8, color: 0x123456 });
  assert.deepEqual([...swatchRows(items, true)[0].colors], [0x123456, 0x16212c]);
  items.forEach(item => item.excluded = true);
  assert.deepEqual(swatchRows(items, true), []);
  data.fill(255);
  assert.deepEqual(detectSwatches(data, 90, 40), []);
});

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

const channels = v => [v >> 16, (v >> 8) & 255, v & 255];
const strength = v => Math.max(...channels(v)) - Math.min(...channels(v));
const ruby = 0x8d2d48, teal = 0x9cc8be, blue = 0x3b82f6;

test('lighter shades fade toward white and are never stronger than the original', () => {
  for (const v of [ruby, teal, blue]) {
    const row = shades(v, 'Base', 0, 10, 1);
    for (const light of row.colors) assert.ok(strength(light) <= strength(v), light.toString(16));
  }
});

test('darker shades keep the balance of red, green and blue, like the color in less light', () => {
  const light = v => channels(v).map(c => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  for (const v of [ruby, teal, blue]) {
    const full = light(v), top = full.indexOf(Math.max(...full));
    for (const dark of shades(v, 'Base', 10, 0, 0.3).colors) {
      const dim = light(dark);
      full.forEach((c, i) => assert.ok(Math.abs(dim[i] / dim[top] - c / full[top]) < 0.03, dark.toString(16)));
    }
  }
});

test('a wide range stops at a tint of the color, and grays still reach black and white', () => {
  for (const v of [ruby, teal, blue]) {
    const { colors } = shades(v, 'Base', 10, 10, 1);
    assert.equal(colors.length, 21);
    for (const end of [colors[0], colors[20]]) assert.ok(strength(end) >= 4, end.toString(16));
  }
  const gray = shades(0x808080, 'Base', 10, 10, 1).colors;
  assert.deepEqual([gray[0], gray.at(-1)], [0, 0xffffff]);
  assert.deepEqual([...shades(0xffffff, 'Base', 0, 4, 1).colors], [0xffffff]);
  assert.deepEqual([...shades(0, 'Base', 4, 0, 1).colors], [0]);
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
  assert.equal(SJ_BRUSHES.filter(b => brushKind(b).set === LEGACY_SET).length, 219);
  assert.equal(SJ_BRUSHES.length, 219 + Object.values(BRUSH_SETS).reduce((sum, rows) => sum + rows.length, 0));
  assert.equal(new Set(SJ_BRUSHES.map(b => b.id)).size, SJ_BRUSHES.length);
  for (const b of SJ_BRUSHES) assert.deepEqual(normalizeBrush(b), b);
  for (const pairs of [BRUSH_TIPS, BRUSH_TEXTURES]) assert.equal(new Set(pairs.map(p => p[0])).size, pairs.length);
  assert.equal(searchBrushes(SJ_BRUSHES, 'garden fern')[0].tip, 'fern');
});

test('dragging preserves swatch labels, originals and the undo snapshot',()=>{
  const rows=[{...loose([1,2,3],['a','b','c']),base:1},loose([4])];
  const moved=moveSwatch(rows,[0,1],[0,2]);
  assert.deepEqual([...moved[0].colors],[1,3,2]);
  assert.equal(moved[0].base,2);
  assert.deepEqual(moved[0].labels,['a','c','b']);
  assert.deepEqual([...rows[0].colors],[1,2,3]);
  const between=moveSwatch(rows,[0,0],[1,0]);
  assert.deepEqual([...between[1].colors],[1,4]);
  assert.equal(between[0].base,0);
  assert.equal(between[1].labels[0],'a');
  assert.equal(moveSwatch(rows,[0,1])[0].base,-1);
  assert.equal(moveSwatch(rows,[1,0]).length,1);
});

test('the swatch window snaps to the nearest workspace edge and floats in the middle',()=>{
  const bounds={left:0,top:200,right:800,bottom:600};
  assert.deepEqual([[0,400],[790,400],[420,210],[420,590],[300,350]].map(([x,y])=>nearEdge(x,y,bounds)),
    ['left','right','top','bottom','float']);
});

test('panel dividers preserve shared space and leave both panes reachable',()=>{
  assert.deepEqual(splitSizes(200,300,40,90),[240,260]);
  assert.deepEqual(splitSizes(200,300,800,90),[410,90]);
  assert.deepEqual(splitSizes(200,300,-800,90),[90,410]);
  assert.deepEqual(splitSizes(60,60,90,90),[60,60]);
});

test('adding shades keeps the source in place once and repeated settings add nothing',()=>{
  const rows=[loose([1,0xB34D65,3],['left','Ruby','right'])], positions=[[0,1]];
  const plan=shadePreview(rows,positions)(2,2,.2);
  assert.equal(plan.count,4);
  const {rows:saved,focus}=insertShades(rows,positions,plan.families);
  assert.deepEqual(focus,[1,2]);
  assert.equal(saved[1].colors[saved[1].base],0xB34D65);
  assert.equal(saved[1].name,'Ruby');
  assert.equal(saved[2].labels[0],'right');
  assert.equal(new Set(saved.flatMap(row=>[...row.colors])).size,7);
  assert.equal(shadePreview(saved,[focus])(2,2,.2).count,0);
  const extra=shadePreview(saved,[focus])(2,2,.3);
  const more=insertShades(saved,[focus],extra.families);
  assert.equal(more.rows[1].colors[more.rows[1].base],0xB34D65);
  assert.deepEqual([...rows[0].colors],[1,0xB34D65,3]);
});
test('batch deletion targets checked addresses and keeps original markers aligned',()=>{
  const rows=[{...loose([1,2,3],['a','b','c']),base:1},loose([1])];
  const result=removeSwatches(rows,new Set(['0,0','1,0']));
  assert.equal(result.length,1);
  assert.equal(result[0].base,0);
  assert.deepEqual([...result[0].colors],[2,3]);
  assert.deepEqual(result[0].labels,['b','c']);
  assert.equal(rows[0].base,1);
});

test('A long damaged CSS file imports in linear time', async () => {
  const started = performance.now();
  await assert.rejects(read('a'.repeat(80000), 'css'), /no supported colors/);
  assert.ok(performance.now() - started < 1000);
  for (const open of ['/*', 'a:rgb(']) {
    const begun = performance.now();
    await assert.rejects(read(open.repeat(100000), 'css'), /no supported colors/);
    assert.ok(performance.now() - begun < 1000, open);
  }
  const imported = await read('--accent-1: #ff0000;\n' + 'b-'.repeat(20000) + '\n.x { color-key: rgb(0, 128, 0) }', 'css');
  assert.deepEqual(Array.from(imported.rows[0].colors, v => v >> 16 & 255), [255, 0]);
});
