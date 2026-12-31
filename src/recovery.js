import { withRecording } from './time-lapse.js';
import PROJECT from './project-format.json' with {type: 'json'};

const preference = 'sj-recovery';
// The wait between copies: long enough that encoding takes about a twentieth of the time, but 15 seconds to 5 minutes.
const waitAfter = took => Math.min(300000, Math.max(15000, 20 * took));
const safeName = name => String(name).replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim().slice(0, 250) || 'Untitled';

// Only the current session's draft is replaced. Older drafts stay available until
// explicitly deleted or a successful handoff to a new draft or saved document.
export function startRecovery({ doc, lapse, desktop, storage, name, report, busy, clock = globalThis }) {
  if (!desktop?.listRecovery) return null;
  let enabled = storage.getItem(preference) !== 'off';
  let timer, writing = false, again = false, written, current = false, adopted, failure;
  let generation = doc.captureEditTarget().generation, epoch = 0;
  let operations = Promise.resolve();
  // No copy is scheduled to start before this time.
  let earliest = 0;
  const now = () => clock.now?.() ?? performance.now();
  function warn(message) {
    if (failure !== message) report(message);
    failure = message;
  }
  function enqueue(operation, reportFailure = true) {
    const result = operations.then(operation);
    operations = result.catch(() => { if (reportFailure) warn('Could not update recovery files. Save your work as a project.'); });
    return result;
  }
  function cancelTimer() {
    clock.clearTimeout(timer);
    timer = undefined;
  }
  function discardAdopted() {
    const id = adopted;
    adopted = undefined;
    if (id) enqueue(() => desktop.discardRecovery(id));
  }
  function clear({ keepPrevious = false } = {}) {
    epoch++;
    cancelTimer();
    written = undefined;
    earliest = 0;
    if (current) {
      current = false;
      enqueue(() => desktop.discardRecovery());
    }
    if (!keepPrevious) discardAdopted();
    return operations;
  }
  function schedule(delay = 5000) {
    if (!enabled || !doc.dirty || timer !== undefined || writing || doc.revision === written) return;
    timer = clock.setTimeout(() => { timer = undefined; void flush(); }, Math.max(delay, earliest - now()));
  }
  function changed() {
    const target = doc.captureEditTarget();
    if (generation !== target.generation || !doc.dirty) {
      generation = target.generation;
      void clear();
    }
    schedule();
  }
  async function flush() {
    cancelTimer();
    if (!enabled || !doc.dirty || doc.revision === written) return operations;
    // A copy is being written. Run this one as soon as that ends.
    if (writing) { again = true; return operations; }
    if (busy() || doc.captureEditTarget().transaction) { schedule(1000); return; }
    const request = epoch, revision = doc.revision;
    const drawing = safeName(name());
    const started = now();
    let took = 0;
    writing = true;
    try {
      const recording = lapse?.snapshot();
      const text = await doc.recoveryText();
      const project = recording ? await withRecording(text,recording) : text;
      took = now() - started;
      if (request !== epoch) return;
      current = true;
      await enqueue(() => desktop.writeRecovery({ name: drawing, project }), false);
      if (request !== epoch) return;
      written = revision;
      failure = undefined;
      discardAdopted();
    } catch {
      if (request === epoch) warn('Recovery copy unavailable. Save this drawing as a project.');
    } finally {
      writing = false;
      const wanted = again;
      again = false;
      if (request === epoch) earliest = wanted ? 0 : now() + (failure ? 60000 : waitAfter(took));
      schedule(wanted ? 0 : 5000);
    }
  }
  doc.addEventListener('change', changed);
  schedule();
  return {
    get enabled() { return enabled; },
    get warning() { return failure; },
    setEnabled(on) {
      if (enabled === on) return;
      if (on) storage.removeItem(preference);
      else storage.setItem(preference, 'off');
      enabled = on;
      if (on) schedule();
      else void clear({ keepPrevious: true });
    },
    recordingChanged() {
      epoch++; written=undefined; earliest=0; cancelTimer();
      if (writing) again=true;
      else schedule(0);
    },
    adopt(id, recording) { lapse?.restore(recording); adopted = id; schedule(0); },
    clear, flush,
    settled: () => operations,
  };
}

export async function showRecovery({ desktop, recovery, doc, state, dialog, esc, report, ready, replace, startup = false }) {
  const drafts = await desktop.listRecovery();
  if (startup && (!drafts.length || !ready())) return;
  while (drafts.length) {
    const choices = drafts.map(({name, updatedAt}, index) =>
      `<option value="${index}">${esc(name)} (${updatedAt ? esc(new Date(updatedAt).toLocaleString()) : 'unknown date'})</option>`).join('');
    const choice = await dialog('Recover drawings',
      `<p>Open a recovery copy as an unsaved project. The original file stays untouched.</p>
      <label>Saved locally<select name="draft">${choices}</select></label>
      <p class="hint">Choose Later to keep these copies in Settings.</p>`, 'Recover', 'Delete copy', 'Later');
    if (!choice) return;
    const index = Number(choice.draft);
    const draft = drafts[index];
    if (!draft) return;
    if (choice.alternate) {
      if (!await dialog('Delete recovery copy?', `<p>Delete the recovery copy of ${esc(draft.name)} from this device?</p>`, 'Delete')) continue;
      await desktop.discardRecovery(draft.id);
      drafts.splice(index, 1);
      if (!drafts.length) return;
      continue;
    }
    const data = await desktop.readRecovery(draft.id);
    const project = JSON.parse(data.project);
    await replace(async () => {
      await doc.load(project);
      state.name = safeName(data.name).replace(/ \(recovered\)$/i, '') + ' (recovered)';
      state.project = true;
      state.format = PROJECT.extension;
      doc.dirty = true;
      recovery.adopt(draft.id,project.timeLapse);
    });
    return;
  }
  report('There are no recovery copies on this device.');
}
