// CSS provides four undirected resize axes. Geometry owners supply a screen
// direction; quantization is presentation only and never changes the gesture.
export function resizeCursor([x, y]) {
  const axis = ((Math.round(Math.atan2(y, x) / (Math.PI / 4)) % 4) + 4) % 4;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][axis];
}
const TURNED = { 'nwse-resize': 'nesw-resize', 'nesw-resize': 'nwse-resize' };
/** The same cursor where the picture is shown turned over left to right. */
export const mirroredCursor = cursor => TURNED[cursor] ?? cursor;
