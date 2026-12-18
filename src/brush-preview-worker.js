import { drawBrushSample } from './sj-brushes.js';

self.onmessage = ({ data }) => {
  const canvas = new OffscreenCanvas(data.width, data.height);
  drawBrushSample(canvas.getContext('2d'), data.brush, data);
  const image = canvas.transferToImageBitmap();
  self.postMessage(image, [image]);
};
