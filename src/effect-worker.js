import { EFFECTS } from './sj-effects.js';
import { renderEffect } from './effect-render.js';

self.onmessage = ({ data: { id, source, settings } }) => {
  try {
    const effect = EFFECTS.find(f => f.id === id);
    let image = source;
    if (settings.mix === 100 && !settings.mask && !settings.lockAlpha) effect.apply(image, settings.values);
    else image = renderEffect(effect, source, settings);
    self.postMessage({ image }, [image.data.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || 'The filter could not finish.' });
  }
};
