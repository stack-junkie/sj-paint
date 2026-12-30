import { EFFECTS } from './sj-effects.js';
import { errorMessage } from './canvas-memory.js';
import './filter-actions.css';

const key = 'sj-filter-actions-v1';
const label = id => EFFECTS.find(item => item.id === id)?.label ?? 'Unavailable filter';

function load() {
  const entries = JSON.parse(localStorage.getItem(key) ?? '[]');
  if (!Array.isArray(entries) || entries.some(item => !item?.name || typeof item.name !== 'string' ||
      !Array.isArray(item.steps) || !item.steps.length)) throw new Error('Could not read the saved filter actions.');
  return entries;
}

export function createFilterActions({ doc, dialog, toast, esc }) {
  const indicator = document.querySelector('#recording-filters');
  let recording = null;
  function refresh() {
    indicator.hidden = !recording;
    if (recording) indicator.textContent = 'Recording filters (' + recording.steps.length + ')';
  }
  function applied(fx, values, copy) {
    if (!recording) return;
    if (fx.newLayer || copy) return toast('Only filters applied in place are recorded. This step was skipped.');
    recording.steps.push({ id: fx.id, values });
    refresh();
  }
  function store(entries) {
    try { localStorage.setItem(key, JSON.stringify(entries)); return true; }
    catch { toast('Could not save filter actions. Check available storage.'); return false; }
  }
  async function play({ name, steps }) {
    if (doc.selection || doc.maskEditing || !doc.layerShown(doc.activeLayer)) return toast('Finish the selection or mask and show the active layer first.');
    const target = doc.captureEditTarget();
    const pending = dialog(name, '<p role="status">Preparing filters…</p>', 'Cancel', null, null);
    const status = document.querySelector('#dialog [role=status]');
    let worker, ended = false;
    const cancel = () => { ended = true; worker?.terminate(); };
    pending.then(cancel);
    const active = () => !ended && status.isConnected && status.closest('dialog').open;
    const stop = message => {
      if (!active()) return;
      status.closest('form').requestSubmit();
      cancel();
      if (message) toast(message);
    };
    try {
      const bitmap = await createImageBitmap(target.canvas);
      if (!active()) { bitmap.close(); return; }
      try {
        worker = new Worker(new URL('./filter-sequence-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
          if (!active()) return;
          if (data.status) { status.textContent = data.status; return; }
          if (data.error) return stop(data.error);
          try { doc.applyEffect(target, name, data.image); stop(); }
          catch (error) { stop(errorMessage(error)); }
        };
        worker.onerror = event => { event.preventDefault(); stop('Could not run the filter action.'); };
        worker.onmessageerror = () => stop('Could not read the filter result.');
        worker.postMessage({ bitmap, steps, lockAlpha: target.layer.lockAlpha }, [bitmap]);
      } catch (error) { bitmap.close(); throw error; }
    } catch (error) { stop(errorMessage(error)); }
    await pending;
  }
  async function open() {
    let actions;
    try { actions = load(); } catch (error) { toast(errorMessage(error)); return; }
    const list = steps => '<ol class="action-steps">' + steps.map(step => '<li>' + esc(label(step?.id)) + '</li>').join('') + '</ol>';
    if (recording) {
      const { name, steps } = recording;
      const result = await dialog('Recording · ' + name, steps.length ? list(steps) : '<p>Apply filters to the active layer to add steps.</p>', 'Save action', 'Discard', 'Keep recording');
      if (!result) return;
      if (!result.alternate) {
        if (!steps.length) return toast('Apply at least one filter before saving.');
        if (!store([...actions, recording])) return;
      }
      recording = null;
      refresh();
      return;
    }
    const items = actions.map(({ name, steps }, index) => `
      <div class="filter-action">
        <details><summary>${esc(name)} (${steps.length})</summary>${list(steps)}</details>
        <button type="button" data-play="${index}">Run</button>
        <button type="button" data-forget="${index}">Delete</button>
      </div>`).join('');
    const pending = dialog('Filter actions', `
      <p>Record filters as you apply them. Run the same steps on another layer and undo them together.</p>
      ${items}<label>New action name<input name="actionName" required maxlength="80" autocomplete="off"></label>
      <p class="hint">Apply each filter in place. Click Recording filters in the menu bar to finish.</p>`, 'Record');
    const form = document.querySelector('#dialog form'), field = form.elements.actionName;
    let chosen;
    field.oninput = () => {
      const name = field.value.trim();
      field.setCustomValidity(!name ? 'Enter a name.' : actions.some(item => item.name === name) ? 'That name is already in use.' : '');
    };
    form.querySelectorAll('[data-play],[data-forget]').forEach(button => {
      button.onclick = () => { chosen = button.dataset; form.querySelector('#dialog-cancel').click(); };
    });
    const result = await pending;
    if (chosen?.play !== undefined) return play(actions[chosen.play]);
    if (chosen?.forget !== undefined) {
      const action = actions[chosen.forget];
      if (await dialog('Delete filter action?', '<p>' + esc(action.name) + '</p>', 'Delete')) store(actions.filter(item => item !== action));
      return open();
    }
    if (result?.actionName.trim()) { recording = { name: result.actionName.trim(), steps: [] }; refresh(); }
  }
  return { open, applied };
}
