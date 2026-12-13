import { drawBrushSample } from './sj-brushes.js';

self.onmessage = ({ data: { brush, color } }) => {
  const canvas = new OffscreenCanvas(120, 40);
  drawBrushSample(canvas.getContext('2d'), brush, { color, size: 12 });
  const image = canvas.transferToImageBitmap();
  self.postMessage(image, [image]);
};
