// Brushes of the Construct and move family. Add one row per brush, one line each:
//   [type, id, label, settings]
// type: a brush type name of this family from BRUSH_TYPES in brush-types.js.
// id: unique across the whole library. label: unique across the library, shown as the brush name.
// settings: the brush settings from BRUSH_FIELDS, as in a preset. No two brushes share the same settings.
// This file imports nothing.
export default [
  ['Flowing particles', 'particle-ember-drift', 'Ember drift', { effect: 'particles', motion: 'flow', trails: 55, trail: 90, force: 35, tipSize: 3, scatter: 50, flow: 35, shades: 60, pressure: 0 }],
];
