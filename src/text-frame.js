import { resizeCursor } from './resize-cursor.js';

const HANDLES = { nw: [0, 0], n: [.5, 0], ne: [1, 0], e: [1, .5], se: [1, 1], s: [.5, 1], sw: [0, 1], w: [0, .5] };
const MIN_SCREEN = 20, SNAP = Math.PI / 12;

/**
 * Move, resize and rotate affordances for the text box being typed in.
 * `box` holds x, y (document pixels of the top-left corner) and angle (radians,
 * about that corner). The textarea keeps its own size; this module only edits
 * the box and the textarea's CSS geometry, then reports the change.
 * `across` and `mirrored` come from the document view. In a mirrored view the textarea and the frame still read from left to right,
 * so their top-left corner is where the top-right corner of the box is in the document.
 */
export function bindTextFrame({ viewport, stage, editor, box, view, zoom, changed }) {
  const document = editor.ownerDocument;
  // A fixed layer over the visible workspace: handles may sit past the canvas
  // edge without changing the scroll area.
  const clip = document.createElement('div'); clip.className = 'text-frame-layer';
  const frame = document.createElement('div'); frame.className = 'text-frame';
  const part = (className, name, label) => {
    const el = document.createElement('div'); el.className = className; el.dataset.part = name;
    if (label) el.title = label;
    frame.append(el); return el;
  };
  for (const edge of ['top', 'right', 'bottom', 'left']) part(`text-frame-edge ${edge}`, 'move', 'Move text');
  const handles = Object.keys(HANDLES).map(name => {
    const el = part('text-frame-handle', name, 'Resize text box');
    el.style.left = `${HANDLES[name][0] * 100}%`; el.style.top = `${HANDLES[name][1] * 100}%`;
    return el;
  });
  part('text-frame-rotate', 'rotate', 'Rotate text');
  clip.append(frame); viewport.append(clip);

  const rotate = ([x, y], angle) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
  const size = () => [editor.offsetWidth / zoom(), editor.offsetHeight / zoom()];
  /** The box, `width` wide, as it lies on the stage, and a box on the stage as it lies in the document. */
  const turn = ({ x, y, angle }, width) => {
    if (!view.mirrored) return { x, y, angle };
    const [dx, dy] = rotate([width, 0], angle);
    return { x: view.across(x + dx), y: y + dy, angle: -angle || 0 };
  };

  function sync() {
    const z = zoom(), at = turn(box, size()[0]), transform = at.angle ? `rotate(${at.angle}rad)` : '';
    Object.assign(editor.style, { left: `${at.x * z}px`, top: `${at.y * z}px`, transformOrigin: '0 0', transform });
    const bounds = viewport.getBoundingClientRect(), left = bounds.left + viewport.clientLeft, top = bounds.top + viewport.clientTop;
    const [sx, sy] = view.turn.screen(at.x * z, at.y * z);
    const total = at.angle + view.turn.angle * Math.PI / 180;
    Object.assign(clip.style, { left: `${left}px`, top: `${top}px`, width: `${viewport.clientWidth}px`, height: `${viewport.clientHeight}px` });
    Object.assign(frame.style, { left: `${sx - left}px`, top: `${sy - top}px`, width: `${editor.offsetWidth}px`, height: `${editor.offsetHeight}px`, transform: total ? `rotate(${total}rad)` : '' });
    for (const handle of handles) {
      const [hx, hy] = HANDLES[handle.dataset.part];
      handle.style.cursor = resizeCursor(rotate([hx - .5, hy - .5], total));
    }
  }

  let gesture = null;
  function begin(e) {
    const name = e.target.dataset?.part;
    if (!name || e.button !== 0 || gesture) return;
    // Keep typing focus and the text session: the canvas never sees this press.
    e.preventDefault(); e.stopPropagation();
    const [width, height] = size(), at = turn(box, width), style = editor.ownerDocument.defaultView.getComputedStyle(editor);
    gesture = { name, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, x: at.x, y: at.y, angle: at.angle, width, height,
      chrome: [editor.offsetWidth - parseFloat(style.width), editor.offsetHeight - editor.clientHeight] };
    if (name === 'rotate') {
      const [px, py] = view.turn.local(e.clientX, e.clientY), z = zoom(), center = rotate([width / 2, height / 2], at.angle);
      gesture.center = [at.x + center[0], at.y + center[1]];
      gesture.pointerAngle = Math.atan2(py - gesture.center[1] * z, px - gesture.center[0] * z);
    }
    e.target.setPointerCapture(e.pointerId); frame.classList.add('dragging');
  }
  function move(e) {
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    e.preventDefault();
    const z = zoom(), delta = view.turn.delta((e.clientX - gesture.clientX) / z, (e.clientY - gesture.clientY) / z);
    let { x, y, angle, width, height } = gesture;
    if (gesture.name === 'move') { x += delta[0]; y += delta[1]; }
    else if (gesture.name === 'rotate') {
      const [px, py] = view.turn.local(e.clientX, e.clientY);
      const pointer = Math.atan2(py - gesture.center[1] * z, px - gesture.center[0] * z);
      angle += pointer - gesture.pointerAngle;
      if (e.shiftKey) angle = Math.round(angle / SNAP) * SNAP;
      angle = Math.atan2(Math.sin(angle), Math.cos(angle));
      if (Math.abs(angle) < 1e-9) angle = 0;
      const half = rotate([gesture.width / 2, gesture.height / 2], angle);
      x = gesture.center[0] - half[0]; y = gesture.center[1] - half[1];
    } else {
      const [hx, hy] = HANDLES[gesture.name], local = rotate(delta, -gesture.angle), min = MIN_SCREEN / z;
      if (hx === 1) width = Math.max(min, gesture.width + local[0]); else if (hx === 0) width = Math.max(min, gesture.width - local[0]);
      if (hy === 1) height = Math.max(min, gesture.height + local[1]); else if (hy === 0) height = Math.max(min, gesture.height - local[1]);
      if (!gesture.angle) { width = Math.round(width); height = Math.round(height); }
      const shift = rotate([hx === 0 ? gesture.width - width : 0, hy === 0 ? gesture.height - height : 0], gesture.angle);
      x += shift[0]; y += shift[1];
      if (hx !== .5) editor.style.width = `${Math.max(1, width * z - gesture.chrome[0])}px`;
      if (hy !== .5) editor.style.height = editor.style.minHeight = `${Math.max(1, height * z - gesture.chrome[1])}px`;
    }
    Object.assign(box, turn({ x, y, angle }, width));
    // Upright text stays on whole document pixels.
    if (!box.angle) { box.x = Math.round(box.x); box.y = Math.round(box.y); }
    sync(); changed();
  }
  function end(e) {
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    gesture = null; frame.classList.remove('dragging');
    if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    editor.focus({ preventScroll: true });
  }
  frame.addEventListener('pointerdown', begin);
  frame.addEventListener('pointermove', move);
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
  // The press must not move focus out of the textarea.
  frame.addEventListener('mousedown', e => e.preventDefault());
  const follow = () => sync();
  viewport.addEventListener('scroll', follow, { passive: true });
  const resize = new ResizeObserver(follow); resize.observe(viewport);
  sync();
  return { sync, get active() { return gesture !== null; }, dispose() { viewport.removeEventListener('scroll', follow); resize.disconnect(); clip.remove(); gesture = null; } };
}
