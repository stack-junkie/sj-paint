import { assertCanvasMemory, errorMessage } from './canvas-memory.js';

// Builds the text of a project file. `project` holds an index into `items` where each layer's PNG belongs.
// An item is a bitmap to encode, or the PNG of an earlier encoding. Returns the new PNGs too, so they can be reused.
self.onmessage = async ({ data: { project, items, limit, message } }) => {
  try {
    const images = [], blobs = [];
    let bytes = 0;
    for (const { bitmap, blob } of items) {
      let png = blob;
      if (!png) {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0);
        assertCanvasMemory(canvas); bitmap.close();
        png = await canvas.convertToBlob({ type: 'image/png' });
      }
      blobs.push(blob ? null : png);
      images.push(new FileReaderSync().readAsDataURL(png));
      bytes += images.at(-1).length;
      if (bytes > limit) throw new RangeError(message);
    }
    for (const layer of project.layers) {
      layer.png = images[layer.png];
      if (layer.mask !== undefined) layer.mask = images[layer.mask];
    }
    self.postMessage({ text: JSON.stringify(project), blobs });
  } catch (error) { self.postMessage({ error: errorMessage(error) || 'Could not encode this drawing.' }); }
};
