/** The red, green and blue of a #rrggbb color, 0 to 255, or 0 to 1 with a `divisor` of 255. */
export const hexToRgb = (hex, divisor = 1) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / divisor);
