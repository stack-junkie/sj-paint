import test from 'node:test';
import assert from 'node:assert/strict';
import { BRUSH_FAMILIES, BRUSH_TYPES, LEGACY_SET } from '../src/brush-types.js';
import { SJ_BRUSHES, normalizeBrush } from '../src/sj-brushes.js';
import { LIBRARY_ENTRIES, PIXEL_PEN, RECENT_BRUSHES, PREVIEW_SIZE, libraryView, brushInfo, loadLibraryView, saveLibraryView, nextCell, previewLayout, loadPreviewSize, savePreviewSize } from '../src/brush-picker.js';
import { brushKind } from '../src/brush-types.js';

const mine = normalizeBrush({ id: 'custom-1', label: 'My stars', group: 'Custom' });
const all = [...SJ_BRUSHES, mine];
const view = options => libraryView({ brushes: all, ...options });
const ids = shown => shown.items.map(item => item.id);
const count = (shown, entry) => shown.entries.find(e => e.id === entry).count;
const builtIn = SJ_BRUSHES.map(brush => brush.id).sort();

test('The left list is All brushes, Favorites, Recent, Custom, the eight families, then the Legacy set', () => {
  assert.deepEqual(LIBRARY_ENTRIES.map(entry => entry.label), ['All brushes', 'Favorites', 'Recent', 'Custom', ...BRUSH_FAMILIES, LEGACY_SET]);
  assert.deepEqual(view({}).entries.map(entry => entry.id), LIBRARY_ENTRIES.map(entry => entry.id));
});

test('All brushes shows every built-in brush once, the custom brushes and Pixel pen', () => {
  const shown = view({});
  assert.equal(shown.entry, 'all');
  assert.deepEqual(ids(shown).filter(id => id !== 'custom-1' && id !== 'pixel-pen').sort(), builtIn);
  assert.ok(ids(shown).includes('custom-1') && ids(shown).includes('pixel-pen'));
  assert.equal(new Set(ids(shown)).size, shown.items.length);
  assert.equal(count(shown, 'all'), shown.items.length);
});

test('All brushes and the Legacy set are split under family headings, with Custom first', () => {
  assert.deepEqual(view({}).sections.map(section => section.heading), ['Custom', ...BRUSH_FAMILIES]);
  assert.deepEqual(view({ entry: 'legacy' }).sections.map(section => section.heading), BRUSH_FAMILIES);
  assert.deepEqual(view({ entry: 'Line' }).sections.map(section => section.heading), [null]);
});

test('Every built-in brush is under exactly one family, and the families hold nothing else but Pixel pen', () => {
  const seen = BRUSH_FAMILIES.flatMap(family => ids(view({ entry: family })));
  assert.deepEqual(seen.filter(id => id !== 'pixel-pen').sort(), builtIn);
  assert.deepEqual(seen.filter(id => id === 'pixel-pen'), ['pixel-pen']);
});

test('The Legacy set holds every built-in brush and nothing else', () => {
  const shown = view({ entry: 'legacy' });
  assert.deepEqual(ids(shown).sort(), builtIn);
  assert.equal(count(shown, 'legacy'), SJ_BRUSHES.length);
});

test('Custom holds the custom brushes and says where they come from when empty', () => {
  assert.deepEqual(ids(view({ entry: 'custom' })), ['custom-1']);
  const empty = libraryView({ brushes: SJ_BRUSHES, entry: 'custom' });
  assert.deepEqual(empty.sections, []);
  assert.match(empty.note, /Edit brush/);
  assert.equal(count(empty, 'custom'), 0);
});

test('Favorites and Recent keep their own order and skip brushes that are gone', () => {
  const shown = view({ entry: 'favorites', favorites: ['stars', 'gone', 'ink-pen'], recent: ['chalk', 'custom-1', 'gone'] });
  assert.deepEqual(ids(shown), ['stars', 'ink-pen']);
  assert.equal(count(shown, 'favorites'), 2);
  assert.equal(count(shown, 'recent'), 2);
  assert.deepEqual(ids(view({ entry: 'recent', recent: ['chalk', 'custom-1', 'gone'] })), ['chalk', 'custom-1']);
  assert.match(view({ entry: 'favorites' }).note, /star/);
  assert.ok(view({ entry: 'recent' }).note);
});

test('Recent keeps 16 brushes', () => {
  assert.equal(RECENT_BRUSHES.max, 16);
});

test('A family shows a chip for All types and one for each of its types that has brushes', () => {
  const shown = view({ entry: 'Dry media' });
  assert.deepEqual(shown.chips.map(chip => [chip.label, chip.count]),
    [['All types', 9], ['Charcoal', 1], ['Chalk', 1], ['Oil pastel', 1], ['Soft pastel', 3], ['Wax crayon', 1], ['Chisel marker', 1], ['Felt marker', 1]]);
  assert.equal(shown.type, null);
  assert.equal(shown.items.length, 9);
});

test('A chip narrows the family to one type, and each brush is under exactly one type', () => {
  assert.deepEqual(ids(view({ entry: 'Dry media', type: 'Soft pastel' })), ['pastel', 'pastel-soft', 'pastel-hard']);
  for (const family of BRUSH_FAMILIES) {
    const whole = view({ entry: family });
    const byChip = whole.chips.filter(chip => chip.type).flatMap(chip => ids(view({ entry: family, type: chip.type })));
    assert.deepEqual([...byChip].sort(), [...ids(whole)].sort(), family);
    assert.equal(new Set(byChip).size, byChip.length, family);
  }
});

test('A type that is not among the chips is dropped', () => {
  assert.equal(view({ entry: 'Dry media', type: 'Graphite' }).type, null);
  assert.equal(view({ entry: 'all', type: 'Graphite' }).type, null);
  assert.equal(view({ entry: 'nowhere' }).entry, 'all');
});

test('Entries without a search or a family have no chips', () => {
  for (const entry of ['all', 'favorites', 'recent', 'custom', 'legacy']) assert.deepEqual(view({ entry, favorites: ['stars'] }).chips, [], entry);
});

test('A search looks across all families and shows chips for the types it found', () => {
  const shown = view({ text: 'haze' });
  assert.deepEqual(ids(shown), ['smoke', 'fog']);
  assert.deepEqual(shown.chips.map(chip => [chip.label, chip.count]), [['All types', 2], ['Smoke', 2]]);
  assert.deepEqual(shown.sections.map(section => section.heading), ['Motifs and place']);
  const pastels = view({ text: 'pastel' });
  assert.deepEqual(ids(pastels), ['pastel-oil', 'pastel', 'pastel-soft', 'pastel-hard']);
  assert.deepEqual(pastels.chips.slice(1).map(chip => chip.type), ['Oil pastel', 'Soft pastel']);
  assert.deepEqual(ids(view({ text: 'pastel', type: 'Oil pastel' })), ['pastel-oil']);
  assert.deepEqual(ids(view({ text: 'custom' })), ['custom-1']);
});

test('The counts in the left list follow the search', () => {
  const shown = view({ text: 'pastel', favorites: ['pastel', 'ink-pen'], recent: ['ink-pen'] });
  assert.equal(count(shown, 'all'), 4);
  assert.equal(count(shown, 'Dry media'), 4);
  assert.equal(count(shown, 'Line'), 0);
  assert.equal(count(shown, 'favorites'), 1);
  assert.equal(count(shown, 'recent'), 0);
  assert.equal(count(shown, 'legacy'), 4);
  assert.equal(count(shown, 'custom'), 0);
});

test('A search that finds nothing says so', () => {
  const none = view({ text: 'zzzz' });
  assert.deepEqual(none.sections, []);
  assert.deepEqual(none.chips, []);
  assert.match(none.note, /No brush matches/);
  assert.ok(view({ text: 'zzzz', entry: 'favorites', favorites: ['stars'] }).note);
});

test('Pixel pen is listed under Surface and print as a Pixel brush, in All brushes and in searches that match it', () => {
  const family = view({ entry: 'Surface and print', type: 'Pixel brush' });
  assert.deepEqual(ids(family), ['pixel', 'pixel-spray', 'pixel-rainbow', 'pixel-dashes', 'surface-bevel', 'surface-broken', 'pixel-pen']);
  assert.equal(family.items.at(-1), PIXEL_PEN);
  assert.equal(family.chips.find(chip => chip.type === 'Pixel brush').count, 7);
  assert.ok(ids(view({ text: 'pixel pen' })).includes('pixel-pen'));
  assert.ok(ids(view({ text: 'surface and print' })).includes('pixel-pen'));
  for (const text of ['haze', 'custom', 'legacy']) assert.ok(!ids(view({ text })).includes('pixel-pen'), text);
  for (const entry of ['legacy', 'custom', 'favorites', 'recent', 'Line'])
    assert.ok(!ids(view({ entry, favorites: ['pixel-pen'], recent: ['pixel-pen'] })).includes('pixel-pen'), entry);
});

test('The info line names the family, the type and the type guide, and Custom for a custom brush', () => {
  const chalk = brushInfo(SJ_BRUSHES.find(brush => brush.id === 'chalk'));
  assert.deepEqual([chalk.name, chalk.family, chalk.type], ['Chalk', 'Dry media', 'Chalk']);
  assert.equal(chalk.guide, BRUSH_TYPES.find(type => type.name === 'Chalk').guide);
  const custom = brushInfo(mine);
  assert.deepEqual([custom.name, custom.family, custom.type], ['My stars', 'Custom', null]);
  assert.match(custom.guide, /brush editor/);
  const pen = brushInfo(PIXEL_PEN);
  assert.deepEqual([pen.name, pen.family, pen.type], ['Pixel pen', 'Surface and print', 'Pixel brush']);
});

const memory = (stored = {}) => ({ getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } });

test('The entry and type last looked at are stored and read back', () => {
  const storage = memory();
  assert.deepEqual(loadLibraryView(storage), { entry: 'all', type: null });
  saveLibraryView({ entry: 'Dry media', type: 'Soft pastel' }, storage);
  assert.deepEqual(loadLibraryView(storage), { entry: 'Dry media', type: 'Soft pastel' });
  saveLibraryView({ entry: 'favorites', type: null }, storage);
  assert.deepEqual(loadLibraryView(storage), { entry: 'favorites', type: null });
});

test('A stored view that does not fit the library falls back', () => {
  const read = value => loadLibraryView(memory({ 'sj-brush-library-view': value }));
  assert.deepEqual(read('{"entry":"Dry media","type":"Graphite"}'), { entry: 'Dry media', type: null });
  assert.deepEqual(read('{"entry":"all","type":"Graphite"}'), { entry: 'all', type: null });
  assert.deepEqual(read('{"entry":"Gone","type":"Graphite"}'), { entry: 'all', type: null });
  assert.deepEqual(read('{"entry":7,"type":{}}'), { entry: 'all', type: null });
  assert.deepEqual(read('not json'), { entry: 'all', type: null });
  assert.deepEqual(read('null'), { entry: 'all', type: null });
  assert.deepEqual(loadLibraryView({ getItem() { throw new Error('blocked'); } }), { entry: 'all', type: null });
  assert.doesNotThrow(() => saveLibraryView({ entry: 'all', type: null }, { setItem() { throw new Error('full'); } }));
});

// Three columns. The second section starts a new row and its last row is short.
const boxes = [[0, 0], [100, 0], [200, 0], [0, 50], [100, 50], [0, 130], [100, 130], [200, 130], [0, 180]].map(([left, top]) => ({ left, top }));

test('Arrow keys move through the grid by cell', () => {
  assert.equal(nextCell(boxes, 0, 'ArrowRight'), 1);
  assert.equal(nextCell(boxes, 2, 'ArrowRight'), 3);
  assert.equal(nextCell(boxes, 3, 'ArrowLeft'), 2);
  assert.equal(nextCell(boxes, 1, 'ArrowDown'), 4);
  assert.equal(nextCell(boxes, 4, 'ArrowDown'), 6);
  assert.equal(nextCell(boxes, 7, 'ArrowUp'), 4);
  assert.equal(nextCell(boxes, 6, 'ArrowUp'), 4);
  assert.equal(nextCell(boxes, 4, 'ArrowUp'), 1);
  assert.equal(nextCell(boxes, 3, 'Home'), 0);
  assert.equal(nextCell(boxes, 3, 'End'), 8);
});

test('A short row takes the nearest cell, and the edges have nowhere to go', () => {
  assert.equal(nextCell(boxes, 2, 'ArrowDown'), 4);
  assert.equal(nextCell(boxes, 7, 'ArrowDown'), 8);
  assert.equal(nextCell(boxes, 8, 'ArrowDown'), null);
  assert.equal(nextCell(boxes, 8, 'ArrowRight'), null);
  assert.equal(nextCell(boxes, 0, 'ArrowLeft'), null);
  assert.equal(nextCell(boxes, 1, 'ArrowUp'), null);
  assert.equal(nextCell(boxes, 1, 'Enter'), null);
  assert.equal(nextCell([], -1, 'ArrowDown'), null);
});

test('The usual preview size is the 120 by 40 sample with the name beside it', () => {
  assert.equal(PREVIEW_SIZE.normal, 40);
  assert.deepEqual(previewLayout(40), { stacked: false, width: 120, height: 40, card: 232 });
});

test('Small previews keep the name beside the stroke, and from 48 high the name sits above it', () => {
  // The smallest cards stay wide enough for a name on one line.
  assert.deepEqual(previewLayout(24), { stacked: false, width: 72, height: 24, card: 200 });
  assert.equal(previewLayout(32).card, 208);
  assert.equal(previewLayout(44).stacked, false);
  assert.deepEqual(previewLayout(48), { stacked: true, width: 144, height: 48, card: 158 });
  assert.deepEqual(previewLayout(120), { stacked: true, width: 360, height: 120, card: 374 });
});

test('A preview size outside the slider is brought onto it', () => {
  assert.equal(previewLayout(5).height, 24);
  assert.equal(previewLayout(900).height, 120);
  assert.equal(previewLayout(41).height, 40);
  assert.equal(previewLayout(46).height, 48);
  assert.equal(previewLayout('big').height, 40);
  assert.equal(previewLayout(null).height, 40);
});

test('The preview size is stored and read back, and a bad stored value falls back to the usual size', () => {
  const kept = {}, storage = { getItem: key => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } };
  assert.equal(loadPreviewSize(storage), 40);
  savePreviewSize(88, storage);
  assert.equal(loadPreviewSize(storage), 88);
  savePreviewSize(1000, storage);
  assert.equal(loadPreviewSize(storage), 120);
  for (const bad of ['', 'huge', '{"size":80}', 'null', '[]']) assert.equal(loadPreviewSize({ getItem: () => bad }), 40, bad);
  assert.equal(loadPreviewSize({ getItem: () => { throw new Error('blocked'); } }), 40);
  assert.doesNotThrow(() => savePreviewSize(60, { setItem: () => { throw new Error('full'); } }));
});

test('The library can be told how to file brushes it does not know', () => {
  const copies = SJ_BRUSHES.slice(0, 40).map(brush => ({ ...brush, id: `${brush.id}~2`, label: `${brush.label} 2` }));
  const kindOf = brush => brushKind({ id: brush.id.split('~')[0] });
  const plain = libraryView({ brushes: copies }), filed = libraryView({ brushes: copies, kindOf });
  assert.deepEqual(plain.sections.map(section => section.heading), ['Custom', 'Surface and print']);
  assert.equal(count(plain, 'custom'), 40);
  assert.equal(count(filed, 'custom'), 0);
  assert.equal(count(filed, 'legacy'), 40);
  assert.ok(filed.sections.length > 1 && filed.sections.every(section => BRUSH_FAMILIES.includes(section.heading)));
  const family = brushKind(SJ_BRUSHES[0]).family, inFamily = libraryView({ brushes: copies, kindOf, entry: family });
  assert.equal(inFamily.chips[0].label, 'All types');
  assert.ok(inFamily.items.length > 0 && inFamily.items.every(item => kindOf(item).family === family));
  assert.equal(brushInfo(copies[0], kindOf).type, brushKind(SJ_BRUSHES[0]).type);
  assert.equal(brushInfo(copies[0]).family, 'Custom');
});
