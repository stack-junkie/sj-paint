// Brushes of the Revise family. Add one row per brush, one line each:
//   [type, id, label, settings]
// type: a brush type name of this family from BRUSH_TYPES in brush-types.js.
// id: unique across the whole library. label: unique across the library, shown as the brush name.
// settings: the brush settings from BRUSH_FIELDS, as in a preset. No two brushes share the same settings.
// This file imports nothing.
export default [
  ['Blur', 'blur-light', 'Blur, light', { effect: 'blur', hardness: 0, spacing: 15, flow: 25, pressure: 0 }],
];
