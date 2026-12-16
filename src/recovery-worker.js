// Builds the text of a project file. `project` holds an index into `bitmaps` where each layer's PNG belongs.
self.onmessage = async ({ data: { project, bitmaps, limit } }) => {
  try {
    const images = [];
    let bytes = 0;
    for (const bitmap of bitmaps) {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0);
      bitmap.close();
      images.push(new FileReaderSync().readAsDataURL(await canvas.convertToBlob({ type: 'image/png' })));
      bytes += images.at(-1).length;
      if (bytes > limit) throw new RangeError('Drawing exceeds the recovery size limit.');
    }
    for (const layer of project.layers) {
      layer.png = images[layer.png];
      if (layer.mask !== undefined) layer.mask = images[layer.mask];
    }
    self.postMessage({ text: JSON.stringify(project) });
  } catch (error) { self.postMessage({ error: error.message || 'Could not encode this drawing.' }); }
};
