// Encodes one file from pixels. save-worker.js runs it off the main thread; saveInBackground runs it in place where
// there is no worker. `pixels(index)` gives the RGBA bytes of a source picture and is called once for each.
import { PAINT_LIMITS } from './engine.js';
import { encodeGif } from './gif.js';
import { writeBmp } from './bmp.js';
import { writeTiff, writeTiffAsync } from './tiff.js';
import { writePsd } from './sj-psd.js';
import { writePaint } from './paint-format.js';

/** `yielding` lets the event loop run between strips, for a run on the main thread. */
export async function runSaveJob(job, pixels, { yielding = false } = {}) {
  const { format, width, height } = job;
  switch (format) {
    case 'gif': return encodeGif({ width, height, rgba: pixels(0) }, PAINT_LIMITS.maxFileBytes);
    case 'bmp': return writeBmp({ width, height, rgba: pixels(0) }, job.options);
    case 'tiff': return (yielding ? writeTiffAsync : writeTiff)({ width, height, rgba: pixels(0) }, job.options);
    case 'psd': {
      const layers = job.layers.map((layer, index) => ({ ...layer, rgba: pixels(index) }));
      return writePsd({ width, height, resolution: job.resolution, layers, composite: pixels(layers.length) });
    }
    case 'paint': return writePaint({ ...job.data, layers: job.data.layers.map((layer, index) => ({ ...layer, rgba: pixels(index) })) });
    default: throw new Error(`Cannot encode ${format}.`);
  }
}
