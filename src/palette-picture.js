// Palette from picture: the dialog fields and the color collection behind them.
import { histogram } from './palette-extract.js';
import { reviewSwatches } from './swatch-review.js';

const COUNTS = [8, 16, 32, 64, 128, 256];

/**
 * The dialog body and the builder for one "Palette from picture" session. The builder takes the
 * dialog fields, a function that shows rows, a function that reports an error and the preview
 * element. It returns a function that cancels the work it started.
 */
export function pictureColors(doc) {
  const body =
    (doc.selection
      ? '<label>Source<select name="source"><option>Picture</option><option>Selection</option></select></label>'
      : '') +
    '<div class="pal-line"><label>Colors<select name="kind"><option value="main">Representative colors</option><option value="exact">Exact colors</option><option value="all">All exact colors</option><option value="swatches">Detect swatches</option></select></label>' +
    '<label>Up to<input name="count" type="number" list="pal-counts" min="1" max="16777216" required value="16"></label></div>' +
    '<datalist id="pal-counts">' +
    COUNTS.map(n => '<option>' + n + '</option>').join('') +
    '</datalist>';
  let canvas, source;
  function build(f, display, fail, out) {
    const all = f.kind.value === 'all',
      exact = f.kind.value !== 'main';
    const detect = f.kind.value === 'swatches';
    f.count.disabled = f.count.parentElement.hidden = all || detect;
    out.replaceChildren();
    if (!f.count.disabled && !f.count.validity.valid) throw Error('Enter a whole number from 1 to 16777216.');
    const count = all ? 16777216 : Number(f.count.value);
    if (!canvas || source !== f.source?.value) {
      source = f.source?.value;
      canvas = source === 'Selection' ? doc.selectionCanvas() : doc.composite();
    }
    if (detect) return reviewSwatches(canvas, out, display, fail);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    out.textContent = 'Collecting colors…';
    let worker,
      y = 0,
      fallbackTimer,
      cancelled = false;
    function strip() {
      const h = Math.min(canvas.height - y, Math.max(1, Math.floor(1048576 / canvas.width)));
      const pixels = context.getImageData(0, y, canvas.width, h).data;
      y += h;
      return pixels;
    }
    function finish(colors) {
      worker?.terminate();
      if (!colors.length) return fail(Error('There are no visible colors.'));
      display([{ base: -1, name: '', colors }], { start: 'color' });
    }
    // Local file origins may refuse module workers. Yield between strips there too.
    function fallback() {
      worker?.terminate();
      if (cancelled) return;
      y = 0;
      let bins;
      function next() {
        if (cancelled) return;
        try {
          bins ??= histogram(exact);
          if (y === canvas.height) return finish(bins.result(count));
          bins.add(strip());
          fallbackTimer = setTimeout(next, 0);
        } catch (error) {
          fail(error);
        }
      }
      next();
    }
    const stop = e => {
      worker?.terminate();
      fail(e);
    };
    const timer = setTimeout(() => {
      try {
        worker = new Worker(new URL('./palette-worker.js', import.meta.url), { type: 'module' });
        worker.onerror = e => {
          e.preventDefault();
          fallback();
        };
        worker.onmessage = ({ data }) => {
          try {
            if (data.error) return stop(Error(data.error));
            if (cancelled) return;
            if (data.colors) return finish(data.colors);
            if (y >= canvas.height) {
              worker.postMessage({ count });
              return;
            }
            const pixels = strip();
            worker.postMessage({ pixels }, [pixels.buffer]);
          } catch (e) {
            stop(e);
          }
        };
        worker.postMessage({ start: true, exact });
      } catch {
        fallback();
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(fallbackTimer);
      worker?.terminate();
    };
  }
  return { body, build };
}
