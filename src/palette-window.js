// The builder and swatch window share the same palette, grid and controls.
const key = 'sj-palette-layout';
const edges = ['left', 'right', 'top', 'bottom'];
const clamp = (v, max) => Math.max(0, Math.min(v, max));

export function nearEdge(x, y, bounds) {
  const gaps = [x - bounds.left, bounds.right - x, y - bounds.top, bounds.bottom - y];
  const closest = Math.min(...gaps);
  return closest <= 28 ? edges[gaps.indexOf(closest)] : 'float';
}

export function paletteWindow(panel, dock, render) {
  const workspace = dock.parentElement,
    viewport = workspace.querySelector('#viewport');
  const handle = panel.querySelector('.panel-title'),
    position = panel.querySelector('#pal-position');
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(key)) || {};
  } catch {}
  let side = edges.includes(saved.side) ? saved.side : 'float';
  let x = Number.isFinite(saved.x) ? saved.x : null,
    y = Number.isFinite(saved.y) ? saved.y : 0;
  let width = Number.isFinite(saved.width) ? saved.width : 222,
    height = Number.isFinite(saved.height) ? saved.height : 226;
  const compact = () => !!panel.dataset.side;
  function remember() {
    try {
      localStorage.setItem(key, JSON.stringify({ side, x, y, width, height, compact: compact(), open: !panel.hidden }));
    } catch {}
  }
  function fit() {
    if (panel.dataset.side !== 'float' || panel.hidden) return;
    if (panel.offsetWidth && (panel.offsetWidth !== width || panel.offsetHeight !== height)) {
      width = panel.offsetWidth;
      height = panel.offsetHeight;
      remember();
    }
    const bounds = workspace.getBoundingClientRect();
    const max = bounds.width - panel.offsetWidth;
    panel.style.left = bounds.left + clamp(x ?? max - 12, max) + 'px';
    panel.style.top = bounds.top + clamp(y, bounds.height - panel.offsetHeight) + 'px';
  }
  function place(next) {
    handle.title = next === 'builder' ? '' : 'Drag to move or dock the swatches';
    panel.style.width = next === 'float' ? width + 'px' : '';
    panel.style.height = next === 'float' ? height + 'px' : '';
    if (next === 'builder') {
      delete panel.dataset.side;
      dock.append(panel);
    } else {
      position.value = side = next;
      panel.dataset.side = side;
      if (side === 'top') workspace.before(panel);
      else if (side === 'bottom') workspace.after(panel);
      else if (side === 'left') viewport.before(panel);
      else dock.before(panel);
    }
    fit();
    remember();
    render();
  }
  position.onchange = () => place(position.value);
  window.addEventListener('resize', fit);
  new ResizeObserver(fit).observe(workspace);
  new ResizeObserver(fit).observe(panel);

  // Keep pointer capture on the original handle until drop. A preview tracks
  // the proposed position without moving the canvas underneath the pointer.
  let drag;
  handle.onpointerdown = e => {
    if (!compact() || e.button !== 0 || drag || e.target.closest('button,select')) return;
    const bounds = panel.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.id = 'pal-drop-preview';
    ghost.hidden = true;
    document.body.append(ghost);
    drag = { id: e.pointerId, ghost, dx: Math.min(e.clientX - bounds.left, 160), dy: e.clientY - bounds.top };
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  handle.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    const b = workspace.getBoundingClientRect(),
      next = nearEdge(e.clientX, e.clientY, b);
    const w = next === 'top' || next === 'bottom' ? b.width : next === 'float' ? width : 222;
    const h = next === 'left' || next === 'right' ? b.height : next === 'float' ? height : 112;
    const left = next === 'float' ? clamp(e.clientX - b.left - drag.dx, b.width - w) : next === 'right' ? b.width - w : 0;
    const top =
      next === 'float' ? clamp(e.clientY - b.top - drag.dy, b.height - h) : next === 'bottom' ? b.height - h : 0;
    Object.assign(drag, { next, left, top });
    drag.ghost.hidden = false;
    Object.assign(drag.ghost.style, {
      left: b.left + left + 'px',
      top: b.top + top + 'px',
      width: w + 'px',
      height: h + 'px',
    });
  };
  handle.onpointerup =
    handle.onpointercancel =
    handle.onlostpointercapture =
      e => {
        if (drag?.id !== e.pointerId) return;
        const drop = drag;
        drag = null;
        drop.ghost.remove();
        if (e.type !== 'pointerup' || !drop.next) return;
        if (drop.next === 'float') {
          x = drop.left;
          y = drop.top;
        }
        place(drop.next);
      };
  return {
    compact,
    finish: () => place(side),
    edit: () => place('builder'),
    visibility() {
      fit();
      remember();
    },
    restore() {
      if (saved.compact) {
        panel.hidden = !saved.open;
        place(side);
      }
    },
  };
}
