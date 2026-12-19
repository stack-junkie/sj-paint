// Draws the surfaces of a whole-picture edit off the main thread, one for each message.
import { redrawSurface } from './redraw.js';
import { bitmapSurface, differingRect, makeOffscreen } from './surface-diff.js';

self.onmessage = ({ data: { job, bitmap } }) => {
  try {
    const canvas = redrawSurface(job, bitmap, makeOffscreen), same = bitmap.width === canvas.width && bitmap.height === canvas.height;
    // The page would otherwise look for the differences itself, which is slow where there are none.
    const differs = same ? differingRect(bitmapSurface(bitmap), canvas) : undefined;
    bitmap.close();
    const drawn = canvas.transferToImageBitmap();
    self.postMessage({ drawn, differs }, [drawn]);
  } catch (error) { self.postMessage({ error: error?.message || 'Could not draw this edit.' }); }
};
