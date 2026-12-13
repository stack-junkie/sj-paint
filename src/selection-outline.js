// The edge and area of a selection mask, as paths in the selection's own pixel space.
const cache = new WeakMap();
/** `mask` is a width x height array where non-zero pixels are selected. Paths are cached per mask. */
export function maskOutline(mask, width, height) {
  let paths = cache.get(mask);
  if (paths) return paths;
  const edge = new Path2D(), area = new Path2D();
  const at = (x, y) => x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] ? 1 : 0;
  for (let y = 0; y <= height; y++) {
    for (let x = 0, start = -1; x <= width; x++) {
      const differs = x < width && at(x, y - 1) !== at(x, y);
      if (differs && start < 0) start = x;
      else if (!differs && start >= 0) { edge.moveTo(start, y); edge.lineTo(x, y); start = -1; }
    }
    if (y === height) break;
    for (let x = 0, start = -1; x <= width; x++) {
      const inside = x < width && at(x, y);
      if (inside && start < 0) start = x;
      else if (!inside && start >= 0) { area.rect(start, y, x - start, 1); start = -1; }
    }
  }
  for (let x = 0; x <= width; x++) for (let y = 0, start = -1; y <= height; y++) {
    const differs = y < height && at(x - 1, y) !== at(x, y);
    if (differs && start < 0) start = y;
    else if (!differs && start >= 0) { edge.moveTo(x, start); edge.lineTo(x, y); start = -1; }
  }
  paths = { edge, area };
  cache.set(mask, paths);
  return paths;
}
let hatchTile = null;
// Light and dark diagonal stripes, so the selected area reads on any color.
function hatch(ctx, unit) {
  if (!hatchTile) {
    hatchTile = document.createElement('canvas'); hatchTile.width = hatchTile.height = 8;
    const tile = hatchTile.getContext('2d'); tile.lineWidth = 1.2;
    for (const [color, shift] of [['rgba(255,255,255,.8)', 0], ['rgba(0,60,140,.8)', 1.5]]) {
      tile.strokeStyle = color; tile.beginPath();
      for (const offset of [-8, 0, 8]) { tile.moveTo(offset + shift, 8); tile.lineTo(offset + shift + 8, 0); }
      tile.stroke();
    }
  }
  const pattern = ctx.createPattern(hatchTile, 'repeat');
  pattern.setTransform(new DOMMatrix().scale(unit));
  return pattern;
}
/** Hatches the selected area and draws its edge as a dark line inside a light one. `scale` is screen pixels per selection pixel. */
export function drawMaskOutline(ctx, selection, scale) {
  if (!selection?.mask) return;
  const { edge, area } = maskOutline(selection.mask, selection.canvas.width, selection.canvas.height);
  const unit = 1 / scale;
  ctx.save();
  ctx.transform(...selection.transform);
  ctx.fillStyle = hatch(ctx, unit); ctx.fill(area);
  ctx.lineCap = 'square';
  ctx.lineWidth = 3.5 * unit; ctx.strokeStyle = '#fff'; ctx.stroke(edge);
  ctx.lineWidth = 1.5 * unit; ctx.strokeStyle = '#0a3d91'; ctx.stroke(edge);
  ctx.restore();
}
