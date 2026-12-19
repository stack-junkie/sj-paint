import { EFFECTS } from './sj-effects.js';
import { renderEffect } from './effect-render.js';
import { bitmapSurface, differingRect, imageSurface } from './surface-diff.js';

self.onmessage = ({ data: { id, bitmap, settings } }) => {
  try {
    const effect = EFFECTS.find(f => f.id === id), before = bitmapSurface(bitmap);
    const image = renderEffect(effect, before.read(0, 0, bitmap.width, bitmap.height), settings, 1, { consume: true });
    const changed = differingRect(before, imageSurface(image));
    // Undo keeps the old pixels of that area, and all of the old picture when it is as large.
    const whole = changed?.width === bitmap.width && changed.height === bitmap.height;
    const pixels = changed && !whole ? before.read(changed.x, changed.y, changed.width, changed.height) : undefined;
    bitmap.close();
    self.postMessage({ image, changed, pixels }, [image.data.buffer, ...pixels ? [pixels.data.buffer] : []]);
  } catch (error) {
    self.postMessage({ error: error.message || 'The filter could not finish.' });
  }
};
