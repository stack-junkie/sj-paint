import { createCanvas } from './engine.js';
import { LARGE_PIXELS } from './brushes.js';

// Up to this size the screen canvases hold the whole picture. A larger picture gets only the part near the screen.
const WHOLE_SIDE = 16384;
// How far that part reaches past the visible area, in CSS pixels, so a short scroll shows finished pixels.
const MARGIN = 256;

/** The whole number from `low` to `high` whose multiple of `step` is closest to a whole number. */
function alignedTo(step, low, high) {
  let best = low, miss = Infinity;
  for (let value = low; value <= high; value++) {
    const off = Math.abs(value * step - Math.round(value * step));
    if (off < miss - 1e-6) { best = value; miss = off; }
  }
  return best;
}
const covers = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

/**
 * Owns what the picture canvas and the overlay canvas hold of the document. A picture of ordinary size is held whole, one
 * canvas pixel to a document pixel. Of a larger one they hold the part near the screen, at most as fine as the screen shows.
 * Both canvases lie inside `stage`, which always has the size of the whole picture: take pointer positions from the stage.
 */
export function createDocumentView({ doc, stage, viewport, canvas, overlay, zoom }) {
  const picture = canvas.getContext('2d'), marks = overlay.getContext('2d');
  // `part` is a rectangle in canvas pixels, with `scale` canvas pixels to a document pixel. `surface` exists for a partial view.
  let part = { x: 0, y: 0, width: 0, height: 0, scale: 1 }, placed = '', surface = null;
  // What the frames of one selection drag share. `steady` names the drag, `surfaces` is for `renderTo`, and `reach` is where
  // the selection was last drawn. Of a partial view only `view`, the part on screen, is kept up to date: `trail` is every
  // place the selection has been since all of it was drawn.
  let drag = null, seen = null;
  function endDrag() {
    for (const held of Object.values(drag?.surfaces ?? {})) if (held instanceof HTMLCanvasElement) held.width = held.height = 0;
    drag = null;
  }
  const around = (a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
  /** The box in which the next frame of the drag differs from what the canvas holds, or null to draw everything. */
  function dragRegion(reach) {
    if (!drag.reach) { Object.assign(drag, { reach, trail: reach, view: part }); return null; }
    const changed = around(drag.reach, reach);
    drag.reach = reach; drag.trail = around(drag.trail, reach);
    if (!seen) return changed;
    const { left, top, right, bottom } = covers(drag.view, seen) ? changed : drag.trail, { scale } = part;
    drag.view = seen;
    return { left: Math.max(left, seen.x / scale), top: Math.max(top, seen.y / scale),
      right: Math.min(right, (seen.x + seen.width) / scale), bottom: Math.min(bottom, (seen.y + seen.height) / scale) };
  }

  const whole = () => doc.width * doc.height <= LARGE_PIXELS && Math.max(doc.width, doc.height) <= WHOLE_SIDE;
  /** The part to hold, and the rectangle of it that is on screen. */
  function choose() {
    const density = globalThis.devicePixelRatio || 1, scale = Math.min(1, zoom() * density), unit = zoom() / scale;
    const paper = stage.getBoundingClientRect(), view = viewport.getBoundingClientRect(), margin = Math.ceil(MARGIN / unit);
    const axis = (size, offset, length) => {
      const total = Math.max(1, Math.round(size * scale)), limit = value => Math.max(0, Math.min(total, value));
      const from = limit(Math.floor(offset / unit)), to = Math.max(from, limit(Math.ceil((offset + length) / unit)));
      // The browser puts a canvas on whole screen pixels, so start and end it where those and canvas pixels meet.
      const low = Math.max(0, Math.min(total, from - margin)), start = low ? alignedTo(unit * density, Math.max(0, low - 16), low) : 0;
      const high = start + Math.ceil(length / unit) + margin * 2 + 16;
      return { from, to, start, end: high >= total ? total : alignedTo(unit * density, high - 8, high) };
    };
    const x = axis(doc.width, view.left + viewport.clientLeft - paper.left, viewport.clientWidth);
    const y = axis(doc.height, view.top + viewport.clientTop - paper.top, viewport.clientHeight);
    return [{ x: x.start, y: y.start, width: x.end - x.start, height: y.end - y.start, scale },
      { x: x.from, y: y.from, width: x.to - x.from, height: y.to - y.from }];
  }

  /** Draw the part that is held. Layers live in main memory, so drawn straight to the screen canvas each would be sent whole to the graphics card. */
  function showPart(options) {
    const drawn = doc.renderTo(surface.getContext('2d'), { ...options, part });
    if (!drawn) return;
    const { x, y, width, height } = drawn;
    picture.clearRect(x, y, width, height);
    picture.drawImage(surface, x, y, width, height, x, y, width, height);
  }

  return {
    /** True when the canvases hold only part of the picture. */
    get partial() { return surface !== null; },
    /** The document pixels the canvases reach, as { left, top, right, bottom }. */
    get bounds() {
      const { x, y, width, height, scale } = part;
      return { left: Math.floor(x / scale), top: Math.floor(y / scale),
        right: Math.min(doc.width, Math.ceil((x + width) / scale)), bottom: Math.min(doc.height, Math.ceil((y + height) / scale)) };
    },
    /**
     * Size the stage for the document and the zoom, and move the canvases when they no longer fill the visible area.
     * Returns true when that or a scroll during a drag means that the picture and the overlay must both be drawn again.
     */
    place() {
      Object.assign(stage.style, { width: `${doc.width * zoom()}px`, height: `${doc.height * zoom()}px` });
      const [next, visible] = whole() ? [{ x: 0, y: 0, width: doc.width, height: doc.height, scale: 1 }, null] : choose();
      const key = `${doc.width} ${doc.height} ${zoom()} ${next.scale}`;
      seen = visible;
      if (key === placed && (!visible || covers(part, visible))) return Boolean(visible && drag?.view && !covers(drag.view, visible));
      placed = key; part = next; endDrag();
      const unit = zoom() / part.scale;
      for (const target of [canvas, overlay]) {
        if (target.width !== part.width || target.height !== part.height) { target.width = part.width; target.height = part.height; }
        Object.assign(target.style, { left: `${part.x * unit}px`, top: `${part.y * unit}px`, width: `${part.width * unit}px`, height: `${part.height * unit}px` });
      }
      if (!visible) surface = null;
      else if (surface?.width !== part.width || surface?.height !== part.height) surface = createCanvas(part.width, part.height);
      return true;
    },
    /** Draw the picture. `region` limits the work to that { left, top, right, bottom } box of the document. */
    draw({ layerPreview = null, region = null } = {}) {
      const steady = layerPreview || region ? null : doc.selectionDrag;
      if (drag && drag.steady !== steady) endDrag();
      if (steady) { drag ??= { steady, surfaces: {} }; region = dragRegion(doc.selectionReach); }
      const options = { layerPreview, region, drag: drag?.surfaces };
      try { if (surface) showPart(options); else doc.renderTo(picture, options); }
      catch (error) { endDrag(); throw error; }
    },
    /** Clear the overlay and call `paint` with its context, which takes document coordinates. */
    drawOverlay(paint) {
      marks.clearRect(0, 0, overlay.width, overlay.height);
      marks.save();
      try {
        if (surface) marks.setTransform(part.scale, 0, 0, part.scale, -part.x, -part.y);
        paint(marks);
      } finally { marks.restore(); }
    },
  };
}
