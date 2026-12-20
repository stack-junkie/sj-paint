// SJ brushes: a stamp engine driven by settings, its preset library, custom brushes and a stabilizer.
import { randomSource, finishSurfaces, sjStrokeOptions, strokeSteps, usedArtwork } from './brushes.js';
import { SPARE, createKeptPixels, createSheet, createTiles, makeSurface, reachPast, resetState, settle, surfaceOptions } from './stroke-surfaces.js';
import { approach, clamp, overlap, unionBox } from './math.js';
import { hexToRgb, toHex } from './hex-color.js';
import { createMovedStamps } from './moved-stamps.js';

import { extraBrushes, motifs, collections } from './brush-library.js';
import { LEGACY_SET, brushKind, brushType } from './brush-types.js';
import { BRUSH_SETS } from './brush-sets/index.js';
import { drawMark } from './brush-marks.js';
import { changesPlace, textureTile, TEXTURE_OPTIONS, TILE_PLACES } from './brush-textures.js';
import { createTextureMap } from './texture-map.js';
import { MEDIA_EFFECTS, MEDIA_FIELDS, createMediaStroke, isMedia, needsPaint } from './natural-media.js';
import { mediaBrushes } from './natural-media-brushes.js';
import { assertCanvasMemory } from './canvas-memory.js';
import { createSprigs, fillsGaps, isSprig, sprigBrushes, sprigTips, sprigWords, SPRIG_REACH } from './brush-sprigs.js';

const TAU = Math.PI * 2;
/** How far behind the tip each of the points that steady a stroke's direction is dragged, in brush sizes. */
const TOW = .35;
/** The tips that can be drawn once at the end of a stroke. */
const END_TIPS = new Set(['round', 'square', 'star', 'sparkle', 'heart', 'leaf', 'ring', 'triangle', 'diamond', 'flower', 'snowflake', 'moon', 'drop', 'paw', 'splat']);
/** How far a brush that adds color to its smudge goes, in brush sizes, until about two thirds of the paint is that color at full pressure. */
const LOADED = .3;

export const BRUSH_TIPS = [['round', 'Round'], ['square', 'Square'], ['bristle', 'Bristles'], ['pixel', 'Pixel'], ['star', 'Star'], ['sparkle', 'Sparkle'], ['heart', 'Heart'],
  ['leaf', 'Leaf'], ['blade', 'Blade'], ['ring', 'Ring'], ['splat', 'Splat'], ['triangle', 'Triangle'], ['diamond', 'Diamond'], ['cross', 'Cross'], ['flower', 'Flower'],
  ['snowflake', 'Snowflake'], ['bolt', 'Lightning bolt'], ['moon', 'Moon'], ['drop', 'Drop'], ['paw', 'Paw'], ['cloud', 'Cloud'], ['puff', 'Cloud puff'], ...motifs, ...sprigTips];
// What the texture setting removes from a stroke. `dots` is fine paper grain.
export const BRUSH_TEXTURES = TEXTURE_OPTIONS;
// Paint adds color. Static paints random gray or colored cells. Normal map paints the direction of the stroke as a color. Blur and
// smudge change the paint already on the layer.
export const BRUSH_EFFECTS = [['paint', 'Paint'], ['static', 'TV static'], ['blur', 'Blur'], ['smudge', 'Smudge'], ['normal', 'Normal map'], ['darken','Edge darken'], ['replace','Color replacement'], ['lift','Texture eraser'], ...MEDIA_EFFECTS];
export const BRUSH_TURNS = [['fixed', 'Fixed'], ['follow', 'Follows the stroke'], ['random', 'Random']];
/** Every brush setting, in the units the brush editor shows. */
export const BRUSH_FIELDS = [
  { name: 'tip', label: 'Tip', options: BRUSH_TIPS, value: 'round' },
  { name: 'secondTip', label: 'Second tip', options: [['none','None'], ...BRUSH_TIPS], value:'none' },
  { name: 'sequence', label: 'Tip order', options: [['cycle','Alternate'],['random','Random']], value:'cycle' },
  { name: 'effect', label: 'Effect', options: BRUSH_EFFECTS, value: 'paint' },
  { name: 'tipSize', label: 'Tip size', min: 2, max: 100, value: 100, unit: '%' },
  { name: 'hardness', label: 'Hardness', min: 0, max: 100, value: 100, unit: '%' },
  { name: 'aspect', label: 'Roundness', min: 5, max: 100, value: 100, unit: '%' },
  { name: 'angle', label: 'Angle', min: 0, max: 180, value: 0, unit: '°' },
  { name: 'angleVary', label: 'Angle variation', min: 0, max: 180, value: 0, unit: '°' },
  { name: 'turn', label: 'Direction', options: BRUSH_TURNS, value: 'fixed' },
  { name: 'spacing', label: 'Spacing', min: 2, max: 300, value: 10, unit: '%' },
  { name: 'count', label: 'Stamps per step', min: 1, max: 12, value: 1 },
  { name: 'scatter', label: 'Scatter', min: 0, max: 300, value: 0, unit: '%' },
  { name: 'sizeVary', label: 'Size variation', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'flow', label: 'Flow', min: 1, max: 100, value: 100, unit: '%' },
  { name: 'flowVary', label: 'Flow variation', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'hueVary', label: 'Color variation', min: 0, max: 180, value: 0, unit: '°' },
  { name: 'rainbow', label: 'Rainbow', min: 0, max: 100, value: 0 },
  { name: 'pressure', label: 'Pen pressure', min: 0, max: 100, value: 50, unit: '%' },
  { name: 'speed', label: 'Thin when fast', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'taper', label: 'Taper', min: 0, max: 20, value: 0 },
  { name: 'endTaper', label: 'End taper', min: 0, max: 20, value: 0 },
  { name: 'endTip', label: 'End mark', options: [['none', 'None'], ['arrowhead', 'Arrowhead'], ...BRUSH_TIPS.filter(([tip]) => END_TIPS.has(tip))], value: 'none' },
  { name: 'endSize', label: 'End mark size', min: 50, max: 800, value: 300, unit: '%' },
  { name: 'grain', label: 'Texture strength', min: 0, max: 90, value: 0, unit: '%' },
  { name: 'texture', label: 'Texture', options: BRUSH_TEXTURES, value: 'dots' },
  { name: 'textureScale', label: 'Texture scale', min: 10, max: 800, value: 100, unit: '%' },
  { name: 'textureAngle', label: 'Texture angle', min: 0, max: 360, value: 0, unit: '°' },
  { name: 'textureLock', label: 'Texture position', options:[['pass','New place each pass'],['picture','Fixed on picture'],['tip','Moves with tip'],['stroke','Follows the stroke']], value:'pass' },
  { name: 'dash', label: 'Dashes', min: 0, max: 20, value: 0 },
  { name: 'glow', label: 'Glow', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'takes', label: 'Takes paint from', options: [['before', 'Where it was before'], ['beside', 'Beside it, inside the picture']], value: 'before' },
  { name: 'added', label: 'Color added', min: 0, max: 100, value: 0, unit: '%' },
  { name: 'slope', label: 'Slope', min: 0, max: 90, value: 45, unit: '°' },
  { name: 'green', label: 'Green channel', options: [['up', 'Light from above (OpenGL)'], ['down', 'Light from below (DirectX)']], value: 'up' },
  ...MEDIA_FIELDS,
];

const sameColor = (brush, color) => color, grayBars = () => '#888888';
const toneBars = brush => ({ shadows: '#484848', highlights: '#dddddd' })[brush.tones] || '#888888';
/** Bars that go from light to dark along the sample, so it has many colors to bring down to a few. */
const rampBars = (brush, color, size, context) => { const ramp = context.createLinearGradient(0, 0, context.canvas.width, 0); ramp.addColorStop(0, '#c8c8c8'); ramp.addColorStop(1, '#202020'); return ramp; };
/** Bars with an edge down the middle that is out of focus. */
const softBars = (brush, color, size, context, left) => { const soft = context.createLinearGradient(left, 0, left + size * 1.1, 0); for (const [at, gray] of [[0, '#b4b4b4'], [.3, '#b0b0b0'], [.42, '#a0a0a0'], [.58, '#707070'], [.7, '#606060'], [1, '#5c5c5c']]) soft.addColorStop(at, gray); return soft; };
/** The effects that change paint already on the layer, each with the color of the bars its sample runs across. */
const PAINT_EFFECTS = { blur: sameColor, smudge: sameColor, lift: sameColor, replace: grayBars, darken: grayBars, dodge: toneBars, burn: toneBars, tint: () => '#c8642c', posterize: rampBars, sharpen: softBars, wetlift: sameColor };

/** Whether a brush only changes paint that is already there, so it shows nothing on an empty layer. */
export const changesPaint = brush => Object.hasOwn(PAINT_EFFECTS, brush.effect) || needsPaint(brush) || brush.effect === 'shape' && brush.shape === 'cut';
/** Whether a brush shows what it does where the stroke meets itself. */
const meetsItself = brush => brush.effect === 'path' || brush.effect === 'shape' && brush.shape !== 'boxes';

const blends = brush => brush.effect === 'blur' || brush.effect === 'smudge';
/** Whether a brush can erase with the color 'transparent'. One that only moves, blends or tones paint has no use for a color. */
export const canErase = brush => !blends(brush) && !needsPaint(brush);
/** Whether a brush builds its stroke out of sprigs. TV static paints its own cells instead, unless a palette gives it colors. */
export const stampsSprigs = (brush, palette) => (isSprig(brush.tip) || isSprig(brush.secondTip)) && !brush.mask && !blends(brush) && !isMedia(brush.effect) && !['darken', 'normal'].includes(brush.effect) && (brush.effect !== 'static' || !!palette?.some(row => row.length));

/** Fill in missing settings and clamp the rest. Unknown settings are dropped. */
export function normalizeBrush(brush = {}) {
  const out = { id: String(brush.id ?? 'custom'), label: String(brush.label ?? 'Custom brush').slice(0, 40), group: String(brush.group ?? 'Custom') };
  for (const field of BRUSH_FIELDS) {
    const value = brush[field.name];
    out[field.name] = field.options ? (field.options.some(([id]) => id === value) ? value : field.value)
      : Number.isFinite(Number(value)) && value !== null && value !== '' ? clamp(Math.round(Number(value)), field.min, field.max) : field.value;
  }
  if (typeof brush.mask === 'string' && /^[A-Za-z0-9+/]{5462}==$/.test(brush.mask) && brush.mask.length===5464) out.mask=brush.mask;
  return out;
}

const preset = (group, id, label, settings) => normalizeBrush({ id, label, group, ...settings });
export const SJ_BRUSH_GROUPS = ['Sketch', 'Ink', 'Paint', 'Airbrush', 'Clouds', 'Texture', 'Effects', 'Pixel', 'Stamps', 'Blend', ...Object.keys(collections)];
const cloud = (id, label, settings) => preset('Clouds', id, label, { tip: 'puff', hardness: 0, pressure: 0, ...settings });
const stamps = (id, label, tip, settings) => preset('Stamps', id, label, { tip, pressure: 0, ...settings });
export const SJ_BRUSHES = [
  preset('Sketch', 'sketch-pencil', 'Sketch pencil', { tipSize: 60, hardness: 80, spacing: 5, flow: 55, grain: 45, pressure: 60 }),
  preset('Sketch', 'mechanical-pencil', 'Mechanical pencil', { tipSize: 40, spacing: 4, flow: 80, grain: 20, pressure: 30 }),
  preset('Sketch', 'shading-pencil', 'Shading pencil', { aspect: 30, angle: 60, spacing: 6, flow: 35, grain: 60 }),
  preset('Sketch', 'soft-sketch', 'Soft sketch', { hardness: 20, spacing: 6, flow: 25, pressure: 70 }),
  preset('Sketch', 'charcoal', 'Charcoal', { aspect: 40, turn: 'random', spacing: 5, flow: 60, grain: 65 }),
  preset('Sketch', 'chalk', 'Chalk', { hardness: 70, spacing: 6, sizeVary: 10, grain: 55 }),
  preset('Sketch', 'pastel', 'Pastel', { tip: 'square', hardness: 60, turn: 'follow', spacing: 5, flow: 80, grain: 35 }),
  preset('Sketch', 'wax-crayon', 'Wax crayon', { hardness: 90, spacing: 5, sizeVary: 8, flow: 90, grain: 40, pressure: 30 }),
  preset('Ink', 'ink-pen', 'Ink pen', { spacing: 4, pressure: 60, speed: 55, taper: 2 }),
  preset('Ink', 'brush-pen', 'Brush pen', { spacing: 3, pressure: 90, speed: 80, taper: 4 }),
  preset('Ink', 'fineliner', 'Fineliner', { spacing: 4, pressure: 0 }),
  preset('Ink', 'felt-tip', 'Felt tip', { aspect: 55, angle: 45, spacing: 5, flow: 55, pressure: 20 }),
  preset('Ink', 'calligraphy', 'Calligraphy pen', { aspect: 20, angle: 45, spacing: 3, pressure: 20 }),
  preset('Ink', 'marker', 'Chisel marker', { tip: 'square', aspect: 40, angle: 60, spacing: 4, flow: 45, pressure: 0 }),
  preset('Ink', 'dashed', 'Dashed line', { spacing: 5, pressure: 0, dash: 3 }),
  preset('Ink', 'dotted', 'Dotted line', { spacing: 200, pressure: 0 }),
  preset('Ink', 'hatching', 'Hatching', { tip: 'square', aspect: 6, angle: 45, spacing: 30, pressure: 30 }),
  preset('Paint', 'soft-round', 'Soft round', { hardness: 0, spacing: 8, flow: 40 }),
  preset('Paint', 'gouache', 'Gouache', { hardness: 80, spacing: 6, flow: 70, grain: 10, sizeVary: 6 }),
  preset('Paint', 'glaze', 'Glaze', { hardness: 30, spacing: 6, flow: 8 }),
  preset('Paint', 'watercolor-wash', 'Watercolor wash', { hardness: 10, spacing: 6, sizeVary: 20, flow: 12, grain: 8 }),
  preset('Paint', 'flat-brush', 'Flat brush', { tip: 'square', aspect: 25, turn: 'follow', angle: 90, spacing: 4, pressure: 30 }),
  preset('Paint', 'dry-brush', 'Dry brush', { tip: 'bristle', turn: 'follow', spacing: 4, flow: 80, pressure: 40 }),
  preset('Paint', 'oil-paint', 'Oil paint', { tip: 'bristle', turn: 'follow', spacing: 3, sizeVary: 10, flow: 95, pressure: 30 }),
  preset('Paint', 'fan-brush', 'Fan brush', { tip: 'bristle', aspect: 30, turn: 'follow', angle: 90, spacing: 4, flow: 70, pressure: 30 }),
  preset('Paint', 'sponge', 'Sponge', { tip: 'splat', turn: 'random', spacing: 25, scatter: 30, sizeVary: 40, flow: 50, grain: 30, pressure: 0 }),
  preset('Airbrush', 'airbrush', 'Airbrush', { hardness: 0, spacing: 5, flow: 10, pressure: 60 }),
  preset('Airbrush', 'airbrush-fine', 'Airbrush, fine', { hardness: 0, tipSize: 50, spacing: 5, flow: 18, pressure: 80 }),
  preset('Airbrush', 'airbrush-wide', 'Airbrush, wide', { hardness: 0, spacing: 6, flow: 5, pressure: 30 }),
  preset('Airbrush', 'airbrush-hard', 'Airbrush, firm edge', { hardness: 60, spacing: 5, flow: 15, pressure: 40 }),
  preset('Airbrush', 'spray-paint', 'Spray paint', { tipSize: 6, spacing: 8, count: 14, scatter: 100, sizeVary: 50, flowVary: 50, pressure: 0 }),
  preset('Airbrush', 'mist', 'Mist', { hardness: 0, tipSize: 60, spacing: 12, count: 2, scatter: 40, flow: 14, pressure: 0 }),
  preset('Airbrush', 'splatter', 'Splatter', { tip: 'splat', tipSize: 45, spacing: 40, count: 2, scatter: 120, sizeVary: 80, pressure: 0 }),
  preset('Airbrush', 'speckle', 'Speckle', { tipSize: 4, spacing: 20, count: 6, scatter: 200, sizeVary: 40, pressure: 0 }),
  cloud('cumulus', 'Cumulus', { hardness: 35, spacing: 35, sizeVary: 30, flow: 55 }),
  cloud('soft-cloud', 'Soft cloud', { spacing: 25, sizeVary: 20, flow: 18 }),
  cloud('cloud-bank', 'Cloud bank', { hardness: 10, aspect: 45, spacing: 30, scatter: 20, sizeVary: 30, flow: 30 }),
  cloud('wispy-cloud', 'Wispy cloud', { aspect: 35, turn: 'follow', spacing: 18, sizeVary: 40, flow: 16, grain: 30, texture: 'fiber', textureLock: 'stroke' }),
  cloud('cirrus', 'Cirrus streaks', { tip: 'round', aspect: 8, turn: 'follow', spacing: 12, count: 3, scatter: 35, sizeVary: 50, flow: 12 }),
  cloud('storm-cloud', 'Storm cloud', { hardness: 20, spacing: 25, sizeVary: 35, flow: 45, grain: 45, texture: 'cloud' }),
  cloud('cotton', 'Cotton', { hardness: 15, spacing: 20, sizeVary: 25, flow: 35, grain: 35, texture: 'cloud' }),
  cloud('smoke', 'Smoke', { turn: 'random', spacing: 22, scatter: 30, sizeVary: 60, flow: 16, flowVary: 60, grain: 35, texture: 'cloud' }),
  cloud('fog', 'Fog', { spacing: 40, scatter: 40, sizeVary: 30, flow: 6 }),
  cloud('cloud-puffs', 'Little puffs', { tipSize: 35, hardness: 20, spacing: 60, count: 2, scatter: 120, sizeVary: 60, flow: 50 }),
  cloud('sunset-cloud', 'Sunset cloud', { hardness: 10, spacing: 28, sizeVary: 30, flow: 30, hueVary: 18 }),
  preset('Texture', 'canvas-paint', 'Canvas', { hardness: 70, spacing: 5, flow: 85, grain: 60, texture: 'canvas' }),
  preset('Texture', 'linen', 'Linen', { tip: 'square', turn: 'follow', spacing: 5, flow: 60, grain: 80, texture: 'canvas' }),
  preset('Texture', 'halftone', 'Halftone', { spacing: 5, grain: 50, texture: 'halftone', pressure: 0 }),
  preset('Texture', 'comic-dots', 'Comic dots', { spacing: 5, grain: 15, texture: 'halftone', pressure: 0 }),
  preset('Texture', 'cracked-paint', 'Cracked paint', { hardness: 80, spacing: 5, grain: 50, texture: 'crackle' }),
  preset('Texture', 'wood-grain', 'Wood grain', { tip: 'square', aspect: 40, turn: 'follow', angle: 90, spacing: 4, grain: 40, texture: 'fiber', textureLock: 'stroke' }),
  preset('Texture', 'streaky-brush', 'Streaky brush', { tip: 'bristle', turn: 'follow', spacing: 4, flow: 85, grain: 40, texture: 'fiber', textureLock: 'stroke' }),
  preset('Texture', 'stone', 'Stone', { hardness: 60, spacing: 6, sizeVary: 10, grain: 55, texture: 'stone' }),
  preset('Texture', 'concrete', 'Concrete', { hardness: 50, spacing: 6, flow: 80, hueVary: 4, grain: 35, texture: 'stone' }),
  preset('Texture', 'blotchy-wash', 'Blotchy wash', { hardness: 20, spacing: 6, flow: 60, grain: 50, texture: 'cloud' }),
  preset('Texture', 'tv-static', 'TV static', { effect: 'static', spacing: 25, pressure: 0 }),
  preset('Texture', 'color-static', 'Color static', { effect: 'static', spacing: 25, hueVary: 180, pressure: 0 }),
  preset('Texture', 'sand', 'Sand', { tipSize: 3, spacing: 10, count: 10, scatter: 100, flowVary: 80, hueVary: 8, pressure: 0 }),
  preset('Texture', 'stipple', 'Stipple', { tipSize: 8, spacing: 25, count: 3, scatter: 90, pressure: 0 }),
  preset('Texture', 'fur', 'Fur', { tip: 'blade', spacing: 6, count: 2, scatter: 30, sizeVary: 40, angleVary: 30, turn: 'follow', angle: 90, pressure: 0 }),
  preset('Texture', 'rough-paper', 'Rough paper', { hardness: 50, spacing: 6, flow: 70, grain: 80 }),
  preset('Texture', 'cross-stitch', 'Cross stitch', { tip: 'cross', angle: 45, spacing: 100, pressure: 0 }),
  preset('Effects', 'rainbow', 'Rainbow', { spacing: 4, rainbow: 40 }),
  preset('Effects', 'rainbow-ribbon', 'Rainbow ribbon', { aspect: 20, turn: 'follow', angle: 90, spacing: 3, rainbow: 60, pressure: 20 }),
  preset('Effects', 'candy-stripe', 'Candy stripe', { spacing: 5, rainbow: 30, dash: 1, pressure: 0 }),
  preset('Effects', 'neon', 'Neon', { spacing: 5, glow: 60, pressure: 20 }),
  preset('Effects', 'glow-pen', 'Glow pen', { tipSize: 50, spacing: 5, glow: 100, pressure: 20 }),
  preset('Effects', 'fire', 'Fire', { hardness: 0, spacing: 10, count: 2, scatter: 30, sizeVary: 60, hueVary: 25, glow: 50, flow: 60, pressure: 0 }),
  preset('Effects', 'galaxy', 'Galaxy', { tip: 'sparkle', spacing: 60, count: 2, scatter: 150, sizeVary: 80, hueVary: 60, glow: 40, pressure: 0 }),
  preset('Pixel', 'pixel', 'Pixel brush', { tip: 'pixel', spacing: 25, pressure: 0 }),
  preset('Pixel', 'pixel-spray', 'Pixel spray', { tip: 'pixel', tipSize: 25, spacing: 30, count: 4, scatter: 150, pressure: 0 }),
  preset('Pixel', 'pixel-rainbow', 'Pixel rainbow', { tip: 'pixel', spacing: 25, rainbow: 50, pressure: 0 }),
  preset('Pixel', 'pixel-dashes', 'Pixel dashes', { tip: 'pixel', spacing: 25, dash: 2, pressure: 0 }),
  stamps('stars', 'Stars', 'star', { turn: 'random', spacing: 110, scatter: 40, sizeVary: 50 }),
  stamps('sparkles', 'Sparkles', 'sparkle', { spacing: 120, scatter: 80, sizeVary: 70, glow: 30 }),
  stamps('hearts', 'Hearts', 'heart', { spacing: 120, scatter: 30, sizeVary: 30, angleVary: 20 }),
  stamps('flowers', 'Flowers', 'flower', { turn: 'random', spacing: 120, scatter: 40, sizeVary: 40, hueVary: 30 }),
  stamps('leaves', 'Leaves', 'leaf', { turn: 'random', spacing: 80, scatter: 60, sizeVary: 40, hueVary: 20 }),
  stamps('grass', 'Grass', 'blade', { spacing: 12, scatter: 10, sizeVary: 50, angleVary: 25, hueVary: 12 }),
  stamps('snowflakes', 'Snowflakes', 'snowflake', { turn: 'random', spacing: 130, scatter: 100, sizeVary: 60 }),
  stamps('raindrops', 'Raindrops', 'drop', { spacing: 90, scatter: 120, sizeVary: 50 }),
  stamps('clouds', 'Clouds', 'cloud', { spacing: 160, scatter: 30, sizeVary: 30 }),
  stamps('moons', 'Moons', 'moon', { spacing: 140, scatter: 40, sizeVary: 40, angleVary: 30 }),
  stamps('lightning', 'Lightning', 'bolt', { spacing: 130, scatter: 40, sizeVary: 40, angleVary: 25 }),
  stamps('paw-prints', 'Paw prints', 'paw', { turn: 'follow', angle: 90, spacing: 140, sizeVary: 10 }),
  stamps('bubbles', 'Bubbles', 'ring', { spacing: 90, scatter: 80, sizeVary: 70 }),
  stamps('bead-chain', 'Bead chain', 'ring', { spacing: 85 }),
  stamps('diamonds', 'Diamonds', 'diamond', { spacing: 110, scatter: 20, sizeVary: 30 }),
  stamps('triangles', 'Triangles', 'triangle', { turn: 'random', spacing: 110, scatter: 40, sizeVary: 40 }),
  stamps('confetti', 'Confetti', 'square', { tipSize: 25, aspect: 50, turn: 'random', spacing: 30, count: 3, scatter: 150, hueVary: 180 }),
  preset('Blend', 'blur', 'Blur', { effect: 'blur', hardness: 0, spacing: 15, flow: 50, pressure: 0 }),
  preset('Blend', 'blur-strong', 'Blur, strong', { effect: 'blur', hardness: 0, spacing: 10, flow: 100, pressure: 0 }),
  preset('Blend', 'smudge', 'Smudge', { effect: 'smudge', hardness: 0, spacing: 8, flow: 80, pressure: 0 }),
  preset('Blend', 'finger-paint', 'Finger paint', { effect: 'smudge', hardness: 40, spacing: 6, flow: 92, pressure: 0 }),
  ...extraBrushes(preset),
  ...mediaBrushes(preset),
  ...sprigBrushes(preset),
  // Brushes from the set files. The group is the brush type.
  ...Object.values(BRUSH_SETS).flat().map(([type, id, label, settings]) => preset(type, id, label, settings)),
];
/** The brush a new session starts with. */
export const DEFAULT_SJ_BRUSH = 'ink-pen';

const FAVORITES_KEY = 'sj-brush-favorites';
/** Ids of the brushes the user marked as favorites, oldest first. */
export function loadBrushFavorites(storage = localStorage) {
  try { const saved = JSON.parse(storage.getItem(FAVORITES_KEY) || '[]'); return Array.isArray(saved) ? [...new Set(saved.filter(id => typeof id === 'string'))].slice(0, 200) : []; } catch { return []; }
}
export function saveBrushFavorites(ids, storage = localStorage) {
  try { storage.setItem(FAVORITES_KEY, JSON.stringify(ids)); } catch {}
}
/** Words a brush is found by: name, group, subject, type, alias, extra words, family and set. */
function searchText(brush) {
  const kind = brushKind(brush);
  const type = kind && brushType(kind.type);
  // The set is found by "legacy" alone. Its full name would make "brushes" match every brush.
  const filing = kind ? `${kind.type} ${type.alias} ${type.words} ${kind.family}${kind.set === LEGACY_SET ? ' legacy' : ''}` : 'custom';
  return `${brush.label} ${brush.group} ${collections[brush.group] || ''} ${sprigWords(brush.tip)} ${filing}`.toLowerCase();
}
/** Brushes whose name, group, subject, type or family contains every word of the search text. */
export function searchBrushes(brushes, text) {
  const words = String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? brushes.filter(brush => { const found = searchText(brush); return words.every(word => found.includes(word)); }) : brushes;
}

const STORAGE_KEY = 'sj-brushes';
/**
 * Brushes from before 0.32.0 could be saved with settings that did nothing for their effect then and do now. Those have no `added`
 * setting yet, and keep painting without the others.
 */
const IDLE = { blur: { scatter: 0, sizeVary: 0, aspect: 100 }, smudge: { scatter: 0, sizeVary: 0, aspect: 100 }, watercolor: { aspect: 100 } };
const asBefore = brush => Object.hasOwn(brush, 'added') || !Object.hasOwn(IDLE, brush.effect) ? brush : { ...brush, ...IDLE[brush.effect] };
/** Brushes the user saved from the brush editor. */
export function loadCustomBrushes(storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.slice(0, 100).filter(brush => brush && /^custom-\d+$/.test(brush.id)).map(brush => normalizeBrush({ ...asBefore(brush), group: 'Custom' })) : [];
  } catch { return []; }
}
export function saveCustomBrushes(brushes, storage = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(brushes));
}

const unitPath = draw => { const path = new Path2D(); draw(path); return path; };
const polygonPath = points => unitPath(path => { points.forEach(([x, y], index) => index ? path.lineTo(x, y) : path.moveTo(x, y)); path.closePath(); });
const starPoints = (count, inner) => Array.from({ length: count * 2 }, (_, i) => { const r = i % 2 ? inner : 1, a = i * Math.PI / count - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
let tipPaths;
function paths() {
  return tipPaths ??= {
    round: unitPath(path => path.arc(0, 0, 1, 0, TAU)),
    square: unitPath(path => path.rect(-1, -1, 2, 2)),
    star: polygonPath(starPoints(5, .42)),
    sparkle: polygonPath(starPoints(4, .22)),
    heart: unitPath(path => { path.moveTo(0, .95); path.bezierCurveTo(-1.5, -.1, -.7, -1.15, 0, -.4); path.bezierCurveTo(.7, -1.15, 1.5, -.1, 0, .95); }),
    leaf: unitPath(path => { path.moveTo(0, -1); path.quadraticCurveTo(.85, 0, 0, 1); path.quadraticCurveTo(-.85, 0, 0, -1); }),
    blade: unitPath(path => { path.moveTo(-.14, 1); path.quadraticCurveTo(-.1, -.2, 0, -1); path.quadraticCurveTo(.1, -.2, .14, 1); path.closePath(); }),
    arrowhead: polygonPath([[0, -1], [.82, .95], [0, .52], [-.82, .95]]),
    ring: unitPath(path => { path.arc(0, 0, 1, 0, TAU); path.moveTo(.78, 0); path.arc(0, 0, .78, 0, TAU, true); }),
    triangle: polygonPath([[0, -1], [.9, .75], [-.9, .75]]),
    diamond: polygonPath([[0, -1], [.65, 0], [0, 1], [-.65, 0]]),
    cross: polygonPath([[-.2, -1], [.2, -1], [.2, -.2], [1, -.2], [1, .2], [.2, .2], [.2, 1], [-.2, 1], [-.2, .2], [-1, .2], [-1, -.2], [-.2, -.2]]),
    flower: unitPath(path => { for (let i = 0; i < 5; i++) { const a = i * TAU / 5 - Math.PI / 2; path.moveTo(Math.cos(a) * .55 + .45, Math.sin(a) * .55); path.arc(Math.cos(a) * .55, Math.sin(a) * .55, .45, 0, TAU); } path.moveTo(.3, 0); path.arc(0, 0, .3, 0, TAU); }),
    snowflake: unitPath(path => { for (let i = 0; i < 6; i++) { const a = i * TAU / 6, c = Math.cos(a), n = Math.sin(a), w = .08;
      path.moveTo(-n * w, c * w); path.lineTo(c - n * w, n + c * w); path.lineTo(c + n * w, n - c * w); path.lineTo(n * w, -c * w); path.closePath();
      for (const side of [-1, 1]) { const b = a + side * Math.PI / 4, bx = c * .6, by = n * .6; path.moveTo(bx - n * w, by + c * w); path.lineTo(bx + Math.cos(b) * .32, by + Math.sin(b) * .32); path.lineTo(bx + n * w, by - c * w); path.closePath(); } } }),
    bolt: polygonPath([[.25, -1], [-.55, .12], [-.05, .12], [-.3, 1], [.6, -.2], [.08, -.2]]),
    moon: unitPath(path => { path.arc(0, 0, 1, Math.PI * .28, Math.PI * 1.72); path.arc(.55, 0, .82, Math.PI * 1.35, Math.PI * .65, true); path.closePath(); }),
    drop: unitPath(path => { path.moveTo(0, -1); path.bezierCurveTo(.2, -.4, .7, .05, .7, .4); path.arc(0, .4, .7, 0, Math.PI); path.bezierCurveTo(-.7, .05, -.2, -.4, 0, -1); }),
    paw: unitPath(path => { path.ellipse(0, .35, .55, .45, 0, 0, TAU); for (const [x, y] of [[-.68, -.2], [-.25, -.62], [.25, -.62], [.68, -.2]]) { path.moveTo(x + .2, y); path.ellipse(x, y, .2, .27, 0, 0, TAU); } }),
    cloud: unitPath(path => { for (const [x, y, r] of [[-.5, .15, .4], [0, -.15, .5], [.5, .15, .4], [0, .25, .4]]) { path.moveTo(x + r, y); path.arc(x, y, r, 0, TAU); } }),
  };
}

function hsl(hex) {
  const [r, g, b] = hexToRgb(hex, 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l * 100];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)) * 100, l * 100];
}

// Save coverage only. The current paint color tints this tip on every stamp.
export function selectionTip(canvas) {
  const {context:c}=makeSurface({width:64,height:64});
  const ratio=64/Math.max(canvas.width,canvas.height),w=canvas.width*ratio,h=canvas.height*ratio;
  c.drawImage(canvas,(64-w)/2,(64-h)/2,w,h);
  assertCanvasMemory(c.canvas);
  const data=c.getImageData(0,0,64,64).data;
  const pixels=new Uint8Array(4096);
  for(let i=0;i<pixels.length;i++) pixels[i]=data[i*4+3];
  if(!pixels.some(Boolean)) throw Error('Select some visible paint first.');
  if(pixels.every(v=>v===255)) {
    for(let i=0;i<pixels.length;i++) pixels[i]=255-Math.round(data[i*4]*.2126+data[i*4+1]*.7152+data[i*4+2]*.0722);
    if(!pixels.some(Boolean)) pixels.fill(255);
  }
  return btoa(String.fromCharCode(...pixels));
}
function maskedTip(encoded, options) {
  const {canvas,context}=makeSurface({width:64,height:64}, options);
  const pixels=context.createImageData(64,64), data=atob(encoded);
  for(let i=0;i<data.length;i++) pixels.data[i*4+3]=data.charCodeAt(i);
  context.putImageData(pixels,0,0);
  let tint;
  return {canvas,tinted(ink) {
    if (tint!==ink) {
      context.globalCompositeOperation='source-in';context.fillStyle=ink;context.fillRect(0,0,64,64);
      tint=ink;
    }
    return canvas;
  }};
}
function paletteSampler(rows) {
  let length=0;
  const ends=rows?.map(row=>length+=row.length);
  if(!length)return null;
  return random=>{
    const index=Math.floor(random()*length);
    let lo=0,hi=ends.length-1;
    while(lo<hi){const mid=(lo+hi)>>1;if(index<ends[mid])hi=mid;else lo=mid+1;}
    return '#'+rows[lo][index-(ends[lo-1]||0)].toString(16).padStart(6,'0');
  };
}

/** How many pixels of outgrown surfaces a stroke holds until it checks and frees them. */
const OUTGROWN_PIXELS = 16e6;
/**
 * Paint a stroke with an SJ brush, or erase with it when its color is 'transparent'. Same contract as createStroke in brushes.js: dabs go to a
 * separate paint layer so `opacity` applies once, and the caller calls end(). `time` is optional
 * and only used by brushes that thin when the pointer moves fast and by textures. `onPaint` gets the
 * canvas pixels { left, top, right, bottom } of every area the stroke has changed. With `batch`,
 * move() only collects dabs and flush() puts them on the canvas, so a caller can do that once per frame.
 * `kept` holds the old pixels of the canvas when the caller needs them too. Without it the stroke keeps its own. A stroke that
 * is not for the drawing is marked `display`. Any other throws when there is no memory for one of its surfaces, in end() at the latest.
 */
export function createSjStroke(ctx, brushSettings, options = {}) {
  const brush = normalizeBrush(brushSettings);
  if (isMedia(brush.effect)) return createMediaStroke(ctx, brush, options, paletteSampler(options.palette));
  const tips = paths();
  const { color, erase, size, opacity, seed } = sjStrokeOptions(ctx, options), random = randomSource(seed);
  const { ownerDocument } = ctx.canvas, transform = ctx.getTransform(), mirrors = options.mirrors?.length ? options.mirrors : [null];
  const [hue, saturation, lightness] = hsl(color), vivid = brush.rainbow > 0 || brush.hueVary >= 90, tinted = vivid || brush.hueVary > 0;
  const tipRadius = size * brush.tipSize / 200, glow = size * brush.glow / 100;
  const hairs = Array.from({ length: 16 }, () => { const a = random() * TAU, d = Math.sqrt(random()); return [Math.cos(a) * d, Math.sin(a) * d, .07 + random() * .11]; });
  const normals = brush.effect === 'normal', adding = brush.effect === 'smudge' && !erase ? brush.added / 100 : 0, blending = blends(brush), deviceScale = Math.sqrt(Math.abs(transform.a * transform.d - transform.b * transform.c)) || 1;
  // `marks` are the stamps that composite() still has to draw on the paint, and `dirty` is what changed, a box for every mirrored copy.
  let kept, paint, marks = [], previous, lastDab, dirty = [], travel = 0, velocity = 0, scale = 1, distanceToDab = 0, scratch, smeared = [];

  const artwork = options.display ? null : usedArtwork(), outgrown = [];
  /** Replace a small surface by a larger one. Whether the small one had memory is checked with others, because each check takes time. */
  function renew(old, width, height, contextOptions) {
    if (old) outgrown.push(old);
    if (options.display || outgrown.reduce((sum, { canvas }) => sum + canvas.width * canvas.height, 0) > OUTGROWN_PIXELS) finishSurfaces(outgrown.splice(0), options);
    return makeSurface({ width, height, ownerDocument }, contextOptions);
  }
  // Accelerated rasterization can give reflected subpixel splatters different coverage.
  const steadyDrops = mirrors.length > 1 && (brush.tip === 'splat' || brush.secondTip === 'splat') ? { willReadFrequently: true } : undefined;
  const textured = brush.grain > 0 && !blending, mobileTexture = textured && brush.textureLock === 'tip' && !stampsSprigs(brush, options.palette);
  // Context options of the surfaces that go on the picture, and of those that stamps are drawn on. Where a stamp is drawn changes
  // how much paint it lays down, so a faster place for it would change how a brush looks.
  const kind = surfaceOptions(ctx.canvas), sheetKind = steadyDrops ?? kind;
  const sample=paletteSampler(options.palette), mask=brush.mask && maskedTip(brush.mask, sheetKind);
  let stampIndex=0, details, detailAlpha = 1, patch, detailPatch, replaceTarget, together = false, filler = false;
  const special=new Set(motifs.map(([id])=>id));
  // Sprigs taper at both ends, so the newest ones stay apart from the painted surface until they are fully grown.
  const sprigs = stampsSprigs(brush, options.palette) ? createSprigs({ length: brush.taper * size, color, palette: options.palette, scale: deviceScale, surface: sheetKind, artwork }) : null;
  // Stamps that the end of the stroke can still change wait in `live`. They are drawn over the paint for every picture update, and
  // join it once the stroke is far enough past them. So the end looks the same under the hand as it does when the hand lifts.
  const trailing = !sprigs && !blending && (brush.endTaper > 0 || brush.endTip !== 'none'), fading = brush.endTaper * size, headRadius = brush.endTip === 'none' ? 0 : size * brush.endSize / 200;
  let live = [], head = [], headLook, shownAt = -1;
  const way = [];
  // Stamps pick their texture with chance of their own, so a seed paints the same dabs with any texture.
  const placing = randomSource(`${seed}:stamps`);
  const mapped = textured && !mobileTexture, following = mapped && brush.textureLock === 'stroke';
  // How far a tip can paint from its middle, in tip radii. A pixel tip snaps to its own grid, so it can lie to one side.
  const tipReach = tip => tip === 'pixel' ? 2.9 : isSprig(tip) ? SPRIG_REACH : special.has(tip) ? 1.5 : tip === 'bristle' ? 1.2 : tip === 'round' && !brush.mask ? 1.05 : 1.45;
  // `openness` is how much more of the texture light or fast handling shows, -1 to 1. `pace` is the pointer speed in pixels per millisecond.
  let removal, openness, pace, last, tow, settled = false, waiting = [];

  /** Texture strength for the current handling. The ends stay put, so no handling removes or fills everything. */
  function share(open = openness) {
    const strength = brush.grain / 100;
    return strength + open * strength * (1 - strength);
  }
  /** Follow pen pressure and pointer speed gradually along the stroke, so a change leaves no step in the texture. */
  function handle(pressure, moved) {
    const target = clamp((.5 - pressure) * 1.3 + (pace === undefined ? 0 : pace / (pace + .8) - .5) * .9, -.9, .9);
    openness = openness === undefined ? target : approach(openness, target, moved, size * .6);
  }
  // The share of that width with whole paint. The rest lets a pass fade in from its edge.
  const solid = brush.tip === 'puff' || brush.tip === 'round' && !brush.mask ? .25 + .45 * brush.hardness / 100 : .7;
  /** Half the width of the paint across a direction, in tip radii. Without a direction it is the widest. */
  function swath(direction) {
    const tip = brush.tip, wide = tip === 'puff' || tip === 'bristle' ? 1.1 : 1, square = Boolean(brush.mask) || tip === 'square' || tip === 'pixel';
    if (direction === undefined || brush.turn === 'random' || brush.angleVary > 45 || brush.secondTip !== 'none') return square ? 1.4 : wide;
    const angle = brush.angle * Math.PI / 180 - (brush.turn === 'follow' ? 0 : direction), along = Math.abs(Math.sin(angle)), across = Math.abs(Math.cos(angle)) * brush.aspect / 100;
    return square ? along + across : Math.hypot(along, across) * wide;
  }
  /** Give the first dabs, which were painted before the stroke showed a direction, the direction it has now. */
  function coverWaiting() {
    removal.clear();
    waiting.forEach(dab => {
      dab.heading = waiting.at(-1).heading; removal.sweep(dab);
      for (const mirror of mirrors) markDirty(dab.x, dab.y, dab.reach, mirror);
    });
  }
  /** Tell the texture map where this dab can leave paint, and how strong the texture is there. A texture that follows the stroke also gets its direction. */
  function texturize(x, y, direction) {
    removal ??= createTextureMap(ctx.canvas, brush, { radius: tipRadius + size * brush.scatter / 200, copies: mirrors.map(mirror => mirror ? transform.multiply(mirror) : transform), base: transform, following, seed: changesPlace(brush.texture, brush.textureLock) ? seed : undefined });
    const reach = size * brush.scatter / 200 + tipRadius * scale * Math.max(tipReach(brush.tip), brush.secondTip === 'none' ? 0 : tipReach(brush.secondTip)) + glow * 2 + 1;
    const outer = Math.min(reach, Math.max(1, swath(direction) * tipRadius * scale + size * brush.scatter / 200 + glow * .5));
    const dab = { x, y, reach, inner: outer * solid, outer, strength: share(), travel, heading: 0 };
    if (following && !settled) {
      waiting.push(dab);
      Object.assign(dab, { heading: tow?.heading ?? 0, travel: 0, fromX: waiting[0].x, fromY: waiting[0].y });
      if (travel >= Math.max(6, size * .2)) { coverWaiting(); settled = true; waiting = []; }
    } else {
      if (following) Object.assign(dab, { heading: tow.heading, travel: tow.travel, fromX: tow.far.x, fromY: tow.far.y });
      removal.sweep(dab);
    }
    last = dab;
  }
  let easel;
  const margin = reachPast(size, transform);
  function initialize() {
    kept = options.kept ?? createKeptPixels(ctx.canvas, options);
    if (blending) {
      // These work on the picture itself, so they get a copy of it to change.
      work = createTiles(ctx.canvas, { fill: ({ context, x, y, across, down }) => kept.put(context, { left: x, top: y, right: x + across, bottom: y + down }, -x, -y) });
      return;
    }
    if (steadyDrops && !kind && !mobileTexture) easel = makeSurface(ctx.canvas, steadyDrops);
    paint = mobileTexture ? createSheet(ctx, { options: sheetKind, apart: true }) : easel ? createSheet(easel.context, { options: steadyDrops }) : createSheet(ctx, { kept, options: sheetKind, display: options.display });
  }
  function markDirty(x, y, radius, mirror, tall = radius) {
    const xs = [], ys = [], matrix = mirror ? transform.multiply(mirror) : transform;
    for (const [px, py] of [[x - radius, y - tall], [x + radius, y - tall], [x - radius, y + tall], [x + radius, y + tall]]) {
      xs.push(matrix.a * px + matrix.c * py + matrix.e); ys.push(matrix.b * px + matrix.d * py + matrix.f);
    }
    const box = { left: Math.floor(Math.min(...xs)) - 2, top: Math.floor(Math.min(...ys)) - 2, right: Math.ceil(Math.max(...xs)) + 2, bottom: Math.ceil(Math.max(...ys)) + 2 };
    const copy = mirrors.indexOf(mirror); dirty[copy] = unionBox(dirty[copy], box);
    return box;
  }
  const strokeScale = pressure => (1 - brush.pressure / 100 + brush.pressure / 50 * pressure) * (brush.taper && !sprigs ? clamp(travel / (brush.taper * size), .15, 1) : 1) *
    (1 - brush.speed / 100 * .8 * clamp(velocity / 2, 0, 1));

  // Use the same rasterized coverage for removal and addition. Rounding two
  // gradients independently can introduce transparent specks in opaque paint.
  let coverage, coverageKey, work, around, force = .5, owed = 0;
  const loaded = adding && sample ? sample(random) : color;
  const thin = brush.aspect / 100;
  function blendCoverage(radius, side, amount, matrix, rotation) {
    const key = thin < 1 ? `${radius} ${rotation} ${mirrors.length > 1 && [matrix.a, matrix.b, matrix.c, matrix.d]}` : radius;
    if (coverageKey === key) return coverage.canvas;
    if (!coverage || coverage.canvas.width < side) coverage = renew(coverage, side, side, kind);
    coverage.context.clearRect(0, 0, side, side);
    cover(coverage.context, side / 2, side / 2, radius, side, amount, matrix, rotation);
    coverageKey = key;
    return coverage.canvas;
  }
  /** Draw the cover of one stamp around a point, in a square `side` pixels wide. */
  function cover(c, x, y, radius, side, amount, matrix, rotation) {
    const round = thin === 1, soft = round ? c.createRadialGradient(x, y, 0, x, y, radius) : c.createRadialGradient(0, 0, 0, 0, 0, radius);
    soft.addColorStop(0, '#000');
    soft.addColorStop(brush.hardness / 100 * .98, '#000');
    soft.addColorStop(1, '#0000');
    c.globalAlpha = amount;
    c.fillStyle = soft;
    if (round) c.fillRect(x - side / 2, y - side / 2, side, side);
    else {
      // The tip turns and flips with each mirrored copy.
      c.save(); c.transform(matrix.a / deviceScale, matrix.b / deviceScale, matrix.c / deviceScale, matrix.d / deviceScale, x, y);
      c.rotate(rotation); c.scale(1, Math.max(thin, .75 / radius)); c.fillRect(-radius, -radius, radius * 2, radius * 2); c.restore();
    }
  }
  // How far away a smudge can take its paint from when it takes it from beside the stamp.
  const besides = brush.effect === 'smudge' && brush.takes === 'beside', nearby = Math.max(tipRadius, size * brush.scatter / 400);
  /** A pixel of the picture as near to this one as it can be without the brush reaching past the edge. */
  const inside = (at, radius, length) => Math.round(clamp(at, Math.min(radius, length / 2), Math.max(length - radius, length / 2)));
  let moved;
  /** Lay a stamp of the paint next to it. Every stamp has its own share of added color, as it carries none along. */
  function blendBeside(x, y, share, rotation) {
    const away = nearby * (.4 + .6 * random()), toward = random() * TAU, nextX = x + Math.cos(toward) * away, nextY = y + Math.sin(toward) * away;
    const radius = Math.max(1, tipRadius * scale * share * deviceScale), amount = clamp(brush.flow / 100 * opacity, 0, 1), side = (Math.ceil(radius) + 2) * 2;
    moved ??= createMovedStamps({ kept, work, renew, options: kind, color: loaded });
    for (const mirror of mirrors) {
      const matrix = mirror ? transform.multiply(mirror) : transform, { a, b, c, d, e, f } = matrix;
      moved.add({ side, tint: adding * Math.min(1, force * 2), shape: (context, left, top) => cover(context, left, top, radius, side, amount, matrix, rotation),
        from: [inside(a * nextX + c * nextY + e, radius, ctx.canvas.width), inside(b * nextX + d * nextY + f, radius, ctx.canvas.height)], to: [Math.round(a * x + c * y + e), Math.round(b * x + d * y + f)] });
      markDirty(x, y, tipRadius * scale * share + 2 / deviceScale, mirror);
    }
  }
  function blend(x, y, share, rotation) {
    const radius = Math.max(1, tipRadius * scale * share * deviceScale), amount = clamp(brush.flow / 100 * opacity, 0, 1);
    const blur = brush.effect === 'blur' ? Math.max(1, radius * .3) : 0, pad = Math.ceil(radius + blur * 2) + 2, side = pad * 2;
    if (!scratch || scratch.canvas.width < side) scratch = renew(scratch, side, side, kind);
    if (blur && (!around || around.canvas.width < side)) around = renew(around, side, side, kind);
    const patch = scratch.context;
    // Light pressure only moves the paint. A mouse counts as medium pressure. The canvas rounds tiny amounts of color away, so they
    // are saved up until there is enough to see.
    if (adding) owed += adding * 4 * force * force * step() / (size * LOADED) / brush.count;
    const dose = owed > .05 ? 1 - Math.exp(-owed) : 0;
    if (dose) owed = 0;
    mirrors.forEach((mirror, index) => {
      const matrix = mirror ? transform.multiply(mirror) : transform, mask = blendCoverage(radius, side, amount, matrix, rotation);
      const cx = Math.round(matrix.a * x + matrix.c * y + matrix.e), cy = Math.round(matrix.b * x + matrix.d * y + matrix.f);
      const from = brush.effect === 'smudge' ? smeared[index] ?? (adding ? [cx, cy] : undefined) : [cx, cy];
      smeared[index] = [cx, cy];
      if (!from) return;
      patch.save(); patch.resetTransform(); patch.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
      const left = from[0] - pad, top = from[1] - pad, area = { left, top, right: left + side, bottom: top + side };
      if (blur) {
        // The blur has to see the area in one piece, and only the part that lies on the picture.
        const x = Math.max(0, -left), y = Math.max(0, -top), width = Math.min(side, ctx.canvas.width - left) - x, height = Math.min(side, ctx.canvas.height - top) - y;
        around.context.clearRect(0, 0, side, side); work.put(around.context, area, -left, -top);
        if (width > 0 && height > 0) { patch.filter = `blur(${blur}px)`; patch.drawImage(around.canvas, x, y, width, height, x, y, width, height); patch.filter = 'none'; }
      } else work.put(patch, area, -left, -top);
      if (dose) { patch.globalAlpha = dose; patch.fillStyle = loaded; patch.fillRect(0, 0, side, side); patch.globalAlpha = 1; }
      patch.globalCompositeOperation = 'destination-in'; patch.drawImage(mask, 0, 0, side, side, 0, 0, side, side); patch.restore();
      // Lerp toward the patch: remove the masked share of what is there, then add the same share of the patch.
      work.each({ left: cx - pad, top: cy - pad, right: cx - pad + side, bottom: cy - pad + side }, true, ({ context: target, ...tile }, x, y, width, height) => {
        const lay = (operation, source) => { target.globalCompositeOperation = operation; target.drawImage(source, x - cx + pad, y - cy + pad, width, height, x - tile.x, y - tile.y, width, height); };
        lay('destination-out', mask); lay('lighter', scratch.canvas); target.globalCompositeOperation = 'source-over';
      });
      markDirty(x, y, tipRadius * scale * share + 2 / deviceScale, mirror);
    });
  }
  function staticCells(cx, cy, radius) {
    const cell = Math.max(1, Math.round(size / 14)), left = Math.floor((cx - radius) / cell), top = Math.floor((cy - radius) / cell), right = Math.ceil((cx + radius) / cell), bottom = Math.ceil((cy + radius) / cell);
    const cells = [];
    for (let gy = top; gy < bottom; gy++) for (let gx = left; gx < right; gx++) {
      if (Math.hypot((gx + .5) * cell - cx, (gy + .5) * cell - cy) > radius) continue;
      const level = Math.floor(random() * 256);
      cells.push([gx * cell, gy * cell, brush.hueVary ? `hsl(${Math.floor(random() * 360)} 90% ${30 + level / 255 * 40}%)` : `rgb(${level} ${level} ${level})`]);
    }
    return { cell, cells };
  }

  // Reading a DOMMatrix for every stamp is slow.
  const { a: ta, b: tb, c: tc, d: td, e: te, f: tf } = transform;
  let single, spot;
  /**
   * An empty surface around one stamp, for a texture that must come out of that stamp alone. It draws in stroke coordinates.
   * Clearing it needs memory for one more of its size, because `paint` may still have to draw the last stamp from it.
   */
  function loose(x, y, radius, mirror) {
    const matrix = mirror ? transform.multiply(mirror) : transform, cx = matrix.a * x + matrix.c * y + matrix.e, cy = matrix.b * x + matrix.d * y + matrix.f;
    const half = Math.ceil(radius * Math.max(Math.abs(matrix.a) + Math.abs(matrix.c), Math.abs(matrix.b) + Math.abs(matrix.d))) + 2, side = half * 2;
    if (!single || single.canvas.width < side) single = renew(single, side, side, sheetKind);
    spot = { left: Math.floor(cx) - half, top: Math.floor(cy) - half, side };
    const c = single.context; c.resetTransform(); c.clearRect(0, 0, side, side); c.setTransform(ta, tb, tc, td, te - spot.left, tf - spot.top);
    return c;
  }
  /** Lay that stamp over the paint, on a sheet that shows the picture from (x, y). */
  function lay(c, x, y) {
    const { left, top, side } = spot;
    c.resetTransform(); c.drawImage(single.canvas, 0, 0, side, side, left - x, top - y, side, side);
  }

  /** The details of a stamp, which show over the paint. `draw(context)` gets a context that draws where `context` draws now, also when that is a loose stamp. */
  function detailsOver(context, draw) {
    const place = mobileTexture ? new DOMMatrix().translate(spot.left, spot.top).multiply(context.getTransform()) : context.getTransform();
    return detail => { detail.setTransform(place); draw(detail); };
  }

  // The stamps of a normal map brush wait until the stroke has a direction.
  const ways = normals && mirrors.map(mirror => { const { a, b, c, d } = mirror ? transform.multiply(mirror) : transform; return { a, b, c, d }; });
  let aimed = !normals, early = [];
  /** Paint the stamps that waited. Without a direction, which is a stroke that went nowhere, the surface faces the viewer. */
  function aim(direction) {
    const now = scale; aimed = true;
    for (const dab of early) { ({ scale } = dab); stamp(dab.x, dab.y, direction, dab.at); }
    scale = now; early = [];
  }
  /** The color of a surface that leans the way the stroke goes, for one mirrored copy. */
  function normalColor(direction, mirror) {
    const lean = direction === null ? 0 : Math.sin(brush.slope * Math.PI / 180), { a, b, c, d } = ways[mirrors.indexOf(mirror)], dx = Math.cos(direction ?? 0), dy = Math.sin(direction ?? 0);
    const wayX = a * dx + c * dy, wayY = b * dx + d * dy, long = Math.hypot(wayX, wayY) || 1;
    return toHex([wayX / long * lean, wayY / long * lean * (brush.green === 'up' ? -1 : 1), Math.sqrt(1 - lean * lean)].map(value => value * .5 + .5));
  }

  const turned = direction => brush.angle * Math.PI / 180 + (brush.turn === 'follow' ? direction : brush.turn === 'random' ? random() * TAU : 0) + (random() * 2 - 1) * brush.angleVary * Math.PI / 180;
  const splash = random => Array.from({ length: 6 }, () => [random() * TAU, .5 + random() * .45, .08 + random() * .2]);
  const tint = shift => tinted ? `hsl(${((hue + shift) % 360 + 360) % 360} ${vivid ? Math.max(saturation, 90) : saturation}% ${vivid ? clamp(lightness, 40, 62) : lightness}%)` : color;
  /** Paint one stamp, at the distance `at` along the stroke. */
  function stamp(x, y, direction, at = travel) {
    if (!aimed) { early.push({ x, y, scale, at }); return; }
    if (blending) {
      const share = 1 - brush.sizeVary / 100 * random(), away = Math.sqrt(random()) * size * brush.scatter / 200, toward = random() * TAU;
      (besides ? blendBeside : blend)(x + Math.cos(toward) * away, y + Math.sin(toward) * away, share, thin < 1 ? turned(direction) : 0); return;
    }
    if (brush.effect==='replace' && !replaceTarget) {
      const mx=Math.floor(transform.a*x+transform.c*y+transform.e), my=Math.floor(transform.b*x+transform.d*y+transform.f);
      const pixel=kept.read(mx,my,1,1).data;
      if(pixel[3]) replaceTarget=pixel;
    }
    const index=filler ? stampIndex - 1 : stampIndex++, chosen=brush.secondTip!=='none' && (brush.sequence==='random'?random()<.5:index%2)?brush.secondTip:brush.tip, tip=normals&&(isSprig(chosen)||chosen==='pepper')?'round':chosen;
    const radius = Math.max(.25, tipRadius * scale * (1 - brush.sizeVary / 100 * random()));
    const reach = size * brush.scatter / 200, away = Math.sqrt(random()) * reach, toward = random() * TAU;
    const cx = x + Math.cos(toward) * away, cy = y + Math.sin(toward) * away;
    const rotation = turned(direction);
    const alpha = brush.flow / 100 * (1 - brush.flowVary / 100 * random());
    const shift = (random() * 2 - 1) * brush.hueVary + brush.rainbow * travel / size * 3.6;
    const mainColor = sample ? sample(random) : tint(shift);
    const noise = brush.effect === 'static' && !sample ? staticCells(cx, cy, radius) : null;
    const drops = tip === 'splat' ? splash(random) : [];
    // A cloud puff is a cluster of soft lobes, different on every stamp.
    const lobes = tip === 'puff' ? Array.from({ length: 7 }, () => [random() * TAU, random() * .55, .32 + random() * .3]) : [];
    const variant=special.has(tip)?random():0;
    const accent=sample?sample(random):erase?color:options.secondaryColor||'#ffffff';
    if (sprigs && isSprig(tip)) {
      // Sprites are kept per hue, so a varied hue moves in steps.
      sprigs.add({ tip, x: cx, y: cy, at: { x, y }, radius, squash: brush.aspect / 100, rotation: rotation - (brush.turn === 'follow' ? direction : 0), follow: brush.turn === 'follow', alpha,
        hue: sample ? 0 : Math.round(shift / 15) * 15 % 360, glow: glow * scale, shade: mainColor, travel, gap: step() * 1.8, random, filler });
      return;
    }
    // One of the squares of texture, as it is or turned over. A regular design is the same on every stamp.
    const look = mobileTexture && changesPlace(brush.texture, 'tip') ? Math.floor(placing() * TILE_PLACES * 4) : 0;
    press({ tip, cx, cy, radius, rotation, alpha, mainColor, accent, noise, drops, lobes, variant, index, look, direction, at, before: lastDab, aspect: brush.aspect, mask });
  }
  /**
   * Make the marks of one stamp, one for every mirrored copy, from what was chosen for it. They are painted at once, or while the
   * end of the stroke can still change them, wait in `live`. `into` collects them instead.
   */
  function press({ tip, cx, cy, radius, rotation, alpha, mainColor, accent, noise = null, drops = [], lobes = [], variant = 0, index = 0, look = 0, direction, at, before = null, aspect = 100, mask = null }, into = trailing ? live : marks) {
    const reached = radius * tipReach(tip) + glow * 2 + 1 + (noise?.cell ?? 0), joined = before && special.has(tip), blurred = glow * scale, worn = mobileTexture && share(Math.round(openness * 3) / 3);
    const detailed = !mask && (tip === 'wet' || brush.effect === 'darken' || ['tube','road','cord','braid'].includes(tip));
    // Every mirror draws the same stamp, so the copies match exactly.
    for (const mirror of mirrors) {
    const paintColor = normals ? normalColor(direction, mirror) : mainColor, clear = !sample && tinted && !normals ? paintColor.replace(')', ' / 0)') : `${paintColor}00`;
    let box = markDirty(cx, cy, reached, mirror);
    if (joined) box = unionBox(box, markDirty(before.x,before.y,reached,mirror));
    into.push({ box, detailed, at, copy: mirrors.indexOf(mirror), draw(sheet, left, top, part = 1) {
    const wide = radius * part;
    const context = mobileTexture ? loose(cx, cy, reached + (joined ? Math.hypot(before.x - cx, before.y - cy) : 0), mirror) : sheet;
    let over = null;
    context.save();
    try {
      if (mirror) context.transform(mirror.a, mirror.b, mirror.c, mirror.d, mirror.e, mirror.f);
      context.globalAlpha = alpha; context.fillStyle = paintColor;
      if (glow) { context.shadowColor = paintColor; context.shadowBlur = blurred * part; }
      if (noise) {
        for (const [px, py, shade] of noise.cells) { if (part < 1 && Math.hypot(px + noise.cell / 2 - cx, py + noise.cell / 2 - cy) > wide) continue; context.fillStyle = shade; context.fillRect(px, py, noise.cell, noise.cell); }
      } else if (tip === 'pixel') {
        // Hard squares on a grid the size of the square, so a stroke reads as large pixels.
        const side = Math.max(1, Math.round(wide * 2));
        context.fillRect(Math.floor(cx / side) * side, Math.floor(cy / side) * side, side, side);
      } else {
        context.translate(cx, cy); context.rotate(rotation); context.scale(wide, wide * aspect / 100);
        const dx=(before?.x??cx)-cx,dy=(before?.y??cy)-cy;
        const local=before?[(dx*Math.cos(rotation)+dy*Math.sin(rotation))/wide,
          (dy*Math.cos(rotation)-dx*Math.sin(rotation))/(wide*aspect/100)]:null;
        if (mask) context.drawImage(mask.tinted(paintColor),-1,-1,2,2);
        else if (tip==='wet' || brush.effect==='darken') {
          context.fill(tips.round);
          over=detailsOver(context, inner => {
            inner.scale(.84,.84);
            inner.fillStyle=paintColor;
            inner.fill(tips.round);
          });
        } else if (special.has(tip)) {
          drawMark(context,tip,paintColor,index,variant,local,accent);
          if (detailed) {
            over=detailsOver(context, detail => {
              detail.globalAlpha=alpha;
              drawMark(detail,tip,paintColor,index,variant,local,accent,true);
            });
          }
        } else if (tip === 'bristle') { for (const [hx, hy, hr] of hairs) { context.beginPath(); context.arc(hx, hy, hr, 0, TAU); context.fill(); } }
        else if (tip === 'splat') {
          context.beginPath(); context.arc(0, 0, .55, 0, TAU); context.fill();
          for (const [a, d, r] of drops) { context.beginPath(); context.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, TAU); context.fill(); }
        } else if (tip === 'puff') {
          for (const [a, d, r] of lobes) {
            const lx = Math.cos(a) * d, ly = Math.sin(a) * d * .7, soft = context.createRadialGradient(lx, ly, 0, lx, ly, r);
            soft.addColorStop(0, paintColor); soft.addColorStop(brush.hardness / 100 * .95, paintColor); soft.addColorStop(1, clear);
            context.fillStyle = soft; context.beginPath(); context.arc(lx, ly, r, 0, TAU); context.fill();
          }
        } else {
          if (tip === 'round' && brush.hardness < 100 && wide * deviceScale < 1) {
            // A fade is read at the middle of each pixel, so one this small can miss them all. A plain fill covers every pixel
            // by its share of the tip, with as much paint in total as the fade has.
            const full = brush.hardness / 100; context.globalAlpha = alpha * (1 + full + full * full) / 3;
          } else if (tip === 'round' && brush.hardness < 100) {
            const soft = context.createRadialGradient(0, 0, 0, 0, 0, 1);
            soft.addColorStop(0, paintColor); soft.addColorStop(brush.hardness / 100, paintColor);
            soft.addColorStop(1, clear);
            context.fillStyle = soft;
          }
          context.fill(tips[tip], tip === 'ring' ? 'evenodd' : 'nonzero');
        }
      }
    } finally { context.restore(); }
    if (mobileTexture) {
      const side = Math.ceil((Math.max(radius, tipRadius * (1 + brush.pressure / 100)) * tipReach(tip) + glow * 2 + 1) / 32) * 64, half = Math.min(side / 2, Math.ceil(reached));
      context.save();
      try {
        if (mirror) context.transform(mirror.a, mirror.b, mirror.c, mirror.d, mirror.e, mirror.f);
        context.translate(cx, cy); context.rotate(rotation + brush.textureAngle * Math.PI / 180); context.scale(look & 1 ? -1 : 1, look & 2 ? -1 : 1); context.globalCompositeOperation = 'destination-out';
        context.drawImage(textureTile(brush.texture, worn, side, brush.textureScale / 100, look >> 2, sheetKind, artwork), side / 2 - half, side / 2 - half, half * 2, half * 2, -half, -half, half * 2, half * 2);
      } finally { context.restore(); }
      lay(sheet, left, top);
    }
    return over;
    } });
    }
  }
  /** How much of an end mark shows. It starts small and is whole once the stroke is as long as the mark. */
  const headSize = () => clamp(travel / (headRadius * 2), .35, 1);
  /** The share of its size that a stamp keeps when the stroke has gone `behind` further. The line stops under the middle of an end mark. */
  function remains(behind) {
    const open = behind - (headRadius && headRadius * headSize());
    return open < 0 ? 0 : fading && travel ? clamp(open / Math.min(fading, travel), 0, 1) : 1;
  }
  /** The end mark, with its tip at the pointer. It points away from where the path runs into it, so it sits straight on the line. */
  function pressHead() {
    const radius = headRadius * headSize(), { x, y } = previous, entry = travel - radius * 2;
    while (way.length > 2 && way[1].at < travel - headRadius * 2) way.shift();
    const found = way.findIndex(({ at }) => at > entry), next = found < 0 ? way.length : Math.max(1, found), a = way[next - 1], b = way[next] ?? { x, y, at: travel }, part = b.at > a.at ? clamp((entry - a.at) / (b.at - a.at), 0, 1) : 0;
    const dx = x - a.x - (b.x - a.x) * part, dy = y - a.y - (b.y - a.y) * part, direction = Math.hypot(dx, dy) > .01 ? Math.atan2(dy, dx) : lastDab.direction;
    if (!headLook) { const chance = randomSource(`${seed}:end`); headLook = { drops: splash(chance), shift: (chance() * 2 - 1) * brush.hueVary, shade: sample?.(chance) }; }
    const made = [];
    press({ tip: brush.endTip, cx: x - Math.cos(direction) * radius, cy: y - Math.sin(direction) * radius, radius, rotation: direction + Math.PI / 2, alpha: brush.flow / 100,
      mainColor: headLook.shade ?? tint(headLook.shift + brush.rainbow * travel / size * 3.6), drops: headLook.drops, direction, at: travel }, made);
    return made;
  }
  /** Bring the end of the stroke up to the pointer, and give the paint the stamps that the end no longer reaches. */
  function advance() {
    if (shownAt === travel && !dirty.length) return;
    shownAt = travel;
    for (const { copy, box } of [...live, ...head]) dirty[copy] = unionBox(dirty[copy], box);
    const reached = travel - Math.max(fading + headRadius, headRadius * 2), done = live.findIndex(({ at }) => at > reached);
    marks.push(...live.splice(0, done < 0 ? live.length : done));
    if (headRadius) head = pressHead();
  }
  /**
   * Steady the direction of a stroke. The tip drags a point behind it, and that point drags a second one. The way from the
   * first point to the tip turns the tip, so a shaky line leaves it pointing along the path. A texture that follows the stroke
   * is laid out from the second point, which only ever moves the way it points, so the streaks run on without a kink.
   */
  function steady(x, y, direction) {
    const length = Math.max(8, size * TOW);
    tow ??= { near: { x, y }, far: { x, y }, travel: 0, heading: direction };
    const { near, far } = tow, pull = (point, toX, toY) => {
      const dx = toX - point.x, dy = toY - point.y, away = Math.hypot(dx, dy), moved = Math.max(0, away - length);
      if (moved) { point.x += dx / away * moved; point.y += dy / away * moved; }
      return moved;
    };
    pull(near, x, y); tow.travel += pull(far, near.x, near.y);
    const lead = Math.hypot(near.x - far.x, near.y - far.y) < 1 ? { x, y } : near;
    if (Math.hypot(lead.x - far.x, lead.y - far.y) >= 1) tow.heading = Math.atan2(lead.y - far.y, lead.x - far.x);
    return Math.hypot(x - near.x, y - near.y) < 1 ? direction : Math.atan2(y - near.y, x - near.x);
  }
  function dab(x, y, pressure, direction) {
    // Sprigs steady themselves as they grow.
    const steadied = steady(x, y, direction); if (!sprigs) direction = steadied;
    if (headRadius) way.push({ x, y, at: travel });
    // Every second sprig only fills the gap before the next one.
    filler = filling() && !filler;
    scale = Math.max(.08, strokeScale(pressure)); force = pressure;
    if (!aimed && travel >= Math.max(4, size * .2)) aim(direction);
    if (textured) handle(pressure, lastDab ? Math.hypot(x - lastDab.x, y - lastDab.y) : 0);
    if (mapped) texturize(x, y, lastDab ? direction : undefined);
    const period = brush.dash * size * 2;
    if (!period || travel % period < period / 2) for (let n = 0; n < brush.count; n++) stamp(x, y, direction);
    lastDab = { x, y, direction };
  }
  const updateTexture = () => removal?.update((left, top, right, bottom) => { dirty[mirrors.length] = unionBox(dirty[mirrors.length], { left, top, right, bottom }); });
  /** The boxes that changed, inside the picture. Those that overlap are joined, so every pixel is in one of them at most. */
  function changedAreas() {
    const { width, height } = ctx.canvas, areas = [];
    // Sprigs are drawn with all their copies at once. So is a replacement that began where there was no color to replace.
    together ||= Boolean(sprigs) || brush.effect === 'replace' && !replaceTarget;
    for (const box of together ? [dirty.reduce(unionBox, undefined)] : dirty) {
      if (!box) continue;
      let area = { left: clamp(box.left, 0, width), top: clamp(box.top, 0, height), right: clamp(box.right, 0, width), bottom: clamp(box.bottom, 0, height) };
      if (area.left >= area.right || area.top >= area.bottom) continue;
      for (let at = 0; at < areas.length; at++) if (overlap(areas[at], area)) { area = unionBox(area, areas[at]); areas.splice(at, 1); at = -1; }
      areas.push(area);
    }
    return areas;
  }
  function composite() {
    if (sprigs && previous) {
      const at = travel;
      sprigs.aim(previous.x, previous.y); const grown = sprigs.settle(at);
      if (grown.length) marks.push({ draw(sheet) { sprigs.draw(sheet, mirrors, at, grown); } });
      for (const { left, top, right, bottom } of sprigs.changes(travel)) for (const mirror of mirrors) markDirty((left + right) / 2, (top + bottom) / 2, (right - left) / 2, mirror, (bottom - top) / 2);
    }
    if (trailing && previous) advance();
    if (!dirty.length) return;
    if (waiting.length) coverWaiting();
    updateTexture();
    moved?.flush();
    const areas = changedAreas(), drawn = marks;
    dirty = []; marks = [];
    const within = (list, area) => list.filter(({ box }) => !box || overlap(box, area));
    for (const area of areas) compositeArea(area, within(drawn, area), trailing ? [...within(live, area).map(mark => ({ ...mark, part: remains(travel - mark.at) })).filter(({ part }) => part > 0), ...within(head, area)] : []);
  }
  /** Add stamps to the paint inside an area, and show the paint there over the old picture. `ends` are stamps that are only shown. */
  function compositeArea(area, stamps, ends) {
    const { left, top, right, bottom } = area, width = right - left, height = bottom - top;
    // Details, textures and effects change the paint for show only, so they work on a copy.
    const apart = !blending && Boolean(sprigs || trailing || details || mapped || brush.effect==='replace' || normals || stamps.some(({ detailed }) => detailed));
    kept.keep(area);
    const overEnds = [];
    /** Take the area off a sheet that shows the picture from (x, y), onto a surface of its own. */
    const copyArea = (to, sheet, x, y, options) => { to.context.drawImage(sheet.canvas, left - x, top - y, width, height, 0, 0, width, height); settle(to, options); };
    if (!blending) {
      const over = [], inStroke = draw => (context, x, y) => { context.setTransform(transform); draw(context, x, y); };
      if (apart) {
        const spare=sprigs||trailing?SPARE:0, across=width+spare, down=height+spare;
        if(!patch || patch.canvas.width<across || patch.canvas.height<down) {
          patch=renew(patch,Math.max(across,patch?.canvas.width||0),Math.max(down,patch?.canvas.height||0),sprigs ? sheetKind : kind);
        }
        resetState(patch.context); patch.context.clearRect(0,0,width,height);
      }
      paint.paint(area, inStroke((context, x, y) => { for (const { draw } of stamps) { const detail = draw(context, x, y); if (detail) over.push(detail); } }), { reach: margin,
        // The growing sprigs go over the paint at their place in the picture, so a sprig is sampled the same whichever area is redrawn.
        done: sprigs ? inStroke(sheet => { sprigs.draw(sheet, mirrors, travel); copyArea(patch, sheet, 0, 0, sheetKind); })
          : trailing ? inStroke((sheet, x, y) => { for (const { draw, part } of ends) { const detail = draw(sheet, x, y, part); if (detail) overEnds.push(detail); } copyArea(patch, sheet, x, y, kind); }) : undefined });
      if (apart && !sprigs && !trailing) paint.put(patch.context, area, -left, -top);
      if (over.length || overEnds.length) {
        details ??= createSheet(ctx, { kept, display: options.display });
        if (overEnds.length) {
          if (!detailPatch || detailPatch.canvas.width < width + SPARE || detailPatch.canvas.height < height + SPARE) detailPatch = renew(detailPatch, Math.max(width + SPARE, detailPatch?.canvas.width ?? 0), Math.max(height + SPARE, detailPatch?.canvas.height ?? 0), kind);
          resetState(detailPatch.context); detailPatch.context.clearRect(0, 0, width, height);
        }
        details.paint(area, context => { context.globalAlpha = detailAlpha; for (const draw of over) draw(context); detailAlpha = context.globalAlpha; }, { reach: margin,
          done: overEnds.length ? (sheet, x, y) => { sheet.globalAlpha = detailAlpha; for (const draw of overEnds) draw(sheet); copyArea(detailPatch, sheet, x, y, kind); } : undefined });
      }
    }
    ctx.save();
    try {
      resetState(ctx);
      ctx.clearRect(left, top, width, height);
      if (blending) work.put(ctx, area);
      else {
        kept.put(ctx, area);
        ctx.globalAlpha = opacity;
        if (erase || brush.effect==='lift') ctx.globalCompositeOperation='destination-out';
        else if (brush.effect==='replace' || brush.effect==='darken') ctx.globalCompositeOperation='source-atop';
        if (apart) {
          const p=patch.context;
          if (details) {
            if(brush.tip==='wet' || brush.secondTip==='wet' || brush.effect==='darken') {
              p.globalCompositeOperation='destination-out';
              p.globalAlpha=brush.effect==='darken'?.92:.64;
            }
            if (overEnds.length) p.drawImage(detailPatch.canvas, 0, 0, width, height, 0, 0, width, height); else details.put(p, area, -left, -top);
          }
          if (mapped) removal.removeFrom(p,left,top,width,height);
          if (normals && !erase) straighten(p, left, top, width, height);
          if (brush.effect==='replace' || brush.effect==='darken') {
            // Read from the pixels before the stroke, so crossing the same pixels never compounds a change.
            const source=kept.read(left,top,width,height).data;
            const image=p.getImageData(0,0,width,height), ink=image.data;
            for(let i=0;i<ink.length;i+=4){
              if(!source[i+3] || !ink[i+3]) continue;
              if(brush.effect==='darken') {
                for(let j=i;j<i+3;j++) ink[j]=Math.round(ink[j]*source[j]/255);
              } else if(!replaceTarget || Math.max(Math.abs(source[i]-replaceTarget[0]),Math.abs(source[i+1]-replaceTarget[1]),Math.abs(source[i+2]-replaceTarget[2]))>12) ink[i+3]=0;
            }
            p.putImageData(image,0,0);
          }
          ctx.drawImage(patch.canvas,0,0,width,height,left,top,width,height);
        } else paint.put(ctx, area);
      }
    } finally { ctx.restore(); }
    options.onPaint?.(area);
  }
  /**
   * Two directions mixed by a soft edge give one that is too short. Where the paint under the stroke is a normal map, change the
   * ink so that the two together have full length again.
   */
  function straighten(context, left, top, width, height) {
    const source = kept.read(left, top, width, height).data, image = context.getImageData(0, 0, width, height), ink = image.data;
    for (let i = 0; i < ink.length; i += 4) {
      const share = ink[i + 3] / 255 * opacity, under = source[i + 3] / 255 * (1 - share), cover = share + under;
      if (!share || !under || share > .996) continue;
      const x = source[i] / 127.5 - 1, y = source[i + 1] / 127.5 - 1, z = source[i + 2] / 127.5 - 1, normal = z > -.1 ? 1 - Math.abs(Math.hypot(x, y, z) - 1) * 8 : 0;
      if (normal <= 0) continue;
      let long = 0;
      for (let n = i; n < i + 3; n++) long += ((ink[n] * share + source[n] * under) / cover / 127.5 - 1) ** 2;
      const grow = 1 + (1 / Math.max(.2, Math.sqrt(long)) - 1) * normal;
      for (let n = i; n < i + 3; n++) ink[n] = ((((ink[n] * share + source[n] * under) / cover / 127.5 - 1) * grow + 1) * 127.5 * cover - source[n] * under) / share;
    }
    context.putImageData(image, 0, 0);
  }
  const filling = () => sprigs && fillsGaps(brush) && sprigs.sizeAt(travel) > .5;
  const step = () => Math.max(.5, size * brush.spacing / 100 * Math.max(.3, scale * (sprigs?.sizeAt(travel) ?? 1)) * (filling() ? .5 : 1));

  function move(x, y, pressure = .5, time) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || opacity === 0) return;
    const point = { x, y, pressure: clamp(Number.isFinite(pressure) ? pressure : .5, 0, 1), time };
    if (!previous) { initialize(); dab(x, y, point.pressure, 0); previous = point; distanceToDab = step(); if (!options.batch) composite(); return; }
    const dx = x - previous.x, dy = y - previous.y, distance = Math.hypot(dx, dy);
    if (distance < .0001) return;
    if (Number.isFinite(time) && Number.isFinite(previous.time) && time > previous.time) {
      const elapsed = time - previous.time, rate = distance / elapsed;
      velocity = velocity * .7 + rate * .3; pace = pace === undefined ? rate : approach(pace, rate, elapsed, 40);
    }
    const direction = Math.atan2(dy, dx), start = travel;
    let consumed = distanceToDab;
    while (consumed <= distance) {
      const fraction = consumed / distance;
      travel = start + consumed;
      dab(previous.x + dx * fraction, previous.y + dy * fraction, previous.pressure + (point.pressure - previous.pressure) * fraction, direction);
      consumed += step();
    }
    travel = start + distance; distanceToDab = consumed - distance; previous = point;
    if (!options.batch) composite();
  }
  function end() {
    if (previous && lastDab && brush.spacing <= 50 && Math.hypot(previous.x - lastDab.x, previous.y - lastDab.y) > step() * .25) dab(previous.x, previous.y, previous.pressure, lastDab.direction);
    if (early.length) aim(travel ? lastDab.direction : null);
    sprigs?.finish();
    if (waiting.length) { coverWaiting(); waiting = []; }
    removal?.finish(); updateTexture();
    composite();
  }
  return strokeSteps({ move, end, flush: composite, artwork, release() {
    // Whoever passed the kept pixels still needs them.
    if (!options.kept) kept?.release();
    return [...[paint, details, work].flatMap(surface => surface?.surfaces() ?? []), ...(removal?.release() ?? []), easel, ...(moved?.surfaces() ?? []), scratch, around, coverage, patch, detailPatch, single, mask, ...outgrown];
  } }, options);
}

export const SYMMETRY_MODES = [['off', 'Off'], ['vertical', 'Left and right'], ['horizontal', 'Top and bottom'], ['both', 'Four way'], ['radial-6', 'Radial, 6'], ['radial-8', 'Radial, 8'], ['kaleidoscope', 'Kaleidoscope, 8']];
/** The copies a symmetry mode paints, as matrices about the middle of a width by height picture. */
export function symmetryMatrices(mode, width, height) {
  const about = matrix => new DOMMatrix().translate(width / 2, height / 2).multiply(matrix).translate(-width / 2, -height / 2);
  const flipX = new DOMMatrix([-1, 0, 0, 1, 0, 0]), flipY = new DOMMatrix([1, 0, 0, -1, 0, 0]);
  const turns = count => Array.from({ length: count }, (_, i) => new DOMMatrix().rotate(i * 360 / count));
  const list = mode === 'vertical' ? [new DOMMatrix(), flipX] : mode === 'horizontal' ? [new DOMMatrix(), flipY] : mode === 'both' ? [new DOMMatrix(), flipX, flipY, flipX.multiply(flipY)] :
    mode === 'radial-6' ? turns(6) : mode === 'radial-8' ? turns(8) : mode === 'kaleidoscope' ? turns(4).flatMap(turn => [turn, turn.multiply(flipX)]) : null;
  return list ? list.map(about) : null;
}

/** Make a stroke lag behind the pointer by up to `radius`, which smooths shaky lines. */
export function stabilized(stroke, radius) {
  if (!(radius > 0)) return stroke;
  let at, target;
  return {
    move(x, y, pressure, time) {
      target = [x, y, pressure, time];
      if (!at) { at = [x, y]; stroke.move(x, y, pressure, time); return; }
      const dx = x - at[0], dy = y - at[1], distance = Math.hypot(dx, dy);
      if (distance <= radius) return;
      const pull = (distance - radius) / distance;
      at = [at[0] + dx * pull, at[1] + dy * pull];
      stroke.move(at[0], at[1], pressure, time);
    },
    flush() { stroke.flush?.(); },
    end() { if (target && (target[0] !== at[0] || target[1] !== at[1])) stroke.move(...target); stroke.end(); },
  };
}

/** Draw a sample stroke across a canvas, for menus and the brush editor. */
export function drawBrushSample(context, brush, { color = '#000000', size = 10 } = {}) {
  const { width, height } = context.canvas;
  if (isSprig(brush.tip)) size = Math.max(size, height * .55);
  // Mixing in black or white would only take the color out of the bars.
  if (brush.effect === 'tint') color = '#2a62c8';
  // A brush that needs paint to work on gets bars to run across.
  if (changesPaint(brush)) { context.save(); for (let x = size; x < width - size; x += size * 1.6) { context.fillStyle = (PAINT_EFFECTS[brush.effect] ?? sameColor)(brush, color, size, context, x); context.fillRect(x, height * .2, size * (brush.effect === 'sharpen' ? 1.1 : .7), height * .6); } context.restore(); }
  // A sample is only a few brush sizes long, so its sprigs grow sooner than they do on a picture.
  if (stampsSprigs(brush)) brush = { ...brush, taper: Math.ceil(brush.taper * .4) };
  const stroke = createSjStroke(context, brush, { color, size, opacity: 1, seed: `sample:${brush.id}`, display: true, cloneFrom: { dx: Math.round(size * .8), dy: 0 } });
  if (meetsItself(brush)) {
    // Loops that get closer to each other along the way, so the sample has wide and tight turns and crossings.
    const tall = height * .34, wide = Math.min(tall, width * .14), room = width - (size + wide) * 2, loops = Math.max(2, Math.round(room / wide / 1.5)), steps = Math.ceil(loops * TAU * tall / 2);
    for (let i = 0; i <= steps; i++) { const t = i / steps, turn = t * loops * TAU; stroke.move(size + wide + room * t * (1.45 - .45 * t) - wide * Math.sin(turn), height / 2 + tall * Math.cos(turn) * (1 - .25 * t), .25 + .5 * Math.sin(t * Math.PI), t * 400); }
  } else for (let x = size; x <= width - size; x += 2) { const t = (x - size) / Math.max(1, width - size * 2); stroke.move(x, height / 2 + height * .22 * Math.sin(t * TAU), .25 + .5 * Math.sin(t * Math.PI), t * 400); }
  stroke.end();
}
