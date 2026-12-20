// The pointer of a sprig brush: the outline of one full sprig, turned the way the pointer moves.
import { approach, clamp } from './math.js';
import { sprigHeading, sprigOutline } from './brush-sprigs.js';

// The largest outline that is drawn, in pixels of tip radius. A larger brush shows it enlarged.
const MAX_RADIUS = 720;

export function createSprigCursor(host) {
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
  canvas.hidden = true; host.append(canvas);
  let tail, heading = 0, back = false, drawn;
  return {
    /** Start from a point without a direction of its own. The last heading stays. */
    enter(x, y) { tail = [x, y]; },
    /** Turn toward the movement. Distance counts and time does not, so a resting hand turns nothing and most of a turn takes less than one brush width. */
    follow(x, y, width) {
      tail ??= [x, y];
      // The direction is taken from a point that trails a little behind, which a jitter smaller than that cannot move.
      const dx = x - tail[0], dy = y - tail[1], distance = Math.hypot(dx, dy), trail = clamp(width * 0.12, 3, 10), moved = distance - trail;
      if (moved <= 0) return;
      tail = [tail[0] + (dx * moved) / distance, tail[1] + (dy * moved) / distance];
      const turn = Math.atan2(dy, dx) - heading;
      heading = approach(heading, heading + Math.atan2(Math.sin(turn), Math.cos(turn)), moved, width * 0.3);
    },
    /** Show the outline for a brush `width` pixels wide, or nothing without a brush. `mirrored` turns it over left to right, like the stroke it stands for. */
    draw(brush, width, mirrored = false) {
      host.classList.toggle('sprig', !!brush); canvas.hidden = !brush;
      if (!brush) return;
      // Twice the screen resolution keeps a thin line smooth when it is turned.
      const radius = (width * brush.tipSize) / 200, pixels = Math.min(radius * (devicePixelRatio || 1) * 2, MAX_RADIUS), key = [brush.tip, brush.secondTip, brush.aspect, pixels, radius].join();
      if (key !== drawn) {
        drawn = key; const outline = sprigOutline(brush, pixels, Math.max(1, pixels / radius));
        // Setting the size clears the canvas.
        canvas.width = outline.width; canvas.height = outline.height;
        context.drawImage(outline, 0, 0);
      }
      const at = sprigHeading(brush, heading, back), scale = radius / pixels; back = at.back;
      // The pointer is in the middle of the outline, so the outline covers the young end of the stroke.
      canvas.style.transform = `${mirrored ? 'scaleX(-1) ' : ''}rotate(${at.rotation}rad) scale(${at.flipX * scale},${at.flipY * scale}) translate(${-canvas.width / 2}px,${-canvas.height / 2}px)`;
    },
  };
}
