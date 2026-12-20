const MESSAGE = 'There is not enough memory for this, so it was not done. Close other programs, then try again.';
// What Chromium says itself when pixels, a buffer or a bitmap do not fit.
const NATIVE = /out of memory|allocation failed|could not be allocated/i;
/** The text to show for an error. One about memory gets a plain sentence. */
export const errorMessage = error => NATIVE.test(error?.message) ? MESSAGE : error?.message || String(error);

/**
 * Throws when a canvas has no memory for its pixels. Returns the canvas. Chromium (seen in 159) reports nothing then: it
 * ignores what is drawn on the canvas, reads it back transparent and keeps `isContextLost()` false, also after memory is
 * free again. It asks for the memory with the first draw, all of it at once. So this changes one pixel, reads it and puts
 * it back. A canvas that passed keeps its memory. Reading also carries out every draw so far, and that matters: until a copy
 * is carried out, the next write to its source needs memory for a second copy and is dropped without an error if there is none.
 */
export function assertCanvasMemory(canvas) {
  const ctx = canvas.getContext('2d'), mark = new ImageData(1, 1);
  // Reading a canvas on the graphics card can move it to main memory for good. Reading a small one that it was drawn on does not.
  const small = ctx.getContextAttributes().willReadFrequently ? null : new OffscreenCanvas(1, 1).getContext('2d');
  const pixel = () => {
    if (!small) return ctx.getImageData(0, 0, 1, 1);
    small.clearRect(0, 0, 1, 1); small.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
    return small.getImageData(0, 0, 1, 1);
  };
  const before = pixel();
  mark.data[3] = 255;
  ctx.putImageData(mark, 0, 0);
  const held = pixel().data[3] === 255;
  ctx.putImageData(before, 0, 0);
  if (!held) throw new RangeError(MESSAGE);
  return canvas;
}
