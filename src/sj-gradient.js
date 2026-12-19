// Gradient: drag from the first color to the second across the active layer.
import { makeSurface } from './stroke-surfaces.js';

export const GRADIENT_TYPES = [['linear', 'Linear'], ['radial', 'Radial'], ['mirror', 'Reflected']];

/** Fill a canvas, or another picture of this `width` and `height`, with the gradient of a drag from `start` to `end`. */
function fillGradient(ctx, [sx, sy], [x, y], { width, height }, { from = '#000000', to = '#ffffff', type = 'linear', fade = false, opacity = 1 }) {
  const length = Math.hypot(x - sx, y - sy), target = fade ? `${from}00` : to;
  if (length < .5) return;
  const paint = type === 'radial' ? ctx.createRadialGradient(sx, sy, 0, sx, sy, length) : type === 'mirror' ? ctx.createLinearGradient(2 * sx - x, 2 * sy - y, x, y) : ctx.createLinearGradient(sx, sy, x, y);
  if (type === 'mirror') { paint.addColorStop(0, target); paint.addColorStop(.5, from); paint.addColorStop(1, target); }
  else { paint.addColorStop(0, from); paint.addColorStop(1, target); }
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity)); ctx.fillStyle = paint; ctx.fillRect(0, 0, width, height);
}

/**
 * A drag that fills the canvas with a gradient. Same contract as a brush stroke: move() while
 * the pointer is down, then end(). Each move repaints from the pixels the drag started with.
 */
export function createGradientStroke(ctx, options = {}) {
  let start, base, ended = false;
  function move(x, y) {
    if (ended || !Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!start) { start = [x, y]; base = makeSurface(ctx.canvas); base.context.drawImage(ctx.canvas, 0, 0); return; }
    const { width, height } = ctx.canvas;
    ctx.save();
    try {
      ctx.resetTransform(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.shadowColor = 'transparent';
      ctx.clearRect(0, 0, width, height); ctx.drawImage(base.canvas, 0, 0);
      fillGradient(ctx, start, [x, y], ctx.canvas, options);
    } finally { ctx.restore(); }
  }
  function end() { ended = true; if (base) base.canvas.width = base.canvas.height = 0; base = undefined; }
  return { move, end };
}

/** The same drag on a picture that is too large to repaint on every move. It leaves the picture alone, and `draft` is the fill so far, to show and to accept. */
export function createGradientDraft({ width, height }, options = {}) {
  let start, last;
  return {
    move(x, y) { if (Number.isFinite(x) && Number.isFinite(y)) { last = [x, y]; start ??= last; } },
    end() {},
    get draft() {
      const from = start, to = last;
      return { box: { left: 0, top: 0, right: width, bottom: height }, paint(context) { context.save(); fillGradient(context, from, to, { width, height }, options); context.restore(); } };
    },
  };
}
