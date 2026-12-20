// Runs the drawing of a whole-picture edit on a worker, one surface at a time, so that the window keeps answering.
import { createCanvas } from './engine.js';
import { redrawSurface } from './redraw.js';

/** A picture whose surfaces have more pixels than this together is drawn on a worker. Below it the page does that in a moment. */
const IN_PLACE = 8 * 1024 * 1024;
export const needsWorker = (job, surfaces) => surfaces.reduce((total, { width, height }) => total + Math.max(width * height, job.width * job.height), 0) > IN_PLACE;

/**
 * Draw `surfaces` again as `job` says, see redraw.js. Resolves to a { canvas, differs } for each, where `differs` is the
 * area that changed, null when nothing did and undefined when the size did. Resolves to null once `signal` is aborted.
 */
export async function redrawInBackground(job, surfaces, { signal } = {}) {
  const worker = new Worker(new URL('./redraw-worker.js', import.meta.url), { type: 'module' }), done = [];
  let stop;
  const stopped = new Promise(resolve => { stop = () => resolve(null); });
  signal?.addEventListener('abort', stop);
  try {
    for (const surface of surfaces) {
      const bitmap = await createImageBitmap(surface);
      const answer = signal?.aborted ? null : await Promise.race([stopped, new Promise(resolve => {
        worker.onmessage = ({ data }) => resolve(data);
        worker.onerror = event => { event.preventDefault(); resolve({ error: event.message }); };
        worker.postMessage({ job, bitmap }, [bitmap]);
      })]);
      if (!answer) return null;
      // Without a worker the edit still has to work, so the page draws it.
      if (!answer.drawn) { done.push({ canvas: redrawSurface(job, surface, createCanvas) }); continue; }
      const canvas = createCanvas(answer.drawn.width, answer.drawn.height);
      canvas.getContext('2d').drawImage(answer.drawn, 0, 0);
      // Chromium draws when the pixels are needed. Doing it here keeps the surfaces apart, so the window can answer between them.
      canvas.getContext('2d').getImageData(0, 0, 1, 1); answer.drawn.close();
      done.push({ canvas, differs: answer.differs });
      await new Promise(resolve => setTimeout(resolve));
    }
    return signal?.aborted ? null : done;
  } finally { worker.terminate(); signal?.removeEventListener('abort', stop); }
}
