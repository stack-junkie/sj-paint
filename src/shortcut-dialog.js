// The Custom shortcuts popup. custom-shortcuts.js holds the rules; this draws the list and captures a key or mouse button for a row.
import './shortcut-dialog.css';
import { BRUSH_FAMILIES, brushKind } from './brush-types.js';
import { COMMAND_TARGETS, DEFAULT_SHORTCUTS, assignShortcut, completeShortcuts, keyShortcut, modifierTap, mouseShortcut, shortcutLabel } from './custom-shortcuts.js';

/** Every tool, brush and command a shortcut can use: [group label, [[target, label], ...]]. `toolGroups` holds lists of { id, label }. */
export function shortcutTargets(toolGroups, brushes) {
  const entries = list => list.map(brush => ['sjbrush:' + brush.id, brush.label]);
  const inFamily = family => brushes.filter(brush => (brushKind(brush)?.family ?? null) === family);
  return [
    ...Object.entries(toolGroups).map(([group, items]) => [group, items.map(item => ['tool:' + item.id, item.label])]),
    ...BRUSH_FAMILIES.map(family => ['SJ brushes: ' + family, entries(inFamily(family))]),
    ['SJ brushes: Custom', entries(inFamily(null))],
    ['Commands', Object.entries(COMMAND_TARGETS)]
  ].filter(([, items]) => items.length);
}

const HINT = 'Click a shortcut, then press a key or the Back or Forward button on your mouse. Ctrl, Alt and Shift can be added. With While held on, letting go brings back the tool you had.';

/** Show the popup. Gives the new list of shortcuts, or null when it was canceled. */
export async function editShortcuts({ dialog, esc, icon, element, shortcuts, targets }) {
  const labels = new Map(targets.flatMap(([, items]) => items));
  const options = targets.map(([group, items]) =>
    `<optgroup label="${esc(group)}">${items.map(([target, label]) => `<option value="${esc(target)}">${esc(label)}</option>`).join('')}</optgroup>`).join('');
  const pending = dialog('Custom shortcuts', `<p class="hint">${HINT}</p><div class="shortcut-rows" role="group" aria-label="Shortcuts"></div>
    <button type="button" id="shortcut-add">${icon('plus', 14)}Add shortcut</button>
    <p id="shortcut-note" class="hint" role="status"></p><button type="button" id="shortcut-reset">Reset to defaults</button>`);
  const form = element.querySelector('form'), list = form.querySelector('.shortcut-rows'), note = form.querySelector('#shortcut-note');
  form.querySelector('h2').insertAdjacentHTML('afterbegin', '<span class="sj-badge" title="SJ Paint tools" aria-hidden="true">SJ</span>');
  form.querySelector('footer').prepend(form.querySelector('#shortcut-reset'));
  let rows = shortcuts.map(row => ({ ...row })), armed = -1;
  const name = row => labels.get(row.target) ?? (row.target ? 'a missing tool or brush' : 'the new row');
  const at = (index, selector) => list.children[index]?.querySelector(selector);

  // Names the two buttons of a row and shows what the shortcut button holds, or that it waits for a key.
  function refresh(index) {
    const row = rows[index], key = at(index, '.shortcut-key');
    if (!key) return;
    key.textContent = index === armed ? 'Press a key or mouse button' : row.shortcut ? shortcutLabel(row.shortcut) : 'Not set';
    key.classList.toggle('armed', index === armed);
    key.setAttribute('aria-label', `Shortcut for ${name(row)}: ${key.textContent}`);
    const hold = at(index, '.shortcut-hold'), command = row.target.startsWith('command:');
    hold.disabled = command; if (command) hold.checked = false;
    hold.setAttribute('aria-label', `Use ${name(row)} only while held`);
    at(index, '.shortcut-remove').setAttribute('aria-label', `Remove the shortcut for ${name(row)}`);
    // A shortcut needs a target before it can be saved.
    at(index, 'select').required = Boolean(row.shortcut);
  }
  function draw() {
    list.innerHTML = rows.map((row, index) => {
      const missing = row.target && !labels.has(row.target);
      const first = !row.target ? '<option value="">Choose a tool, brush or command</option>' : missing ? `<option value="${esc(row.target)}">Missing tool or brush</option>` : '';
      return `<div class="shortcut-row" data-row="${index}"><select aria-label="Tool, brush or command">${first}${options}</select>` +
        `<button type="button" class="shortcut-key"></button><label title="Use this tool only while the key or button is down"><input type="checkbox" class="shortcut-hold">While held</label><button type="button" class="shortcut-remove" title="Remove shortcut">${icon('trash', 15)}</button></div>`;
    }).join('');
    rows.forEach((row, index) => { at(index, 'select').value = row.target; at(index, '.shortcut-hold').checked = row.hold === true; refresh(index); });
  }
  function arm(index) { disarm(); armed = index; note.textContent = ''; refresh(index); at(index, '.shortcut-key').focus(); }
  function disarm() { const index = armed; armed = -1; refresh(index); }
  function capture(shortcut) {
    const taken = rows.find((row, index) => index !== armed && row.shortcut === shortcut);
    rows = assignShortcut(rows, armed, shortcut);
    note.textContent = taken ? `${shortcutLabel(shortcut)} moved here from ${name(taken)}, which is removed on OK unless you give it a new one.` : '';
    armed = -1; rows.forEach((row, index) => refresh(index));
  }

  list.onclick = event => {
    const row = event.target.closest('.shortcut-row'), index = Number(row?.dataset.row);
    if (event.target.closest('.shortcut-key')) { if (armed === index) disarm(); else arm(index); }
    else if (event.target.closest('.shortcut-remove')) {
      rows.splice(index, 1); armed = -1; note.textContent = ''; draw();
      (at(Math.min(index, rows.length - 1), '.shortcut-remove') ?? form.querySelector('#shortcut-add')).focus();
    }
  };
  list.onchange = event => {
    const index = Number(event.target.closest('.shortcut-row').dataset.row);
    if (event.target.matches('.shortcut-hold')) rows[index].hold = event.target.checked;
    else { rows[index].target = event.target.value; refresh(index); }
  };
  form.querySelector('#shortcut-add').onclick = () => {
    rows.push({ shortcut: '', target: '' }); armed = -1; note.textContent = ''; draw();
    at(rows.length - 1, 'select').focus();
  };
  form.querySelector('#shortcut-reset').onclick = () => {
    rows = DEFAULT_SHORTCUTS.map(row => ({ ...row })); armed = -1; note.textContent = 'OK will put back the default shortcuts.'; draw();
  };

  // While a row waits for its shortcut, keys and mouse buttons belong to it and not to the dialog.
  // The dialog element is shared with every other popup, so these listeners end with this one.
  const listening = new AbortController(), listen = (type, handler) => element.addEventListener(type, handler, { capture: true, signal: listening.signal });
  const tap = modifierTap();
  listen('keydown', event => {
    if (armed < 0 || event.isComposing) return;
    tap.down(event);
    if (event.key === 'Tab') { disarm(); return; }
    event.preventDefault(); event.stopPropagation();
    if (event.repeat) return;
    if (event.key === 'Escape') { disarm(); return; }
    const shortcut = keyShortcut(event);
    if (shortcut) capture(shortcut);
    else if (event.key === 'Enter') note.textContent = 'Escape, Enter and Tab cannot be shortcuts.';
  });
  listen('keyup', event => {
    const shortcut = tap.up(event);
    if (armed >= 0 && shortcut) capture(shortcut);
  });
  listen('mousedown', event => {
    tap.cancel();
    if (armed < 0) return;
    const shortcut = mouseShortcut(event);
    if (shortcut) capture(shortcut);
    else if (!event.target.closest('.shortcut-key.armed')) disarm();
  });
  draw();
  const saved = await pending;
  listening.abort();
  return saved ? completeShortcuts(rows) : null;
}
