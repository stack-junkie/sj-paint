// Brushes of the Motifs and place family. Add one row per brush, one line each:
//   [type, id, label, settings]
// type: a brush type name of this family from BRUSH_TYPES in brush-types.js.
// id: unique across the whole library. label: unique across the library, shown as the brush name.
// settings: the brush settings from BRUSH_FIELDS, as in a preset. No two brushes share the same settings.
// This file imports nothing.
export default [
  ['Feathers', 'feather-flight-vane', 'Flight feather vane', { tip: 'fern', turn: 'follow', spacing: 6, pressure: 85, taper: 2 }],
  ['Feathers', 'feather-tail-fan', 'Ruffled tail feathers', { tip: 'sprig-feathers', turn: 'follow', spacing: 26, angleVary: 45, sizeVary: 40, taper: 3, pressure: 0 }],
  ['Feathers', 'feather-combed-barbs', 'Combed feather barbs', { hardness: 40, aspect: 6, turn: 'follow', angle: 48, angleVary: 8, spacing: 5, sizeVary: 20, flow: 60, pressure: 80, taper: 4 }],

  ['Hair', 'fur-fuzzy-clumps', 'Fuzzy fur clumps', { hardness: 20, aspect: 10, tipSize: 80, turn: 'random', spacing: 5, count: 6, scatter: 62, sizeVary: 60, flow: 34, flowVary: 40, pressure: 60 }],
  ['Hair', 'fur-bristly-coat', 'Bristly coat', { aspect: 6, turn: 'follow', angle: 60, angleVary: 16, spacing: 6, count: 3, scatter: 57, sizeVary: 45, flow: 65, flowVary: 60, pressure: 40 }],
  ['Hair', 'hair-flowing-locks', 'Flowing hair locks', { effect: 'particles', motion: 'flow', trails: 30, trail: 90, force: 22, tipSize: 6, scatter: 55, flow: 55, shades: 35, sizeVary: 30, pressure: 0 }],
  ['Hair', 'fur-scratchy-sketch', 'Scratchy sketch fur', { tip: 'square', aspect: 5, turn: 'follow', angle: 80, angleVary: 40, spacing: 5, count: 2, scatter: 40, sizeVary: 60, flow: 65, pressure: 30 }],
  ['Hair', 'hair-glowing-strands', 'Glowing hair strands', { aspect: 5, turn: 'follow', angleVary: 7, spacing: 9, count: 3, scatter: 60, sizeVary: 50, flow: 60, glow: 60, pressure: 40 }],
  ['Hair', 'hair-shine-band', 'Hair shine band', { hardness: 40, aspect: 12, turn: 'follow', angle: 90, spacing: 6, count: 2, scatter: 18, sizeVary: 75, flow: 60, pressure: 0 }],
  ['Hair', 'hair-thin-highlights', 'Thin hair highlights', { aspect: 5, turn: 'follow', spacing: 38, count: 2, scatter: 36, sizeVary: 60, flowVary: 30, pressure: 0 }],
  ['Hair', 'hair-tapered-lock', 'Tapered hair lock', { tip: 'speed-lines', turn: 'follow', spacing: 4, pressure: 100, taper: 5 }],
  ['Hair', 'hair-soft-sheen', 'Soft hair sheen', { hardness: 0, spacing: 6, flow: 30, grain: 65, texture: 'fiber', textureLock: 'stroke', pressure: 70 }],
  ['Hair', 'hair-curly-tangle', 'Curly hair tangle', { effect: 'particles', motion: 'spring', trails: 22, trail: 95, force: 90, tipSize: 4, scatter: 45, flow: 55, shades: 40, pressure: 0 }],

  ['Grass', 'grass-long-blades', 'Long grass blades', { hardness: 80, aspect: 7, angle: 78, angleVary: 13, spacing: 20, count: 2, scatter: 90, sizeVary: 25, flowVary: 30, hueVary: 10, pressure: 30 }],
  ['Grass', 'grass-short-tufts', 'Short grass tufts', { hardness: 90, aspect: 16, tipSize: 60, angle: 90, angleVary: 36, spacing: 10, count: 2, scatter: 100, sizeVary: 30, flowVary: 40, hueVary: 15, pressure: 30 }],
  ['Grass', 'grass-fine-turf', 'Fine turf', { tip: 'blade', tipSize: 40, angleVary: 20, spacing: 8, count: 6, scatter: 80, sizeVary: 40, pressure: 0 }],
  ['Grass', 'grass-mown-lawn', 'Mown lawn', { hardness: 40, aspect: 16, tipSize: 24, angle: 90, angleVary: 25, spacing: 4, count: 9, scatter: 75, sizeVary: 40, flow: 45, flowVary: 60, hueVary: 8, pressure: 0 }],
  ['Grass', 'grass-tuft-stamps', 'Grass tufts', { tip: 'blade', angleVary: 24, spacing: 95, count: 8, scatter: 42, sizeVary: 60, pressure: 0 }],
  ['Grass', 'grass-shaded-patch', 'Shaded grass patch', { tip: 'blade', secondTip: 'round', hardness: 0, angleVary: 30, spacing: 7, count: 3, scatter: 50, sizeVary: 55, flow: 30, flowVary: 40, hueVary: 8, pressure: 0 }],
  ['Grass', 'grass-dense-field', 'Dense grass field', { tip: 'square', aspect: 4, tipSize: 55, angle: 85, angleVary: 15, spacing: 6, count: 8, scatter: 150, sizeVary: 50, flowVary: 60, pressure: 0 }],
  ['Grass', 'grass-windswept', 'Windswept grass', { tip: 'blade', angle: 38, angleVary: 10, spacing: 14, count: 3, scatter: 60, sizeVary: 45, flow: 75, hueVary: 14, pressure: 0 }],
  ['Grass', 'grass-soft-painted', 'Soft painted grass', { hardness: 0, aspect: 10, angle: 90, angleVary: 18, spacing: 9, count: 4, scatter: 100, sizeVary: 50, flow: 30, pressure: 40 }],
  ['Grass', 'grass-cartoon-fringe', 'Cartoon grass fringe', { tip: 'drop', angleVary: 26, spacing: 22, sizeVary: 50, pressure: 0 }],

  ['Vine', 'vine-leafy-creeper', 'Leafy creeper', { tip: 'vine', secondTip: 'ivy', turn: 'follow', spacing: 16, sizeVary: 35, hueVary: 10, pressure: 0 }],

  ['Flower', 'flower-hydrangea', 'Hydrangea clusters', { tip: 'flower', tipSize: 34, turn: 'random', spacing: 14, count: 3, scatter: 75, sizeVary: 40, flow: 75, flowVary: 60, hueVary: 12, pressure: 0 }],
  ['Flower', 'flower-rambling-roses', 'Rambling roses', { tip: 'sprig-rose', turn: 'follow', spacing: 26, scatter: 50, angleVary: 40, sizeVary: 45, taper: 3, pressure: 0 }],
  ['Flower', 'flower-stencil-row', 'Flower stencil row', { tip: 'flower', secondTip: 'leaf', turn: 'follow', spacing: 85, flow: 85, grain: 35, texture: 'tooth', textureLock: 'tip', pressure: 0 }],

  ['Foliage', 'foliage-twiggy-undergrowth', 'Twiggy undergrowth', { tip: 'fern', tipSize: 80, turn: 'random', spacing: 22, count: 2, scatter: 60, sizeVary: 40, pressure: 0 }],
  ['Foliage', 'foliage-brushwood-fuzz', 'Brushwood fuzz', { tip: 'blade', tipSize: 32, turn: 'random', spacing: 8, count: 6, scatter: 85, sizeVary: 45, flowVary: 35, pressure: 0 }],
  ['Foliage', 'foliage-leafy-canopy', 'Leafy canopy', { tip: 'leaf', tipSize: 45, turn: 'random', spacing: 15, count: 4, scatter: 120, sizeVary: 50, flowVary: 35, hueVary: 15, pressure: 0 }],
  ['Foliage', 'foliage-heart-leaves', 'Heart leaf clusters', { tip: 'heart', tipSize: 45, turn: 'random', spacing: 18, count: 3, scatter: 90, sizeVary: 40, flow: 90, flowVary: 55, hueVary: 10, pressure: 0 }],
  ['Foliage', 'foliage-bushy-clumps', 'Bushy leaf clumps', { tip: 'leaf', aspect: 70, tipSize: 70, angle: 90, angleVary: 70, spacing: 12, count: 3, scatter: 70, sizeVary: 45, flow: 80, flowVary: 70, pressure: 0 }],
  ['Foliage', 'foliage-bamboo-thicket', 'Bamboo leaf thicket', { tip: 'diamond', aspect: 20, turn: 'random', spacing: 16, count: 3, scatter: 80, sizeVary: 40, pressure: 0 }],
  ['Foliage', 'foliage-dabbed-canopy', 'Dabbed canopy', { hardness: 85, aspect: 70, tipSize: 30, turn: 'random', spacing: 14, count: 3, scatter: 130, sizeVary: 50, flow: 80, flowVary: 55, pressure: 0 }],
  ['Foliage', 'foliage-long-leaf-layers', 'Long leaf layers', { aspect: 24, angleVary: 55, spacing: 30, count: 2, scatter: 60, sizeVary: 40, flowVary: 30, hueVary: 25, pressure: 0 }],
  ['Foliage', 'foliage-hedge-texture', 'Hedge texture', { tip: 'leaf', tipSize: 18, turn: 'random', spacing: 10, count: 8, scatter: 110, sizeVary: 40, flowVary: 40, hueVary: 12, pressure: 0 }],
  ['Foliage', 'foliage-mixed-sprays', 'Mixed leaf sprays', { tip: 'sprig-autumn', secondTip: 'sprig-eucalyptus', sequence: 'random', turn: 'follow', spacing: 44, angleVary: 30, sizeVary: 30, pressure: 0 }],
  ['Foliage', 'foliage-airy-flutter', 'Airy leaf flutter', { tip: 'leaf', tipSize: 60, turn: 'random', spacing: 34, count: 2, scatter: 150, sizeVary: 60, flowVary: 75, pressure: 0 }],
  ['Foliage', 'foliage-canopy-mass', 'Canopy mass', { tip: 'moss', secondTip: 'leaf', sequence: 'random', tipSize: 75, turn: 'random', spacing: 14, count: 3, scatter: 85, sizeVary: 55, flow: 85, flowVary: 55, pressure: 0 }],
  ['Foliage', 'foliage-stem-one-leaf', 'Stem with one leaf', { tipSize: 12, spacing: 6, endTip: 'leaf', endSize: 200, pressure: 30 }],

  ['Landscape', 'landscape-hazy-peaks', 'Hazy peaks', { tip: 'triangle', aspect: 70, spacing: 36, count: 2, scatter: 26, sizeVary: 55, flow: 32, flowVary: 35, pressure: 0 }],

  ['Cloud', 'cloud-haze-veil', 'Cloud haze veil', { hardness: 0, spacing: 14, count: 2, scatter: 70, sizeVary: 40, flow: 7, pressure: 0 }],
  ['Cloud', 'cloud-solid-builder', 'Solid cloud builder', { tip: 'puff', hardness: 100, spacing: 26, scatter: 42, sizeVary: 50, pressure: 0 }],
  ['Cloud', 'cloud-sprayed', 'Sprayed cloud', { hardness: 0, tipSize: 42, spacing: 6, count: 8, scatter: 110, sizeVary: 70, flow: 12, flowVary: 60, grain: 48, texture: 'cloud', textureScale: 70, pressure: 0 }],
  ['Cloud', 'cloud-fluffy-heap', 'Fluffy cloud heap', { tip: 'puff', hardness: 25, spacing: 16, count: 2, scatter: 55, sizeVary: 55, flow: 24, flowVary: 50, pressure: 0 }],
  ['Cloud', 'cloud-layered-stratus', 'Layered stratus', { tip: 'puff', hardness: 0, aspect: 24, spacing: 10, count: 4, scatter: 75, sizeVary: 45, flow: 18, flowVary: 40, pressure: 0 }],
  ['Cloud', 'cloud-shaded-billows', 'Shaded billows', { tip: 'puff', hardness: 80, spacing: 30, count: 2, scatter: 45, sizeVary: 50, flow: 45, flowVary: 70, pressure: 0 }],
  ['Cloud', 'cloud-torn-edge', 'Torn-edge cloud', { tip: 'splat', tipSize: 60, turn: 'random', spacing: 9, count: 4, scatter: 45, sizeVary: 60, pressure: 0 }],
  ['Cloud', 'cloud-cloudlets', 'Drifting cloudlets', { tip: 'puff', hardness: 20, aspect: 70, spacing: 170, count: 7, scatter: 55, sizeVary: 55, flow: 40, pressure: 0 }],

  ['Smoke', 'smoke-widening-column', 'Widening smoke column', { tip: 'puff', hardness: 0, turn: 'random', spacing: 4, scatter: 18, sizeVary: 35, flow: 8, flowVary: 40, taper: 10, pressure: 0 }],
  ['Smoke', 'smoke-curling-wisps', 'Curling smoke wisps', { effect: 'particles', motion: 'flow', trails: 24, trail: 100, force: 45, tipSize: 30, scatter: 30, flow: 7, shades: 40, sizeVary: 70, pressure: 0 }],

  ['Flame', 'flame-burning-tongues', 'Burning flame tongues', { tip: 'drop', hardness: 55, angleVary: 16, spacing: 28, count: 2, scatter: 28, sizeVary: 75, flow: 60, hueVary: 24, glow: 30, pressure: 0 }],
  ['Flame', 'flame-ribbon', 'Streaming flame', { hardness: 30, aspect: 26, turn: 'follow', angleVary: 22, spacing: 10, count: 3, scatter: 48, sizeVary: 65, flow: 40, hueVary: 26, glow: 40, pressure: 60, taper: 2 }],

  ['Water surface', 'water-calm-shimmer', 'Calm water shimmer', { hardness: 30, aspect: 7, spacing: 11, count: 3, scatter: 100, sizeVary: 55, flow: 45, flowVary: 40, pressure: 0 }],
  ['Water surface', 'water-wave-glints', 'Wave glints', { hardness: 90, aspect: 6, spacing: 12, count: 4, scatter: 70, sizeVary: 75, pressure: 0 }],

  ['Weather', 'weather-snow-drift', 'Snow drift', { hardness: 55, aspect: 55, spacing: 28, count: 2, scatter: 35, sizeVary: 50, flow: 85, pressure: 0 }],

  ['Chain', 'chain-open-links', 'Open link chain', { tip: 'ring', aspect: 55, turn: 'follow', spacing: 70, pressure: 0 }],
  ['Chain', 'chain-arrowheads', 'Arrowhead chain', { tip: 'triangle', aspect: 70, turn: 'follow', angle: 90, spacing: 62, pressure: 0 }],
  ['Chain', 'chain-cable-links', 'Cable chain', { tip: 'ring', secondTip: 'round', aspect: 34, turn: 'follow', spacing: 72, pressure: 0 }],
  ['Chain', 'chain-curb-links', 'Curb chain', { tip: 'ring', aspect: 50, turn: 'follow', angle: 40, spacing: 48, pressure: 0 }],
  ['Chain', 'chain-ball-and-ring', 'Ball and ring chain', { tip: 'round', secondTip: 'ring', tipSize: 60, turn: 'follow', spacing: 56, pressure: 0 }],

  ['Sewing', 'sewing-running-stitch', 'Running stitch', { aspect: 17, turn: 'follow', angleVary: 4, spacing: 140, pressure: 0 }],

  ['Ribbon', 'ribbon-looping-strands', 'Looping strands', { effect: 'particles', motion: 'spring', trails: 2, trail: 100, force: 30, tipSize: 14, scatter: 90, flow: 95, shades: 30, pressure: 0 }],
  ['Ribbon', 'ribbon-satin-twist', 'Twisting satin ribbon', { tip: 'square', aspect: 5, angle: 28, spacing: 2, flow: 12, pressure: 0 }],
  ['Ribbon', 'ribbon-snowflake-lace', 'Snowflake lace', { tip: 'snowflake', secondTip: 'ring', turn: 'follow', spacing: 52, pressure: 0 }],
  ['Ribbon', 'ribbon-scalloped-lace', 'Scalloped lace edge', { tip: 'moon', secondTip: 'ring', turn: 'follow', angle: 90, spacing: 44, pressure: 0 }],
  ['Ribbon', 'ribbon-eyelet-trim', 'Eyelet lace trim', { tip: 'flower', secondTip: 'ring', tipSize: 70, turn: 'follow', spacing: 62, pressure: 0 }],
  ['Ribbon', 'ribbon-ruffled-frill', 'Ruffled frill', { tip: 'moon', turn: 'follow', spacing: 26, sizeVary: 12, flow: 45, pressure: 0 }],
  ['Ribbon', 'ribbon-daisy-lace', 'Daisy chain lace', { tip: 'wildflower', turn: 'follow', spacing: 82, pressure: 0 }],

  ['Stamp', 'stamp-star-shower', 'Star shower', { tip: 'star', tipSize: 60, turn: 'random', spacing: 45, count: 3, scatter: 200, sizeVary: 90, flowVary: 30, pressure: 0 }],
  ['Stamp', 'stamp-soft-bubbles', 'Soft bubbles', { hardness: 60, spacing: 45, scatter: 55, sizeVary: 55, flow: 14, flowVary: 40, hueVary: 12, pressure: 0 }],
  ['Stamp', 'stamp-star-trail', 'Overlapping star trail', { tip: 'star', turn: 'follow', spacing: 42, flow: 40, pressure: 0 }],
  ['Stamp', 'stamp-paper-slivers', 'Paper slivers', { tip: 'diamond', aspect: 28, tipSize: 35, turn: 'random', spacing: 26, count: 3, scatter: 180, sizeVary: 40, flowVary: 40, pressure: 0 }],
  ['Stamp', 'stamp-star-confetti', 'Star confetti', { tip: 'star', secondTip: 'round', tipSize: 22, turn: 'random', spacing: 28, count: 3, scatter: 170, sizeVary: 45, hueVary: 180, pressure: 0 }],
  ['Stamp', 'stamp-glowing-sparks', 'Glowing sparks', { tip: 'sparkle', secondTip: 'round', hardness: 0, tipSize: 45, turn: 'random', spacing: 26, count: 2, scatter: 95, sizeVary: 80, hueVary: 20, glow: 60, pressure: 0 }],
  ['Stamp', 'stamp-floor-grit', 'Floor grit', { tip: 'splat', secondTip: 'round', aspect: 45, tipSize: 30, spacing: 12, count: 4, scatter: 140, sizeVary: 85, flowVary: 55, pressure: 0 }],
  ['Stamp', 'stamp-heart-spray', 'Heart spray', { tip: 'heart', tipSize: 70, angleVary: 25, spacing: 55, count: 2, scatter: 150, sizeVary: 80, flowVary: 55, pressure: 0 }],
  ['Stamp', 'stamp-bubble-rings', 'Faint bubble rings', { tip: 'ring', spacing: 55, scatter: 140, sizeVary: 85, flow: 45, flowVary: 60, hueVary: 10, pressure: 0 }],
  ['Stamp', 'stamp-flow-darts', 'Flow darts', { tip: 'blade', turn: 'follow', angle: 90, spacing: 60, count: 2, scatter: 130, sizeVary: 45, flowVary: 35, pressure: 0 }],
  ['Stamp', 'stamp-arrow-trail', 'Arrow trail', { tip: 'blade', secondTip: 'triangle', turn: 'follow', angle: 90, spacing: 72, pressure: 0 }],
  ['Stamp', 'stamp-scribble-tangle', 'Scribble tangle', { tip: 'ring', aspect: 40, turn: 'random', spacing: 22, count: 2, scatter: 60, sizeVary: 60, pressure: 0 }],
  ['Stamp', 'stamp-concentric-rings', 'Concentric rings', { tip: 'ring', spacing: 115, count: 3, sizeVary: 75, pressure: 0 }],
  ['Stamp', 'stamp-tumbling-squares', 'Tumbling squares', { tip: 'square', tipSize: 75, turn: 'random', spacing: 40, sizeVary: 55, flow: 28, pressure: 0 }],
  ['Stamp', 'stamp-scattered-blocks', 'Scattered blocks', { tip: 'square', aspect: 50, turn: 'follow', angleVary: 25, tipSize: 70, spacing: 40, count: 2, scatter: 75, sizeVary: 45, flowVary: 45, pressure: 40 }],
  ['Stamp', 'stamp-machine-parts', 'Machine part cutouts', { tip: 'machine', turn: 'random', sizeVary: 50, spacing: 18, pressure: 60 }],
  ['Stamp', 'stamp-rounded-cutouts', 'Rounded cutouts', { tip: 'rounded', turn: 'random', sizeVary: 45, spacing: 25, pressure: 60 }],
  ['Stamp', 'stamp-spiked-cutouts', 'Spiked cutouts', { tip: 'spiked', turn: 'random', spacing: 41, pressure: 60 }],
  ['Stamp', 'stamp-arrow-line', 'Line with an arrowhead', { tipSize: 50, spacing: 5, endTip: 'arrowhead', endSize: 260, pressure: 0 }],
  ['Stamp', 'stamp-goat', 'Goat', { tip: 'goat', spacing: 125, pressure: 0 }],
  ['Stamp', 'stamp-chili', 'Chili pepper', { tip: 'pepper', spacing: 125, pressure: 0 }],
];
