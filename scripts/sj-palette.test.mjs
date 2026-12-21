import { nearEdge, splitSizes } from '../src/panel-layout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { color, parseList, loose, appendRows, shades, expand, moveSwatch, shadePreview, insertShades, removeSwatches, addColor, addSlot, EMPTY, matchingColors, MATCHING_SETS, lab, total } from '../src/palette.js';
import { sortByColor, keepOrder } from '../src/palette-order.js';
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

const signature = {
  black: '000000 010203 0B0E14 12151C 191C24 20242C 292E37 333842 3D434D 474D58 525864 5D6470 686F7D 737B89 7E8796 8A93A3 969EAD A2A9B7 AEB5C0 BAC0CA C7CCD4 D3D7DF E0E3E9 EDEFF3 FFFFFF',
  ruby: '17050A 240A13 320E19 411220 4E1526 5B192C 681C32 742239 802741 8D2D48 9A3851 A6425B B34D65 BD586F C7657A CF7285 D77F90 DF8C9C E59AA7 EBA8B3 F0B6C0 F5C5CC F9D3D9 FCE2E6 FEF2F3',
  teal: '050D0C 0A1715 10211F 172B28 1F3532 273F3C 2F4A46 36534F 3D5C57 446660 4B6F69 537972 5A837C 628D85 6B978E 75A098 7FAAA1 88B4AB 92BEB4 9CC8BE AAD1C8 B8D9D1 C6E2DB D8EEE8 EDF8F5',
  blue: '050B18 091224 0E1A30 112240 142A51 173263 1A3A75 1E4284 224B94 2654A3 2A5DB3 2E66C4 326FD4 3778E5 3B82F6 4D8EF9 5E9AFB 6FA5FD 7FB0FF 91BBFF A3C6FF B5D1FF C9DDFF DCE9FF F0F5FF',
};
const listed = text => text.split(' ').map(digits => parseInt(digits, 16));

test('sorting by color gathers the shades of each color, grays first, dark to light', () => {
  const rows = Object.values(signature).map(listed);
  const shuffled = rows.flat().map((v, i) => [(i * 37) % 100, v]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]);
  const sorted = sortByColor([loose(shuffled)]);
  assert.deepEqual(sorted.map(row => [...row.colors]), rows);
  assert.ok(sorted.every(row => row.base === -1 && !row.name && !row.keepRow));
  assert.deepEqual(sortByColor(sorted), sorted);
});

test('sorting by color keeps families and kept rows whole, with their names, labels and original', () => {
  const rows = [
    { name: 'Sky', base: 1, colors: Uint32Array.from(listed('91BBFF 3B82F6 0E1A30')) },
    loose(listed('00AA00 8D2D48 240A13'), ['Leaf', '', 'Wine']),
    { name: '', base: -1, keepRow: true, colors: Uint32Array.from(listed('FFFFFF 000000')) },
  ];
  const sorted = sortByColor(rows);
  assert.deepEqual(sorted.map(row => [...row.colors]), ['000000 FFFFFF', '240A13 8D2D48', '00AA00', '0E1A30 3B82F6 91BBFF'].map(listed));
  assert.deepEqual(sorted[1].labels, ['Wine', '']);
  assert.deepEqual([sorted[3].name, sorted[3].base, sorted[0].keepRow], ['Sky', 1, true]);
  assert.deepEqual([...rows[0].colors], listed('91BBFF 3B82F6 0E1A30'));
  assert.deepEqual(sortByColor(sorted), sorted);
});

test('reds on both sides of the color circle stay together and a full rainbow runs from reds to pinks', () => {
  assert.equal(sortByColor([loose(listed('FF4FC3 FF33DD 3B82F6'))]).length, 2);
  const firsts = sortByColor([loose(listed('FF66EE 8A2BE2 0060FF 00B050 FFE000 FF0000 808080'))]).map(row => row.colors[0]);
  assert.deepEqual(firsts, listed('808080 FF0000 FFE000 00B050 0060FF 8A2BE2 FF66EE'));
  const many = Array.from({ length: 5000 }, (_, i) => (i * 99991) % 0x1000000);
  const back = sortByColor([loose(many)]).flatMap(row => [...row.colors]);
  assert.deepEqual(back.sort((a, b) => a - b), many.sort((a, b) => a - b));
});

test('a custom order survives removed and added swatches', () => {
  const arranged = [loose(listed('0000FF FF0000')), { name: '', base: 0, keepRow: true, colors: Uint32Array.from(listed('00FF00 FFFFFF')) }];
  const kept = keepOrder(arranged, [loose(listed('FF0000 00FF00 0000FF')), loose(listed('FFFFFF 123456'), ['', 'New'])]);
  assert.deepEqual(kept.map(row => [...row.colors]), ['0000FF FF0000', '00FF00 FFFFFF 123456'].map(listed));
  assert.equal(kept[1].base, 0);
  assert.equal(kept[1].labels[2], 'New');
  const fewer = keepOrder(kept, [loose(listed('FFFFFF 0000FF FF0000'))]);
  assert.deepEqual(fewer.map(row => [...row.colors]), ['0000FF FF0000', 'FFFFFF'].map(listed));
  assert.equal(fewer[1].base, -1);
  assert.deepEqual(keepOrder([], [loose([5])]).map(row => [...row.colors]), [[5]]);
});

test('a picked color goes to the end of the loose colors, and one the palette has is not added again', () => {
  const rows = [loose(listed('0000FF FF0000'), ['Sea', 'Rose'])];
  const first = addColor(rows, 0x00ff00);
  assert.deepEqual([first.rows.length, ...first.rows[0].colors], [1, ...listed('0000FF FF0000 00FF00')]);
  assert.deepEqual([first.focus, first.rows[0].labels.slice(0, 2)], [[0, 2], ['Sea', 'Rose']]);
  assert.deepEqual([...rows[0].colors], listed('0000FF FF0000'));
  assert.equal(addColor(first.rows, 0xff0000), null);
  assert.deepEqual(addColor([], 5).focus, [0, 0]);
});

test('a picked color never joins a shade family, a kept row or a named group', () => {
  for (const row of [{ ...loose([1, 2]), base: 0 }, { ...loose([1, 2]), keepRow: true }, loose([1, 2], [], 'Moss')]) {
    const { rows, focus } = addColor([row], 3);
    assert.equal(rows[0], row);
    assert.deepEqual([[...rows[1].colors], focus], [[3], [1, 0]]);
  }
});

// The hues of CSS Color 4 for oklch(): red 29.23, lime 142.5, blue 264.05, and the ones each set asks for.
test('complementary, analogous and triadic colors have the expected hues at the lightness of the color', () => {
  const hue = v => ((Math.atan2(lab(v)[2], lab(v)[1]) * 180) / Math.PI + 360) % 360;
  const wanted = {
    complementary: { 0xff0000: [209.23], 0x00ff00: [322.5], 0x0000ff: [84.05] },
    analogous: { 0xff0000: [359.23, 59.23], 0x00ff00: [112.5, 172.5], 0x0000ff: [234.05, 294.05] },
    triadic: { 0xff0000: [149.23, 269.23], 0x00ff00: [262.5, 22.5], 0x0000ff: [24.05, 144.05] },
  };
  assert.deepEqual(MATCHING_SETS.map(({ id }) => id), Object.keys(wanted));
  for (const { id, turns } of MATCHING_SETS) for (const [value, hues] of Object.entries(wanted[id])) {
    const found = matchingColors(Number(value), turns);
    assert.equal(found.length, hues.length);
    found.forEach((v, i) => {
      const off = Math.abs(((hue(v) - hues[i] + 540) % 360) - 180);
      assert.ok(off < 1.5, `${id} of ${Number(value).toString(16)}: ${v.toString(16)} is ${off} degrees off`);
      assert.ok(Math.abs(lab(v)[0] - lab(Number(value))[0]) < 0.005, v.toString(16));
    });
  }
});

test('a gray goes with itself', () => {
  for (let n = 0; n < 256; n++) for (const { turns } of MATCHING_SETS)
    assert.deepEqual(matchingColors(n * 0x010101, turns), turns.map(() => n * 0x010101));
});

const _ = EMPTY;
test('an empty slot goes after a swatch, is no color and can be moved and deleted like one', () => {
  const rows = [{ ...loose([1, 2, 3], ['a', 'b', 'c']), base: 2 }, loose([4])];
  const { rows: added, focus } = addSlot(rows, [0, 1]);
  assert.deepEqual([[...added[0].colors], focus, added[0].base, added[0].labels], [[1, 2, _, 3], [0, 2], 3, ['a', 'b', '', 'c']]);
  assert.deepEqual([total(added), [...rows[0].colors]], [4, [1, 2, 3]]);
  assert.deepEqual([...moveSwatch(added, [0, 2], [0, 0])[0].colors], [_, 1, 2, 3]);
  assert.deepEqual([...removeSwatches(added, ['0,2'])[0].colors], [1, 2, 3]);
  assert.deepEqual([...addColor([loose([1, _])], 2).rows[0].colors], [1, _, 2]);
});

test('adding colors keeps empty slots and never takes one for a duplicate', () => {
  const rows = appendRows([loose([1, _, 2])], [loose([2, _, 3, _, 4]), loose([1, _])]);
  assert.deepEqual(rows.map(row => [...row.colors]), [[1, _, 2], [_, 3, _, 4]]);
});

test('empty slots keep their groups apart when the palette is sorted by color', () => {
  const marked = text => text.split(' ').map(digits => (digits === '_' ? _ : parseInt(digits, 16)));
  const rows = [loose(marked('FFFFFF 8D2D48 _ 91BBFF'), ['', 'Ruby', '', '']), loose(marked('000000 0E1A30 240A13 _ _ 00AA00 FF0000'))];
  const sorted = sortByColor(rows);
  assert.deepEqual(sorted.map(row => [...row.colors]), ['FFFFFF', '8D2D48 _', '000000', '240A13', '0E1A30 91BBFF _ _', 'FF0000', '00AA00'].map(marked));
  assert.equal(sorted[1].labels[0], 'Ruby');
  assert.deepEqual(sortByColor(sorted), sorted);
  const family = { name: 'Sky', base: 1, colors: Uint32Array.from(marked('91BBFF 3B82F6 _ FFFFFF 0E1A30')) };
  const [whole, slot, end] = sortByColor([family, loose(marked('_ FF0000'))]);
  assert.deepEqual([[...whole.colors], whole.base, whole.name], [marked('3B82F6 91BBFF _ 0E1A30 FFFFFF'), 0, 'Sky']);
  assert.deepEqual([[...slot.colors], [...end.colors]], [[_], [0xff0000]]);
  assert.deepEqual([...sortByColor([{ ...loose([_, _]), keepRow: true }])[0].colors], [_, _]);
  assert.deepEqual(keepOrder([loose([2, _, 1])], [loose([1, _, 2])]).map(row => [...row.colors]), [[2, _, 1]]);
});

test('shades and filled gaps leave empty slots where they are', () => {
  const row = { ...loose([0, 0x808080, _, 0xffffff]), base: 1 };
  const filled = expand(row, 1);
  assert.deepEqual([filled.colors.length, filled.colors[3], filled.colors[4], filled.base], [5, _, 0xffffff, 2]);
  const rows = [loose([0xb34d65, _, 5])], plan = shadePreview(rows, [[0, 0]])(1, 1, 0.2);
  assert.deepEqual([...insertShades(rows, [[0, 0]], plan.families).rows[1].colors], [_, 5]);
});

test('empty slots survive export and import, and palettes without them read as before', async () => {
  const rows = [{ ...loose([1, _, 2], ['a', '', 'b']), base: 2 }, loose([_])];
  const back = await read(serializePalette({ name: 'Slots', rows }));
  assert.deepEqual(back.rows.map(row => [...row.colors]), [[1, _, 2], [_]]);
  assert.deepEqual([back.rows[0].base, back.rows[0].labels], [2, ['a', '', 'b']]);
  assert.deepEqual([...(await read('{"name":"Old","rows":[{"name":"","colors":[1,2],"base":-1}]}')).rows[0].colors], [1, 2]);
  await assert.rejects(read('{"rows":[{"colors":[1,null],"base":1}]}'));
  await assert.rejects(read('[1,null]'));
});
