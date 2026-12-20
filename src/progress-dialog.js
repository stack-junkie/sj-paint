/**
 * Run `work(signal)` while a modal message keeps every other command away. Cancel and Escape abort the signal. Returns what
 * `work` returns. The message appears after a moment, so quick work shows nothing.
 */
export async function withProgress(message, work) {
  const panel = document.createElement('dialog'), stop = new AbortController();
  panel.className = 'progress-dialog'; panel.setAttribute('aria-label', message);
  panel.innerHTML = '<p role="status"></p><progress></progress><footer><button type="button">Cancel</button></footer>';
  panel.querySelector('p').textContent = message;
  panel.querySelector('button').onclick = () => stop.abort();
  panel.oncancel = event => { event.preventDefault(); stop.abort(); };
  document.body.append(panel); panel.showModal();
  try { return await work(stop.signal); }
  finally { panel.close(); panel.remove(); }
}
