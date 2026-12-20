// Encodes one file from pixels. save-worker.js runs it off the main thread; saveInBackground runs it in place where
// there is no worker. `pixels(index)` gives the RGBA bytes of a source picture, and `picture(index)` the picture itself as a
// surface to draw. One of them is called once for each.
import { PAINT_LIMITS } from './engine.js';
import { encodeGif } from './gif.js';
import { writeBmp } from './bmp.js';
import { writeTiff, writeTiffAsync } from './tiff.js';
import { writePsd } from './sj-psd.js';
import { writeOra, thumbnailSize } from './sj-ora.js';
import { writePaint } from './paint-format.js';
import { makeOffscreen } from './surface-diff.js';

/** JPEG has no transparency, so the picture is drawn on white. */
async function encodeJpeg(picture, quality) {
  const canvas = makeOffscreen(picture.width, picture.height), context = canvas.getContext('2d');
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(picture, 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  if (blob.type !== 'image/jpeg') throw new Error('This browser cannot encode image/jpeg.');
  canvas.width = canvas.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

async function encodePng(picture, width, height) {
  const canvas = makeOffscreen(width, height);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, picture.width, picture.height, 0, 0, width, height);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  if (blob.type !== 'image/png') throw new Error('This browser cannot encode image/png.');
  canvas.width = canvas.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

/** `yielding` lets the event loop run between strips, for a run on the main thread. */
export async function runSaveJob(job, { pixels, picture }, { yielding = false } = {}) {
  const { format, width, height } = job;
  switch (format) {
    case 'jpeg': return encodeJpeg(picture(0), job.quality);
    case 'gif': return encodeGif({ width, height, rgba: pixels(0) }, PAINT_LIMITS.maxFileBytes);
    case 'bmp': return writeBmp({ width, height, rgba: pixels(0) }, job.options);
    case 'tiff': return (yielding ? writeTiffAsync : writeTiff)({ width, height, rgba: pixels(0) }, job.options);
    case 'psd': {
      const layers = job.layers.map((layer, index) => ({ ...layer, rgba: pixels(index) }));
      return writePsd({ width, height, resolution: job.resolution, layers, composite: pixels(layers.length) });
    }
    case 'ora': {
      // The pictures are the layers, then the merged picture.
      const layers = [];
      for (let index = 0; index < job.layers.length; index++) layers.push({ ...job.layers[index], png: await encodePng(picture(index), width, height) });
      const merged = picture(layers.length), [thumbWidth, thumbHeight] = thumbnailSize(width, height);
      return writeOra({ width, height, resolution: job.resolution, groups: job.groups, layers, merged: await encodePng(merged, width, height), thumbnail: await encodePng(merged, thumbWidth, thumbHeight) });
    }
    case 'paint': return writePaint({ ...job.data, layers: job.data.layers.map((layer, index) => ({ ...layer, rgba: pixels(index) })) });
    default: throw new Error(`Cannot encode ${format}.`);
  }
}
