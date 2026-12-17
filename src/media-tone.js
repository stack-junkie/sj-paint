// Dodge and burn: lighten or darken the picture and keep every hue.
import { paperReader } from './brush-textures.js';
import { smooth } from './math.js';
import { TILE } from './media-surface.js';

const { max, min, sqrt } = Math;
const TONES = { all: () => 1, shadows: light => 1 - smooth(.15, .6, light), midtones: light => smooth(0, .35, light) * (1 - smooth(.65, 1, light)), highlights: light => smooth(.4, .85, light) };

export function createTone({ brush, size, opacity, map }) {
  const radius = max(.6, size * brush.tipSize / 200), spacing = max(.75, radius * .1), core = brush.hardness / 100 * .98, lighten = brush.effect === 'dodge', flow = brush.flow / 100, grain = brush.grain / 100;
  const wanted = Float32Array.from({ length: 256 }, (_, i) => TONES[brush.tones](i / 255)), worn = map({}), paper = grain && !worn ? paperReader(brush.texture, brush.textureScale / 100, brush.textureAngle) : null;
  const share = new Float64Array(TILE).fill(grain), removed = new Float64Array(TILE);

  function begin(surface, place) {
    let cx, cy, r, amount;
    function expose(tile, left, top, right, bottom) {
      const data = tile.data, x0 = cx - tile.x - .5, y0 = cy - tile.y - .5, edge = r + .5;
      for (let y = top; y < bottom; y++) for (let x = left, at = y * TILE + left; x < right; x++, at++) {
        const dx = x - x0, dy = y - y0, d = sqrt(dx * dx + dy * dy);
        if (d >= edge) continue;
        const u = d / edge, t = u <= core ? 0 : (u - core) / (1 - core), fall = (1 - t * t) * (1 - t * t);
        data[at] += (1 - data[at]) * amount * fall * min(1, edge - d);
      }
    }
    return {
      step({ x, y, scale, moved, pressure }) {
        cx = place.a * x + place.c * y + place.e; cy = place.b * x + place.d * y + place.f; r = radius * scale * place.grow;
        // One pass at full flow comes close to the full effect, however slowly the pointer reports.
        amount = flow * (.4 + 1.2 * pressure) * (moved ? min(1, moved / (radius * scale) * 1.2) : .5); amount = min(.95, amount);
        surface.each(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, expose); surface.touch(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1);
      },
    };
  }
  function shade(tile, left, top, right, bottom, bytes) {
    const { data, source } = tile;
    for (let y = top; y < bottom; y++) {
      if (worn) worn.removedFrom(tile.x + left, tile.y + y, right - left, removed); else if (paper) paper(tile.x + left, tile.y + y, right - left, share, removed);
      for (let x = left, n = y * TILE + left, at = n * 4; x < right; x++, n++, at += 4) {
        if (data[n] < .002 || !source[at + 3]) continue;
        const r = source[at], g = source[at + 1], b = source[at + 2], power = data[n] * opacity * (grain ? 1 - removed[x - left] : 1) * wanted[(r * .3 + g * .59 + b * .11) | 0];
        if (!power) continue;
        // Scaling a color and mixing it with white both keep its hue. Scaling first keeps it rich for as long as there is room.
        const high = max(r, g, b), scale = lighten ? min(1 + power * 1.1, high ? 255 / high : 1) : 1 - power * .72, white = lighten ? power * .28 : 0;
        bytes[at] = r * scale + (255 - r * scale) * white; bytes[at + 1] = g * scale + (255 - g * scale) * white; bytes[at + 2] = b * scale + (255 - b * scale) * white;
      }
    }
  }
  const touched = ({ scale }) => { const r = radius * scale; return { reach: r + 1, inner: r * (.3 + core * .6), outer: r }; };
  return { fields: 1, spacing, directed: false, begin, shade, touched };
}
