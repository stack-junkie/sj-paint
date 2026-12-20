// Custom shortcuts: which key or mouse button switches to a tool or brush.
// A shortcut is a string such as "B", "Ctrl+Shift+K" or "Alt+MouseBack": modifiers in that order, then one key or mouse button.
// A target is a command string: `tool:<id>`, `sjbrush:<id>` or `command:<name>`, a command of the app listed in COMMAND_TARGETS.
// A row with `hold` uses its tool or brush only while the key or button is down. A command has no hold: it runs on the press.
export const SHORTCUTS_KEY = 'sj-custom-shortcuts';
export const DEFAULT_SHORTCUTS = Object.freeze([
  ['B', 'tool:fill'], ['T', 'tool:text'], ['I', 'tool:picker'], ['Z', 'tool:zoom'],
  ['P', 'tool:pencil'], ['E', 'tool:eraser'], ['S', 'tool:select']
].map(([shortcut, target]) => Object.freeze({ shortcut, target })));
/** The commands a shortcut can run, by target. */
export const COMMAND_TARGETS = Object.freeze({ 'command:hide-panels': 'Hide panels', 'command:mirror-view': 'Mirror view', 'command:swap-color': 'Swap with the previous color', 'command:quick-menu': 'Quick menu', 'command:clone-source': 'Set the clone source' });
const defaults = () => DEFAULT_SHORTCUTS.map(row => ({ ...row }));

// Left and right click paint and the middle button pans, so only these two buttons can be assigned.
const MOUSE_BUTTONS = { 3: 'MouseBack', 4: 'MouseForward' };
// Escape, Enter and Tab keep their jobs. Ctrl or Shift alone is a shortcut only as a tap, see modifierTap. Other modifier and lock keys alone are not shortcuts, and these `key` values name no key.
const NOT_ASSIGNABLE = new Set(['Escape', 'Enter', 'Tab', 'Control', 'Ctrl', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS', 'Hyper', 'Super', 'Fn', 'FnLock',
  'Symbol', 'SymbolLock', 'CapsLock', 'NumLock', 'ScrollLock', 'Dead', 'Unidentified', 'Process']);
const single = text => [...text].length === 1;
// Letters are stored in upper case. A letter whose upper case belongs to another letter or is longer, such as ı or ß, stays as typed.
const letter = text => text.toUpperCase().toLowerCase() === text.toLowerCase() ? text.toUpperCase() : text;
/** A key or button name as it is stored: one character, or a name such as F5, Space, ArrowUp or MouseBack. */
const validToken = token => single(token) ? /\S/.test(token) && token === letter(token)
  : /^[A-Z][A-Za-z0-9]+$/.test(token) && !NOT_ASSIGNABLE.has(token) && (!token.startsWith('Mouse') || Object.values(MOUSE_BUTTONS).includes(token));
const withModifiers = (event, token) => event.metaKey || !validToken(token) ? null
  : (event.ctrlKey ? 'Ctrl+' : '') + (event.altKey ? 'Alt+' : '') + (event.shiftKey ? 'Shift+' : '') + token;
// Mouse software can set a side button to press one of these by itself.
const TAPS = { Control: 'Ctrl', Shift: 'Shift' };
const validShortcut = shortcut => Object.values(TAPS).includes(shortcut) || typeof shortcut === 'string' && validToken(/^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(.*)$/s.exec(shortcut)[1]);
const validTarget = target => typeof target === 'string' && /^(?:tool|sjbrush|command):./.test(target);

/** The shortcut a key press stands for, or null when the key cannot be one. Takes the fields of a keyboard event. */
export function keyShortcut(event) {
  const key = event.key;
  if (typeof key !== 'string') return null;
  return withModifiers(event, key === ' ' ? 'Space' : single(key) ? letter(key) : key);
}

/** The shortcut a mouse button press stands for, or null for the left, right and middle buttons. Takes the fields of a mouse event. */
export function mouseShortcut(event) {
  return withModifiers(event, MOUSE_BUTTONS[event.button] ?? '');
}

/** "Ctrl" or "Shift" when the event presses that key with no other modifier down, or null. */
export function modifierShortcut(event) {
  const other = event.metaKey || event.altKey || (event.key === 'Shift' ? event.ctrlKey : event.shiftKey);
  return !other && Object.hasOwn(TAPS, event.key ?? '') ? TAPS[event.key] : null;
}

/**
 * Finds Ctrl or Shift pressed and released by itself. Any other key or button in between makes it an ordinary modifier, and so does holding it longer than `limit` ms.
 * Pass every key press to `down`, every release to `up`, and call `cancel` when something else uses the modifier. `up` gives the shortcut or null.
 */
export function modifierTap(limit = Infinity) {
  let key = null, since = 0;
  return {
    down(event) {
      if (event.repeat && event.key === key) return;
      key = !event.repeat && modifierShortcut(event) ? event.key : null;
      since = event.timeStamp;
    },
    up(event) {
      const tapped = key !== null && event.key === key && event.timeStamp - since <= limit;
      key = null;
      return tapped ? TAPS[event.key] : null;
    },
    cancel() { key = null; }
  };
}

/** The shortcut as shown to the user, for example "Ctrl+Mouse Back". */
export const shortcutLabel = shortcut => shortcut.replace(/([a-z])([A-Z])/g, '$1 $2');

/** The row of a shortcut in the list, or null. `exists(target)` says whether the tool or brush is still there. */
export function findShortcut(list, shortcut, exists) {
  const row = shortcut ? list.find(item => item.shortcut === shortcut) : null;
  return row && exists(row.target) ? row : null;
}

const plain = ({ shortcut, target, hold }) => ({ shortcut, target, ...(hold === true && !target.startsWith('command:') ? { hold } : {}) });

/** A saved list in its valid form. Anything that is not a list of well formed rows, each with its own shortcut, gives the defaults. */
export function normalizeShortcuts(saved) {
  if (!Array.isArray(saved)) return defaults();
  const valid = saved.every(row => row && validShortcut(row.shortcut) && validTarget(row.target));
  if (!valid || new Set(saved.map(row => row.shortcut)).size !== saved.length) return defaults();
  return saved.map(plain);
}

/** The rows after row `index` takes `shortcut`. A row that had it is left with none. */
export function assignShortcut(rows, index, shortcut) {
  return rows.map((row, at) => at === index ? { ...row, shortcut } : row.shortcut === shortcut ? { ...row, shortcut: '' } : { ...row });
}

/** The rows of the popup that make a shortcut: those with both a shortcut and a target. */
export function completeShortcuts(rows) {
  return rows.filter(row => row.shortcut && row.target).map(plain);
}

/** What to keep in storage for a list. Null means nothing: a list equal to the defaults is not stored, so later changes to the defaults still reach this user. */
export function shortcutsToStore(list) {
  const text = rows => JSON.stringify(rows.map(row => [row.shortcut, row.target, row.hold === true]).sort());
  return text(list) === text(DEFAULT_SHORTCUTS) ? null : list;
}

export function loadShortcuts(storage = localStorage) {
  let saved = null;
  try { saved = JSON.parse(storage.getItem(SHORTCUTS_KEY)); } catch {}
  return normalizeShortcuts(saved);
}

/** Store the list. False when storage refused it. */
export function saveShortcuts(list, storage = localStorage) {
  try {
    const store = shortcutsToStore(list);
    if (store) storage.setItem(SHORTCUTS_KEY, JSON.stringify(store));
    else storage.removeItem(SHORTCUTS_KEY);
    return true;
  } catch { return false; }
}
