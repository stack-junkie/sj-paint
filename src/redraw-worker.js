// Draws the surfaces of a whole-picture edit off the main thread, one for each message.
import { redrawSurface } from './redraw.js';
import { differingRect } from './surface-diff.js';

const make = (width, height) => { const canvas = new OffscreenCanvas(width, height); canvas.getContext('2d', { willReadFrequently: true }); return canvas; };
/** A bitmap as a surface to compare. A part of it has to be drawn to be read. */
const readable = bitmap => ({ width: bitmap.width, height: bitmap.height, read(x, y, width, height) {
  const part = make(width, height), context = part.getContext('2d');
  context.drawImage(bitmap, -x, -y);
  const image = context.getImageData(0, 0, width, height);
  part.width = part.height = 0;
  return image;
} });

self.onmessage = ({ data: { job, bitmap } }) => {
  try {
    const canvas = redrawSurface(job, bitmap, make), same = bitmap.width === canvas.width && bitmap.height === canvas.height;
    // The page would otherwise look for the differences itself, which is slow where there are none.
    const differs = same ? differingRect(readable(bitmap), canvas) : undefined;
    bitmap.close();
    const drawn = canvas.transferToImageBitmap();
    self.postMessage({ drawn, differs }, [drawn]);
  } catch (error) { self.postMessage({ error: error?.message || 'Could not draw this edit.' }); }
};
