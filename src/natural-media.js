// Natural media: brushes that simulate paint, water, particles, warping and light instead of stamping a tip.
import { randomSource, sjStrokeOptions, strokeSteps } from './brushes.js';
import { approach, catchUp, clamp } from './math.js';
import { hexToRgb } from './hex-color.js';
import { createMediaSurface } from './media-surface.js';
import { createBristles } from './media-bristles.js';
import { createWatercolor } from './media-watercolor.js';
import { createParticles } from './media-particles.js';
import { createPathMemory } from './media-path.js';
import { createShape } from './media-shape.js';
import { createGrid } from './media-grid.js';
import { createWarp } from './media-warp.js';
import { createFeathered } from './media-feathered.js';
import { createPixelLine } from './media-pixels.js';
import { createSplash } from './media-drops.js';
import { createPosterize, createTint, createTone } from './media-tone.js';
import { createLift, createSharpen, createWater } from './media-soft.js';
import { createClone, createPixelize } from './media-copy.js';
import { changesPlace } from './brush-textures.js';
import { createTextureMap } from './texture-map.js';

const { abs, atan2, cos, hypot, max, min, sign, sin, sqrt, PI } = Math;

/** Every natural media effect: what makes it, and which brush settings change it. */
const MEDIA = {
  thick: { label: 'Thick paint', create: createBristles, settings: ['relief', 'bumps', 'bristles', 'load', 'pickup', 'shades', 'aspect', 'angle', 'turn'], ink: true, textured: true },
  bristles: { label: 'Real bristles', create: createBristles, settings: ['bristles', 'load', 'pickup', 'shades', 'aspect', 'angle', 'turn'], ink: true, textured: true },
  watercolor: { label: 'Watercolor', create: createWatercolor, settings: ['pooling', 'bleed', 'aspect', 'angle', 'turn', 'drops', 'scatter', 'sizeVary'], ink: true, textured: true },
  feathered: { label: 'Feathered paint', create: createFeathered, settings: ['hardness', 'side', 'load', 'pickup', 'aspect', 'angle', 'turn'], ink: true },
  pixels: { label: 'Whole pixels', create: createPixelLine, settings: ['pixel'], ink: true },
  particles: { label: 'Particles', create: createParticles, settings: ['motion', 'trails', 'trail', 'force', 'shades', 'scatter', 'sizeVary'], ink: true },
  path: { label: 'Path memory', create: createPathMemory, settings: ['joins', 'reach', 'chance', 'fade', 'gap', 'pathLine', 'overlap', 'spacing', 'shades'], ink: true },
  grid: { label: 'Grid rings and fans', create: createGrid, settings: ['gridMark', 'gridSize', 'spacing', 'shades'], ink: true },
  shape: { label: 'Shape builder', create: createShape, settings: ['shape', 'smoothing', 'pathLine', 'pixel'], ink: true },
  warp: { label: 'Warp', create: createWarp, settings: ['warp', 'moves', 'hardness'] },
  dodge: { label: 'Dodge (lighten)', create: createTone, settings: ['tones', 'hardness'], textured: true },
  burn: { label: 'Burn (darken)', create: createTone, settings: ['tones', 'hardness'], textured: true },
  tint: { label: 'Mix in the color', create: createTint, settings: ['mix', 'tones', 'overlap', 'hardness'], textured: true },
  posterize: { label: 'Fewer colors', create: createPosterize, settings: ['levels', 'hardness'], textured: true },
  sharpen: { label: 'Sharpen', create: createSharpen, settings: ['detail', 'overlap', 'hardness'], textured: true },
  water: { label: 'Clear water', create: createWater, settings: ['pooling', 'bleed'] },
  wetlift: { label: 'Lift wet paint', create: createLift, settings: ['hardness'], textured: true },
  splash: { label: 'Clear drops', create: createSplash, settings: ['force', 'pooling', 'drops', 'scatter', 'sizeVary'] },
  clone: { label: 'Clone', create: createClone, settings: ['copyStart', 'hardness'], textured: true },
  pixelize: { label: 'Pixelize', create: createPixelize, settings: ['cell', 'hardness'] },
};
export const MEDIA_EFFECTS = Object.entries(MEDIA).map(([id, { label }]) => [id, label]);
export const MEDIA_FIELDS = [
  { name: 'relief', label: 'Paint thickness', min: 0, max: 100, value: 60, unit: '%' },
  { name: 'bumps', label: 'Bumps all ways', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'bristles', label: 'Bristles', min: 3, max: 160, value: 60 },
  { name: 'load', label: 'Paint load', min: 0, max: 100, value: 70, unit: '%' },
  { name: 'pickup', label: 'Color pickup', min: 0, max: 100, value: 30, unit: '%' },
  { name: 'side', label: 'Fade to one side', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'shades', label: 'Shade variation', min: 0, max: 100, value: 30, unit: '%' },
  { name: 'pooling', label: 'Edge pooling', min: 0, max: 100, value: 60, unit: '%' },
  { name: 'bleed', label: 'Bleed', min: 0, max: 100, value: 20, unit: '%' },
  { name: 'drops', label: 'Drops per brush width', min: 0, max: 20, value: 0 },
  { name: 'motion', label: 'Particle movement', options: [['flow', 'Flowing'], ['fall', 'Falling'], ['spring', 'Springing'], ['drip', 'Dripping']], value: 'flow' },
  { name: 'trails', label: 'Trails', min: 1, max: 100, value: 30 },
  { name: 'trail', label: 'Trail length', min: 5, max: 100, value: 50, unit: '%' },
  { name: 'force', label: 'Movement strength', min: 0, max: 100, value: 50, unit: '%' },
  { name: 'joins', label: 'Joining lines', options: [['web', 'From point to point'], ['fur', 'Short hairs'], ['longfur', 'Long hairs'], ['curve', 'Curves through the last points']], value: 'web' },
  { name: 'reach', label: 'Reach', min: 10, max: 800, value: 200, unit: '%' },
  { name: 'chance', label: 'Points joined', min: 1, max: 100, value: 100, unit: '%' },
  { name: 'fade', label: 'Far points', options: [['none', 'Join like near ones'], ['chance', 'Join less often'], ['strength', 'Join more faintly']], value: 'none' },
  { name: 'gap', label: 'Gap at the line ends', min: 0, max: 45, value: 0, unit: '%' },
  { name: 'pathLine', label: 'Path line', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'overlap', label: 'Where lines cross', options: [['build', 'Build up'], ['even', 'Stay even']], value: 'build' },
  { name: 'gridMark', label: 'Grid mark', options: [['rings', 'Rings around the cell'], ['fans', 'Fans from the crossing']], value: 'rings' },
  { name: 'gridSize', label: 'Grid size', min: 50, max: 800, value: 250, unit: '%' },
  { name: 'shape', label: 'Shape', options: [['holes', 'Filled, empty where it crosses'], ['solid', 'Filled all through'], ['cut', 'Cut out of the picture'], ['boxes', 'Boxes along the path']], value: 'holes' },
  { name: 'smoothing', label: 'Corner smoothing', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'pixel', label: 'Pixel size', min: 0, max: 64, value: 0, unit: 'px' },
  { name: 'warp', label: 'Warp', options: [['push', 'Push'], ['pinch', 'Pinch'], ['bulge', 'Bulge'], ['twirl', 'Twirl right'], ['untwirl', 'Twirl left']], value: 'push' },
  { name: 'moves', label: 'Moved pixels', options: [['mixed', 'Mixed, for smooth edges'], ['whole', 'Whole, for pixel art']], value: 'mixed' },
  { name: 'mix', label: 'Color mix', options: [['color', 'Color'], ['overlay', 'Overlay']], value: 'color' },
  { name: 'levels', label: 'Color levels', min: 2, max: 16, value: 4 },
  { name: 'detail', label: 'Detail size', min: 1, max: 20, value: 2, unit: 'px' },
  { name: 'cell', label: 'Cell size', min: 2, max: 100, value: 25, unit: '%' },
  { name: 'copyStart', label: 'Source', options: [['follow', 'Moves along with the brush'], ['again', 'Starts over with each stroke']], value: 'follow' },
  { name: 'tones', label: 'Tones', options: [['all', 'All'], ['shadows', 'Shadows'], ['midtones', 'Midtones'], ['highlights', 'Highlights']], value: 'all' },
];
const MEDIA_ONLY = new Set(MEDIA_FIELDS.map(field => field.name));
/** Settings that only some of the effects that stamp their tip have. */
const LAYS = ['paint', 'static', 'normal', 'darken', 'replace', 'lift'], STAMP_ONLY = { takes: ['smudge'], added: ['smudge'], slope: ['normal'], green: ['normal'], endTaper: LAYS, endTip: LAYS, endSize: LAYS };
const SHARED = ['effect', 'tipSize', 'flow', 'pressure', 'speed', 'taper'], INK = ['hueVary', 'rainbow'], TEXTURE = ['grain', 'texture', 'textureScale', 'textureAngle', 'textureLock'];
/** Whether a brush setting changes anything for an effect. */
export function settingApplies(name, effect) {
  const medium = MEDIA[effect];
  return medium ? SHARED.includes(name) || medium.settings.includes(name) || Boolean(medium.ink) && INK.includes(name) || Boolean(medium.textured) && TEXTURE.includes(name) : Object.hasOwn(STAMP_ONLY, name) ? STAMP_ONLY[name].includes(effect) : !MEDIA_ONLY.has(name);
}
export const isMedia = effect => Object.hasOwn(MEDIA, effect);
/** Whether a texture position means something for an effect. Paint that is simulated has no stamps and no direction to carry a texture. */
export const placeApplies = (place, effect) => !isMedia(effect) || place === 'pass' || place === 'picture';
/** Whether a brush only changes paint that is already there. */
export const needsPaint = brush => isMedia(brush.effect) && (!MEDIA[brush.effect].ink || 'load' in brush && brush.load === 0 && MEDIA[brush.effect].settings.includes('load'));

const toRgb = hex => hexToRgb(hex, 255), isHex = value => /^#[0-9a-f]{6}$/i.test(value);
/** Turn the hue of a color. `vivid` also gives black, white and gray a hue. */
function turnHue([r, g, b], degrees, vivid) {
  const high = max(r, g, b), low = min(r, g, b), d = high - low;
  let light = (high + low) / 2, saturation = d ? d / (1 - abs(2 * light - 1)) : 0;
  const hue = !d ? 0 : high === r ? (g - b) / d : high === g ? (b - r) / d + 2 : (r - g) / d + 4;
  if (vivid) { saturation = max(saturation, .9); light = clamp(light, .4, .62); }
  const reach = saturation * min(light, 1 - light), channel = n => { const k = (((n + hue * 2 + degrees / 30) % 12) + 12) % 12; return light - reach * max(-1, min(k - 3, 9 - k, 1)); };
  return [channel(0), channel(8), channel(4)];
}
/** Paint colors as [r, g, b] from 0 to 1. `variation` runs from -1 to 1 and `travel` is in brush widths. */
function createInk(color, brush, sample) {
  const base = toRgb(color), vivid = brush.rainbow > 0 || brush.hueVary >= 90, tinted = vivid || brush.hueVary > 0;
  const ink = (variation, travel, random) => sample ? toRgb(sample(random)) : tinted ? turnHue(base, variation * brush.hueVary + brush.rainbow * travel * 3.6, vivid) : base;
  ink.changes = Boolean(sample) || brush.rainbow > 0;
  return ink;
}

/**
 * Paint a natural media stroke. Same contract as createSjStroke. A medium gets steps at fixed distances along the stroke,
 * so the number of pointer events changes nothing. It is { fields, spacing, directed, begin, touched, shade }:
 * `begin(surface, place)` starts one mirrored copy and returns { step, lift }, where `place` is the matrix from stroke to
 * picture pixels; `shade` works out the look of changed pixels from the surface, or with `erase` takes paint away. All of a
 * copy's chance comes from the seed, so copies match. `create` can call `map(options)` once for a texture map (texture-map.js), where the texture changes place
 * with each pass. It gets null when the texture lies still or the brush has none. A medium that calls it also returns
 * `touched(step)`, the { reach, inner, outer } of the paint of one step, and `shade` reads the texture from the map. The map
 * follows the path and has earlier paint shaded again where a new pass changes its look. lift() must leave nothing moving, because the edit is closed right after it.
 * `second` is the other color in use, or null when that is transparent. A copy can also have show(), which is called before the
 * surface is shown, for work that is cheaper once per frame than once per step. With `prints`, a touch is one step. `base` is the matrix from stroke to picture pixels
 * and `copies` those of the mirrored copies. `options.cloneFrom` ({ dx, dy }) is how far away a clone brush copies from.
 */
export function createMediaStroke(ctx, brush, options = {}, sample = null) {
  const { color, erase, size, opacity, seed } = sjStrokeOptions(ctx, options), transform = ctx.getTransform();
  const matrices = (options.mirrors?.length ? options.mirrors : [null]).map(mirror => mirror ? transform.multiply(mirror) : transform), copies = matrices.map(({ a, b, c, d, e, f }) => {
    const area = a * d - b * c;
    return { a, b, c, d, e, f, grow: sqrt(abs(area)) || 1, flip: sign(area) || 1 };
  });
  let texture = null;
  const map = settings => brush.grain && changesPlace(brush.texture, brush.textureLock) ? texture = createTextureMap(ctx.canvas, brush, { radius: size * brush.tipSize / 200, copies: matrices, base: transform, seed, ...settings }) : null;
  const second = options.secondaryColor ?? '#ffffff';
  const medium = MEDIA[brush.effect].create({ map, brush, size, opacity, erase, ink: createInk(color, brush, sample), second: isHex(second) ? toRgb(second) : null, from: options.cloneFrom ?? null, base: transform, copies: matrices, random: name => randomSource(`${seed}:${name}`) });
  const spacing = max(.75, medium.spacing), reach = max(2, size * .04);
  let surface, painters, previous, heading, waiting = [], last, travel = 0, untilStep = 0, pace = 0;

  function follow(direction, moved) {
    let turn = atan2(sin(direction - heading), cos(direction - heading));
    // A brush that goes back the way it came does not spin around.
    if (abs(turn) > PI / 2) turn -= sign(turn) * PI;
    heading += turn * catchUp(moved, size * .2);
  }
  function place(step) {
    const moved = last ? hypot(step.x - last.x, step.y - last.y) : 0;
    if (moved) follow(step.direction, moved);
    const scale = max(.08, (1 - brush.pressure / 100 + brush.pressure / 50 * step.pressure) * (brush.taper ? clamp(step.travel / (brush.taper * size), .15, 1) : 1) * (1 - brush.speed / 100 * .8 * clamp(step.pace / 2, 0, 1)));
    last = { ...step, moved, scale, heading };
    texture?.sweep({ x: step.x, y: step.y, strength: brush.grain / 100, ...medium.touched(last) });
    for (const painter of painters) painter.step(last);
  }
  function settle(direction) { heading = direction; const held = waiting; waiting = null; held.forEach(place); }
  function add(x, y, pressure, direction, moved, rate) {
    pace = approach(pace, rate, moved, size * .5);
    const step = { x, y, pressure, direction, travel, pace };
    if (!waiting) { place(step); return; }
    waiting.push(step);
    const [first] = waiting;
    if (!medium.directed || hypot(x - first.x, y - first.y) >= reach) settle(hypot(x - first.x, y - first.y) ? atan2(y - first.y, x - first.x) : 0);
  }
  const flush = () => { if (surface) { texture?.update(surface.touch); for (const painter of painters) painter.show?.(); } surface?.flush(medium.shade, options.onPaint); };

  function move(x, y, pressure = .5, time) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || opacity === 0) return;
    const point = { x, y, pressure: clamp(Number.isFinite(pressure) ? pressure : .5, 0, 1), time };
    if (!previous) {
      surface = createMediaSurface(ctx, medium.fields, options.kept); painters = copies.map(copy => medium.begin(surface, copy));
      add(x, y, point.pressure, 0, 0, 0); untilStep = spacing;
    } else {
      const dx = x - previous.x, dy = y - previous.y, distance = hypot(dx, dy);
      if (distance < .0001) return;
      const rate = Number.isFinite(time) && Number.isFinite(previous.time) && time > previous.time ? distance / (time - previous.time) : pace, start = travel;
      let consumed = untilStep;
      for (; consumed <= distance; consumed += spacing) {
        const part = consumed / distance;
        travel = start + consumed;
        add(previous.x + dx * part, previous.y + dy * part, previous.pressure + (point.pressure - previous.pressure) * part, atan2(dy, dx), spacing, rate);
      }
      travel = start + distance; untilStep = consumed - distance;
    }
    previous = point;
    if (!options.batch) flush();
  }
  function end() {
    if (!surface) return;
    if (waiting) {
      // A brush that only touches the picture still leaves a short mark, or one print of its tip.
      const [first] = waiting;
      if (medium.prints) { waiting = [first]; settle(0); } else { waiting = [{ ...first, x: first.x - size * .08 }]; settle(0); place({ ...first, x: first.x + size * .08 }); previous = { ...previous, x: last.x, y: last.y }; }
    }
    if (hypot(previous.x - last.x, previous.y - last.y) > .25) place({ ...last, x: previous.x, y: previous.y, pressure: previous.pressure, direction: atan2(previous.y - last.y, previous.x - last.x), travel });
    for (const painter of painters) painter.lift?.(last);
    texture?.finish(); flush();
  }
  return strokeSteps({ move, end, flush, release: () => [surface?.release(), ...(texture?.release() ?? [])] }, options);
}
