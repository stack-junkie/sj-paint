// Value noise shared by the brush textures and the particle motion.
const { floor, imul } = Math;

/** The same number from 0 to 1 for the same whole x, y and seed, everywhere. */
export function hash(x, y, seed) {
  let h = imul(x, 374761393) ^ imul(y, 668265263) ^ imul(seed, 1442695041);
  h = imul(h ^ (h >>> 15), -2048144777); h = imul(h ^ (h >>> 13), -1028477379);
  return ((h ^ (h >>> 16)) >>> 1) / 2147483648;
}

/** The corners a, b (top) and c, d (bottom) of a lattice cell blended at (tx, ty) inside it, 0 to 1, with smooth steps. */
export function lattice(a, b, c, d, tx, ty) {
  tx *= tx * (3 - 2 * tx); ty *= ty * (3 - 2 * ty);
  const top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * ty;
}

/** Smooth noise from 0 to 1 at one point. A step of 1 in x or y crosses one lattice cell. */
export function valueNoise(x, y, seed) {
  const cx = floor(x), cy = floor(y);
  return lattice(hash(cx, cy, seed), hash(cx + 1, cy, seed), hash(cx, cy + 1, seed), hash(cx + 1, cy + 1, seed), x - cx, y - cy);
}
