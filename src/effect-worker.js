import { EFFECTS } from './sj-effects.js';
import { renderEffect, renderEffectShared, BAND_PIXELS } from './effect-render.js';
import { blendPart } from './radial-blur.js';
import { bitmapSurface, differingRect, imageSurface } from './surface-diff.js';

// A blur of many passes over a picture with more pixels than this is shared with other workers, up to half of what the computer runs at once.
const SHARED_FROM = 1 << 21, MOST_WORKERS = 8;
/** Workers of this same file, which each do a part of the rows. They end with this one. */
const helpers = () => Array.from({ length: Math.min(MOST_WORKERS, navigator.hardwareConcurrency >> 1) }, () => new Worker(self.location.href, { type: 'module' }));

self.onmessage = async ({ data: { id, bitmap, settings, part } }) => {
  try {
    if (part) { const rows = blendPart(part); self.postMessage({ rows }, [rows.buffer]); return; }
    const effect = EFFECTS.find(f => f.id === id), before = bitmapSurface(bitmap);
    const source = before.read(0, 0, bitmap.width, bitmap.height), workers = effect.passes && bitmap.width * bitmap.height > SHARED_FROM ? helpers() : [];
    const image = workers.length > 1 ? await renderEffectShared(effect, source, settings, workers) : renderEffect(effect, source, settings, 1, { consume: true });
    for (const worker of workers) worker.terminate();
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
