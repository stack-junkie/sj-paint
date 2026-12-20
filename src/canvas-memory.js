const MESSAGE = 'There is not enough memory for this, so it was not done. Close other programs, then try again.';
// What Chromium says itself when pixels, a buffer or a bitmap do not fit.
const NATIVE = /out of memory|allocation failed|could not be allocated/i;
/** The text to show for an error. One about memory gets a plain sentence. */
export const errorMessage = error => NATIVE.test(error?.message) ? MESSAGE : error?.message || String(error);
export const memoryError = () => new RangeError(MESSAGE);

/**
 * Whether every one of these canvases has memory for its pixels. Chromium (seen in 159) reports nothing when one has none: it
 * ignores what is drawn on the canvas, reads it back transparent and keeps `isContextLost()` false, also after memory is
 * free again. It asks for the memory with the first draw, all of it at once. So this changes one pixel, reads it and puts
 * it back. A canvas that passed keeps its memory. Reading also carries out every draw so far, and that matters: until a copy
 * is carried out, the next write to its source needs memory for a second copy and is dropped without an error if there is none.
 *
 * With `blank` the last pixel of each canvas is known to be transparent. Then one read is enough, and each read of the graphics
 * card takes milliseconds.
 */
export function haveMemory(canvases, { blank = false } = {}) {
  const contexts = canvases.map(canvas => canvas.getContext('2d')), mark = new ImageData(1, 1);
  // Reading a canvas on the graphics card can move it to main memory for good. Reading a small one that it was drawn on does
  // not. They share one, because each read waits for the graphics card.
  const far = canvases.filter((_, index) => !contexts[index].getContextAttributes().willReadFrequently);
  const small = far.length ? new OffscreenCanvas(far.length, 1).getContext('2d') : null;
  const x = canvas => blank ? canvas.width - 1 : 0, y = canvas => blank ? canvas.height - 1 : 0;
  const pixels = () => {
    if (small) { small.clearRect(0, 0, far.length, 1); far.forEach((canvas, at) => small.drawImage(canvas, x(canvas), y(canvas), 1, 1, at, 0, 1, 1)); }
    const shared = small?.getImageData(0, 0, far.length, 1).data; let at = 0;
    return canvases.map((canvas, index) => canvas === far[at] ? new ImageData(shared.slice(at * 4, ++at * 4), 1, 1) : contexts[index].getImageData(x(canvas), y(canvas), 1, 1));
  };
  const before = blank ? null : pixels();
  mark.data[3] = 255;
  for (const ctx of contexts) ctx.putImageData(mark, x(ctx.canvas), y(ctx.canvas));
  const held = pixels().every(({ data }) => data[3] === 255);
  mark.data[3] = 0;
  contexts.forEach((ctx, index) => ctx.putImageData(before?.[index] ?? mark, x(ctx.canvas), y(ctx.canvas)));
  return held;
}
/** Throws when a canvas has no memory for its pixels. Returns the canvas. */
export function assertCanvasMemory(canvas) {
  if (!haveMemory([canvas])) throw memoryError();
  return canvas;
}
