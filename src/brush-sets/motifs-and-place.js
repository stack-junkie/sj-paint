// Brushes of the Motifs and place family. Add one row per brush, one line each:
//   [type, id, label, settings]
// type: a brush type name of this family from BRUSH_TYPES in brush-types.js.
// id: unique across the whole library. label: unique across the library, shown as the brush name.
// settings: the brush settings from BRUSH_FIELDS, as in a preset. No two brushes share the same settings.
// This file imports nothing.
export default [
  ['Feathers', 'feather-flight-vane', 'Flight feather vane', { tip: 'fern', turn: 'follow', spacing: 6, pressure: 85, taper: 2 }],
  ['Feathers', 'feather-tail-fan', 'Tail feather fan', { tip: 'sprig-feathers', turn: 'follow', spacing: 26, angleVary: 45, sizeVary: 40, taper: 3, pressure: 0 }],
  ['Feathers', 'feather-downy-plume', 'Downy plume', { hardness: 0, aspect: 8, turn: 'follow', angle: 60, angleVary: 22, spacing: 5, count: 2, scatter: 25, sizeVary: 50, flow: 35, pressure: 80 }],

  ['Hair', 'fur-fuzzy-clumps', 'Fuzzy fur clumps', { hardness: 20, aspect: 12, tipSize: 70, turn: 'random', spacing: 7, count: 5, scatter: 70, sizeVary: 60, flow: 28, flowVary: 40, pressure: 60 }],
  ['Hair', 'fur-bristly-coat', 'Bristly coat', { aspect: 7, turn: 'follow', angle: 65, angleVary: 15, spacing: 4, count: 3, scatter: 57, sizeVary: 45, pressure: 40 }],
  ['Hair', 'hair-flowing-locks', 'Flowing hair locks', { effect: 'particles', motion: 'flow', trails: 40, trail: 90, force: 22, tipSize: 5, scatter: 55, flow: 55, shades: 35, sizeVary: 30, pressure: 0 }],
  ['Hair', 'fur-scratchy-sketch', 'Scratchy sketch fur', { tip: 'square', aspect: 5, turn: 'follow', angle: 80, angleVary: 40, spacing: 5, count: 2, scatter: 40, sizeVary: 60, flow: 65, pressure: 30 }],
  ['Hair', 'hair-glowing-strands', 'Glowing hair strands', { tip: 'speed-lines', turn: 'follow', tipSize: 70, spacing: 5, flow: 85, glow: 45, pressure: 40 }],
  ['Hair', 'hair-shine-band', 'Hair shine band', { hardness: 60, aspect: 5, turn: 'follow', angle: 90, spacing: 4, sizeVary: 80, flow: 70, pressure: 0 }],
  ['Hair', 'hair-fine-highlights', 'Fine hair highlights', { aspect: 3, turn: 'follow', spacing: 38, count: 2, scatter: 36, sizeVary: 60, flowVary: 30, pressure: 0 }],
  ['Hair', 'hair-tapered-lock', 'Tapered hair lock', { tip: 'speed-lines', turn: 'follow', spacing: 4, pressure: 100, taper: 5 }],
  ['Hair', 'hair-soft-sheen', 'Soft hair sheen', { hardness: 0, spacing: 6, flow: 30, grain: 65, texture: 'fiber', textureLock: 'stroke', pressure: 70 }],
  ['Hair', 'hair-curl-glints', 'Curl glints', { tip: 'moon', tipSize: 70, turn: 'follow', angle: 90, angleVary: 20, spacing: 120, sizeVary: 40, pressure: 30 }],

  ['Grass', 'grass-long-blades', 'Long grass blades', { hardness: 80, aspect: 7, angle: 78, angleVary: 13, spacing: 20, count: 2, scatter: 90, sizeVary: 25, flowVary: 30, hueVary: 10, pressure: 30 }],
  ['Grass', 'grass-short-tufts', 'Short grass tufts', { hardness: 90, aspect: 16, tipSize: 60, angle: 90, angleVary: 36, spacing: 10, count: 2, scatter: 100, sizeVary: 30, flowVary: 40, hueVary: 15, pressure: 30 }],
  ['Grass', 'grass-fine-turf', 'Fine turf', { tip: 'blade', tipSize: 40, angleVary: 20, spacing: 8, count: 6, scatter: 80, sizeVary: 40, pressure: 0 }],
  ['Grass', 'grass-tuft-stamps', 'Grass tuft stamps', { tip: 'blade', angleVary: 22, spacing: 85, count: 6, scatter: 30, sizeVary: 55, pressure: 0 }],
  ['Grass', 'grass-shaded-patch', 'Shaded grass patch', { tip: 'blade', secondTip: 'puff', hardness: 0, angleVary: 25, spacing: 14, count: 3, scatter: 70, sizeVary: 55, flow: 38, pressure: 0 }],
  ['Grass', 'grass-dense-field', 'Dense grass field', { tip: 'square', aspect: 4, tipSize: 55, angle: 85, angleVary: 15, spacing: 6, count: 8, scatter: 150, sizeVary: 50, flowVary: 60, pressure: 0 }],
  ['Grass', 'grass-windswept', 'Windswept grass', { tip: 'blade', angle: 38, angleVary: 10, spacing: 14, count: 3, scatter: 60, sizeVary: 45, flow: 75, hueVary: 14, pressure: 0 }],
  ['Grass', 'grass-soft-painted', 'Soft painted grass', { hardness: 0, aspect: 10, angle: 90, angleVary: 18, spacing: 9, count: 4, scatter: 100, sizeVary: 50, flow: 30, pressure: 40 }],
  ['Grass', 'grass-cartoon-fringe', 'Cartoon grass fringe', { tip: 'triangle', tipSize: 70, angleVary: 14, spacing: 34, sizeVary: 45, pressure: 0 }],

  ['Vine', 'vine-leafy-creeper', 'Leafy creeper', { tip: 'vine', secondTip: 'ivy', turn: 'follow', spacing: 16, sizeVary: 35, hueVary: 10, pressure: 0 }],

  ['Flower', 'flower-petal-clusters', 'Petal blossom clusters', { tip: 'leaf', tipSize: 35, angleVary: 28, spacing: 16, count: 3, scatter: 70, sizeVary: 50, flowVary: 30, hueVary: 12, pressure: 0 }],
  ['Flower', 'flower-rambling-roses', 'Rambling roses', { tip: 'sprig-rose', turn: 'follow', spacing: 30, scatter: 90, angleVary: 60, sizeVary: 45, taper: 3, pressure: 0 }],

  ['Foliage', 'foliage-twiggy-undergrowth', 'Twiggy undergrowth', { tip: 'fern', tipSize: 80, turn: 'random', spacing: 22, count: 2, scatter: 60, sizeVary: 40, pressure: 0 }],
  ['Foliage', 'foliage-brushwood-fuzz', 'Brushwood fuzz', { tip: 'blade', tipSize: 32, turn: 'random', spacing: 8, count: 6, scatter: 85, sizeVary: 45, flowVary: 35, pressure: 0 }],
  ['Foliage', 'foliage-leafy-canopy', 'Leafy canopy', { tip: 'leaf', tipSize: 45, turn: 'random', spacing: 15, count: 4, scatter: 120, sizeVary: 50, flowVary: 35, hueVary: 15, pressure: 0 }],
  ['Foliage', 'foliage-stylised-dabs', 'Stylised leaf dabs', { aspect: 60, tipSize: 40, turn: 'follow', angleVary: 30, spacing: 70, count: 2, scatter: 75, sizeVary: 35, pressure: 0 }],
  ['Foliage', 'foliage-bushy-clumps', 'Bushy clumps', { tip: 'cloud', turn: 'random', spacing: 28, count: 2, scatter: 60, sizeVary: 45, flowVary: 55, pressure: 0 }],
  ['Foliage', 'foliage-bamboo-thicket', 'Bamboo leaf thicket', { tip: 'diamond', aspect: 20, turn: 'random', spacing: 16, count: 3, scatter: 80, sizeVary: 40, pressure: 0 }],
  ['Foliage', 'foliage-dabbed-canopy', 'Dabbed canopy', { hardness: 85, aspect: 70, tipSize: 30, turn: 'random', spacing: 14, count: 3, scatter: 130, sizeVary: 50, flow: 80, flowVary: 55, pressure: 0 }],
  ['Foliage', 'foliage-long-leaf-layers', 'Long leaf layers', { aspect: 24, angleVary: 55, spacing: 30, count: 2, scatter: 60, sizeVary: 40, flowVary: 30, hueVary: 25, pressure: 0 }],
  ['Foliage', 'foliage-hedge-texture', 'Hedge texture', { tip: 'leaf', tipSize: 18, turn: 'random', spacing: 10, count: 8, scatter: 110, sizeVary: 40, flowVary: 40, hueVary: 12, pressure: 0 }],
  ['Foliage', 'foliage-mixed-sprays', 'Mixed leaf sprays', { tip: 'sprig-autumn', secondTip: 'sprig-eucalyptus', sequence: 'random', turn: 'follow', spacing: 62, angleVary: 50, sizeVary: 35, pressure: 0 }],
  ['Foliage', 'foliage-airy-flutter', 'Airy leaf flutter', { tip: 'leaf', tipSize: 60, turn: 'random', spacing: 34, count: 2, scatter: 150, sizeVary: 60, flowVary: 75, pressure: 0 }],
  ['Foliage', 'foliage-canopy-mass', 'Canopy mass', { tip: 'moss', secondTip: 'leaf', sequence: 'random', turn: 'random', spacing: 20, count: 2, scatter: 80, sizeVary: 50, pressure: 0 }],

  ['Landscape', 'landscape-distant-range', 'Distant mountain range', { tip: 'triangle', spacing: 30, sizeVary: 32, flowVary: 45, grain: 15, pressure: 0 }],

  ['Cloud', 'cloud-haze-veil', 'Cloud haze veil', { hardness: 0, spacing: 14, count: 2, scatter: 70, sizeVary: 40, flow: 7, pressure: 0 }],
  ['Cloud', 'cloud-solid-builder', 'Solid cloud builder', { tip: 'puff', hardness: 100, spacing: 20, scatter: 15, sizeVary: 35, pressure: 0 }],
  ['Cloud', 'cloud-sprayed', 'Sprayed cloud', { tip: 'puff', hardness: 0, tipSize: 28, spacing: 10, count: 5, scatter: 150, sizeVary: 50, flow: 14, flowVary: 50, pressure: 0 }],
  ['Cloud', 'cloud-fluffy-heap', 'Fluffy cloud heap', { tip: 'puff', hardness: 25, spacing: 16, count: 2, scatter: 55, sizeVary: 55, flow: 24, flowVary: 50, pressure: 0 }],
  ['Cloud', 'cloud-layered-stratus', 'Layered stratus', { tip: 'puff', hardness: 0, aspect: 22, spacing: 14, count: 3, scatter: 60, sizeVary: 30, flow: 16, pressure: 0 }],
  ['Cloud', 'cloud-shaded-billows', 'Shaded billows', { tip: 'puff', hardness: 65, spacing: 22, scatter: 35, sizeVary: 50, flow: 70, flowVary: 75, pressure: 0 }],
  ['Cloud', 'cloud-torn-edge', 'Torn-edge cloud', { tip: 'splat', turn: 'random', spacing: 18, scatter: 40, sizeVary: 50, flow: 90, grain: 28, texture: 'cloud', textureScale: 90, pressure: 0 }],
  ['Cloud', 'cloud-cloudlet-stamps', 'Cloudlet stamps', { tip: 'puff', hardness: 30, aspect: 60, spacing: 180, count: 4, scatter: 40, sizeVary: 40, flow: 60, pressure: 0 }],

  ['Smoke', 'smoke-widening-column', 'Widening smoke column', { tip: 'puff', hardness: 0, turn: 'random', spacing: 16, scatter: 25, sizeVary: 50, flow: 18, flowVary: 50, taper: 12, pressure: 0 }],
  ['Smoke', 'smoke-curling-wisps', 'Curling smoke wisps', { effect: 'particles', motion: 'flow', trails: 14, trail: 95, force: 75, tipSize: 16, scatter: 55, flow: 14, shades: 25, sizeVary: 80, pressure: 0 }],

  ['Flame', 'flame-burning-tongues', 'Burning flame tongues', { tip: 'drop', angleVary: 22, spacing: 16, count: 2, scatter: 45, sizeVary: 65, flow: 70, flowVary: 30, hueVary: 20, glow: 40, pressure: 0 }],
  ['Flame', 'flame-ribbon', 'Flame ribbon', { hardness: 0, aspect: 35, turn: 'follow', spacing: 6, count: 2, scatter: 22, sizeVary: 60, flow: 55, hueVary: 20, glow: 55, pressure: 80, taper: 3 }],

  ['Water surface', 'water-calm-shimmer', 'Calm water shimmer', { hardness: 30, aspect: 7, spacing: 11, count: 3, scatter: 100, sizeVary: 55, flow: 45, flowVary: 40, pressure: 0 }],
  ['Water surface', 'water-wave-glints', 'Wave glints', { tip: 'diamond', aspect: 8, spacing: 34, count: 2, scatter: 95, sizeVary: 60, pressure: 0 }],

  ['Weather', 'weather-snow-drift', 'Snow drift', { hardness: 55, aspect: 55, spacing: 28, count: 2, scatter: 35, sizeVary: 50, flow: 85, pressure: 0 }],

  ['Chain', 'chain-open-links', 'Open link chain', { tip: 'ring', aspect: 55, turn: 'follow', spacing: 70, pressure: 0 }],
  ['Chain', 'chain-arrowheads', 'Arrowhead chain', { tip: 'triangle', aspect: 70, turn: 'follow', angle: 90, spacing: 62, pressure: 0 }],
  ['Chain', 'chain-bar-links', 'Bar and link chain', { tip: 'ring', secondTip: 'square', aspect: 30, turn: 'follow', spacing: 96, pressure: 0 }],
  ['Chain', 'chain-curb-links', 'Curb chain', { tip: 'ring', aspect: 80, turn: 'follow', spacing: 38, pressure: 0 }],
  ['Chain', 'chain-slanted-links', 'Slanted link chain', { tip: 'ring', aspect: 42, turn: 'follow', angle: 32, spacing: 52, pressure: 0 }],

  ['Sewing', 'sewing-running-stitch', 'Running stitch', { tip: 'square', aspect: 14, tipSize: 60, turn: 'follow', spacing: 190, pressure: 0 }],

  ['Ribbon', 'ribbon-twin-loops', 'Twin looping strands', { effect: 'particles', motion: 'spring', trails: 2, trail: 90, force: 45, tipSize: 10, scatter: 60, flow: 90, shades: 20, pressure: 0 }],
  ['Ribbon', 'ribbon-satin-twist', 'Twisting satin ribbon', { tip: 'square', aspect: 6, angle: 60, spacing: 2, grain: 35, texture: 'fiber', textureLock: 'stroke', pressure: 0 }],
  ['Ribbon', 'ribbon-glossy-tube', 'Glossy tube', { tip: 'tube', turn: 'follow', spacing: 5, pressure: 0 }],
  ['Ribbon', 'ribbon-lace-band', 'Lace ribbon band', { tip: 'square', turn: 'follow', spacing: 4, grain: 55, texture: 'lace', textureScale: 150, textureLock: 'stroke', pressure: 0 }],
  ['Ribbon', 'ribbon-scalloped-lace', 'Scalloped lace edge', { tip: 'flower', turn: 'follow', spacing: 40, grain: 26, texture: 'lace', textureScale: 150, textureLock: 'stroke', pressure: 0 }],
  ['Ribbon', 'ribbon-eyelet-trim', 'Eyelet lace trim', { tip: 'flower', secondTip: 'ring', tipSize: 70, turn: 'follow', spacing: 62, pressure: 0 }],
  ['Ribbon', 'ribbon-ruffled-frill', 'Ruffled frill', { tip: 'heart', turn: 'follow', spacing: 42, flow: 50, pressure: 0 }],
  ['Ribbon', 'ribbon-daisy-lace', 'Daisy chain lace', { tip: 'wildflower', turn: 'follow', spacing: 82, pressure: 0 }],

  ['Stamp', 'stamp-soft-bubbles', 'Soft bubbles', { hardness: 60, spacing: 45, scatter: 55, sizeVary: 55, flow: 14, flowVary: 40, hueVary: 12, pressure: 0 }],
  ['Stamp', 'stamp-star-nib', 'Star nib stroke', { tip: 'star', spacing: 10, pressure: 0 }],
  ['Stamp', 'stamp-paper-slivers', 'Paper slivers', { tip: 'diamond', aspect: 28, tipSize: 35, turn: 'random', spacing: 26, count: 3, scatter: 180, sizeVary: 40, flowVary: 40, pressure: 0 }],
  ['Stamp', 'stamp-star-confetti', 'Star confetti', { tip: 'star', secondTip: 'round', tipSize: 22, turn: 'random', spacing: 28, count: 3, scatter: 170, sizeVary: 45, hueVary: 180, pressure: 0 }],
  ['Stamp', 'stamp-glowing-sparks', 'Glowing sparks', { tip: 'sparkle', secondTip: 'round', hardness: 0, tipSize: 45, turn: 'random', spacing: 26, count: 2, scatter: 95, sizeVary: 80, hueVary: 20, glow: 60, pressure: 0 }],
  ['Stamp', 'stamp-floor-grit', 'Floor grit', { tip: 'splat', secondTip: 'round', aspect: 45, tipSize: 30, spacing: 12, count: 4, scatter: 140, sizeVary: 85, flowVary: 55, pressure: 0 }],
  ['Stamp', 'stamp-heart-spray', 'Heart spray', { tip: 'heart', tipSize: 70, angleVary: 25, spacing: 55, count: 2, scatter: 150, sizeVary: 80, flowVary: 55, pressure: 0 }],
  ['Stamp', 'stamp-dotted-ring-bubbles', 'Dotted ring bubbles', { tip: 'ring', spacing: 75, scatter: 150, sizeVary: 85, flowVary: 50, grain: 50, texture: 'halftone', pressure: 0 }],
  ['Stamp', 'stamp-flow-darts', 'Flow darts', { tip: 'blade', turn: 'follow', angle: 90, spacing: 115, pressure: 0 }],
  ['Stamp', 'stamp-arrowhead-markers', 'Arrowhead markers', { tip: 'triangle', tipSize: 70, turn: 'follow', angle: 90, spacing: 230, pressure: 0 }],
  ['Stamp', 'stamp-scribble-tangle', 'Scribble tangle', { tip: 'ring', aspect: 40, turn: 'random', spacing: 22, count: 2, scatter: 60, sizeVary: 60, pressure: 0 }],
  ['Stamp', 'stamp-star-shower', 'Star shower', { tip: 'star', tipSize: 60, turn: 'random', spacing: 45, count: 3, scatter: 200, sizeVary: 90, flowVary: 30, pressure: 0 }],
  ['Stamp', 'stamp-concentric-rings', 'Concentric rings', { tip: 'ring', spacing: 115, count: 3, sizeVary: 75, pressure: 0 }],
  ['Stamp', 'stamp-tumbling-squares', 'Tumbling squares', { tip: 'square', tipSize: 60, turn: 'follow', angleVary: 45, spacing: 130, sizeVary: 40, pressure: 0 }],
  ['Stamp', 'crosses', 'Crosses', { tip: 'cross', turn: 'random', spacing: 110, scatter: 30, sizeVary: 30, pressure: 0 }],
];
