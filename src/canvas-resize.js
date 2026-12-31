import { errorMessage } from './canvas-memory.js';
import { PAINT_LIMITS } from './engine.js';

// The gesture owns only a candidate rectangle. Pixels and history change once,
// on pointer release or keyboard confirmation; every preview shares this owner.
// In a mirrored view a handle stays where it is on the screen and moves the side of the picture that is shown there.
export function bindCanvasResize({ doc, stage, viewport, view, zoom, canStart, prepare, changed, reportError }) {
  const preview = stage.querySelector('#canvas-resize-preview');
  const announcement = document.createElement('span');
  announcement.className = 'canvas-resize-announcement';
  announcement.setAttribute('role', 'status');
  announcement.setAttribute('aria-live', 'polite');
  stage.append(announcement);
  let gesture = null;
  function clearGesture(message) {
    if (!gesture) return false;
    const previous = gesture;
    gesture = null;
    preview.hidden = true;
    stage.classList.remove('resizing-canvas', 'keyboard-resize');
    if (previous.pointerId !== null && previous.handle.hasPointerCapture(previous.pointerId)) previous.handle.releasePointerCapture(previous.pointerId);
    if (previous.mode === 'keyboard') announcement.textContent = message;
    changed();
    return true;
  }
  function cancel() { return clearGesture('Canvas resize cancelled.'); }
  function updateCandidate(dx, dy) {
    const g = gesture;
    if (!g) return;
    const clamp = value => Math.max(1, Math.min(PAINT_LIMITS.maxDimension, value));
    const width = clamp(g.width + (g.edge.includes('w') ? -dx : g.edge.includes('e') ? dx : 0));
    const height = clamp(g.height + (g.edge.includes('n') ? -dy : g.edge.includes('s') ? dy : 0));
    const left = g.edge.includes('w') ? g.width - width : 0;
    const top = g.edge.includes('n') ? g.height - height : 0;
    g.candidate = { width, height, left, top };
    // Retain the accepted displacement so reversing a keyboard step at a
    // dimension limit responds immediately, with no accumulated overshoot.
    g.dx = g.edge.includes('w') ? left : width - g.width;
    g.dy = g.edge.includes('n') ? top : height - g.height;
    g.error = null;
    try { doc.assertCanvasSize(width, height); } catch (error) { g.error = error; }
    Object.assign(preview.style, { left: `${Math.min(view.across(left), view.across(left + width)) * g.zoom}px`, top: `${top * g.zoom}px`, width: `${width * g.zoom}px`, height: `${height * g.zoom}px` });
    preview.classList.toggle('invalid', Boolean(g.error));
    preview.hidden = false;
    if (g.mode === 'keyboard') announcement.textContent = g.error ? g.error.message : `Canvas preview: ${width} by ${height} pixels. Enter applies; Escape cancels.`;
    changed();
  }
  /** A distance to the right on the screen as one in the picture. */
  const inPicture = distance => view.mirrored ? -distance : distance;
  const sideInPicture = edge => view.mirrored ? edge.replace(/[we]/, side => side === 'w' ? 'e' : 'w') : edge;
  function update(event) {
    const g = gesture;
    if (!g || g.mode !== 'pointer' || event.pointerId !== g.pointerId) return;
    const [dx, dy] = view.turn.delta(event.clientX - g.x + viewport.scrollLeft - g.scrollX, event.clientY - g.y + viewport.scrollTop - g.scrollY);
    updateCandidate(inPicture(Math.round(dx / g.zoom)), Math.round(dy / g.zoom));
  }
  function begin(handle, event = null) {
    if (gesture || !canStart()) return false;
    prepare();
    if (!event) handle.focus({ preventScroll: true });
    gesture = { handle, mode: event ? 'pointer' : 'keyboard', pointerId: event?.pointerId ?? null, edge: sideInPicture(handle.dataset.handle),
      x: event?.clientX, y: event?.clientY, width: doc.width, height: doc.height,
      zoom: zoom(), scrollX: viewport.scrollLeft, scrollY: viewport.scrollTop, dx: 0, dy: 0 };
    if (event) handle.setPointerCapture(event.pointerId);
    stage.classList.add('resizing-canvas');
    stage.classList.toggle('keyboard-resize', !event);
    updateCandidate(0, 0);
    return true;
  }
  function commit() {
    if (!gesture) return;
    const { candidate, error } = gesture;
    clearGesture(error ? error.message : `Canvas resized to ${candidate.width} by ${candidate.height} pixels.`);
    if (error) { reportError(error); return; }
    try { doc.resizeCanvas(candidate.width, candidate.height, { offsetX: -candidate.left, offsetY: -candidate.top }); }
    catch (error) { announcement.textContent = errorMessage(error); reportError(error); }
  }
  const names = { nw: 'top left', n: 'top', ne: 'top right', w: 'left', e: 'right', sw: 'bottom left', s: 'bottom', se: 'bottom right' };
  for (const handle of stage.querySelectorAll('.resize-handle')) {
    const edge = handle.dataset.handle;
    const axes = edge === 'n' || edge === 's' ? 'Up and Down' : edge === 'w' || edge === 'e' ? 'Left and Right' : 'Arrow';
    handle.tabIndex = 0;
    handle.setAttribute('role', 'button');
    handle.setAttribute('aria-label', `Resize canvas ${names[edge]}`);
    const instructions = `${axes} keys move this edge by 1 pixel; Shift moves 10 pixels. Enter applies; Escape or leaving the handle cancels.`;
    handle.setAttribute('aria-description', instructions);
    handle.title = `Resize canvas ${names[edge]}. ${instructions}`;
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || gesture || !canStart()) return;
      event.preventDefault();
      begin(handle, event);
    });
    handle.addEventListener('pointermove', update);
    handle.addEventListener('pointerup', event => {
      if (!gesture || gesture.mode !== 'pointer' || event.pointerId !== gesture.pointerId) return;
      update(event);
      commit();
    });
    for (const type of ['pointercancel', 'lostpointercapture']) handle.addEventListener(type, event => {
      if (gesture?.pointerId === event.pointerId) cancel();
    });
    handle.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(event.key)) return;
      // Escape retains its document-wide cancellation route when this module
      // has no gesture, including while a dormant handle happens to be focused.
      if (event.key === 'Escape' && !gesture) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') { cancel(); return; }
      if (gesture && (gesture.mode !== 'keyboard' || gesture.handle !== handle)) return;
      if (event.key === 'Enter') { commit(); return; }
      const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      if (horizontal ? !/[we]/.test(edge) : !/[ns]/.test(edge)) return;
      if (!gesture && !begin(handle)) return;
      const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1);
      updateCandidate(gesture.dx + (horizontal ? inPicture(step) : 0), gesture.dy + (horizontal ? 0 : step));
    });
    handle.addEventListener('blur', () => { if (gesture?.mode === 'keyboard' && gesture.handle === handle) cancel(); });
  }
  // A command that replaces document state cannot retain an old rectangle.
  doc.addEventListener('change', cancel);
  window.addEventListener('blur', cancel);
  return { cancel, get candidate() { return gesture?.candidate ?? null; } };
}

// Both fields share a draft. Leaving the status bar discards it so a stray
// click cannot crop a drawing while the second dimension is still being typed.
export function bindDimensions({ doc, element, applyIcon, canStart, prepare, focusCanvas, reportError }) {
  const field = axis =>
    `<button type="button" title="Edit canvas ${axis}" aria-label="Edit canvas ${axis}"></button>` +
    `<input hidden type="text" inputmode="numeric" autocomplete="off" aria-label="Canvas ${axis} in pixels"
      title="Enter to resize from the top left. Esc to cancel.">`;
  element.innerHTML = field('width') + ' × ' + field('height') + 'px' +
    `<button hidden type="button" title="Apply canvas size" aria-label="Apply canvas size">${applyIcon}</button>`;
  const [width, height, apply] = element.querySelectorAll('button');
  const inputs = [...element.querySelectorAll('input')];
  function edit(active) {
    width.hidden = height.hidden = active;
    apply.hidden = !active;
    for (const input of inputs) input.hidden = !active;
  }
  function start(index) {
    if (!canStart()) return;
    inputs[0].value = doc.width;
    inputs[1].value = doc.height;
    edit(true);
    inputs[index].focus();
  }
  function finish() {
    edit(false);
    focusCanvas();
  }
  function commit() {
    if (apply.hidden || !canStart()) return;
    const invalid = inputs.find(input => !/^\d+$/.test(input.value.trim()) || Number(input.value) < 1);
    if (invalid) {
      reportError(new Error('Enter a whole number of pixels greater than zero.'));
      invalid.focus();
      invalid.select();
      return;
    }
    const [w, h] = inputs.map(input => Number(input.value));
    try {
      doc.assertCanvasSize(w, h);
      if (w !== doc.width || h !== doc.height) {
        prepare();
        doc.resizeCanvas(w, h);
      }
      finish();
    } catch (error) {
      reportError(error);
    }
  }
  width.onclick = () => start(0);
  height.onclick = () => start(1);
  apply.onclick = commit;
  for (const input of inputs) input.onfocus = () => input.select();
  element.addEventListener('keydown', e => {
    if (e.isComposing || apply.hidden || !['Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') finish();
    else commit();
  });
  const cancel = () => { if (!apply.hidden) edit(false); };
  element.addEventListener('focusout', e => { if (!element.contains(e.relatedTarget)) cancel(); });
  doc.addEventListener('change', cancel);
  window.addEventListener('blur', cancel);
  return size => {
    if (width.textContent !== String(size.width)) width.textContent = size.width;
    if (height.textContent !== String(size.height)) height.textContent = size.height;
  };
}
