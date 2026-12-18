import { drawBrushPreview } from './brush-preview-draw.js';

self.onmessage = ({ data }) => {
  const canvas = new OffscreenCanvas(data.width, data.height);
  // Some brushes read the canvas back, which is what this context setting is for.
  drawBrushPreview(canvas.getContext('2d', { willReadFrequently: data.shape }), data);
  const image = canvas.transferToImageBitmap();
  self.postMessage(image, [image]);
};
