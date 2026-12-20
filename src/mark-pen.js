// How marks over the picture (frames, handles, guides, rulers) are placed on the screen. They are drawn in document coordinates, and a
// pen says how large a screen pixel is there and where a line has to lie to cover whole ones.

/**
 * The pen for a canvas whose pixels are no finer than the picture's. Nothing is moved.
 * `line` is the width of a thin line and `length(n)` is n CSS pixels. `x`, `y` say where to center a thin line that belongs at a place in
 * the document, and `edge` where something filled has to start or end. `dash(ctx, on, off)` sets dashes of CSS pixels for a thin line.
 * `density` is the number of canvas pixels to a CSS pixel.
 */
export function loosePen(zoom) {
  const same = value => value, length = pixels => pixels / zoom;
  return { exact: false, density: 1, line: 1 / zoom, length, x: same, y: same, edge: same, dash: (ctx, on, off) => ctx.setLineDash([length(on), length(off)]) };
}

/** The pen for a canvas with `density * zoom` pixels to a document pixel, which are the pixels of the screen. Everything lands on whole ones. */
export function exactPen(zoom, density, { width, height }) {
  const scale = zoom * density, wide = Math.max(1, Math.floor(density)), whole = value => Math.round(value) / scale, length = pixels => whole(pixels * density);
  // A line on the edge of the picture lies inside it, because there is no canvas outside.
  const center = size => value => {
    const start = Math.round(value * scale - wide / 2), last = Math.round(size * scale) - wide;
    return ((value >= 0 && value <= size ? Math.max(0, Math.min(last, start)) : start) + wide / 2) / scale;
  };
  return { exact: true, density, line: wide / scale, length, x: center(width), y: center(height), edge: value => whole(value * scale),
    // A line with a middle in the middle of a pixel starts there too, so its dashes start half a pixel early to end between pixels.
    dash(ctx, on, off) { ctx.setLineDash([length(on), length(off)]); ctx.lineDashOffset = wide % 2 / 2 / scale; } };
}
