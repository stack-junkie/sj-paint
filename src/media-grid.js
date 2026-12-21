// Rings and fans that belong to a grid: the pointer chooses the place, and the marks gather there as it moves about.
import { createLinePen } from './media-lines.js';
import { shadeCover } from './media-surface.js';

const { floor, max, min } = Math;
/** Keeps a rounding error from moving a place on a cell's edge to the next cell. */
const EDGE = 1e-7;
/** The most rings and the number of fan lines of one step. */
const RINGS = 9, RAYS = 24;

export function createGrid({ brush, size, opacity, erase, ink, random }) {
  const cell = size * brush.gridSize / 100, width = size * brush.tipSize / 100, flow = brush.flow / 100, shades = brush.shades / 100;

  function begin(surface, place) {
    const chance = random('grid'), pen = createLinePen(surface, place);
    let touched = false;
    function tint(travel) { const color = ink(chance() * 2 - 1, travel / size, chance), dark = 1 - shades * chance(); return shades ? color.map(v => v * dark) : color; }
    function rings({ x, y, pace, scale, travel }) {
      const cx = (floor(x / cell + EDGE) + .5) * cell, cy = (floor(y / cell + EDGE) + .5) * cell, lot = floor(chance() * (RINGS + 1)), count = touched ? lot : max(3, lot), color = tint(travel);
      touched = true;
      // Fast movement throws wide rings, which reach into the cells around.
      const widest = min(cell, size * (.25 + 1.6 * pace));
      for (let n = 1; n <= count; n++) pen.ring(cx, cy, widest * n / count, width * scale, flow, color);
    }
    /** Lines from the crossing, away from the pointer by chance. Their ends fill a box that is wider the further the pointer is from the crossing. */
    function fan({ x, y, scale, travel }) {
      const cx = floor(x / cell + .5 + EDGE) * cell, cy = floor(y / cell + .5 + EDGE) * cell, color = tint(travel);
      for (let n = 0; n < RAYS; n++) pen.line(cx, cy, cx + (x - cx) * (1 - 10 * chance()) / 2, cy + (y - cy) * (1 - 10 * chance()) / 2, width * scale, flow, color);
    }
    return { step: brush.gridMark === 'fans' ? fan : rings };
  }
  return { fields: 4, spacing: max(1, size * brush.spacing / 100), directed: false, begin, shade: shadeCover({ opacity, erase }) };
}
