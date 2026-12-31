// CSS rotates the stage and everything on it. The document stays in picture coordinates.
export function viewTurn(stage, viewport, doc, zoom) {
  let degrees = 0, cos = 1, sin = 0;
  const wrap = document.createElement('div');
  wrap.style.display = 'contents';
  stage.before(wrap); wrap.append(stage);
  const extent = (w, h) => [Math.abs(w * cos) + Math.abs(h * sin), Math.abs(w * sin) + Math.abs(h * cos)];
  function size() {
    if (!degrees) return;
    const [width, height] = extent(doc.width * zoom(), doc.height * zoom());
    Object.assign(wrap.style, { width: width + 'px', height: height + 'px' });
  }
  function delta(x, y) { return [cos * x + sin * y, cos * y - sin * x]; }
  function local(x, y) {
    const r = stage.getBoundingClientRect();
    if (!degrees) return [x - r.left, y - r.top];
    const [u, v] = delta(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2);
    return [u + doc.width * zoom() / 2, v + doc.height * zoom() / 2];
  }
  function screen(x, y) {
    const r = stage.getBoundingClientRect();
    if (!degrees) return [r.left + x, r.top + y];
    x -= doc.width * zoom() / 2; y -= doc.height * zoom() / 2;
    return [(r.left + r.right) / 2 + cos * x - sin * y, (r.top + r.bottom) / 2 + sin * x + cos * y];
  }
  function visible() {
    const view = viewport.getBoundingClientRect();
    const [w, h] = extent(viewport.clientWidth, viewport.clientHeight);
    const [cx, cy] = local(view.left + viewport.clientLeft + viewport.clientWidth / 2, view.top + viewport.clientTop + viewport.clientHeight / 2);
    return [cx - w / 2, cy - h / 2, w, h];
  }
  function rotate(angle) {
    if (!Number.isFinite(angle)) return;
    const next = ((angle % 360 + 540) % 360) - 180;
    if (next === degrees) return;
    const [left, top, width, height] = visible();
    degrees = next;
    cos = Math.cos(next * Math.PI / 180); sin = Math.sin(next * Math.PI / 180);
    stage.style.margin = ''; wrap.style.margin = '';
    if (next) {
      wrap.style.display = 'block';
      wrap.className = 'turned-picture';
      stage.style.transform = 'translate(-50%, -50%) rotate(' + next + 'deg)';
      size();
    } else {
      stage.style.transform = '';
      wrap.className = '';
      wrap.style.display = 'contents';
    }
    const [x, y] = screen(left + width / 2, top + height / 2), v = viewport.getBoundingClientRect();
    viewport.scrollBy(x - v.left - viewport.clientLeft - viewport.clientWidth / 2,
      y - v.top - viewport.clientTop - viewport.clientHeight / 2);
  }
  return { rotate, size, extent, screen, visible, delta, local, get angle() { return degrees; }, get root() { return degrees ? wrap : stage; } };
}
