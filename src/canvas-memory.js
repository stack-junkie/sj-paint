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
 */
export function haveMemory(canvases) {
  const contexts = canvases.map(canvas => canvas.getContext('2d')), mark = new ImageData(1, 1);
  // Reading a canvas on the graphics card can move it to main memory for good. Reading a small one that it was drawn on does
  // not. They share one, because each read waits for the graphics card.
  const far = canvases.filter((_, index) => !contexts[index].getContextAttributes().willReadFrequently);
  const small = far.length ? new OffscreenCanvas(far.length, 1).getContext('2d') : null;
  const pixels = () => {
    if (small) { small.clearRect(0, 0, far.length, 1); far.forEach((canvas, at) => small.drawImage(canvas, 0, 0, 1, 1, at, 0, 1, 1)); }
    const shared = small?.getImageData(0, 0, far.length, 1).data; let at = 0;
    return canvases.map((canvas, index) => canvas === far[at] ? new ImageData(shared.slice(at * 4, ++at * 4), 1, 1) : contexts[index].getImageData(0, 0, 1, 1));
  };
  const before = pixels();
  mark.data[3] = 255;
  for (const ctx of contexts) ctx.putImageData(mark, 0, 0);
  const held = pixels().every(({ data }) => data[3] === 255);
  contexts.forEach((ctx, index) => ctx.putImageData(before[index], 0, 0));
  return held;
}
/** Throws when a canvas has no memory for its pixels. Returns the canvas. */
export function assertCanvasMemory(canvas) {
  if (!haveMemory([canvas])) throw memoryError();
  return canvas;
}
