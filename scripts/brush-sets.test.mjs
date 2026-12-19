import test from 'node:test';
import assert from 'node:assert/strict';
import { BRUSH_FAMILIES, BRUSH_TYPES, LEGACY_SET, brushKind, rowProblems } from '../src/brush-types.js';
import { BRUSH_SETS } from '../src/brush-sets/index.js';
import { SJ_BRUSHES } from '../src/sj-brushes.js';

const legacy = SJ_BRUSHES.filter(brush => brushKind(brush)?.set === LEGACY_SET);
const added = SJ_BRUSHES.filter(brush => brushKind(brush)?.set === null);
const settingsOf = ({ id, label, group, ...settings }) => JSON.stringify(settings);
const repeated = key => { const seen = new Map(); for (const brush of SJ_BRUSHES) seen.set(key(brush), [...(seen.get(key(brush)) ?? []), brush.id]); return [...seen.values()].filter(ids => ids.length > 1); };

test('There is one set file for each brush family, in family order', () => {
  assert.deepEqual(Object.keys(BRUSH_SETS), BRUSH_FAMILIES);
  for (const rows of Object.values(BRUSH_SETS)) assert.ok(Array.isArray(rows));
});

test('Every row in a set file has a type of that file\'s family', () => {
  for (const [family, rows] of Object.entries(BRUSH_SETS)) assert.deepEqual(rowProblems(family, rows), [], family);
});

test('A row with an unknown type, a type of another family or a bad shape is reported', () => {
  assert.equal(rowProblems('Line', [['Nonsense', 'x', 'X', {}]]).length, 1);
  assert.equal(rowProblems('Line', [['Chalk', 'x', 'X', {}]]).length, 1);
  assert.equal(rowProblems('Line', [['Graphite', '', 'X', {}]]).length, 1);
  assert.equal(rowProblems('Line', [['Graphite', 'x', '', {}]]).length, 1);
  assert.equal(rowProblems('Line', [['Graphite', 'x', 'X']]).length, 1);
  assert.deepEqual(rowProblems('Line', [['Graphite', 'x', 'X', {}]]), []);
});

test('Every brush has exactly one valid type, and only the Legacy brushes are in the Legacy set', () => {
  const names = new Set(BRUSH_TYPES.map(type => type.name));
  for (const brush of SJ_BRUSHES) {
    const kind = brushKind(brush);
    assert.ok(kind && names.has(kind.type), `${brush.id} has no valid type`);
    assert.equal(kind.family, BRUSH_TYPES.find(type => type.name === kind.type).family);
  }
  assert.equal(legacy.length, 219);
  assert.equal(legacy.length + added.length, SJ_BRUSHES.length);
  assert.equal(added.length, Object.values(BRUSH_SETS).reduce((sum, rows) => sum + rows.length, 0));
});

test('Brush ids, names and settings are each unique across the library', () => {
  assert.deepEqual(repeated(brush => brush.id), []);
  assert.deepEqual(repeated(brush => brush.label.toLowerCase()), []);
  assert.deepEqual(repeated(settingsOf), []);
});

test('An added brush is filed under the family and type of its row, with its type as group', () => {
  for (const [family, rows] of Object.entries(BRUSH_SETS))
    for (const [type, id] of rows) {
      const brush = SJ_BRUSHES.find(item => item.id === id);
      assert.deepEqual(brushKind(brush), { family, type, set: null }, id);
      assert.equal(brush.group, type);
    }
});
