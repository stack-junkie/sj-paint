// Brushes of the Construct and move family. Add one row per brush, one line each:
//   [type, id, label, settings]
// type: a brush type name of this family from BRUSH_TYPES in brush-types.js.
// id: unique across the whole library. label: unique across the library, shown as the brush name.
// settings: the brush settings from BRUSH_FIELDS, as in a preset. No two brushes share the same settings.
// This file imports nothing.
export default [
  ['Grid brush', 'grid-snapped-cells', 'Snapped grid cells', { tip: 'pixel', tipSize: 25, spacing: 10, count: 10, scatter: 90, pressure: 0 }],
  ['Grid brush', 'grid-tone-mosaic', 'Grid mosaic', { tip: 'pixel', tipSize: 25, spacing: 12, count: 6, scatter: 90, flowVary: 85, pressure: 0 }],
  ['Grid brush', 'grid-gapped-tiles', 'Grid tiles', { tip: 'square', turn: 'follow', spacing: 6, grain: 50, texture: 'bevel', textureScale: 300, pressure: 0 }],
  ['Grid brush', 'grid-graph-lines', 'Graph paper lines', { spacing: 6, grain: 53, texture: 'hatch', textureAngle: 45, pressure: 0 }],
  ['Grid brush', 'grid-diamond-lattice', 'Diamond lattice', { spacing: 6, grain: 58, texture: 'hatch', pressure: 0 }],
  ['Shape builder', 'shape-rounded-blobs', 'Rounded shape blobs', { tip: 'puff', hardness: 100, turn: 'random', spacing: 55, scatter: 20, sizeVary: 50, pressure: 30 }],
  ['Shape builder', 'shape-spiked-shards', 'Spiked shape shards', { tip: 'bolt', secondTip: 'sparkle', sequence: 'random', turn: 'random', spacing: 41, sizeVary: 45, pressure: 30 }],
  ['Shape builder', 'shape-machine-plates', 'Machine plate shapes', { tip: 'cross', secondTip: 'square', sequence: 'random', turn: 'follow', aspect: 60, spacing: 30, sizeVary: 55, angleVary: 4, pressure: 30 }],
  ['Shape builder', 'shape-tumbled-blocks', 'Tumbled square blocks', { tip: 'square', aspect: 70, turn: 'random', spacing: 30, scatter: 60, sizeVary: 50, pressure: 40 }],
  ['Shape builder', 'shape-textured-blocker', 'Textured shape blocker', { tip: 'square', turn: 'follow', spacing: 6, flow: 85, grain: 28, texture: 'cork', textureScale: 150, pressure: 30 }],
  ['Flowing particles', 'particle-tumbling-flakes', 'Tumbling flakes', { effect: 'particles', motion: 'fall', trails: 45, trail: 5, force: 0, tipSize: 55, scatter: 90, flow: 100, shades: 60, sizeVary: 70, pressure: 0 }],
  ['Flowing particles', 'particle-drifting-dust', 'Drifting dust motes', { effect: 'particles', motion: 'flow', trails: 70, trail: 5, force: 60, tipSize: 8, scatter: 200, flow: 80, shades: 80, sizeVary: 80, pressure: 0 }],
  ['Flowing particles', 'particle-thrown-blots', 'Thrown soft blots', { effect: 'particles', motion: 'fall', trails: 28, trail: 5, force: 0, tipSize: 90, scatter: 200, flow: 100, shades: 30, sizeVary: 95, pressure: 0 }],
  ['Flowing particles', 'particle-bristling-sparks', 'Bristling sparks', { effect: 'particles', motion: 'fall', trails: 80, trail: 25, force: 0, tipSize: 4, scatter: 10, flow: 70, shades: 60, sizeVary: 50, pressure: 0 }],
  ['Flowing particles', 'particle-curling-smoke', 'Curling smoke wisps', { effect: 'particles', motion: 'flow', trails: 40, trail: 30, force: 100, tipSize: 60, scatter: 60, flow: 6, shades: 40, sizeVary: 60, pressure: 0 }],
  ['Spring strands', 'spring-trailing-ribbon', 'Trailing strand ribbon', { effect: 'particles', motion: 'spring', trails: 40, trail: 5, force: 0, tipSize: 2, scatter: 0, flow: 30, shades: 40, pressure: 0 }],
  ['Spring strands', 'spring-sprung-line', 'Sprung line', { effect: 'particles', motion: 'spring', trails: 1, trail: 95, force: 4, tipSize: 26, scatter: 0, flow: 100, shades: 0, pressure: 0 }],
  ['Spring strands', 'spring-swelling-line', 'Swelling strand line', { effect: 'particles', motion: 'spring', trails: 24, trail: 5, force: 2, tipSize: 14, scatter: 0, flow: 100, shades: 0, pressure: 0 }],
  ['Spring strands', 'spring-tangled-mesh', 'Tangled strand mesh', { effect: 'particles', motion: 'spring', trails: 100, trail: 100, force: 15, tipSize: 2, scatter: 40, flow: 35, shades: 50, pressure: 0 }],
  ['Spring strands', 'spring-woven-net', 'Woven strand net', { effect: 'particles', motion: 'spring', trails: 70, trail: 10, force: 100, tipSize: 2, scatter: 60, flow: 35, shades: 30, pressure: 0 }],
  ['Gravity and drips', 'drip-thin-paint-runs', 'Thin paint runs', { effect: 'particles', motion: 'drip', trails: 9, trail: 100, force: 0, tipSize: 100, flow: 55, shades: 60, sizeVary: 85, pressure: 0 }],
  ['Gravity and drips', 'drip-leaky-pen', 'Leaky pen', { effect: 'particles', motion: 'drip', trails: 2, trail: 25, force: 20, tipSize: 22, flow: 100, shades: 20, sizeVary: 70, pressure: 40 }],
];
