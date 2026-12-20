// Pixel art: a hard edged pen that paints whole cells on a grid.
import { unionBox } from './math.js';
import { createKeptPixels, resetState } from './stroke-surfaces.js';
/**
 * A stroke that fills `size` pixel cells aligned to the picture's origin, with no smoothing.
 * `perfect` removes the corner cell of each L shaped step, so lines stay one cell wide. `onPaint` receives the box around
 * the cells each move has changed. `kept` holds the old pixels of the canvas when the caller needs them too.
 */
export function createPixelStroke(ctx, { color, size = 1, opacity = 1, perfect = true, onPaint, kept: shared }) {
  const cell = Math.max(1, Math.round(size)), drawn = new Set(), trail = [];
  let last = null, changed = null, kept = shared;
  const put = (cx, cy) => {
    const key = `${cx},${cy}`;
    if (drawn.has(key)) return;
    drawn.add(key);
    const box = { left: cx * cell, top: cy * cell, right: (cx + 1) * cell, bottom: (cy + 1) * cell };
    // Only a corner that is removed again needs its old pixels.
    if (perfect) kept ??= createKeptPixels(ctx.canvas, { still: true });
    kept?.keep(box); changed = unionBox(changed, box);
    ctx.save(); ctx.globalAlpha = opacity; ctx.fillStyle = color; ctx.fillRect(cx * cell, cy * cell, cell, cell); ctx.restore();
    trail.push({ cx, cy, box });
    if (perfect && trail.length >= 3) {
      const [a, b, c] = trail.slice(-3);
      if (Math.abs(c.cx - a.cx) === 1 && Math.abs(c.cy - a.cy) === 1 && ((b.cx === a.cx && b.cy === c.cy) || (b.cy === a.cy && b.cx === c.cx))) {
        const { left, top } = b.box; ctx.save(); resetState(ctx); ctx.clearRect(left, top, cell, cell); kept.put(ctx, b.box); ctx.restore(); changed = unionBox(changed, b.box); drawn.delete(`${b.cx},${b.cy}`); trail.splice(-2, 1);
      }
    }
    if (trail.length > 3) trail.shift();
  };
  return {
    move(x, y) {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      if (!last) put(cx, cy);
      else {
        // Bresenham's line between cells, so fast movement leaves no holes.
        let [px, py] = last;
        const dx = Math.abs(cx - px), dy = -Math.abs(cy - py), sx = px < cx ? 1 : -1, sy = py < cy ? 1 : -1;
        for (let error = dx + dy; px !== cx || py !== cy;) {
          const twice = error * 2;
          if (twice >= dy) { error += dy; px += sx; }
          if (twice <= dx) { error += dx; py += sy; }
          put(px, py);
        }
      }
      last = [cx, cy];
      if (changed) onPaint?.(changed);
      changed = null;
    },
    end() { if (!shared) kept?.release(); kept = undefined; },
  };
}
/** The whole number scale choices: `[value, label]`, where a negative value divides. */
export const PIXEL_SCALES = [[2, '2x larger'], [3, '3x larger'], [4, '4x larger'], [8, '8x larger'], [-2, '2x smaller'], [-3, '3x smaller'], [-4, '4x smaller'], [-8, '8x smaller']];
export const scaledSize = (size, factor) => factor > 0 ? size * factor : Math.max(1, Math.round(size / -factor));
