import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHORTCUTS, SHORTCUTS_KEY, findShortcut, keyShortcut, modifierShortcut, modifierTap, mouseShortcut, shortcutLabel, normalizeShortcuts,
  assignShortcut, completeShortcuts, shortcutsToStore, loadShortcuts, saveShortcuts
} from '../src/custom-shortcuts.js';

const key = (value, modifiers = {}) => ({ key: value, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modifiers });
const button = (value, modifiers = {}) => ({ button: value, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modifiers });
const everything = () => true;
const shortcutTarget = (...args) => findShortcut(...args)?.target ?? null;
const defaults = () => DEFAULT_SHORTCUTS.map(row => ({ ...row }));
function memory(initial) {
  const items = new Map(initial === undefined ? [] : [[SHORTCUTS_KEY, initial]]);
  return { items, getItem: name => items.has(name) ? items.get(name) : null, setItem: (name, value) => items.set(name, String(value)), removeItem: name => items.delete(name) };
}

test('the defaults are the seven tool keys', () => {
  assert.deepEqual(DEFAULT_SHORTCUTS, [
    { shortcut: 'B', target: 'tool:fill' }, { shortcut: 'T', target: 'tool:text' }, { shortcut: 'I', target: 'tool:picker' },
    { shortcut: 'Z', target: 'tool:zoom' }, { shortcut: 'P', target: 'tool:pencil' }, { shortcut: 'E', target: 'tool:eraser' },
    { shortcut: 'S', target: 'tool:select' }
  ]);
});

test('a plain tool key finds its tool, in either letter case', () => {
  assert.equal(shortcutTarget(DEFAULT_SHORTCUTS, keyShortcut(key('i')), everything), 'tool:picker');
  assert.equal(shortcutTarget(DEFAULT_SHORTCUTS, keyShortcut(key('I')), everything), 'tool:picker');
  assert.equal(shortcutTarget(DEFAULT_SHORTCUTS, keyShortcut(key('q')), everything), null);
});

test('a letter whose upper case is another letter or is longer stays a key of its own', () => {
  assert.equal(shortcutTarget(DEFAULT_SHORTCUTS, keyShortcut(key('\u0131')), everything), null);
  for (const letter of ['\u0131', '\u00df']) {
    assert.equal(keyShortcut(key(letter)), letter);
    assert.deepEqual(normalizeShortcuts([{ shortcut: letter, target: 'tool:picker' }]), [{ shortcut: letter, target: 'tool:picker' }]);
  }
  assert.equal(keyShortcut(key('\u00e9')), '\u00c9');
});

test('modifiers are part of the shortcut, so a default key with a modifier is a different shortcut', () => {
  assert.equal(keyShortcut(key('k', { ctrlKey: true, shiftKey: true })), 'Ctrl+Shift+K');
  assert.equal(keyShortcut(key('K', { altKey: true })), 'Alt+K');
  assert.equal(keyShortcut(key('F5', { ctrlKey: true, altKey: true, shiftKey: true })), 'Ctrl+Alt+Shift+F5');
  assert.equal(keyShortcut(key(' ')), 'Space');
  for (const modifiers of [{ ctrlKey: true }, { altKey: true }, { shiftKey: true }]) {
    assert.equal(shortcutTarget(DEFAULT_SHORTCUTS, keyShortcut(key('b', modifiers)), everything), null);
  }
});

test('Escape, Enter, Tab, a bare modifier and keys with no value cannot be a shortcut', () => {
  for (const name of ['Escape', 'Enter', 'Tab', 'Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Dead', 'Unidentified', 'Process', '', undefined]) {
    assert.equal(keyShortcut(key(name)), null, String(name));
    assert.equal(keyShortcut(key(name, { ctrlKey: true })), null, 'Ctrl+' + name);
  }
  assert.equal(keyShortcut(key('k', { metaKey: true })), null);
});

test('Ctrl or Shift pressed by itself is a shortcut, and one used with something else is not', () => {
  const at = (value, timeStamp, modifiers) => ({ ...key(value, modifiers), timeStamp });
  const tap = modifierTap(500);
  tap.down(at('Control', 0, { ctrlKey: true })); assert.equal(tap.up(at('Control', 90)), 'Ctrl');
  assert.equal(tap.up(at('Control', 95)), null);
  tap.down(at('Shift', 100, { shiftKey: true })); assert.equal(tap.up(at('Shift', 180)), 'Shift');
  tap.down(at('Control', 200, { ctrlKey: true })); tap.down(at('z', 220, { ctrlKey: true })); tap.up(at('z', 240, { ctrlKey: true })); assert.equal(tap.up(at('Control', 260)), null);
  tap.down(at('Control', 300, { ctrlKey: true })); tap.down(at('Shift', 310, { ctrlKey: true, shiftKey: true })); assert.equal(tap.up(at('Shift', 330, { ctrlKey: true })), null); assert.equal(tap.up(at('Control', 340)), null);
  tap.down(at('Shift', 400, { shiftKey: true })); tap.cancel(); assert.equal(tap.up(at('Shift', 420)), null);
  tap.down(at('Shift', 500, { shiftKey: true })); tap.down({ ...at('Shift', 900, { shiftKey: true }), repeat: true }); assert.equal(tap.up(at('Shift', 1200)), null);
  tap.down(at('Alt', 1300, { altKey: true })); assert.equal(tap.up(at('Alt', 1350)), null);
  const saved = [{ shortcut: 'Ctrl', target: 'tool:picker' }, { shortcut: 'Shift', target: 'sjbrush:ink' }];
  assert.deepEqual(normalizeShortcuts(saved), saved);
  for (const shortcut of ['Alt', 'Control', 'Ctrl+Shift', 'Ctrl+Ctrl']) assert.deepEqual(normalizeShortcuts([{ shortcut, target: 'tool:picker' }]), defaults(), shortcut);
});

test('only the mouse Back and Forward buttons can be a shortcut', () => {
  assert.equal(mouseShortcut(button(3)), 'MouseBack');
  assert.equal(mouseShortcut(button(4)), 'MouseForward');
  assert.equal(mouseShortcut(button(3, { ctrlKey: true })), 'Ctrl+MouseBack');
  assert.equal(mouseShortcut(button(4, { altKey: true, shiftKey: true })), 'Alt+Shift+MouseForward');
  for (const other of [0, 1, 2, 5, -1, undefined]) assert.equal(mouseShortcut(button(other)), null, String(other));
  assert.equal(mouseShortcut(button(3, { metaKey: true })), null);
});

test('labels read the way the keys are named', () => {
  assert.equal(shortcutLabel('B'), 'B');
  assert.equal(shortcutLabel('Ctrl+Shift+K'), 'Ctrl+Shift+K');
  assert.equal(shortcutLabel('MouseBack'), 'Mouse Back');
  assert.equal(shortcutLabel('MouseForward'), 'Mouse Forward');
  assert.equal(shortcutLabel('Ctrl+MouseBack'), 'Ctrl+Mouse Back');
  assert.equal(shortcutLabel('Alt+PageDown'), 'Alt+Page Down');
  assert.equal(shortcutLabel('Ctrl++'), 'Ctrl++');
});

test('a shortcut whose tool or brush no longer exists finds nothing', () => {
  const list = [{ shortcut: 'MouseBack', target: 'sjbrush:gone' }, { shortcut: 'K', target: 'sjbrush:ink' }];
  const exists = target => target === 'sjbrush:ink';
  assert.equal(shortcutTarget(list, mouseShortcut(button(3)), exists), null);
  assert.equal(shortcutTarget(list, keyShortcut(key('k')), exists), 'sjbrush:ink');
  assert.equal(shortcutTarget(list, null, exists), null);
});

test('a valid saved list is kept as saved, including an empty one and a missing target', () => {
  const saved = [{ shortcut: 'Ctrl+Shift+K', target: 'tool:picker' }, { shortcut: 'MouseBack', target: 'sjbrush:custom-1' },
    { shortcut: 'Alt+MouseForward', target: 'tool:removed-tool' }, { shortcut: 'Ctrl++', target: 'tool:zoom' }, { shortcut: 'Space', target: 'tool:brush' }];
  assert.deepEqual(normalizeShortcuts(saved), saved);
  assert.deepEqual(normalizeShortcuts([]), []);
  assert.deepEqual(normalizeShortcuts([{ shortcut: 'K', target: 'tool:picker', extra: 1 }]), [{ shortcut: 'K', target: 'tool:picker' }]);
});

test('an unreadable or invalid saved list falls back to the defaults', () => {
  const row = { shortcut: 'K', target: 'tool:picker' };
  for (const invalid of [undefined, null, 42, 'B', {}, { shortcut: 'K', target: 'tool:picker' }, [null], [[]], ['K'],
    [{ shortcut: 'K' }], [{ target: 'tool:picker' }], [{ shortcut: 5, target: 'tool:picker' }], [{ shortcut: 'K', target: 5 }],
    [row, { shortcut: 'k', target: 'tool:fill' }], [row, { shortcut: 'Shift+Ctrl+K', target: 'tool:fill' }],
    [row, { shortcut: 'Escape', target: 'tool:fill' }], [row, { shortcut: 'Ctrl+Enter', target: 'tool:fill' }],
    [row, { shortcut: 'Tab', target: 'tool:fill' }], [row, { shortcut: 'Alt', target: 'tool:fill' }],
    [row, { shortcut: 'Ctrl+', target: 'tool:fill' }], [row, { shortcut: '', target: 'tool:fill' }],
    [row, { shortcut: 'Meta+K', target: 'tool:fill' }], [row, { shortcut: 'MouseLeft', target: 'tool:fill' }],
    [row, { shortcut: 'J', target: 'fill' }], [row, { shortcut: 'J', target: 'tool:' }], [row, { shortcut: 'J', target: 'save' }],
    [row, { shortcut: 'J', target: 'outline:solid' }], [row, { shortcut: 'K', target: 'tool:fill' }]]) {
    assert.deepEqual(normalizeShortcuts(invalid), defaults(), JSON.stringify(invalid));
  }
});

test('assigning a shortcut another row has moves it to the new row', () => {
  const rows = [{ shortcut: 'B', target: 'tool:fill' }, { shortcut: 'I', target: 'tool:picker' }, { shortcut: '', target: 'sjbrush:ink' }];
  assert.deepEqual(assignShortcut(rows, 2, 'B'), [{ shortcut: '', target: 'tool:fill' }, { shortcut: 'I', target: 'tool:picker' }, { shortcut: 'B', target: 'sjbrush:ink' }]);
  assert.deepEqual(assignShortcut(rows, 1, 'I'), rows);
  assert.deepEqual(rows[0], { shortcut: 'B', target: 'tool:fill' });
});

test('rows with no shortcut or no target are dropped when the list is saved', () => {
  assert.deepEqual(completeShortcuts([{ shortcut: '', target: 'tool:fill' }, { shortcut: 'I', target: 'tool:picker' }, { shortcut: 'K', target: '' },
    { shortcut: 'MouseBack', target: 'sjbrush:ink' }]), [{ shortcut: 'I', target: 'tool:picker' }, { shortcut: 'MouseBack', target: 'sjbrush:ink' }]);
});

test('a list equal to the defaults stores nothing', () => {
  assert.equal(shortcutsToStore(defaults()), null);
  assert.equal(shortcutsToStore(defaults().reverse()), null);
  const changed = [...defaults(), { shortcut: 'MouseBack', target: 'sjbrush:ink' }];
  assert.deepEqual(shortcutsToStore(changed), changed);
  assert.deepEqual(shortcutsToStore(defaults().slice(1)), defaults().slice(1));
  assert.deepEqual(shortcutsToStore([]), []);
  assert.deepEqual(shortcutsToStore(defaults().map(row => row.shortcut === 'I' ? { ...row, shortcut: 'K' } : row))[2], { shortcut: 'K', target: 'tool:picker' });
});

test('saved shortcuts are read back, and nothing saved or unreadable text gives the defaults', () => {
  assert.deepEqual(loadShortcuts(memory()), defaults());
  assert.deepEqual(loadShortcuts(memory('not json')), defaults());
  assert.deepEqual(loadShortcuts(memory('{"shortcut":"K"}')), defaults());
  assert.deepEqual(loadShortcuts({ getItem() { throw new Error('blocked'); } }), defaults());
  const storage = memory();
  const changed = [{ shortcut: 'Ctrl+Shift+K', target: 'tool:picker' }, { shortcut: 'MouseBack', target: 'sjbrush:ink' }];
  assert.equal(saveShortcuts(changed, storage), true);
  assert.deepEqual(JSON.parse(storage.items.get(SHORTCUTS_KEY)), changed);
  assert.deepEqual(loadShortcuts(storage), changed);
});

test('saving the defaults again leaves nothing stored, and a refused write is reported', () => {
  const storage = memory(JSON.stringify([{ shortcut: 'K', target: 'tool:picker' }]));
  assert.equal(saveShortcuts(defaults(), storage), true);
  assert.equal(storage.items.has(SHORTCUTS_KEY), false);
  assert.equal(SHORTCUTS_KEY, 'sj-custom-shortcuts');
  assert.equal(saveShortcuts([], { setItem() { throw new Error('full'); }, removeItem() {} }), false);
});

test('While held is kept with its shortcut and makes a list differ from the defaults', () => {
  const list = [{ shortcut: 'Ctrl', target: 'tool:picker', hold: true }, { shortcut: 'K', target: 'tool:fill' }];
  assert.deepEqual(normalizeShortcuts(list), list);
  assert.deepEqual(completeShortcuts(list), list);
  assert.equal(findShortcut(list, 'Ctrl', everything).hold, true);
  assert.deepEqual(normalizeShortcuts([{ shortcut: 'K', target: 'tool:fill', hold: 'yes' }]), [{ shortcut: 'K', target: 'tool:fill' }]);
  assert.deepEqual(completeShortcuts([{ shortcut: 'K', target: 'tool:fill', hold: false }]), [{ shortcut: 'K', target: 'tool:fill' }]);
  const held = defaults().map(row => row.shortcut === 'I' ? { ...row, hold: true } : row);
  assert.deepEqual(shortcutsToStore(held), held);
});

test('a modifier is a shortcut by itself only with no other modifier down', () => {
  assert.equal(modifierShortcut(key('Control', { ctrlKey: true })), 'Ctrl');
  assert.equal(modifierShortcut(key('Shift', { shiftKey: true })), 'Shift');
  assert.equal(modifierShortcut(key('Shift', { ctrlKey: true, shiftKey: true })), null);
  assert.equal(modifierShortcut(key('Alt', { altKey: true })), null);
  assert.equal(modifierShortcut(key('k')), null);
});
