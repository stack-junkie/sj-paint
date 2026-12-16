import { EFFECTS } from './sj-effects.js';
import { renderEffect } from './effect-render.js';

self.onmessage = ({ data: { id, source, settings } }) => {
  try {
    const effect = EFFECTS.find(f => f.id === id);
    const image = renderEffect(effect, source, settings, 1, { consume: true });
    self.postMessage({ image }, [image.data.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || 'The filter could not finish.' });
  }
};
