// Brushes that work out each pixel from itself: dodge and burn, the chosen color mixed in with a blend mode, and fewer colors.
import { createCover } from './media-cover.js';
import { clamp, smooth } from './math.js';
import { TILE } from './media-surface.js';

const { max, min, round } = Math;
const TONES = { all: () => 1, shadows: light => 1 - smooth(.15, .6, light), midtones: light => smooth(0, .35, light) * (1 - smooth(.65, 1, light)), highlights: light => smooth(.4, .85, light) };
/** How much of a look each lightness gets, from 0 to 255. */
const toneTable = tones => Float32Array.from({ length: 256 }, (_, i) => TONES[tones](i / 255));
const lightness = (r, g, b) => r * .3 + g * .59 + b * .11;

/** Dodge and burn: lighten or darken the picture and keep every hue. */
export function createTone(options) {
  const { brush } = options, lighten = brush.effect === 'dodge', wanted = toneTable(brush.tones);
  return createCover({ row({ source }, y, left, right, powers, bytes) {
    for (let x = left, at = (y * TILE + left) * 4; x < right; x++, at += 4) {
      if (!powers[x - left] || !source[at + 3]) continue;
      const r = source[at], g = source[at + 1], b = source[at + 2], power = powers[x - left] * wanted[lightness(r, g, b) | 0];
      if (!power) continue;
      // Scaling a color and mixing it with white both keep its hue. Scaling first keeps it rich for as long as there is room.
      const high = max(r, g, b), scale = lighten ? min(1 + power * 1.1, high ? 255 / high : 1) : 1 - power * .72, white = lighten ? power * .28 : 0;
      bytes[at] = r * scale + (255 - r * scale) * white; bytes[at + 1] = g * scale + (255 - g * scale) * white; bytes[at + 2] = b * scale + (255 - b * scale) * white;
    }
  } }, options);
}

const out = new Float64Array(3);
/** The hue and saturation of one color with the lightness of another, as close as a screen can show it. Both are 0 to 255. */
function recolor([red, green, blue], r, g, b) {
  const light = lightness(r, g, b), shift = light - lightness(red, green, blue), low = min(red, green, blue) + shift, high = max(red, green, blue) + shift;
  const scale = min(low < 0 ? light / (light - low) : 1, high > 255 ? (255 - light) / (high - light) : 1);
  out[0] = light + (red + shift - light) * scale; out[1] = light + (green + shift - light) * scale; out[2] = light + (blue + shift - light) * scale;
}
const overlay = (under, over) => under < 127.5 ? 2 * under * over / 255 : 255 - 2 * (255 - under) * (255 - over) / 255;

/** Mix the chosen color in with the Color or the Overlay blend mode. Nothing is added where the layer is empty. */
export function createTint(options) {
  const { brush, ink, random } = options, color = ink(0, 0, random('tint')).map(value => value * 255), wanted = toneTable(brush.tones);
  return createCover({ even: brush.overlap === 'even', row({ source }, y, left, right, powers, bytes) {
    for (let x = left, at = (y * TILE + left) * 4; x < right; x++, at += 4) {
      if (!powers[x - left] || !source[at + 3]) continue;
      const r = source[at], g = source[at + 1], b = source[at + 2], power = powers[x - left] * wanted[lightness(r, g, b) | 0];
      if (!power) continue;
      if (brush.mix === 'overlay') { out[0] = overlay(r, color[0]); out[1] = overlay(g, color[1]); out[2] = overlay(b, color[2]); } else recolor(color, r, g, b);
      bytes[at] = r + (out[0] - r) * power; bytes[at + 1] = g + (out[1] - g) * power; bytes[at + 2] = b + (out[2] - b) * power;
    }
  } }, options);
}

/** Round the red, green and blue of the picture to a few levels each. */
export function createPosterize(options) {
  const { brush } = options, step = 255 / (clamp(brush.levels, 2, 16) - 1), level = Uint8Array.from({ length: 256 }, (_, i) => round(round(i / step) * step));
  return createCover({ even: true, row({ source }, y, left, right, powers, bytes) {
    for (let x = left, at = (y * TILE + left) * 4; x < right; x++, at += 4) {
      const power = powers[x - left];
      if (power && source[at + 3]) for (let n = at; n < at + 3; n++) bytes[n] = source[n] + (level[source[n]] - source[n]) * power;
    }
  } }, options);
}
