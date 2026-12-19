// Brush previews for the Brush library and the shape Outline menu. A preview is drawn when its canvas comes on or near the screen
// and stays in that canvas, so showing the same brush again costs nothing.
import { drawBrushPreview } from './brush-preview-draw.js';

/**
 * The bitmap for a preview box given in CSS pixels, or null for a box with no size.
 * `size` is the brush size that keeps the stroke as thick, next to the box height, as a 12 pixel brush in a 40 pixel box.
 */
export function sampleSize(width, height, ratio = 1) {
  const w = Math.round(width * ratio), h = Math.round(height * ratio);
  if (!(w > 0 && h > 0)) return null;
  return { width: w, height: h, size: Math.max(1, Math.round(h * .3)) };
}

/**
 * Adds up what kept pictures cost. `use` counts a picture or its new size, `touch` marks it as seen again,
 * `forget` stops counting one, and `trim` forgets the least recently seen ones until the total fits `limit` and returns them.
 * Pictures for which `busy` is true are never returned.
 */
export function pixelBudget(limit) {
  const used = new Map();
  let total = 0;
  return {
    use(key, bytes) { total += bytes - (used.get(key) ?? 0); used.delete(key); used.set(key, bytes); },
    touch(key) { const bytes = used.get(key); if (bytes === undefined) return; used.delete(key); used.set(key, bytes); },
    forget(key) { total -= used.get(key) ?? 0; used.delete(key); },
    trim(busy = () => false) {
      const gone = [];
      for (const [key, bytes] of used) {
        if (total <= limit) break;
        if (busy(key)) continue;
        used.delete(key); total -= bytes; gone.push(key);
      }
      return gone;
    },
    get total() { return total; },
  };
}

/**
 * `color()` is the stroke color for the current theme. `budget` caps the bytes of pixels the previews may hold,
 * and `margin` is how far off screen, in CSS pixels, a preview is still drawn.
 * With `shape` set, a preview is a rectangle outlined with the brush instead of a stroke.
 * Returns `show(list, pairs)` for the canvases now in a scrolling list, each paired with its brush,
 * and `sharpen()` to redraw the ones near the screen after their boxes changed size.
 */
export function createBrushPreviews({ color, budget = 128 * 2 ** 20, margin = 200, shape = false } = {}) {
  const kept = pixelBudget(budget);
  // What each canvas is for and what it holds. Brush edits replace the brush object and its card, so old ones go together.
  const states = new WeakMap();
  const near = new Set(), queue = new Set();
  let list = null, watch = null, sizes = null, tint = '#000000';
  let worker, pending = null, frame = 0, settle = 0;

  const wanted = canvas => sampleSize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio);
  function stale(canvas) {
    const drawn = states.get(canvas).drawn, size = wanted(canvas);
    return Boolean(size) && !(drawn && drawn.color === tint && drawn.width === size.width && drawn.height === size.height);
  }

  function release(canvas) {
    canvas.width = canvas.height = 0;
    states.get(canvas).drawn = null;
    delete canvas.dataset.ready;
  }

  function paint(canvas, request, image) {
    // Setting the size clears the canvas, and the new picture goes in before the page is painted again.
    canvas.width = request.width; canvas.height = request.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    image.close?.();
    states.get(canvas).drawn = { color: request.color, width: request.width, height: request.height };
    canvas.dataset.ready = 'true';
    kept.use(canvas, request.width * request.height * 4);
    for (const old of kept.trim(other => other === canvas || near.has(other))) release(old);
    // The box or the theme may have changed while this picture was being drawn.
    if (near.has(canvas) && canvas.isConnected && stale(canvas)) queue.add(canvas);
  }

  function startWorker() {
    try {
      const thread = new Worker(new URL('./brush-preview-worker.js', import.meta.url), { type: 'module' });
      thread.onmessage = ({ data }) => {
        const job = pending;
        pending = null;
        paint(job.canvas, job.request, data);
        next();
      };
      thread.onerror = event => {
        event.preventDefault();
        thread.terminate();
        worker = null;
        if (pending && near.has(pending.canvas)) queue.add(pending.canvas);
        pending = null;
        schedule();
      };
      return thread;
    } catch {
      return null;
    }
  }

  function schedule() {
    if (!frame && !pending && queue.size) frame = requestAnimationFrame(next);
  }

  // Previews on screen go before the ones waiting in the margin.
  function pick() {
    const view = list.getBoundingClientRect();
    let first = null;
    for (const canvas of queue) {
      if (!canvas.isConnected || !stale(canvas)) { queue.delete(canvas); continue; }
      const box = canvas.getBoundingClientRect();
      if (box.bottom > view.top && box.top < view.bottom) return canvas;
      first ??= canvas;
    }
    return first;
  }

  function next() {
    frame = 0;
    if (pending) return;
    const canvas = pick();
    if (!canvas) return;
    queue.delete(canvas);
    const request = { brush: states.get(canvas).brush, color: tint, shape, ...wanted(canvas) };
    if (worker === undefined) worker = startWorker();
    if (worker) {
      pending = { canvas, request };
      worker.postMessage(request);
      return;
    }
    // Without a worker, draw one sample a frame on the page.
    const image = document.createElement('canvas');
    image.width = request.width; image.height = request.height;
    drawBrushPreview(image.getContext('2d'), request);
    paint(canvas, request, image);
    schedule();
  }

  function seen(entries) {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        near.add(target); kept.touch(target);
        if (stale(target)) queue.add(target);
      } else {
        // Work for a preview that scrolled away is dropped.
        near.delete(target); queue.delete(target);
      }
    }
    schedule();
  }

  function sharpen() {
    if (!list) return;
    tint = color();
    for (const canvas of near) if (canvas.isConnected && stale(canvas)) queue.add(canvas);
    schedule();
  }

  function show(nextList, pairs) {
    watch?.disconnect(); sizes?.disconnect();
    near.clear(); queue.clear();
    list = nextList; tint = color();
    watch = new IntersectionObserver(seen, { root: list, rootMargin: `${margin}px 0px` });
    for (const [canvas, brush] of pairs) {
      const state = states.get(canvas);
      if (!state) states.set(canvas, { brush, drawn: null });
      // A preview in the color of another theme is cleared, so it never shows against the wrong background.
      else if (state.drawn && state.drawn.color !== tint) { release(canvas); kept.forget(canvas); }
      watch.observe(canvas);
    }
    // The cards change width with the window, so the previews are sharpened once it stops changing.
    sizes = new ResizeObserver(() => { clearTimeout(settle); settle = setTimeout(sharpen, 150); });
    sizes.observe(list);
  }

  return { show, sharpen };
}
