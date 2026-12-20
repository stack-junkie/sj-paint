// Runs a command that looks through the whole picture, such as a fill or the magic wand. On a large picture that takes a while, so it runs in
// slices under a dialog. The dialog is there from the start, so nothing else can edit the drawing, but it stays unseen for a moment.
import { finish, inSlices } from './pixel-region.js';
import { isLarge } from './stroke-surfaces.js';

/**
 * Run steps that change the document only in their last one, see pixel-region.js. Cancel, Escape or any change to the document ends them
 * before that, and `report` gets a message that says so. `inParts` says whether the picture is large enough for this. Returns their result, or undefined when they were ended.
 */
export async function runSearch(doc, label, steps, report, inParts = isLarge(doc)) {
  if (!inParts) return finish(steps);
  const target = doc.captureEditTarget(), panel = document.createElement('dialog'), focused = document.activeElement;
  panel.className = 'search-progress';
  panel.setAttribute('aria-labelledby', 'search-progress-title');
  panel.innerHTML = '<h2 id="search-progress-title"></h2><p class="dialog-content" role="status">Working through the picture…</p><footer><button type="button">Cancel</button></footer>';
  panel.querySelector('h2').textContent = label;
  let ended = '';
  const cancel = () => { ended ||= `${label} canceled.`; };
  panel.querySelector('button').onclick = cancel;
  // Escape can also close a dialog without asking first.
  panel.oncancel = event => { event.preventDefault(); cancel(); }; panel.onclose = cancel;
  document.body.append(panel); panel.showModal();
  try {
    return await inSlices(steps, () => {
      if (!doc.matchesEditTarget(target)) ended ||= `${label} canceled because the drawing changed.`;
      if (ended) throw new Error(ended);
    });
  } catch (error) {
    if (!ended) throw error;
    report(ended);
  } finally {
    panel.onclose = null; panel.remove();
    focused?.focus({ preventScroll: true });
  }
}
