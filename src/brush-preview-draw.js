import { drawBrushSample } from './sj-brushes.js';
import { drawShape } from './shapes.js';

/** Draws one brush preview over its whole canvas: a stroke, or a rectangle with the brush as its outline when `shape` is set. */
export function drawBrushPreview(context, { brush, color, size, shape }) {
  if (!shape) { drawBrushSample(context, brush, { color, size }); return; }
  const { width, height } = context.canvas, inset = height * .2;
  drawShape(context, 'rectangle', inset * 1.75, inset, width - inset * 1.75, height - inset, { stroke: color, lineWidth: height * .15, outline: `sj-${brush.id}`, outlineBrush: brush, fillStyle: 'none', display: true });
}
