// Reference window: a picture from disk, shown in a panel beside the drawing. It is never part of the document, so it
// has no layer, no save, no export and no undo step. The panel holds one decoded copy and frees it when the picture is
// replaced or cleared.
import { PaintDocument } from './engine.js';
import { actualView, fitView, hex, moveView, pixelAt, visibleBox, zoomAt } from './reference-view.js';

/** The markup inside the panel, after its title bar. */
export const referenceBody = ({ button }) => `
  <div class="ref-actions">${button('reference-open', 'Choose picture…', 'folder')}${button('reference-fit', 'Fit picture to the window', 'fit')}<button type="button" data-action="reference-100" title="Show the picture at 100%" aria-label="Show the picture at 100%">100%</button>${button('reference-clear', 'Clear picture', 'trash')}</div>
  <div class="ref-view" tabindex="0" role="img" aria-label="Reference picture. None chosen."><canvas aria-hidden="true"></canvas><p class="ref-empty">Choose a picture to keep beside your drawing.</p></div>
  <div class="ref-status" role="status"></div>`;

/** A decoded open result as one flat canvas. Layered projects are drawn through a throwaway document that is freed at once. */
export async function flattenPicture(result) {
  if (result?.canvas) return result.canvas;
  if (!result?.data) throw new Error('That file has no picture to show.');
  const temp = new PaintDocument(1, 1);
  try {
    if (result.format === 'paint' || result.raster) temp.loadRaster(result.data);
    else await temp.load(result.data);
    return temp.composite({ includeSelection: false });
  } finally { for (const layer of temp.layers) for (const surface of [layer.canvas, layer.mask]) if (surface) surface.width = surface.height = 0; }
}

/**
 * `open` runs the app's validated file open and resolves to a decoded file or null. `isPicker` says whether the color picker
 * tool is chosen, and `pick(color, secondary)` takes a color from the picture. `report` shows an error.
 */
export function createReferenceWindow({ panel, open, isPicker, pick, report }) {
  const view = panel.querySelector('.ref-view'), screen = view.querySelector('canvas'), status = panel.querySelector('.ref-status');
  const empty = view.querySelector('.ref-empty');
  let picture = null, name = '', shown = { zoom: 1, x: 0, y: 0 }, size = [0, 0], frame = 0, busy = false, drag = null, readback = null;
  const dpr = () => window.devicePixelRatio || 1;
  const percent = () => Math.round(shown.zoom * 100);

  function label() {
    const text = picture ? `Reference picture ${name}, ${picture.width} by ${picture.height}, ${percent()} percent.` : 'Reference picture. None chosen.';
    view.setAttribute('aria-label', text);
    status.textContent = picture ? `${name} ${picture.width} x ${picture.height}, ${percent()}%` : '';
    empty.hidden = Boolean(picture);
    for (const id of ['reference-fit', 'reference-100', 'reference-clear']) panel.querySelector(`[data-action="${id}"]`).disabled = !picture;
  }
  function draw() {
    frame = 0;
    const [vw, vh] = size, scale = dpr();
    if (!vw || !vh) return;
    const w = Math.round(vw * scale), h = Math.round(vh * scale);
    if (screen.width !== w || screen.height !== h) { screen.width = w; screen.height = h; }
    const context = screen.getContext('2d');
    context.clearRect(0, 0, w, h);
    if (!picture) return;
    const box = visibleBox(shown, picture.width, picture.height, vw, vh);
    if (!box) return;
    // A picture shrunk to fit is smoothed. One at 100% or more shows its pixels as they are.
    context.imageSmoothingEnabled = shown.zoom < 1;
    context.imageSmoothingQuality = 'high';
    context.drawImage(picture, box.sx, box.sy, box.sw, box.sh, box.dx * scale, box.dy * scale, box.dw * scale, box.dh * scale);
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); label(); };
  function measure() {
    const next = [view.clientWidth, view.clientHeight];
    if (!next[0] || !next[1]) return;
    // The picture keeps its middle when the window changes size.
    if (picture && !size[0]) shown = fitView(picture.width, picture.height, ...next);
    else if (picture) shown = { zoom: shown.zoom, x: shown.x + (next[0] - size[0]) / 2, y: shown.y + (next[1] - size[1]) / 2 };
    size = next;
    schedule();
  }
  const change = next => { shown = next; schedule(); };
  const fit = () => picture && size[0] && change(fitView(picture.width, picture.height, ...size));
  const actual = () => picture && size[0] && change(actualView(picture.width, picture.height, ...size));
  const zoomBy = (factor, px = size[0] / 2, py = size[1] / 2) => picture && change(zoomAt(shown, factor, px, py, picture.width, picture.height, ...size));
  const move = (dx, dy) => picture && change(moveView(shown, dx, dy, picture.width, picture.height, ...size));

  function release() {
    if (!picture) return;
    picture.width = picture.height = 0;
    picture = null; readback = null;
  }
  /** Show a decoded canvas, owned by the window from now on. The one shown before is freed. */
  function show(canvas, text) {
    release();
    picture = canvas; name = text;
    if (size[0]) shown = fitView(canvas.width, canvas.height, ...size);
    schedule();
  }
  function clear() { release(); name = ''; schedule(); }

  async function choose() {
    if (busy) return;
    busy = true;
    try {
      const result = await open();
      if (!result) return;
      const canvas = await flattenPicture(result);
      show(canvas, String(result.name || 'Picture').replace(/^.*[/\\]/, ''));
    } catch (error) { report(error); } finally { busy = false; }
  }

  // The true pixel: read from the decoded picture, not from the scaled drawing.
  function colorAt(x, y) {
    readback ??= picture.getContext('2d', { willReadFrequently: true });
    const [r, g, b] = readback.getImageData(x, y, 1, 1).data;
    return hex(r, g, b);
  }
  function point(e) { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  view.addEventListener('wheel', e => {
    if (!picture) return;
    e.preventDefault();
    const [px, py] = point(e);
    zoomBy(Math.pow(1.0018, -Math.max(-240, Math.min(240, e.deltaY))), px, py);
  }, { passive: false });
  view.addEventListener('pointerdown', e => {
    if (!picture || drag) return;
    const secondary = e.button === 2;
    if (isPicker() && (e.button === 0 || secondary)) {
      e.preventDefault();
      const [px, py] = point(e), at = pixelAt(shown, px, py, picture.width, picture.height);
      if (at) pick(colorAt(...at), secondary);
      return;
    }
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    view.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    view.classList.add('panning');
  });
  view.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    move(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  const stop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null; view.classList.remove('panning');
  };
  view.addEventListener('pointerup', stop);
  view.addEventListener('pointercancel', stop);
  view.addEventListener('lostpointercapture', stop);
  view.addEventListener('pointerenter', () => view.classList.toggle('picking', isPicker()));
  view.addEventListener('contextmenu', e => { if (isPicker()) e.preventDefault(); });
  view.addEventListener('keydown', e => {
    if (!picture || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
    if (step) move(...step);
    else if (e.key === '+' || e.key === '=') zoomBy(1.25);
    else if (e.key === '-') zoomBy(1 / 1.25);
    else if (e.key === '0') actual();
    else if (e.key === '1') fit();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  new ResizeObserver(measure).observe(view);
  label();
  return {
    choose, fit, actual, clear,
    has: () => Boolean(picture),
    /** True while the picture is being dragged, so the panels do not hide under the pointer. */
    busy: () => drag !== null,
    /** For tests: the held picture, the view and the displayed canvas. */
    state: () => ({ picture, view: shown, screen }),
  };
}
