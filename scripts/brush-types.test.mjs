import test from 'node:test';
import assert from 'node:assert/strict';
import { BRUSH_FAMILIES, BRUSH_TYPES, LEGACY_SET, brushKind } from '../src/brush-types.js';
import { SJ_BRUSHES, normalizeBrush, searchBrushes } from '../src/sj-brushes.js';

const ids = list => list.map(brush => brush.id);
const ofType = name => SJ_BRUSHES.filter(brush => brushKind(brush)?.type === name);

test('The library has 8 families and 105 types, each with a family, alias and guide', () => {
  assert.equal(BRUSH_FAMILIES.length, 8);
  assert.equal(BRUSH_TYPES.length, 105);
  assert.equal(new Set(BRUSH_TYPES.map(type => type.name)).size, 105);
  for (const type of BRUSH_TYPES) {
    assert.ok(BRUSH_FAMILIES.includes(type.family), type.name);
    assert.ok(type.alias && type.guide, type.name);
  }
});

test('Every built-in SJ brush has one valid type and its family, and the Legacy brushes are the 219 listed here', () => {
  const names = new Set(BRUSH_TYPES.map(type => type.name));
  for (const brush of SJ_BRUSHES) {
    const kind = brushKind(brush);
    assert.ok(kind, `${brush.id} has no type`);
    assert.ok(names.has(kind.type), brush.id);
    assert.equal(kind.family, BRUSH_TYPES.find(type => type.name === kind.type).family);
    assert.ok(kind.set === LEGACY_SET || kind.set === null);
  }
  assert.equal(SJ_BRUSHES.filter(brush => brushKind(brush).set === LEGACY_SET).length, 219);
});

test('Custom brushes and unknown ids have no kind', () => {
  assert.equal(brushKind(normalizeBrush({ id: 'custom-3', label: 'Mine', group: 'Custom' })), null);
  assert.equal(brushKind({ id: 'not-a-brush' }), null);
});

test('The alternate words find brushes', () => {
  for (const text of ['monoline', 'thin line', 'lineart', 'smooth ink', 'hard round', 'haze', 'soft shadow', 'water colour', 'reflection', 'build up', 'screentone', 'fur'])
    assert.ok(searchBrushes(SJ_BRUSHES, text).length > 0, text);
});

test('Type names, aliases and families find that type or family', () => {
  for (const type of BRUSH_TYPES) {
    const mine = ofType(type.name);
    for (const text of [type.name, type.alias]) {
      const found = ids(searchBrushes(SJ_BRUSHES, text));
      for (const brush of mine) assert.ok(found.includes(brush.id), `${text} misses ${brush.id}`);
    }
  }
  for (const family of BRUSH_FAMILIES) {
    const found = ids(searchBrushes(SJ_BRUSHES, family));
    for (const brush of SJ_BRUSHES.filter(b => brushKind(b).family === family)) assert.ok(found.includes(brush.id), `${family} misses ${brush.id}`);
  }
});

test('Each alternate word reaches the type it stands for', () => {
  const want = { monoline: 'Technical pen', lineart: 'Ink pen', haze: 'Smoke', 'soft shadow': 'Airbrush', 'water colour': 'Watercolor', reflection: 'Water surface', 'build up': 'Glaze', screentone: 'Halftone', fur: 'Hair', 'hard round': 'Gouache' };
  for (const [text, type] of Object.entries(want))
    for (const brush of ofType(type)) assert.ok(searchBrushes(SJ_BRUSHES, text).includes(brush), `${text} misses ${brush.id}`);
});

test('Old group names still find their brushes', () => {
  for (const group of new Set(SJ_BRUSHES.map(brush => brush.group)))
    for (const brush of SJ_BRUSHES.filter(b => b.group === group)) assert.ok(searchBrushes(SJ_BRUSHES, group).includes(brush), `${group} misses ${brush.id}`);
});

test('A custom brush is found by the word custom', () => {
  const mine = normalizeBrush({ id: 'custom-3', label: 'Mine', group: 'Custom' });
  assert.deepEqual(searchBrushes([mine], 'custom'), [mine]);
  assert.deepEqual(searchBrushes([mine], 'graphite'), []);
});

test('The set is found by the word legacy, and its name does not widen other searches', () => {
  assert.deepEqual(ids(searchBrushes(SJ_BRUSHES, 'legacy')), ids(SJ_BRUSHES.filter(brush => brushKind(brush).set === LEGACY_SET)));
  assert.equal(searchBrushes(SJ_BRUSHES, 'brushes').length, 0);
  assert.ok(ids(searchBrushes(SJ_BRUSHES, 'brush pen')).includes('brush-pen'));
  assert.ok(!ids(searchBrushes(SJ_BRUSHES, 'brush pen')).includes('ink-pen'));
});
