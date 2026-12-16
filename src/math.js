// Small number helpers shared by the brushes.
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
/** 0 at `low`, 1 at `high` and an eased curve between. */
export const smooth = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
/** The share of the way to a target covered after `moved`. About two thirds of the way are covered at a distance of `k`. */
export const catchUp = (moved, k) => 1 - Math.exp(-moved / k);
/** `x` moved toward `target` by the share `catchUp(moved, k)`. */
export const approach = (x, target, moved, k) => x + (target - x) * catchUp(moved, k);
