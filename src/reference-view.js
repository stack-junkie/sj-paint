// View maths for the reference window. A view is { zoom, x, y }: the zoom is screen pixels per picture pixel and
// (x, y) is where the picture's top left corner sits in the window, in screen pixels.

export const ZOOM_MAX = 64;
/** How much of the picture stays inside the window when it is moved, in screen pixels. */
const KEEP = 48;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));

/** The zoom at which the whole picture fits the window. */
export const fitZoom = (iw, ih, vw, vh) => Math.min(vw / iw, vh / ih);
/** The least the picture can be zoomed out to: a quarter of the fitting zoom, and never above 1. */
export const zoomMin = (iw, ih, vw, vh) => Math.min(1, fitZoom(iw, ih, vw, vh)) / 4;

/** The picture at `zoom`, centered. */
export function centeredView(zoom, iw, ih, vw, vh) {
  return { zoom, x: (vw - iw * zoom) / 2, y: (vh - ih * zoom) / 2 };
}
export const fitView = (iw, ih, vw, vh) => centeredView(fitZoom(iw, ih, vw, vh), iw, ih, vw, vh);
export const actualView = (iw, ih, vw, vh) => centeredView(1, iw, ih, vw, vh);

/** Move the picture so that some of it always stays in the window. */
export function keepInside(view, iw, ih, vw, vh) {
  const w = iw * view.zoom, h = ih * view.zoom;
  const mx = Math.min(KEEP, w, vw), my = Math.min(KEEP, h, vh);
  return { zoom: view.zoom, x: clamp(view.x, mx - w, vw - mx), y: clamp(view.y, my - h, vh - my) };
}

export function moveView(view, dx, dy, iw, ih, vw, vh) {
  return keepInside({ zoom: view.zoom, x: view.x + dx, y: view.y + dy }, iw, ih, vw, vh);
}

/** Zoom by `factor` and keep the picture point under (px, py) where it is. */
export function zoomAt(view, factor, px, py, iw, ih, vw, vh) {
  const zoom = clamp(view.zoom * factor, zoomMin(iw, ih, vw, vh), ZOOM_MAX);
  const k = zoom / view.zoom;
  return keepInside({ zoom, x: px - (px - view.x) * k, y: py - (py - view.y) * k }, iw, ih, vw, vh);
}

/** The picture pixel under (px, py), or null outside the picture. */
export function pixelAt(view, px, py, iw, ih) {
  const x = Math.floor((px - view.x) / view.zoom), y = Math.floor((py - view.y) / view.zoom);
  return x >= 0 && y >= 0 && x < iw && y < ih ? [x, y] : null;
}

/** The whole picture pixels that show in the window, and where the first one lands, in screen pixels. */
export function visibleBox(view, iw, ih, vw, vh) {
  const x0 = clamp(Math.floor(-view.x / view.zoom), 0, iw), y0 = clamp(Math.floor(-view.y / view.zoom), 0, ih);
  const x1 = clamp(Math.ceil((vw - view.x) / view.zoom), 0, iw), y1 = clamp(Math.ceil((vh - view.y) / view.zoom), 0, ih);
  if (x1 <= x0 || y1 <= y0) return null;
  return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0, dx: view.x + x0 * view.zoom, dy: view.y + y0 * view.zoom, dw: (x1 - x0) * view.zoom, dh: (y1 - y0) * view.zoom };
}

export const hex = (r, g, b) => '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('');
