// The spot that clone brushes copy from: choosing it, how far it is from the brush, and when it no longer holds.

export const isClone = brush => brush.effect === 'clone';

/**
 * The spot is a place in the picture, so it stays when another layer is chosen, and the brush then copies from that layer. It is
 * forgotten when the picture is flipped, turned, cropped, scaled or replaced by another one, because the paint is then somewhere
 * else. Undoing that brings it back. All clone brushes share one spot.
 */
export function createCloneSource(doc) {
  // `away` is how far the spot is from the brush, from the first stroke on.
  let spot = null, away = null, placement = null, picking = false;
  const known = () => Boolean(spot) && placement === doc.placement && spot.x < doc.width && spot.y < doc.height;
  return {
    /** Whether the next press on the picture sets the spot. Without one it always does. */
    get asks() { return picking || !known(); },
    /** Whether another spot was asked for while there is one. */
    get picking() { return picking && known(); },
    ask(on) { picking = on; },
    set(x, y) {
      spot = { x: Math.min(doc.width - 1, Math.max(0, Math.floor(x))), y: Math.min(doc.height - 1, Math.max(0, Math.floor(y))) };
      ({ placement } = doc); away = null; picking = false;
    },
    /** How far from itself a stroke copies that begins at a place, for createSjStroke. */
    begin(brush, x, y) {
      if (!away || brush.copyStart === 'again') away = { dx: spot.x - Math.floor(x), dy: spot.y - Math.floor(y) };
      return away;
    },
    /** What to tell the user about the spot, or nothing once it is in use. */
    get hint() { return !known() ? 'Click the picture where the brush should copy from.' : picking ? 'Click the new spot to copy from. Escape keeps the old one.' : away ? '' : 'Now paint where the copy should go.'; },
    /**
     * Where the brush copies from, or would if a stroke began at the pointer ([x, y] or null), in the middle of a pixel. Null when that is
     * not known. `painting` is true during a stroke.
     */
    mark(brush, pointer, painting) {
      if (!known()) return null;
      if (!away || brush.copyStart === 'again' && !painting) return [spot.x + .5, spot.y + .5];
      return pointer && [pointer[0] + away.dx, pointer[1] + away.dy];
    },
  };
}
