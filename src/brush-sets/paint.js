// Brushes of the Paint family. Add one row per brush, one line each:
//   [type, id, label, settings]
// type: a brush type name of this family from BRUSH_TYPES in brush-types.js.
// id: unique across the whole library. label: unique across the library, shown as the brush name.
// settings: the brush settings from BRUSH_FIELDS, as in a preset. No two brushes share the same settings.
// This file imports nothing.
export default [
  ['Roller', 'paint-roller', 'Paint roller', { tip: 'square', aspect: 25, angle: 90, spacing: 4, flow: 90, grain: 35, texture: 'canvas', pressure: 0 }],
];
