// The loupe of the Color picker. While the button is held it shows the color under the pointer beside the color in use. Letting go
// takes the color. It is an element of the window and not a mark on the picture, so it reads the same in a mirrored view and over the Reference window.
import './picker-loupe.css';
import { clamp } from './math.js';

// How far the loupe is from the pointer and from the sides of the window, in CSS pixels. Below the pointer it clears the arrow.
const GAP = 16, BELOW = 24, MARGIN = 8;

/** Where the loupe goes for a pointer at (x, y): above it on the right, and on the other side of it where there is no room. */
export function loupePlace([x, y], [width, height], [windowWidth, windowHeight]) {
  const left = x + GAP + width <= windowWidth - MARGIN ? x + GAP : x - GAP - width;
  const top = y - GAP - height >= MARGIN ? y - GAP - height : y + BELOW;
  // A held pointer can leave the window.
  return [clamp(left, MARGIN, Math.max(MARGIN, windowWidth - MARGIN - width)), clamp(top, MARGIN, Math.max(MARGIN, windowHeight - MARGIN - height))];
}

/**
 * `inUse(secondary)` gives Color 1, or Color 2 for the right button, and `take(color, secondary)` sets it.
 * Whoever owns the pointer calls `start` on the press, `move`, and then `finish` or `cancel`. The places are events or { clientX, clientY }.
 */
export function createPickerLoupe({ inUse, take }) {
  const loupe = document.createElement('div');
  loupe.id = 'picker-loupe'; loupe.hidden = true; loupe.setAttribute('aria-hidden', 'true');
  loupe.innerHTML = '<div class="loupe-colors"><span class="loupe-new"></span><span class="loupe-current"></span></div><span>New</span><span class="sj-badge">SJ</span><span>Current</span>';
  document.body.append(loupe);
  const swatch = name => loupe.querySelector(name).style;
  let pick = null;

  function follow({ clientX, clientY }) {
    pick.at = { clientX, clientY };
    pick.color = pick.colorAt(pick.at);
    swatch('.loupe-new').background = pick.color;
    const [left, top] = loupePlace([clientX, clientY], pick.size, [innerWidth, innerHeight]);
    Object.assign(loupe.style, { left: `${left}px`, top: `${top}px` });
  }
  function end() { pick = null; loupe.hidden = true; }

  return {
    /**
     * Show the loupe. `colorAt(place)` reads a color from what is under the pointer, for as long as the button is held.
     * `use(color)` gets the color instead of Color 1 or Color 2.
     */
    start(event, secondary, colorAt, use = color => take(color, secondary)) {
      swatch('.loupe-current').background = inUse(secondary);
      loupe.hidden = false;
      pick = { use, colorAt, size: [loupe.offsetWidth, loupe.offsetHeight] };
      follow(event);
    },
    move(event) { if (pick) follow(event); },
    /** Read again after something else than the pointer moved, such as a scroll. */
    refresh() { if (pick) follow(pick.at); },
    /** The button is let go: take the color there. */
    finish(event) {
      if (!pick) return;
      follow(event);
      const { color, use } = pick;
      end(); use(color);
    },
    /** Hide the loupe and leave the colors as they are. */
    cancel: end,
  };
}
