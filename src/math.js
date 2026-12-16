// Small number helpers shared by the brushes.
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
/** 0 at `low`, 1 at `high` and an eased curve between. */
export const smooth = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
