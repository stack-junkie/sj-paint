import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANELS_BUTTON_KEY, escapeShowsPanels, loadPanelsButton, savePanelsButton, scrollAfterShow } from '../src/hidden-panels.js';
import { COMMAND_TARGETS, findShortcut, normalizeShortcuts, completeShortcuts } from '../src/custom-shortcuts.js';

function memory(initial) {
  const items = new Map(initial === undefined ? [] : [[PANELS_BUTTON_KEY, initial]]);
  return { items, getItem: name => items.has(name) ? items.get(name) : null, setItem: (name, value) => items.set(name, String(value)), removeItem: name => items.delete(name) };
}

test('Escape brings the panels back only when it has nothing else to cancel', () => {
  const idle = { hidden: true, drawing: false, selection: false };
  assert.equal(escapeShowsPanels(idle), true);
  assert.equal(escapeShowsPanels({ ...idle, drawing: true }), false);
  assert.equal(escapeShowsPanels({ ...idle, selection: true }), false);
  assert.equal(escapeShowsPanels({ ...idle, hidden: false }), false);
});

test('the return button is on unless the setting turned it off', () => {
  assert.equal(loadPanelsButton(memory()), true);
  assert.equal(loadPanelsButton(memory('off')), false);
  assert.equal(loadPanelsButton(memory('anything else')), true);
  const storage = memory();
  assert.equal(savePanelsButton(false, storage), true);
  assert.equal(loadPanelsButton(storage), false);
  assert.equal(savePanelsButton(true, storage), true);
  assert.equal(storage.items.has(PANELS_BUTTON_KEY), false);
  assert.equal(loadPanelsButton({ getItem() { throw new Error('blocked'); } }), true);
  assert.equal(savePanelsButton(false, { setItem() { throw new Error('full'); }, removeItem() { throw new Error('full'); } }), false);
});

test('the scroll from before the panels hid returns unless the user scrolled while they were hidden', () => {
  assert.deepEqual(scrollAfterShow([300, 200], [300, 120], [300, 120]), [300, 200]);
  assert.deepEqual(scrollAfterShow([300, 200], [300, 120], [310, 150]), [310, 150]);
});

test('Hide panels is a command target that a shortcut can name, and a hold means nothing for it', () => {
  assert.ok('command:hide-panels' in COMMAND_TARGETS);
  const rows = normalizeShortcuts([{ shortcut: 'F9', target: 'command:hide-panels', hold: true }, { shortcut: 'B', target: 'tool:fill' }]);
  assert.deepEqual(rows[0], { shortcut: 'F9', target: 'command:hide-panels' });
  assert.deepEqual(completeShortcuts([{ shortcut: 'F9', target: 'command:hide-panels', hold: true }]), [{ shortcut: 'F9', target: 'command:hide-panels' }]);
  assert.equal(findShortcut(rows, 'F9', () => true).target, 'command:hide-panels');
});
