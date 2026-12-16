// Perceived brightness of an RGB color, 0 to 255. Every effect that needs gray uses this one.
export const luma = (r, g, b) => .299 * r + .587 * g + .114 * b;
