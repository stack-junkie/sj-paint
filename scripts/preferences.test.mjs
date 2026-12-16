import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentDefaults, validateDefaults, applyDefaults, recentColors, defaultsUpdate } from '../src/preferences.js';

const state = {
  tool:'brush', brush:'brush', size:5, lastBrushSize:5, eraserSize:8, opacity:1, eraserOpacity:1,
  primary:'#000000', secondary:'#ffffff', tolerance:0, sjStabilizer:0, pixelPerfect:true, sjBrush:'ink'
};
const defaults = currentDefaults(state);
const tools = ['brush','watercolor','sj-brush','eraser'].map(id => ({id}));
const brushes = [{id:'ink'}, {id:'custom'}];
const normalize = saved => validateDefaults(saved, defaults, tools, brushes);

test('invalid, missing and stale defaults use built-ins for affected fields', () => {
  for (const invalid of [null,[],42,'bad',{size:'50', tool:'nonexistent', sjBrush:'gone', eraserSize:0,
    eraserOpacity:1.2, opacity:200, tolerance:-10, sjStabilizer:21, primary:'javascript:', secondary:123,
    pixelPerfect:0, project:true, dirty:true}]) assert.deepEqual(normalize(invalid), defaults);
  assert.deepEqual(normalize({tool:'sj-brush', sjBrush:'removed', size:25}), {...defaults,tool:'sj-brush',size:25});
});

test('current eraser settings preserve the independent brush size, opacity and SJ brush', () => {
  const original = {...state,tool:'eraser',size:9,eraserSize:9,lastBrushSize:88,opacity:0.7,eraserOpacity:0.22,
    tolerance:44,sjStabilizer:7,primary:'#be1234',pixelPerfect:false,sjBrush:'custom'};
  const restored = {...state,project:true};
  applyDefaults(restored,normalize(currentDefaults(original)),tools.slice(0,2));
  assert.deepEqual(restored,{...original,project:true});
});

test('a saved brush choice restores the active and remembered brush', () => {
  const restored = {...state};
  applyDefaults(restored,normalize({tool:'watercolor',size:500,opacity:1}),tools.slice(0,2));
  assert.equal(restored.brush,'watercolor');
  assert.equal(restored.tool,'watercolor');
  assert.equal(restored.size,500);
  assert.equal(restored.opacity,0.01);
});

test('recent colors are bounded and use case-insensitive exact RGB values', () => {
  assert.deepEqual(recentColors({}), []);
  assert.deepEqual(recentColors(['#ff0088',null,42,'#fff','#FF0088','blue','#00FFFF']), ['#ff0088','#00ffff']);
  const values = Array.from({length:10},(_,i) => '#12345'+i);
  assert.deepEqual(recentColors(values), values.slice(0,8));
});

test('resetting drawing defaults removes the stored choice instead of freezing the built-in values', () => {
  const stored = {...defaults, size:25};
  assert.equal(defaultsUpdate(defaults, stored, defaults, true), 'remove');
  assert.equal(defaultsUpdate({...defaults, size:12}, stored, defaults, true), 'write');
  assert.equal(defaultsUpdate(defaults, defaults, defaults, false), 'keep');
  assert.equal(defaultsUpdate({...defaults, size:12}, defaults, defaults, false), 'write');
});

test('recent lists keep the newest unique entries and read what older versions stored', async () => {
  const { recentList, withRecent, loadRecent, saveRecent } = await import('../src/recent-list.js');
  const options = { accept: v => typeof v === 'string' ? v : null, max: 3 };
  assert.deepEqual(recentList(['a', 4, 'b', 'a', 'c', 'd'], options), ['a', 'b', 'c']);
  assert.deepEqual(withRecent(['a', 'b', 'c'], 'c', options), ['c', 'a', 'b']);
  assert.deepEqual(recentList('nope', options), []);
  const storage = new Map();
  const fake = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  assert.equal(saveRecent('k', ['a', 'b'], fake), true);
  assert.equal(storage.get('k'), '["a","b"]');
  assert.deepEqual(loadRecent('k', options, fake), ['a', 'b']);
  storage.set('k', '{bad');
  assert.deepEqual(loadRecent('k', options, fake), []);
  assert.equal(saveRecent('k', [], { setItem() { throw new Error('full'); } }), false);
});
