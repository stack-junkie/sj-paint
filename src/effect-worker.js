import { EFFECTS } from './sj-effects.js';
import { renderEffect, BAND_PIXELS } from './effect-render.js';
import { bitmapSurface, differingRect, imageSurface } from './surface-diff.js';

self.onmessage = ({ data: { id, bitmap, settings } }) => {
  try {
    const effect = EFFECTS.find(f => f.id === id), before = bitmapSurface(bitmap);
    const image = renderEffect(effect, before.read(0, 0, bitmap.width, bitmap.height), settings, 1, { consume: true });
    if (effect.newLayer) {
      // The result is a layer of its own, so nothing is compared with the scan. It goes in bands, so that the window
      // takes one small message at a time and never a whole large picture at once.
      bitmap.close();
      const { width, height, data } = image, rows = Math.max(1, Math.floor(BAND_PIXELS / width));
      for (let y = 0; y < height; y += rows) {
        const count = Math.min(rows, height - y), pixels = data.slice(y * width * 4, (y + count) * width * 4);
        self.postMessage({ y, rows: count, pixels, last: y + count >= height }, [pixels.buffer]);
      }
      return;
    }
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
