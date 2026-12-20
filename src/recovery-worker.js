import { assertCanvasMemory, errorMessage } from './canvas-memory.js';
import { checkProject } from './project-check.js';

// What a PNG adds to the text: its data URL and the two quotes around it.
const textSize = png => 'data:image/png;base64,'.length + Math.ceil(png.size / 3) * 4 + 2;

// Builds the text of a project file. `project` holds an index into `items` where each layer's PNG belongs.
// An item is a bitmap to encode, or the PNG of an earlier encoding. Returns the new PNGs too, so they can be reused.
self.onmessage = async ({ data: { project, items, limit, message } }) => {
  try {
    const pngs = [];
    // Chromium (seen in 159) turns a PNG of 384 MiB or more into an empty string without an error, because the text is longer
    // than a string can be. So the size of the whole text is known before any PNG becomes text.
    let bytes = new Blob([JSON.stringify(project)]).size;
    for (const { bitmap, blob } of items) {
      let png = blob;
      if (!png) {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0);
        assertCanvasMemory(canvas); bitmap.close();
        png = await canvas.convertToBlob({ type: 'image/png' });
      }
      pngs.push(png);
      bytes += textSize(png);
      if (bytes > limit) throw new RangeError(message);
    }
    const reader = new FileReaderSync(), images = pngs.map(png => reader.readAsDataURL(png));
    for (const layer of project.layers) {
      layer.png = images[layer.png];
      if (layer.mask !== undefined) layer.mask = images[layer.mask];
    }
    try { checkProject(project); } catch (error) { throw new Error(`The encoded drawing is not complete, so it was not saved. ${error.message}`); }
    self.postMessage({ text: JSON.stringify(project), blobs: pngs.map((png, index) => items[index].blob ? null : png) });
  } catch (error) { self.postMessage({ error: errorMessage(error) }); }
};
