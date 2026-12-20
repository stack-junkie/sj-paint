// Encodes a file off the main thread. Each picture arrives as an ImageBitmap taken when the save was asked for.
import { runSaveJob } from './save-job.js';
import { makeOffscreen } from './surface-diff.js';

self.onmessage = async ({ data: { job, bitmaps } }) => {
  try {
    const bytes = await runSaveJob(job, { picture: index => bitmaps[index], pixels: index => {
      const bitmap = bitmaps[index]; bitmaps[index] = null;
      const canvas = makeOffscreen(bitmap.width, bitmap.height), context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0); bitmap.close();
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      canvas.width = canvas.height = 0;
      return new Uint8Array(data.buffer, data.byteOffset, data.length);
    } });
    const exact = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice();
    self.postMessage({ bytes: exact }, [exact.buffer]);
  } catch (error) { self.postMessage({ error: error?.message || 'Could not encode this file.' }); }
};
