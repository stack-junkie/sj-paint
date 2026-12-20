import { radialBlurShared } from './radial-blur.js';
/** The most pixels of a result that go to the window in one message. */
export const BAND_PIXELS = 1 << 22;
const full = ({ mix, mask, lockAlpha }) => mix === 100 && !mask && !lockAlpha;

// Interpolate in premultiplied color so a fading edge keeps its hue.
// With `consume`, a full-strength effect edits `source` itself instead of a copy.
export function renderEffect(effect, source, settings, scale = 1, { consume = false } = {}) {
  const { values, mix } = settings;
  if (consume && full(settings)) {
    effect.apply(source, values, scale);
    return source;
  }
  const image = new ImageData(source.data.slice(), source.width, source.height);
  if (!mix) return image;
  effect.apply(image, values, scale);
  return blendEffect(source, image, settings);
}
/** `renderEffect` with `consume`, for an effect made of passes, which `workers` share. */
export async function renderEffectShared(effect, source, settings, workers) {
  const image = full(settings) ? source : new ImageData(source.data.slice(), source.width, source.height);
  if (!settings.mix) return image;
  await radialBlurShared(image, settings.values, effect.passes(image, settings.values), workers);
  return blendEffect(source, image, settings);
}
/** Lay the result of an effect over its source in place, as strong as the settings say. */
function blendEffect(source, image, settings) {
  const { mix, mask, lockAlpha } = settings;
  if (full(settings)) return image;
  const a = source.data, b = image.data;
  for (let i = 0; i < a.length; i += 4) {
    if ((mask && !mask[i / 4]) || (lockAlpha && (!a[i+3] || !b[i+3]))) {
      b[i] = a[i]; b[i+1] = a[i+1]; b[i+2] = a[i+2]; b[i+3] = a[i+3];
      continue;
    }
    if (lockAlpha) b[i+3] = a[i+3];
    if (mix === 100) continue;
    const before = (100 - mix) * a[i+3], after = mix * b[i+3], total = before + after;
    if (!total) continue;
    for (let c = i; c < i + 3; c++) b[c] = (a[c] * before + b[c] * after) / total;
    b[i+3] = total / 100;
  }
  return image;
}
