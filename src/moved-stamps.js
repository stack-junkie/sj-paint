// Stamps that show the picture from another place as it was before the stroke. None of them needs to see the one before it, so many
// are made side by side on one sheet and then laid on the picture together. One at a time, each would wait for the graphics card.

const SIDE = 1024;

/**
 * `kept` holds the pixels before the stroke and `work` the tiles the stroke changes. `renew` makes a surface in place of an old one.
 * add() takes a stamp `side` pixels wide that goes `to` a place and shows the pixels `from` another, both the middle of the stamp.
 * `shape(context, x, y)` draws its cover around a point, and `tint` lays that share of `color` over it. flush() lays all of them.
 */
export function createMovedStamps({ kept, work, renew, options, color }) {
  let covers, pictures, stamps = [], left = 0, top = 0, row = 0, wide = 0;
  function flush() {
    if (!stamps.length) return;
    const down = top + row, { context } = pictures;
    context.save(); context.beginPath(); context.rect(0, 0, wide, down); context.clip();
    context.globalCompositeOperation = 'destination-in'; context.drawImage(covers.canvas, 0, 0, wide, down, 0, 0, wide, down); context.restore();
    // Remove the covered share of what is there, then add the same share of the picture. A later stamp lies over an earlier one.
    for (const stamp of stamps) work.each({ left: stamp.x, top: stamp.y, right: stamp.x + stamp.side, bottom: stamp.y + stamp.side }, true, ({ context: target, ...tile }, x, y, width, height) => {
      for (const [operation, { canvas }] of [['destination-out', covers], ['lighter', pictures]]) { target.globalCompositeOperation = operation; target.drawImage(canvas, stamp.left + x - stamp.x, stamp.top + y - stamp.y, width, height, x - tile.x, y - tile.y, width, height); }
      target.globalCompositeOperation = 'source-over';
    });
    for (const { context } of [covers, pictures]) context.clearRect(0, 0, wide, down);
    stamps = []; left = top = row = wide = 0;
  }
  return {
    flush,
    add({ from, to, side, shape, tint }) {
      if (left + side > (covers?.canvas.width ?? SIDE)) { top += row; left = row = 0; }
      if (!covers || side > covers.canvas.width || top + side > covers.canvas.height) {
        flush();
        if (!covers || side > covers.canvas.width) { const size = Math.max(SIDE, side); covers = renew(covers, size, size, options); pictures = renew(pictures, size, size, options); }
      }
      const half = side / 2, box = { left: from[0] - half, top: from[1] - half, right: from[0] + half, bottom: from[1] + half }, { context } = pictures;
      shape(covers.context, left + half, top + half);
      kept.put(context, box, left - box.left, top - box.top);
      if (tint) { context.globalAlpha = tint; context.fillStyle = color; context.fillRect(left, top, side, side); context.globalAlpha = 1; }
      stamps.push({ left, top, side, x: to[0] - half, y: to[1] - half });
      left += side; row = Math.max(row, side); wide = Math.max(wide, left);
    },
    surfaces: () => [covers, pictures],
  };
}
