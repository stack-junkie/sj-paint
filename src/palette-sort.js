// Puts a palette in the order By color without holding up the window.
import { slots } from './palette.js';
import { sortByColor } from './palette-order.js';

/** A palette with more swatches than this is sorted on a worker. Below it the page does that in a moment. */
const IN_PLACE = 20000;

/**
 * Sort `rows` by color and give them to `done`, before this returns when there are few. `fail` gets an error.
 * Returns a function that stops the work, after which neither is called.
 */
export function sortPalette(rows, done, fail) {
  let worker;
  function stop() {
    if (!worker) return;
    worker.onmessage = worker.onerror = null;
    worker.terminate();
  }
  // Without a worker the order still has to work, so the page sorts.
  function inPlace() {
    stop();
    done(sortByColor(rows));
  }
  if (slots(rows) <= IN_PLACE) inPlace();
  else {
    try {
      worker = new Worker(new URL('./palette-worker.js', import.meta.url), { type: 'module' });
      worker.onerror = e => {
        e.preventDefault();
        inPlace();
      };
      worker.onmessage = ({ data }) => {
        stop();
        if (data.error) fail(Error(data.error));
        else done(data.rows);
      };
      worker.postMessage({ rows });
    } catch {
      inPlace();
    }
  }
  return stop;
}
