// SJ brushes: a stamp engine driven by settings, its preset library, custom brushes and a stabilizer.
import { randomSource, makeSurface } from './brushes.js';

const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export const BRUSH_TIPS = [['round', 'Round'], ['square', 'Square'], ['bristle', 'Bristles'], ['pixel', 'Pixel'], ['star', 'Star'], ['sparkle', 'Sparkle'], ['heart', 'Heart'],
  ['leaf', 'Leaf'], ['blade', 'Blade'], ['ring', 'Ring'], ['splat', 'Splat'], ['triangle', 'Triangle'], ['diamond', 'Diamond'], ['cross', 'Cross'], ['flower', 'Flower'],
  ['snowflake', 'Snowflake'], ['bolt', 'Lightning bolt'], ['moon', 'Moon'], ['drop', 'Drop'], ['paw', 'Paw'], ['cloud', 'Cloud'], ['puff', 'Cloud puff']];
// What the texture setting removes from a stroke. `dots` is fine paper grain.
export const BRUSH_TEXTURES = [['dots', 'Paper'], ['canvas', 'Canvas weave'], ['cloud', 'Cloudy'], ['fiber', 'Fibers'], ['halftone', 'Halftone dots'], ['crackle', 'Cracks'], ['stone', 'Stone']];
// Paint adds color. Static paints random gray or colored cells. Blur and smudge change the paint already on the layer.
export const BRUSH_EFFECTS = [['paint', 'Paint'], ['static', 'TV static'], ['blur', 'Blur'], ['smudge', 'Smudge']];
export const BRUSH_TURNS = [['fixed', 'Fixed'], ['follow', 'Follows the stroke'], ['random', 'Random']];
/** Every brush setting, in the units the brush editor shows. */
export const BRUSH_FIELDS = [
  { name: 'tip', label: 'Tip', options: BRUSH_TIPS, value: 'round' },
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
  { name: 'taper', label: 'Tapered start', min: 0, max: 20, value: 0 },
  { name: 'grain', label: 'Texture strength', min: 0, max: 90, value: 0, unit: '%' },
  { name: 'texture', label: 'Texture', options: BRUSH_TEXTURES, value: 'dots' },
  { name: 'dash', label: 'Dashes', min: 0, max: 20, value: 0 },
  { name: 'glow', label: 'Glow', min: 0, max: 100, value: 0, unit: '%' },
];

/** Fill in missing settings and clamp the rest. Unknown settings are dropped. */
export function normalizeBrush(brush = {}) {
  const out = { id: String(brush.id ?? 'custom'), label: String(brush.label ?? 'Custom brush').slice(0, 40), group: String(brush.group ?? 'Custom') };
  for (const field of BRUSH_FIELDS) {
    const value = brush[field.name];
    out[field.name] = field.options ? (field.options.some(([id]) => id === value) ? value : field.value)
      : Number.isFinite(Number(value)) && value !== null && value !== '' ? clamp(Math.round(Number(value)), field.min, field.max) : field.value;
  }
  return out;
}

const preset = (group, id, label, settings) => normalizeBrush({ id, label, group, ...settings });
export const SJ_BRUSH_GROUPS = ['Sketch', 'Ink', 'Paint', 'Airbrush', 'Clouds', 'Texture', 'Effects', 'Pixel', 'Stamps', 'Blend'];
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
  cloud('wispy-cloud', 'Wispy cloud', { aspect: 35, turn: 'follow', spacing: 18, sizeVary: 40, flow: 16, grain: 30, texture: 'fiber' }),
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
  preset('Texture', 'wood-grain', 'Wood grain', { tip: 'square', aspect: 40, turn: 'follow', angle: 90, spacing: 4, grain: 40, texture: 'fiber' }),
  preset('Texture', 'streaky-brush', 'Streaky brush', { tip: 'bristle', turn: 'follow', spacing: 4, flow: 85, grain: 40, texture: 'fiber' }),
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
/** Brushes whose name or group contains every word of the search text. */
export function searchBrushes(brushes, text) {
  const words = String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? brushes.filter(brush => words.every(word => `${brush.label} ${brush.group}`.toLowerCase().includes(word))) : brushes;
}

const STORAGE_KEY = 'sj-brushes';
/** Brushes the user saved from the brush editor. */
export function loadCustomBrushes(storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.slice(0, 100).filter(brush => brush && /^custom-\d+$/.test(brush.id)).map(brush => normalizeBrush({ ...brush, group: 'Custom' })) : [];
  } catch { return []; }
}
export function saveCustomBrushes(brushes, storage = localStorage) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(brushes)); } catch {}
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
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l * 100];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)) * 100, l * 100];
}

// A texture is one fixed pattern per kind and strength, so overlapping strokes show the same surface.
// The tile's opaque pixels are removed from the stroke.
const grainTiles = new Map();
const smooth = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
// Value noise that repeats every `size` pixels. `octaves` lists lattice cells across and down.
function tileNoise(size, octaves, random) {
  const layers = octaves.map(([across, down]) => ({ across, down, values: Float32Array.from({ length: across * down }, () => random()) }));
  return (x, y) => {
    let total = 0, weight = 0, share = 1;
    for (const { across, down, values } of layers) {
      const fx = x / size * across, fy = y / size * down, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(0, 1, fx - x0), ty = smooth(0, 1, fy - y0);
      const at = (cx, cy) => values[(cy % down) * across + cx % across];
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx, bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      total += (top + (bottom - top) * ty) * share; weight += share; share /= 2;
    }
    return total / weight;
  };
}
const TEXTURE_ALPHA = {
  canvas: (share, random) => (x, y) => x % 4 === 0 || y % 4 === 0 ? Math.min(1, share * 1.6) : random() < share * .25 ? 1 : 0,
  cloud: (share, random, size) => { const noise = tileNoise(size, [[4, 4], [8, 8], [16, 16], [32, 32]], random), level = .5 + (share - .5) * .7; return (x, y) => smooth(level + .08, level - .08, noise(x, y)); },
  fiber: (share, random, size) => { const noise = tileNoise(size, [[2, 32], [4, 64], [8, 128]], random), level = .5 + (share - .5) * .7; return (x, y) => smooth(level + .06, level - .06, noise(x, y)); },
  halftone: share => (x, y) => Math.hypot(x % 8 - 3.5, y % 8 - 3.5) > 5.2 * (1 - share * .8) ? 1 : 0,
  crackle: (share, random, size) => {
    const seeds = Array.from({ length: 26 }, () => [random() * size, random() * size]), width = 1 + share * 4;
    return (x, y) => {
      let near = Infinity, next = Infinity;
      for (const [sx, sy] of seeds) {
        const dx = Math.abs(x - sx), dy = Math.abs(y - sy), d = Math.hypot(Math.min(dx, size - dx), Math.min(dy, size - dy));
        if (d < near) { next = near; near = d; } else if (d < next) next = d;
      }
      return next - near < width ? 1 : 0;
    };
  },
  stone: (share, random, size) => { const noise = tileNoise(size, [[16, 16], [32, 32], [64, 64]], random), level = .5 + (share - .5) * .6; return (x, y) => noise(x, y) < level ? .8 : random() < share * .2 ? 1 : 0; },
};
function grainTile(amount, kind = 'dots') {
  const key = `${kind}:${amount}`;
  let tile = grainTiles.get(key);
  if (!tile) {
    const size = kind === 'dots' ? 96 : 128;
    tile = makeSurface({ width: size, height: size, ownerDocument: globalThis.document }).canvas;
    const context = tile.getContext('2d'), image = context.createImageData(size, size), random = randomSource(kind === 'dots' ? 'sj-grain' : `sj-texture-${kind}`);
    if (kind === 'dots') for (let i = 3; i < image.data.length; i += 4) image.data[i] = random() * 100 < amount ? 255 : 0;
    else {
      const alpha = TEXTURE_ALPHA[kind](amount / 100, random, size);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) image.data[(y * size + x) * 4 + 3] = Math.round(alpha(x, y) * 255);
    }
    context.putImageData(image, 0, 0); grainTiles.set(key, tile);
  }
  return tile;
}

/**
 * Paint a stroke with an SJ brush. Same contract as createStroke in brushes.js: dabs go to a
 * separate paint layer so `opacity` applies once, and the caller calls end(). `time` is optional
 * and only used by brushes that thin when the pointer moves fast.
 */
export function createSjStroke(ctx, brushSettings, options = {}) {
  const brush = normalizeBrush(brushSettings), tips = paths();
  const color = /^#[0-9a-f]{6}$/i.test(options.color ?? '') ? options.color : '#000000';
  const size = Math.max(1, Number.isFinite(options.size) ? options.size : 8);
  const opacity = clamp(Number.isFinite(options.opacity) ? options.opacity : 1, 0, 1) * ctx.globalAlpha;
  const random = randomSource(options.seed ?? Math.floor(Math.random() * 4294967296));
  const transform = ctx.getTransform(), mirrors = options.mirrors?.length ? options.mirrors : [null];
  const [hue, saturation, lightness] = hsl(color), vivid = brush.rainbow > 0 || brush.hueVary >= 90, tinted = vivid || brush.hueVary > 0;
  const tipRadius = size * brush.tipSize / 200, glow = size * brush.glow / 100;
  const hairs = Array.from({ length: 16 }, () => { const a = random() * TAU, d = Math.sqrt(random()); return [Math.cos(a) * d, Math.sin(a) * d, .07 + random() * .11]; });
  const blending = brush.effect === 'blur' || brush.effect === 'smudge', deviceScale = Math.sqrt(Math.abs(transform.a * transform.d - transform.b * transform.c)) || 1;
  let base, paint, previous, lastDab, dirty, ended = false, travel = 0, velocity = 0, scale = 1, distanceToDab = 0, scratch, smeared = [];

  function initialize() {
    base = makeSurface(ctx.canvas); paint = makeSurface(ctx.canvas);
    base.context.drawImage(ctx.canvas, 0, 0); paint.context.setTransform(transform);
  }
  function markDirty(x, y, radius, mirror) {
    const xs = [], ys = [], matrix = mirror ? transform.multiply(mirror) : transform;
    for (const [px, py] of [[x - radius, y - radius], [x + radius, y - radius], [x - radius, y + radius], [x + radius, y + radius]]) {
      xs.push(matrix.a * px + matrix.c * py + matrix.e); ys.push(matrix.b * px + matrix.d * py + matrix.f);
    }
    const box = { left: Math.floor(Math.min(...xs)) - 2, top: Math.floor(Math.min(...ys)) - 2, right: Math.ceil(Math.max(...xs)) + 2, bottom: Math.ceil(Math.max(...ys)) + 2 };
    dirty = dirty ? { left: Math.min(dirty.left, box.left), top: Math.min(dirty.top, box.top), right: Math.max(dirty.right, box.right), bottom: Math.max(dirty.bottom, box.bottom) } : box;
    return box;
  }
  const strokeScale = pressure => (1 - brush.pressure / 100 + brush.pressure / 50 * pressure) * (brush.taper ? clamp(travel / (brush.taper * size), .15, 1) : 1) *
    (1 - brush.speed / 100 * .8 * clamp(velocity / 2, 0, 1));

  // Blur and smudge change `base`, the paint that was on the layer, one soft round patch per dab.
  function blend(x, y) {
    const radius = Math.max(1, tipRadius * scale * deviceScale), amount = clamp(brush.flow / 100 * opacity, 0, 1);
    const blur = brush.effect === 'blur' ? Math.max(1, radius * .3) : 0, pad = Math.ceil(radius + blur * 2) + 2, side = pad * 2;
    if (!scratch || scratch.canvas.width < side) scratch = makeSurface({ width: side, height: side, ownerDocument: ctx.canvas.ownerDocument });
    const patch = scratch.context, target = base.context;
    mirrors.forEach((mirror, index) => {
      const matrix = mirror ? transform.multiply(mirror) : transform;
      const cx = Math.round(matrix.a * x + matrix.c * y + matrix.e), cy = Math.round(matrix.b * x + matrix.d * y + matrix.f);
      const from = brush.effect === 'smudge' ? smeared[index] : [cx, cy];
      smeared[index] = [cx, cy];
      if (!from) return;
      const mask = at => { const soft = at.createRadialGradient(0, 0, 0, 0, 0, radius); soft.addColorStop(0, '#000'); soft.addColorStop(brush.hardness / 100 * .98, '#000'); soft.addColorStop(1, '#0000'); at.fillStyle = soft; at.beginPath(); at.arc(0, 0, radius, 0, TAU); at.fill(); };
      patch.save(); patch.resetTransform(); patch.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
      patch.filter = blur ? `blur(${blur}px)` : 'none'; patch.drawImage(base.canvas, from[0] - pad, from[1] - pad, side, side, 0, 0, side, side); patch.filter = 'none';
      patch.globalCompositeOperation = 'destination-in'; patch.translate(pad, pad); mask(patch); patch.restore();
      // Lerp toward the patch: remove the masked share of what is there, then add the same share of the patch.
      target.save(); target.resetTransform(); target.globalAlpha = amount;
      target.globalCompositeOperation = 'destination-out'; target.translate(cx, cy); mask(target); target.resetTransform();
      target.globalCompositeOperation = 'lighter'; target.drawImage(scratch.canvas, 0, 0, side, side, cx - pad, cy - pad, side, side); target.restore();
      markDirty(x, y, tipRadius * scale + 2 / deviceScale, mirror);
    });
  }
  function staticCells(context, cx, cy, radius) {
    const cell = Math.max(1, Math.round(size / 14)), left = Math.floor((cx - radius) / cell), top = Math.floor((cy - radius) / cell), right = Math.ceil((cx + radius) / cell), bottom = Math.ceil((cy + radius) / cell);
    const cells = [];
    for (let gy = top; gy < bottom; gy++) for (let gx = left; gx < right; gx++) {
      if (Math.hypot((gx + .5) * cell - cx, (gy + .5) * cell - cy) > radius) continue;
      const level = Math.floor(random() * 256);
      cells.push([gx * cell, gy * cell, brush.hueVary ? `hsl(${Math.floor(random() * 360)} 90% ${30 + level / 255 * 40}%)` : `rgb(${level} ${level} ${level})`]);
    }
    return { cell, cells };
  }

  function stamp(x, y, direction) {
    if (blending) { blend(x, y); return; }
    const context = paint.context, radius = Math.max(.25, tipRadius * scale * (1 - brush.sizeVary / 100 * random()));
    const reach = size * brush.scatter / 200, away = Math.sqrt(random()) * reach, toward = random() * TAU;
    const cx = x + Math.cos(toward) * away, cy = y + Math.sin(toward) * away;
    const rotation = brush.angle * Math.PI / 180 + (brush.turn === 'follow' ? direction : brush.turn === 'random' ? random() * TAU : 0) + (random() * 2 - 1) * brush.angleVary * Math.PI / 180;
    const alpha = brush.flow / 100 * (1 - brush.flowVary / 100 * random());
    const shift = (random() * 2 - 1) * brush.hueVary + brush.rainbow * travel / size * 3.6;
    const paintColor = tinted ? `hsl(${((hue + shift) % 360 + 360) % 360} ${vivid ? Math.max(saturation, 90) : saturation}% ${vivid ? clamp(lightness, 40, 62) : lightness}%)` : color;
    const noise = brush.effect === 'static' ? staticCells(context, cx, cy, radius) : null;
    const drops = brush.tip === 'splat' ? Array.from({ length: 6 }, () => [random() * TAU, .5 + random() * .45, .08 + random() * .2]) : [];
    // A cloud puff is a cluster of soft lobes, different on every stamp.
    const lobes = brush.tip === 'puff' ? Array.from({ length: 7 }, () => [random() * TAU, random() * .55, .32 + random() * .3]) : [];
    const clear = tinted ? paintColor.replace(')', ' / 0)') : `${color}00`;
    // Every mirror draws the same stamp, so the copies match exactly.
    for (const mirror of mirrors) {
    context.save();
    try {
      if (mirror) context.transform(mirror.a, mirror.b, mirror.c, mirror.d, mirror.e, mirror.f);
      context.globalAlpha = alpha; context.fillStyle = paintColor;
      if (glow) { context.shadowColor = paintColor; context.shadowBlur = glow * scale; }
      if (noise) {
        for (const [px, py, shade] of noise.cells) { context.fillStyle = shade; context.fillRect(px, py, noise.cell, noise.cell); }
      } else if (brush.tip === 'pixel') {
        // Hard squares on a grid the size of the square, so a stroke reads as large pixels.
        const side = Math.max(1, Math.round(radius * 2));
        context.fillRect(Math.floor(cx / side) * side, Math.floor(cy / side) * side, side, side);
      } else {
        context.translate(cx, cy); context.rotate(rotation); context.scale(radius, radius * brush.aspect / 100);
        if (brush.tip === 'bristle') { for (const [hx, hy, hr] of hairs) { context.beginPath(); context.arc(hx, hy, hr, 0, TAU); context.fill(); } }
        else if (brush.tip === 'splat') {
          context.beginPath(); context.arc(0, 0, .55, 0, TAU); context.fill();
          for (const [a, d, r] of drops) { context.beginPath(); context.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, TAU); context.fill(); }
        } else if (brush.tip === 'puff') {
          for (const [a, d, r] of lobes) {
            const lx = Math.cos(a) * d, ly = Math.sin(a) * d * .7, soft = context.createRadialGradient(lx, ly, 0, lx, ly, r);
            soft.addColorStop(0, paintColor); soft.addColorStop(brush.hardness / 100 * .95, paintColor); soft.addColorStop(1, clear);
            context.fillStyle = soft; context.beginPath(); context.arc(lx, ly, r, 0, TAU); context.fill();
          }
        } else {
          if (brush.tip === 'round' && brush.hardness < 100) {
            const soft = context.createRadialGradient(0, 0, 0, 0, 0, 1);
            soft.addColorStop(0, paintColor); soft.addColorStop(brush.hardness / 100, paintColor);
            soft.addColorStop(1, clear);
            context.fillStyle = soft;
          }
          context.fill(tips[brush.tip], brush.tip === 'ring' ? 'evenodd' : 'nonzero');
        }
      }
    } finally { context.restore(); }
    const box = markDirty(cx, cy, radius * 1.45 + glow * 2 + 1, mirror);
    if (brush.grain) {
      context.save();
      try {
        context.resetTransform(); context.globalCompositeOperation = 'destination-out';
        context.fillStyle = context.createPattern(grainTile(brush.grain, brush.texture), 'repeat');
        context.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      } finally { context.restore(); }
    }
    }
  }
  function dab(x, y, pressure, direction) {
    scale = Math.max(.08, strokeScale(pressure));
    const period = brush.dash * size * 2;
    if (!period || travel % period < period / 2) for (let n = 0; n < brush.count; n++) stamp(x, y, direction);
    lastDab = { x, y, direction };
  }
  function composite() {
    if (!dirty) return;
    const left = clamp(dirty.left, 0, ctx.canvas.width), top = clamp(dirty.top, 0, ctx.canvas.height);
    const width = clamp(dirty.right, 0, ctx.canvas.width) - left, height = clamp(dirty.bottom, 0, ctx.canvas.height) - top;
    dirty = undefined;
    if (width <= 0 || height <= 0) return;
    ctx.save();
    try {
      ctx.resetTransform(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.filter = 'none';
      ctx.clearRect(left, top, width, height);
      ctx.drawImage(base.canvas, left, top, width, height, left, top, width, height);
      ctx.globalAlpha = opacity;
      ctx.drawImage(paint.canvas, left, top, width, height, left, top, width, height);
    } finally { ctx.restore(); }
  }
  const step = () => Math.max(.5, size * brush.spacing / 100 * Math.max(.3, scale));

  function move(x, y, pressure = .5, time) {
    if (ended || !Number.isFinite(x) || !Number.isFinite(y) || opacity === 0) return;
    const point = { x, y, pressure: clamp(Number.isFinite(pressure) ? pressure : .5, 0, 1), time };
    if (!previous) { initialize(); dab(x, y, point.pressure, 0); previous = point; distanceToDab = step(); composite(); return; }
    const dx = x - previous.x, dy = y - previous.y, distance = Math.hypot(dx, dy);
    if (distance < .0001) return;
    if (Number.isFinite(time) && Number.isFinite(previous.time) && time > previous.time) velocity = velocity * .7 + distance / (time - previous.time) * .3;
    const direction = Math.atan2(dy, dx), start = travel;
    let consumed = distanceToDab;
    while (consumed <= distance) {
      const fraction = consumed / distance;
      travel = start + consumed;
      dab(previous.x + dx * fraction, previous.y + dy * fraction, previous.pressure + (point.pressure - previous.pressure) * fraction, direction);
      consumed += step();
    }
    travel = start + distance; distanceToDab = consumed - distance; previous = point;
    composite();
  }
  function end() {
    if (ended) return;
    ended = true;
    if (previous && lastDab && brush.spacing <= 50 && Math.hypot(previous.x - lastDab.x, previous.y - lastDab.y) > step() * .25) { dab(previous.x, previous.y, previous.pressure, lastDab.direction); composite(); }
    if (base) base.canvas.width = base.canvas.height = 0;
    if (paint) paint.canvas.width = paint.canvas.height = 0;
    if (scratch) scratch.canvas.width = scratch.canvas.height = 0;
    base = paint = scratch = undefined;
  }
  return { move, end };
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
    end() { if (target && (target[0] !== at[0] || target[1] !== at[1])) stroke.move(...target); stroke.end(); },
  };
}

/** Draw a sample stroke across a canvas, for menus and the brush editor. */
export function drawBrushSample(context, brush, { color = '#000000', size = 10 } = {}) {
  const { width, height } = context.canvas;
  // Blur and smudge need paint to work on, so their sample runs across bars.
  if (brush.effect === 'blur' || brush.effect === 'smudge') { context.save(); context.fillStyle = color; for (let x = size; x < width - size; x += size * 1.6) context.fillRect(x, height * .2, size * .7, height * .6); context.restore(); }
  const stroke = createSjStroke(context, brush, { color, size, opacity: 1, seed: `sample:${brush.id}` });
  for (let x = size; x <= width - size; x += 2) { const t = (x - size) / Math.max(1, width - size * 2); stroke.move(x, height / 2 + height * .22 * Math.sin(t * TAU), .25 + .5 * Math.sin(t * Math.PI), t * 400); }
  stroke.end();
}
