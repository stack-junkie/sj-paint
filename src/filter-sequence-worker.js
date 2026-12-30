import { runFilters } from './filter-sequence.js';
import { makeOffscreen } from './surface-diff.js';
import { errorMessage } from './canvas-memory.js';

self.onmessage = ({ data: { bitmap, steps, lockAlpha } }) => {
  try {
    const { width, height } = bitmap;
    const ctx = makeOffscreen(width, height).getContext('2d');
    const read = () => ctx.getImageData(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0);
    const image = runFilters(read(), steps, lockAlpha, result => {
      ctx.putImageData(result, 0, 0);
      return read();
    }, (index, label) => self.postMessage({ status: (index + 1) + ' of ' + steps.length + ' · ' + label }));
    self.postMessage({ image }, [image.data.buffer]);
  } catch (error) { self.postMessage({ error: errorMessage(error) }); }
  finally { bitmap.close(); }
};
