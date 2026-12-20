// Decodes one PNG picture off the main thread and hands the bitmap back.
self.onmessage = async ({ data: { png } }) => {
  try {
    const bitmap = await createImageBitmap(new Blob([png], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    self.postMessage({ bitmap }, [bitmap]);
  } catch { self.postMessage({ error: 'A picture in this OpenRaster file could not be decoded.' }); }
};
