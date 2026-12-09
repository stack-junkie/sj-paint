// Vectorize: trace pixels into filled SVG paths with ImageTracer.js.
import ImageTracer from 'imagetracerjs';
import { buildPalette } from './sj-effects.js';

export const VECTORIZE_PARAMS = [
  { name: 'colors', label: 'Colors', min: 2, max: 32, value: 8 },
  { name: 'specks', label: 'Ignore specks smaller than', min: 0, max: 64, value: 8 },
  { name: 'smoothing', label: 'Smoothing', min: 0, max: 10, value: 1 },
];

/** Trace an ImageData into an SVG document. Fully transparent areas stay empty. */
export function traceSvg(image, { colors = 8, specks = 8, smoothing = 1 } = {}) {
  const pal = buildPalette(image, colors).map(([r, g, b]) => ({ r, g, b, a: 255 }));
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i] < 128) { pal.push({ r: 0, g: 0, b: 0, a: 0 }); break; }
  if (!pal.length) pal.push({ r: 0, g: 0, b: 0, a: 0 });
  // Transparent pixels keep whatever color they had, so match them on alpha alone.
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0;
    else data[i + 3] = 255;
  }
  const tolerance = smoothing > 0 ? smoothing : 0.01;
  const svg = ImageTracer.imagedataToSVG({ width: image.width, height: image.height, data }, {
    pal, colorsampling: 0, colorquantcycles: 1, pathomit: specks, ltres: tolerance, qtres: tolerance,
    roundcoords: 1, strokewidth: 1, linefilter: false, viewbox: true, desc: false, blurradius: 0, scale: 1,
  });
  return svg.replace(/<path [^>]*opacity="0" [^>]*\/>/g, '')
    .replace(/ desc="[^"]*"/, '').replace('<svg ', `<svg width="${image.width}" height="${image.height}" `);
}
