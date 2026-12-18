// Brushes of the Construct and move family. Add one row per brush, one line each:
//   [type, id, label, settings]
// type: a brush type name of this family from BRUSH_TYPES in brush-types.js.
// id: unique across the whole library. label: unique across the library, shown as the brush name.
// settings: the brush settings from BRUSH_FIELDS, as in a preset. No two brushes share the same settings.
// This file imports nothing.
export default [
  ['Grid brush', 'grid-snapped-cells', 'Snapped grid cells', { tip: 'pixel', tipSize: 25, spacing: 10, count: 10, scatter: 90, pressure: 0 }],
  ['Grid brush', 'grid-tone-mosaic', 'Grid mosaic', { tip: 'pixel', tipSize: 25, spacing: 12, count: 6, scatter: 90, flowVary: 85, pressure: 0 }],
  ['Grid brush', 'grid-gapped-tiles', 'Grid tiles', { spacing: 6, grain: 55, texture: 'bevel', textureScale: 300, textureLock: 'picture', pressure: 0 }],
  ['Grid brush', 'grid-graph-lines', 'Graph paper lines', { spacing: 6, grain: 46, texture: 'hatch', textureScale: 71, textureAngle: 45, textureLock: 'picture', pressure: 0 }],
  ['Grid brush', 'grid-diamond-lattice', 'Diamond lattice', { spacing: 6, grain: 50, texture: 'hatch', textureScale: 150, textureLock: 'picture', pressure: 0 }],
  ['Flowing particles', 'particle-drifting-petals', 'Drifting petals', { effect: 'particles', motion: 'flow', trails: 26, trail: 5, force: 30, tipSize: 42, scatter: 80, flow: 85, shades: 70, sizeVary: 45, pressure: 0 }],
  ['Flowing particles', 'particle-flung-crumbs', 'Flung crumbs', { effect: 'particles', motion: 'fall', trails: 59, trail: 5, force: 0, tipSize: 40, scatter: 130, flow: 100, shades: 30, sizeVary: 100, pressure: 0 }],
  ['Flowing particles', 'particle-dust-motes', 'Dust motes', { effect: 'particles', motion: 'fall', trails: 47, trail: 5, force: 0, tipSize: 14, scatter: 170, flow: 100, shades: 80, sizeVary: 75, pressure: 0 }],
  ['Flowing particles', 'particle-licking-flames', 'Licking flames', { effect: 'particles', motion: 'flow', trails: 45, trail: 25, force: 70, tipSize: 85, scatter: 70, flow: 14, shades: 90, sizeVary: 70, hueVary: 24, pressure: 0 }],
  ['Flowing particles', 'particle-swirling-smoke', 'Swirling smoke', { effect: 'particles', motion: 'flow', trails: 40, trail: 30, force: 100, tipSize: 60, scatter: 60, flow: 6, shades: 40, sizeVary: 60, pressure: 0 }],
  ['Spring strands', 'spring-trailing-ribbon', 'Trailing ribbon', { effect: 'particles', motion: 'spring', trails: 40, trail: 5, force: 0, tipSize: 2, scatter: 0, flow: 30, shades: 40, pressure: 0 }],
  ['Spring strands', 'spring-swinging-threads', 'Swinging threads', { effect: 'particles', motion: 'spring', trails: 14, trail: 100, force: 0, tipSize: 3, scatter: 0, flow: 85, shades: 30, pressure: 0 }],
  ['Spring strands', 'spring-sprung-line', 'Sprung line', { effect: 'particles', motion: 'spring', trails: 1, trail: 95, force: 4, tipSize: 26, scatter: 0, flow: 100, shades: 0, pressure: 0 }],
  ['Spring strands', 'spring-tangled-strands', 'Tangled strands', { effect: 'particles', motion: 'spring', trails: 100, trail: 100, force: 15, tipSize: 2, scatter: 40, flow: 35, shades: 50, pressure: 0 }],
  ['Gravity and drips', 'drip-thin-paint-runs', 'Thin paint runs', { effect: 'particles', motion: 'drip', trails: 6, trail: 100, force: 0, tipSize: 90, flow: 70, shades: 60, sizeVary: 85, pressure: 0 }],
  ['Gravity and drips', 'drip-dripping-pen', 'Dripping pen', { effect: 'particles', motion: 'drip', trails: 2, trail: 25, force: 20, tipSize: 22, flow: 100, shades: 20, sizeVary: 70, pressure: 40 }],
];
