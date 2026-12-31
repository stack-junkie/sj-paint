import { createDisplayCanvas } from './engine.js';
import { useWindowedSurface } from './stroke-surfaces.js';
import { unionBox } from './math.js';
import { exactPen, loosePen } from './mark-pen.js';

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
/** Screen pixels to a CSS pixel. A display at 100% can report 1.00000003, which would make a place on the edge of a pixel lie in the one before it. */
const screenDensity = () => Math.round((globalThis.devicePixelRatio || 1) * 1e6) / 1e6;
/** A place on screen in CSS pixels, moved to the pixel where the browser starts a canvas that lies there. What the browser says of places is off by a very small part of a pixel. */
const wholePixel = at => Math.round(at + .01), onPixel = (at, density) => wholePixel(at * density) / density;
// The browser rounds the places it gives, and so does a division, so one on a whole pixel can be a little beside it.
const steady = at => Math.abs(at - Math.round(at)) < .002 ? Math.round(at) : at;
const covers = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

/**
 * Owns what the picture canvas and the overlay canvas hold of the document. A picture of ordinary size is held whole, one
 * canvas pixel to a document pixel. Of a larger one they hold the part near the screen, at most as fine as the screen shows.
 * Where the screen has more than one pixel for a document pixel, the overlay always holds the part near the screen, in the pixels
 * of the screen, so that marks are sharp. Both canvases lie inside `stage`, which always has the size of the whole picture: take
 * pointer positions from the stage, with `point`. The overlay element covers all of the stage, with its pixels inside a padding, and gets the pointer events.
 *
 * It also owns the mirrored view, which shows the picture turned over left to right. Only what the two canvases hold is turned over.
 * The elements on the stage are not, so whoever puts one there asks `across` where it goes.
 */
import { viewTurn } from './view-turn.js';
export function createDocumentView({ doc, stage, viewport, canvas, overlay, zoom }) {
  const turn = viewTurn(stage, viewport, doc, zoom);
  const picture = canvas.getContext('2d'), marks = overlay.getContext('2d');
  // `part` is a rectangle in canvas pixels, with `scale` canvas pixels to a document pixel. `surface` exists for a partial view.
  // Such a view draws there first, and so does a mirrored view of any size.
  let part = { x: 0, y: 0, width: 0, height: 0, scale: 1 }, placed = '', surface = null, partial = false, mirrored = false;
  // The same for the overlay, with the pen that marks are drawn with. `fine` is true while the overlay has the pixels of the screen.
  let marked = part, markedAt = '', fine = false, pen = null;
  // What the frames of one selection drag share. `steady` names the drag, `surfaces` is for `renderTo`, and `reach` is where
  // the selection was last drawn. Of a partial view only `view`, the part on screen, is kept up to date: `trail` is every
  // place the selection has been since all of it was drawn.
  let drag = null, seen = null;
  // What the last draw() put on the canvas: the draft on it, and the picture under a floating selection with the place of that.
  let shown = null, rested = null;
  function endDrag() {
    for (const held of Object.values(drag?.surfaces ?? {})) if (held instanceof HTMLCanvasElement) held.width = held.height = 0;
    drag = null;
  }
  /** The box in which the next frame of the drag differs from what the canvas holds, or null to draw everything. */
  function dragRegion(reach) {
    if (!drag.reach) { Object.assign(drag, { reach, trail: reach, view: part }); return null; }
    const changed = unionBox(drag.reach, reach);
    drag.reach = reach; drag.trail = unionBox(drag.trail, reach);
    if (!seen) return changed;
    const { left, top, right, bottom } = covers(drag.view, seen) ? changed : drag.trail, { scale } = part;
    drag.view = seen;
    return { left: Math.max(left, seen.x / scale), top: Math.max(top, seen.y / scale),
      right: Math.min(right, (seen.x + seen.width) / scale), bottom: Math.min(bottom, (seen.y + seen.height) / scale) };
  }

  // The screen canvases hold the whole picture, or only the part near the screen of a large one.
  const whole = () => !useWindowedSurface(doc);
  /** How far the left side of a part is from the left side of the stage, in canvas pixels. */
  const leftOf = ({ x, width, scale }) => mirrored ? canvasWidth(scale) - x - width : x;
  const canvasWidth = scale => Math.max(1, Math.round(doc.width * scale));
  /** The part to hold with at most `finest` canvas pixels to a document pixel, and the rectangle of it that is on screen. */
  function choose(finest, density) {
    const scale = Math.min(finest, zoom() * density), unit = zoom() / scale;
    const paper = stage.getBoundingClientRect(), view = viewport.getBoundingClientRect(), margin = Math.ceil(MARGIN / unit);
    const axis = (size, offset, length) => {
      const total = Math.max(1, Math.round(size * scale)), limit = value => Math.max(0, Math.min(total, value));
      const from = limit(Math.floor(offset / unit)), to = Math.max(from, limit(Math.ceil((offset + length) / unit)));
      // The browser puts a canvas on whole screen pixels, so start and end it where those and canvas pixels meet.
      const low = Math.max(0, Math.min(total, from - margin)), start = low ? alignedTo(unit * density, Math.max(0, low - 16), low) : 0;
      const high = start + Math.ceil(length / unit) + margin * 2 + 16;
      return { from, to, start, end: high >= total ? total : alignedTo(unit * density, high - 8, high) };
    };
    const [u, v, w, h] = turn.angle ? turn.visible() : [view.left + viewport.clientLeft - paper.left, view.top + viewport.clientTop - paper.top, viewport.clientWidth, viewport.clientHeight];
    const x = axis(doc.width, u, w);
    const y = axis(doc.height, v, h);
    const next = { x: x.start, y: y.start, width: x.end - x.start, height: y.end - y.start, scale };
    const visible = { x: x.from, y: y.from, width: x.to - x.from, height: y.to - y.from, scale };
    // Those were measured from the left side of the screen.
    next.x = leftOf(next); visible.x = leftOf(visible);
    return [next, visible];
  }

  /** Give a canvas the size of the part it is to hold. This clears it. */
  function resize(target, { width, height }) { if (target.width !== width || target.height !== height) { target.width = width; target.height = height; } }
  /** Choose what the overlay holds. Returns true when its marks must be drawn again. */
  function placeMarks(next, visible, density) {
    // The stage can start between two screen pixels. The overlay starts on the nearest one, so the browser shows its pixels as they are.
    // The browser scrolls by whole screen pixels.
    const paper = stage.getBoundingClientRect(), [shiftX, shiftY] = [paper.left, paper.top].map(at => fine ? onPixel(at, density) - at : 0);
    const key = `${doc.width} ${doc.height} ${zoom()} ${density} ${next.scale} ${shiftX.toFixed(2)} ${shiftY.toFixed(2)} ${mirrored}`;
    if (key === markedAt && (!visible || covers(marked, visible))) return false;
    markedAt = key; marked = next; pen = fine ? exactPen(zoom(), density, doc) : loosePen(zoom());
    resize(overlay, marked);
    const unit = zoom() / marked.scale, [left, top, width, height] = [leftOf(marked), marked.y, marked.width, marked.height].map(value => value * unit);
    const right = Math.max(0, doc.width * zoom() - shiftX - left - width), bottom = Math.max(0, doc.height * zoom() - shiftY - top - height);
    Object.assign(overlay.style, { left: `${shiftX}px`, top: `${shiftY}px`, padding: `${top}px ${right}px ${bottom}px ${left}px`, width: `${left + width + right}px`, height: `${top + height + bottom}px` });
    return true;
  }
  /**
   * Draw on the surface and from there on the screen canvas, turned over in a mirrored view. The layers of a large picture live in main
   * memory, so drawn straight to the screen canvas each would be sent whole to the graphics card.
   */
  function showSurface(options) {
    const drawn = doc.renderTo(surface.getContext('2d'), partial ? { ...options, part } : options);
    if (!drawn) return;
    const { x, y, width, height } = drawn;
    picture.save();
    try {
      // One canvas pixel stays one canvas pixel, so nothing is smoothed.
      if (mirrored) { picture.setTransform(-1, 0, 0, 1, part.width, 0); picture.imageSmoothingEnabled = false; }
      picture.clearRect(x, y, width, height);
      if (!partial || width * height > part.width * part.height / 2) { picture.drawImage(surface, x, y, width, height, x, y, width, height); return; }
      // All of a surface in main memory goes to the graphics card, so a small part goes there as a surface of its own.
      const piece = createDisplayCanvas(width, height);
      piece.getContext('2d').drawImage(surface, -x, -y); picture.drawImage(piece, x, y);
      piece.width = piece.height = 0;
    } finally { picture.restore(); }
  }
  /** The box in which the picture differs from the canvas when nothing but the place of the floating selection changed since the last draw, or null. */
  function selectionRegion() {
    const resting = doc.restingPicture, before = rested;
    rested = resting && { resting, reach: doc.selectionReach };
    return before && resting && resting.length === before.resting.length && resting.every((value, index) => value === before.resting[index]) ? unionBox(before.reach, rested.reach) : null;
  }

  /**
   * A document x as a distance from the left side of the stage in document pixels, and such a distance as a document x. They differ in a
   * mirrored view. There it turns over the picture as the browser shows it, from one whole screen pixel to another.
   */
  function across(x) {
    if (!mirrored) return x;
    if (turn.angle) return doc.width - x;
    const { scale, left, sum } = sides();
    return (sum - 2 * left) / scale - x;
  }

  /** In screen pixels: the left side of the stage, and the sum of the two sides of the picture as the browser shows it. */
  function sides() {
    const density = screenDensity(), scale = zoom() * density, left = steady(stage.getBoundingClientRect().left * density);
    const from = wholePixel(left), to = partial && part.scale < 1 ? from + canvasWidth(part.scale) : wholePixel(left + doc.width * scale);
    return { scale, left, sum: from + to };
  }

  function sizeStage() {
    turn.size();
    Object.assign(stage.style, { width: `${doc.width * zoom()}px`, height: `${doc.height * zoom()}px` });
  }

  return {
    across, turn,
    /** Keep the point under the wheel pointer in place, even across several steps before the next draw. */
    zoomAt(pointer) {
      const before = pointer && stage.getBoundingClientRect();
      turn.root.style.margin = '';
      if (!before?.width || !before.height) return;
      sizeStage();
      const view = viewport.getBoundingClientRect(), css = getComputedStyle(viewport), density = screenDensity();
      // Scroll by whole screen pixels. Margins take up the rest, including space on axes that fit.
      function axis(offset, space) {
        const scroll = Math.ceil(Math.max(0, -offset) * density) / density;
        return { start: offset + scroll, end: Math.max(0, space - offset), scroll };
      }
      const after = stage.getBoundingClientRect();
      const x = pointer.clientX - (pointer.clientX - before.left) * after.width / before.width;
      const y = pointer.clientY - (pointer.clientY - before.top) * after.height / before.height;
      const left = parseFloat(css.paddingLeft), top = parseFloat(css.paddingTop);
      const horizontal = axis(x - view.left - viewport.clientLeft - left, viewport.clientWidth - left - parseFloat(css.paddingRight) - after.width);
      const vertical = axis(y - view.top - viewport.clientTop - top, viewport.clientHeight - top - parseFloat(css.paddingBottom) - after.height);
      turn.root.style.margin = `${vertical.start}px ${horizontal.end}px ${vertical.end}px ${horizontal.start}px`;
      viewport.scrollTo(horizontal.scroll, vertical.scroll);
    },
    /** True when the view shows the picture turned over left to right. A new view does not. */
    get mirrored() { return mirrored; },
    /** Turn the view over. What is in the middle of the visible area stays there. Call place() and draw() after it. */
    setMirrored(on) {
      if (on === mirrored) return;
      const paper = stage.getBoundingClientRect(), middle = viewport.getBoundingClientRect().left + viewport.clientLeft + viewport.clientWidth / 2;
      mirrored = on;
      if (turn.angle) {
        const cy=viewport.getBoundingClientRect().top + viewport.clientTop + viewport.clientHeight/2;
        const [x,y]=turn.local(middle,cy);
        const [u,v]=turn.screen(doc.width*zoom()-x,y);
        viewport.scrollBy(u-middle,v-cy);
        return;
      }
      viewport.scrollLeft += paper.left + paper.right - 2 * middle;
    },
    /** The place in the document that a pointer event is at. */
    point({ clientX, clientY }) {
      if (turn.angle) {
        const [x, y] = turn.local(clientX, clientY);
        return [across(x / zoom()), y / zoom()];
      }
      const density = screenDensity(), { top } = stage.getBoundingClientRect(), { scale, left, sum } = sides(), at = steady(clientX * density);
      const y = steady((steady(clientY * density) - steady(top * density)) / scale);
      // A mouse is at a whole screen pixel and gives the left side of it. In a mirror the other side of that pixel takes its place.
      return [steady(mirrored ? (sum - left - at - (Number.isInteger(at) ? 1 : 0)) / scale : (at - left) / scale), y];
    },
    /** True when the picture canvas holds only part of the picture. */
    get partial() { return partial; },
    /** True when a scroll or a larger window can show a part that a canvas does not hold, so that place() has to be called. */
    get follows() { return fine || partial; },
    /** The document pixels the overlay reaches, as { left, top, right, bottom }. */
    get bounds() {
      const { x, y, width, height, scale } = marked;
      return { left: Math.floor(x / scale), top: Math.floor(y / scale),
        right: Math.min(doc.width, Math.ceil((x + width) / scale)), bottom: Math.min(doc.height, Math.ceil((y + height) / scale)) };
    },
    /**
     * Size the stage for the document and the zoom, and move the canvases when they no longer fill the visible area or fit the scale of
     * the screen. Returns what must be drawn again because of that or of a scroll during a drag: 'all', only the 'marks', or null.
     */
    place() {
      sizeStage();
      const density = screenDensity();
      const [next, visible] = whole() ? [{ x: 0, y: 0, width: doc.width, height: doc.height, scale: 1 }, null] : choose(1, density);
      fine = zoom() * density > 1;
      const moved = placeMarks(...(fine ? choose(Infinity, density) : [next, visible]), density);
      const key = `${doc.width} ${doc.height} ${zoom()} ${next.scale} ${visible ? density : ''} ${mirrored} ${turn.angle}`;
      seen = visible;
      if (key === placed && (!visible || covers(part, visible))) return visible && drag?.view && !covers(drag.view, visible) ? 'all' : moved ? 'marks' : null;
      placed = key; part = next; endDrag(); shown = rested = null;
      const unit = zoom() / part.scale;
      resize(canvas, part);
      Object.assign(canvas.style, { left: `${leftOf(part) * unit}px`, top: `${part.y * unit}px`, width: `${part.width * unit}px`, height: `${part.height * unit}px` });
      // The surface of a large picture lies in main memory and that of any other on the graphics card, where their layers are.
      const large = visible !== null;
      if (!large && !mirrored) surface = null;
      else if (large !== partial || surface?.width !== part.width || surface?.height !== part.height)
        surface = large ? createDisplayCanvas(part.width, part.height) : Object.assign(document.createElement('canvas'), { width: part.width, height: part.height });
      partial = large;
      return 'all';
    },
    /**
     * Draw the picture, with `layerPreview` on it when a draft is open. `region` limits the work to that { left, top, right, bottom }
     * box of the document. `draftOnly` says that nothing but the draft has changed, so only where it was and is now gets drawn.
     */
    draw({ layerPreview = null, region = null, draftOnly = false } = {}) {
      if (draftOnly) {
        const drafts = [shown, layerPreview].filter(Boolean);
        if (!drafts.length) return;
        if (drafts.every(draft => draft.box)) region = drafts.map(draft => draft.box).reduce(unionBox);
      }
      if (draftOnly || !region) shown = layerPreview;
      const steady = layerPreview || region ? null : doc.selectionDrag;
      if (drag && drag.steady !== steady) endDrag();
      if (steady) { drag ??= { steady, surfaces: {} }; region = dragRegion(doc.selectionReach); }
      if (steady || layerPreview || region) rested = null; else region = selectionRegion();
      const options = { layerPreview, region, drag: drag?.surfaces };
      try { if (surface) showSurface(options); else doc.renderTo(picture, options); }
      catch (error) { endDrag(); shown = { box: null }; rested = null; throw error; }
    },
    /** Clear the overlay and call `paint` with its context, which takes document coordinates, and the pen to place marks with. */
    drawOverlay(paint) {
      marks.clearRect(0, 0, overlay.width, overlay.height);
      marks.save();
      try {
        // Turned over, a place on whole pixels stays on whole pixels, so the pen is the same.
        const { x, y, width, scale } = marked;
        if (mirrored) marks.setTransform(-scale, 0, 0, scale, x + width, -y);
        else if (fine || partial) marks.setTransform(scale, 0, 0, scale, -x, -y);
        paint(marks, pen);
      } finally { marks.restore(); }
    },
  };
}
