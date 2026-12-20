// Runs a save job on a worker thread. Every picture is captured in the turn this is called, before any wait, so
// edits made while the file encodes stay out of it and two saves never share pixels.
import { runSaveJob } from './save-job.js';
import { makeOffscreen } from './surface-diff.js';

const isCanvas = value => (typeof HTMLCanvasElement !== 'undefined' && value instanceof HTMLCanvasElement) ||
  (typeof OffscreenCanvas !== 'undefined' && value instanceof OffscreenCanvas);

/** Encode `job` from `canvases`. Resolves to the file's bytes. */
export function saveInBackground(job, canvases) {
  if (typeof Worker !== 'function' || typeof createImageBitmap !== 'function' || !canvases.every(isCanvas)) {
    // No worker (or not a real canvas): read everything now and encode in place.
    // A JPEG is encoded from the canvas itself, which is drawn before the first wait.
    if (job.format === 'jpeg') return runSaveJob(job, { picture: index => canvases[index] });
    if (job.format === 'ora') {
      // The file is encoded one picture at a time, so every picture is copied now.
      const copies = canvases.map(canvas => { const copy = makeOffscreen(canvas.width, canvas.height); copy.getContext('2d').drawImage(canvas, 0, 0); return copy; });
      return runSaveJob(job, { picture: index => copies[index] });
    }
    const pixels = canvases.map(canvas => {
      const data = canvas.getContext('2d').getImageData(0, 0, job.width, job.height).data;
      return new Uint8Array(data.buffer, data.byteOffset, data.length);
    });
    return runSaveJob(job, { pixels: index => pixels[index] }, { yielding: true });
  }
  const bitmaps = Promise.all(canvases.map(canvas => createImageBitmap(canvas)));
  return (async () => {
    const captured = await bitmaps;
    const worker = new Worker(new URL('./save-worker.js', import.meta.url), { type: 'module' });
    try {
      return await new Promise((resolve, reject) => {
        worker.onerror = () => reject(new Error('Could not encode this file.'));
        worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.bytes);
        worker.postMessage({ job, bitmaps: captured }, captured);
      });
    } finally { worker.terminate(); }
  })();
}
