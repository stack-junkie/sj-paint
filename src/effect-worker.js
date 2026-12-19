import { EFFECTS } from './sj-effects.js';
import { renderEffect } from './effect-render.js';
import { bitmapSurface, differingRect, imageSurface } from './surface-diff.js';

self.onmessage = ({ data: { id, bitmap, settings } }) => {
  try {
    const effect = EFFECTS.find(f => f.id === id), before = bitmapSurface(bitmap);
    const image = renderEffect(effect, before.read(0, 0, bitmap.width, bitmap.height), settings, 1, { consume: true });
    const changed = differingRect(before, imageSurface(image));
    bitmap.close();
    self.postMessage({ image, changed }, [image.data.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || 'The filter could not finish.' });
  }
};
