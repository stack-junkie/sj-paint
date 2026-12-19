// Small number helpers shared by the brushes.
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
/** 0 at `low`, 1 at `high` and an eased curve between. */
export const smooth = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
/** The share of the way to a target covered after `moved`. About two thirds of the way are covered at a distance of `k`. */
export const catchUp = (moved, k) => 1 - Math.exp(-moved / k);
/** `x` moved toward `target` by the share `catchUp(moved, k)`. */
export const approach = (x, target, moved, k) => x + (target - x) * catchUp(moved, k);
/** The smallest box holding the boxes `a` and `b`, which are { left, top, right, bottom }. Without one of them it is the other. */
export const unionBox = (a, b) => a && b ? { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) } : a ?? b;
/** Whether two such boxes have a pixel in common. */
export const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
