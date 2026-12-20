// Path memory: the brush remembers where the stroke has been and joins the newest point to earlier ones with thin lines.
import { createLinePen } from './media-lines.js';
import { shadeCover } from './media-surface.js';

const { floor, hypot, max, min, round, sqrt } = Math;
/** How many of the newest points a cell of the memory keeps. It bounds the lines of one step, however long a stroke stays in one place. */
const REMEMBERED = 20;
/** The most points a curve looks back over. */
const LONGEST = 400;

/** The points of a stroke in square cells, so the ones near a place are found without looking through the stroke. */
function createMemory(side) {
  // The small shift keeps cell edges off whole pixels, where a rounding error would move a point to the next cell.
  const cells = new Map(), key = (column, row) => column * 2 ** 26 + row, cell = v => floor(v / side + .3719);
  return {
    add(x, y) {
      const at = key(cell(x), cell(y));
      let kept = cells.get(at);
      if (!kept) cells.set(at, kept = { points: [], next: 0 });
      kept.points[kept.next] = { x, y }; kept.next = (kept.next + 1) % REMEMBERED;
    },
    /** Call `visit(point, share)` for each point nearer than `reach`, where `share` is the square of its distance as a part of the reach. */
    near(x, y, reach, visit) {
      for (let row = cell(y - reach), bottom = cell(y + reach); row <= bottom; row++) for (let column = cell(x - reach), right = cell(x + reach); column <= right; column++) {
        // On a straight line the steps can end exactly at the reach. Such a point is never near, whatever the rounding says.
        for (const point of cells.get(key(column, row))?.points ?? []) { const dx = point.x - x, dy = point.y - y, share = (dx * dx + dy * dy) / (reach * reach); if (share < .99999) visit(point, share); }
      }
    },
  };
}

/** The most lines one step of such a brush can draw. */
export const mostJoins = () => 36 * REMEMBERED;

export function createPathMemory({ brush, size, opacity, erase, ink, random }) {
  const spacing = max(1, size * brush.spacing / 100), reach = size * brush.reach / 100, width = size * brush.tipSize / 100, flow = brush.flow / 100, path = brush.pathLine / 100;
  const often = brush.chance / 100, gap = brush.gap / 100, shades = brush.shades / 100, { joins, fade } = brush, widest = reach * (1 + brush.pressure / 100);

  function begin(surface, place) {
    const chance = random('path'), pen = createLinePen(surface, place, { even: brush.overlap === 'even' }), memory = createMemory(widest / 2), history = [];
    let last, plain;
    /** The color of one line. Shades take a share of each color channel away by chance, so black stays black. */
    function tint(travel) {
      const color = ink(chance() * 2 - 1, travel / size, chance);
      return shades ? color.map(v => v * (1 - shades * chance())) : color;
    }
    function join(x, y, far, wide, { travel }) {
      memory.near(x, y, far, (point, share) => {
        // Every point takes its turn with chance, so the lines do not depend on which of them are drawn.
        const lot = chance();
        if (lot >= (fade === 'chance' ? often * (1 - share) : often)) return;
        const dx = point.x - x, dy = point.y - y, cover = fade === 'strength' ? flow * (1 - share) : flow, color = tint(travel);
        if (joins === 'fur') pen.line(x + dx / 2, y + dy / 2, x - dx / 2, y - dy / 2, wide, cover, color);
        else if (joins === 'longfur') { const over = chance(), stray = size * .12; pen.line(x - dx * over, y - dy * over, point.x + dx * over + (chance() - .5) * stray, point.y + dy * over + (chance() - .5) * stray, wide, cover, color); }
        else pen.line(x + dx * gap, y + dy * gap, point.x - dx * gap, point.y - dy * gap, wide, cover, color);
      });
      memory.add(x, y);
    }
    /** One curve from the oldest of the last points to the newest. On a straight line it lies on the stroke, in a bend it cuts across the inside. */
    function bend(x, y, wide, { travel }) {
      history.push([x, y]);
      const count = max(4, min(LONGEST, round(reach / spacing)));
      if (history.length > count) history.shift();
      const n = history.length;
      if (n > 3) pen.curve(history[0], history[floor(n / 3)], history[floor(2 * n / 3)], history[n - 1], wide, flow, tint(travel));
    }
    return {
      step(at) {
        const { x, y, scale } = at, wide = width * scale;
        plain = tint(at.travel);
        if (last && path) pen.line(last.x, last.y, x, y, wide, path, plain, path > .9 || brush.overlap === 'even');
        if (joins === 'curve') bend(x, y, wide, at); else join(x, y, reach * min(1 + brush.pressure / 100, sqrt(scale)), wide, at);
        last = { x, y, wide, moved: Boolean(last) };
      },
      // A touch without a stroke still leaves a dot.
      lift() { if (!last.moved) pen.line(last.x, last.y, last.x, last.y, max(last.wide, size * .08), max(path, flow), plain, true); },
    };
  }
  return { fields: 4, spacing, directed: false, begin, shade: shadeCover({ opacity, erase }) };
}
