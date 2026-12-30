import { EFFECTS } from './sj-effects.js';
import { renderEffect } from './effect-render.js';

const valid = (param, value) => {
  if (param.type === 'check') return typeof value === 'boolean';
  if (param.type === 'color') return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  if (param.options) return param.options.some(([id]) => id === value);
  return Number.isFinite(value) && value >= param.min && value <= param.max;
};

// Only the same parameters accepted by the filter dialog may be replayed.
export function runFilters(image, steps, lockAlpha, next, progress) {
  for (const [i, step] of steps.entries()) {
    const fx = EFFECTS.find(item => item.id === step?.id), values = step?.values;
    if (!fx || fx.newLayer || !values || !fx.params.every(p => valid(p, values[p.name])) ||
        (values.effectMix !== undefined && !valid({ min: 0, max: 100 }, values.effectMix))) {
      throw new Error('Step ' + (i + 1) + ' is unavailable or has invalid settings.');
    }
    progress(i, fx.label);
    image = renderEffect(fx, image, { values, lockAlpha, mix: values.effectMix ?? 100 }, 1, { consume: true });
    // Between separate Apply operations the canvas stores premultiplied pixels.
    if (i + 1 < steps.length) image = next(image);
  }
  return image;
}
