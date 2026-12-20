// Brushes that go over the paint already there: how far a stroke covers each pixel, and how much of the brush's look it gets.
import { paperReader } from './brush-textures.js';
import { TILE } from './media-surface.js';

const { max, min, sqrt } = Math;

/**
 * Cover the picture with the round tip of a brush and let a `look` change what is under it. A look is
 * { row, even, depth, spread, owned, spacing }: `row(tile, y, left, right, power, bytes, surface)` writes the new pixels of one
 * row of a tile, where `power` holds from 0 to 1 how much of the look each pixel gets, starting with that of `left`. It reads the old
 * pixels from `tile.source`, so paint that a stroke crosses twice is never changed twice.
 * Cover builds up along the stroke. With `even` it is that of the firmest touch, so a stroke is as strong where it crosses itself.
 * With `depth` the cover says how far inside the stroke a pixel lies, from 0 at the rim to 1 on the path, whatever the flow and the opacity.
 * `spread` is how far past the brush a look changes pixels. A look that is `owned` finds in the second number of each pixel which
 * mirrored copy covers it most.
 */
export function createCover(look, { brush, size, opacity, map }) {
  const radius = max(.6, size * brush.tipSize / 200), core = brush.hardness / 100 * .98, flow = brush.flow / 100, grain = brush.grain / 100;
  const { even = false, depth = false, spread = 0, owned = false } = look, fields = owned ? 2 : 1, spacing = look.spacing ?? max(.75, radius * .1), firm = brush.pressure / 100;
  const worn = map({}), paper = grain && !worn ? paperReader(brush.texture, brush.textureScale / 100, brush.textureAngle) : null;
  const share = new Float64Array(TILE).fill(grain), removed = new Float64Array(TILE), power = new Float64Array(TILE);
  let copies = 0;

  function begin(surface, place) {
    let cx, cy, r, amount;
    const copy = copies++;
    function build(tile, left, top, right, bottom) {
      const data = tile.data, x0 = cx - tile.x - .5, y0 = cy - tile.y - .5, edge = r + .5;
      for (let y = top; y < bottom; y++) for (let x = left, at = y * TILE + left; x < right; x++, at++) {
        const dx = x - x0, dy = y - y0, d = sqrt(dx * dx + dy * dy);
        if (d >= edge) continue;
        const u = d / edge, t = u <= core ? 0 : (u - core) / (1 - core), fall = (1 - t * t) * (1 - t * t);
        data[at] += (1 - data[at]) * amount * fall * min(1, edge - d);
      }
    }
    function cover(tile, left, top, right, bottom) {
      const data = tile.data, x0 = cx - tile.x - .5, y0 = cy - tile.y - .5, edge = r + .5;
      for (let y = top; y < bottom; y++) for (let x = left, at = (y * TILE + left) * fields; x < right; x++, at += fields) {
        const dx = x - x0, dy = y - y0, d = sqrt(dx * dx + dy * dy);
        if (d >= edge) continue;
        const u = d / edge, t = u <= core ? 0 : (u - core) / (1 - core), value = depth ? 1 - u : (1 - t * t) * (1 - t * t) * amount * min(1, edge - d);
        if (value > data[at]) { data[at] = value; if (owned) data[at + 1] = copy; }
      }
    }
    return {
      step({ x, y, scale, moved, pressure }) {
        cx = place.a * x + place.c * y + place.e; cy = place.b * x + place.d * y + place.f; r = radius * scale * place.grow;
        if (even) amount = min(1, flow * (1 - firm + 2 * firm * pressure));
        else {
          // One pass at full flow comes close to the full effect, however slowly the pointer reports.
          amount = flow * (.4 + 1.2 * pressure) * (moved ? min(1, moved / (radius * scale) * 1.2) : .5); amount = min(.95, amount);
        }
        const reach = r + 1, far = reach + spread;
        surface.each(cx - reach, cy - reach, cx + reach, cy + reach, even || depth ? cover : build); surface.touch(cx - far, cy - far, cx + far, cy + far);
      },
    };
  }
  function shade(tile, left, top, right, bottom, bytes, surface) {
    const { data } = tile;
    for (let y = top; y < bottom; y++) {
      if (worn) worn.removedFrom(tile.x + left, tile.y + y, right - left, removed); else if (paper) paper(tile.x + left, tile.y + y, right - left, share, removed);
      for (let x = left, n = (y * TILE + left) * fields; x < right; x++, n += fields) power[x - left] = data[n] < .002 ? 0 : depth ? data[n] : data[n] * opacity * (grain ? 1 - removed[x - left] : 1);
      look.row(tile, y, left, right, power, bytes, surface);
    }
  }
  const touched = ({ scale }) => { const r = radius * scale; return { reach: r + 1, inner: r * (.3 + core * .6), outer: r }; };
  return { fields, spacing, directed: false, begin, shade, touched };
}
