import './preview-navigation.css';

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/** A single view in source coordinates for all images in a dialog preview. */
export function bindPreview(group, { width, height, crop, pick, hint } = {}) {
  const images = [...group.querySelectorAll('canvas,img')];
  width ??= images[0].width;
  height ??= images[0].height;
  group.classList.add('image-preview');
  group.classList.remove('expanded', 'zoomed');
  if (images.length === 2) {
    const settings = document.createElement('div');
    settings.className = 'preview-settings';
    while (group.nextElementSibling) settings.append(group.nextElementSibling);
    group.after(settings);
  }
  const panes = images.map(image => {
    const pane = document.createElement('div');
    pane.className = 'preview-pane';
    pane.tabIndex = 0;
    pane.setAttribute('aria-label', image.closest('figure')?.querySelector('figcaption')?.textContent ||
      image.getAttribute('aria-label') || 'Preview');
    image.before(pane);
    pane.append(image);
    image.draggable = false;
    return pane;
  });
  const tools = document.createElement('div');
  tools.className = 'preview-tools';
  tools.innerHTML = `<button type="button" aria-label="Zoom preview out" title="Zoom out">−</button>
    <span class="preview-scale"></span>
    <button type="button" aria-label="Zoom preview in" title="Zoom in">+</button>
    <button type="button" id="fx-zoom">Fit image</button>
    <span class="preview-hint"></span>
    <button type="button" aria-pressed="false">Expand</button>`;
  group.append(tools);
  const [minus, plus, fit, expand] = tools.querySelectorAll('button');
  const value = tools.querySelector('.preview-scale');
  tools.querySelector('.preview-hint').textContent = hint || 'Wheel to zoom. Drag to pan.';
  let zoom = 1, centerX = width / 2, centerY = height / 2, drag, scale, fitted;
  let region = { x: 0, y: 0, w: width, h: height }, frame;
  const atFit = () => crop && zoom === 1 && fitted < 1;
  function layout() {
    const w = panes[0].clientWidth, h = panes[0].clientHeight;
    if (!w || !h || group.closest('[aria-busy=true]')) return;
    fitted = Math.min(w / width, h / height);
    scale = fitted * zoom;
    // Keep at least the part that filled each axis at Fit inside the picture.
    const bound = (center, size) => clamp(center, size / (2 * zoom), size - size / (2 * zoom));
    centerX = bound(centerX, width);
    centerY = bound(centerY, height);
    const left = centerX - w / (2 * scale), top = centerY - h / (2 * scale);
    if (crop) {
      // Include a border so a filter can also see pixels outside the visible area.
      const x = Math.max(0, Math.floor(left) - 32), y = Math.max(0, Math.floor(top) - 32);
      const right = Math.min(width, Math.ceil(left + w / scale) + 32);
      const bottom = Math.min(height, Math.ceil(top + h / scale) + 32);
      if (x !== region.x || y !== region.y || right !== region.x + region.w || bottom !== region.y + region.h) {
        region = { x, y, w: right - x, h: bottom - y };
        crop(region, scale);
      }
    }
    for (const image of images) {
      const sx = region.w * scale / image.getAttribute('width'), sy = region.h * scale / image.getAttribute('height');
      image.style.transform = `translate(${(region.x - left) * scale}px, ${(region.y - top) * scale}px) scale(${sx}, ${sy})`;
      image.style.backgroundSize = `${12 / sx}px ${12 / sy}px`;
    }
    value.textContent = `${Number(zoom.toFixed(2))}×`;
    fit.textContent = atFit() ? 'Actual pixels' : 'Fit image';
    group.classList.toggle('zoomed', zoom > 1);
  }
  function redraw() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  }
  function zoomTo(next, x = 0, y = 0) {
    const target = clamp(next, 1, Math.max(32, 1 / fitted));
    if (target === zoom) return;
    centerX += x * (1 / zoom - 1 / target) / fitted;
    centerY += y * (1 / zoom - 1 / target) / fitted;
    zoom = target;
    cancelAnimationFrame(frame);
    layout();
  }
  const reset = () => zoomTo(1);
  minus.onclick = () => zoomTo(zoom / 1.5);
  plus.onclick = () => zoomTo(zoom * 1.5);
  fit.onclick = () => zoomTo(atFit() ? 1 / fitted : 1);
  expand.onclick = () => {
    const large = group.classList.toggle('expanded');
    expand.textContent = large ? 'Restore' : 'Expand';
    expand.setAttribute('aria-pressed', String(large));
    layout();
    group.scrollIntoView({ block: 'nearest' });
  };
  for (const pane of panes) {
    const position = event => {
      const rect = pane.getBoundingClientRect();
      return [event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2];
    };
    pane.addEventListener('wheel', event => {
      if (!event.deltaY) return;
      event.preventDefault();
      if (drag || group.closest('[aria-busy=true]')) return;
      const delta = event.deltaY * (event.deltaMode ? 40 : 1);
      zoomTo(zoom * Math.exp(-clamp(delta, -240, 240) * .0025), ...position(event));
    }, { passive: false });
    pane.onpointerdown = event => {
      if (group.closest('[aria-busy=true]') || drag || (event.button !== 0 && event.button !== 1)) return;
      event.preventDefault();
      pane.focus({ preventScroll: true });
      pane.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, cx: centerX, cy: centerY, moved: false };
    };
    pane.onpointermove = event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      centerX = drag.cx - dx / scale;
      centerY = drag.cy - dy / scale;
      redraw();
    };
    pane.onpointerup = event => {
      if (drag?.id !== event.pointerId) return;
      const click = !drag.moved && event.button === 0;
      drag = null;
      if (!click || pane !== panes[0]) return;
      const [x, y] = position(event);
      const u = (centerX + x / scale) / width, v = (centerY + y / scale) / height;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return;
      if (pick) pick(u, v);
      else if (crop && fitted < 1) {
        if (zoom > 1) reset();
        else { centerX = u * width; centerY = v * height; zoomTo(1 / fitted); }
      }
    };
    pane.onpointercancel = pane.onlostpointercapture = event => { if (drag?.id === event.pointerId) drag = null; };
    pane.onkeydown = event => {
      if (drag || group.closest('[aria-busy=true]')) return;
      if (event.key === '+' || event.key === '=') plus.click();
      else if (event.key === '-') minus.click();
      else if (event.key === '0') reset();
      else if (event.key.startsWith('Arrow')) {
        centerX += (Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')) * 32 / scale;
        centerY += (Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')) * 32 / scale;
        redraw();
      } else return;
      event.preventDefault();
    };
  }
  if (pick) panes[0].classList.add('pickable');
  const resize = new ResizeObserver(layout);
  resize.observe(panes[0]);
  layout();
  return () => { cancelAnimationFrame(frame); resize.disconnect(); };
}
