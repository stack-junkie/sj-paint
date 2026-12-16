// The preset label identifies the mark. Size and color still come from the drawing controls.
export const collections = {
  Weather: 'atmosphere sky particles water fantasy',
  Materials: 'surface texture architecture building',
  Fabric: 'textile cloth border ornament sewing',
  Print: 'comics manga ink shading paper',
  'Pixel patterns': 'sprite pixel art retro shading',
  Foliage: 'nature trees garden plants',
  Maps: 'terrain landscape map',
  Trim: 'decorative border edging sewing',
  Light: 'fantasy magic effects weather',
  Retouch: 'paint detail finish',
};
export const patterns = [
  ['wood', 'Knotted wood'],
  ['brick', 'Brick'],
  ['denim', 'Denim twill'],
  ['cork', 'Cork'],
  ['pits', 'Pitted metal'],
  ['plaster', 'Chipped plaster'],
  ['koi', 'Koi scales'],
  ['herring', 'Herringbone'],
  ['basket', 'Basket weave'],
  ['knit', 'Cable knit'],
  ['lace', 'Lace'],
  ['quilt', 'Quilt diamonds'],
  ['hatch', 'Crosshatch'],
  ['etch', 'Engraved lines'],
  ['news', 'Newsprint'],
  ['carve', 'Woodblock cuts'],
  ['contour', 'Contour lines'],
  ['ordered', 'Ordered dither'],
  ['cluster', 'Clustered dither'],
  ['bands', 'Diagonal bands'],
  ['bevel', 'Pixel bevel'],
  ['broken', 'Broken outline'],
  ['checker', 'Checkerboard'],
];
const masks = [
  [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5],
  [12, 5, 6, 13, 4, 0, 1, 7, 11, 3, 2, 8, 15, 10, 9, 14],
];
const { sin, cos, abs, hypot, floor, PI } = Math;
const cell = (x, n) => (((x % n) + n) % n) - n / 2;
export function pattern(kind, amount, random, noise) {
  const w = amount,
    size = 128;
  const n = noise(
    size,
    [
      [4, 4],
      [16, 16],
      [32, 32],
    ],
    random
  );
  // Thresholds describe removed ink. All coordinates repeat on the image tile.
  const threshold = {
    wood(x, y) {
      const d = hypot((x - 64) / 2, y - 48);
      if (d < 10) return 0.5 + 0.5 * cos(d * 1.6);
      return (
        0.5 + 0.5 * cos(((y + 4 * sin((x * PI) / 64) + 13 * Math.exp((-d * d) / 160) * Math.sign(y - 48)) * PI) / 3.2 + n(x, y))
      );
    },
    brick: (x, y) => (y % 16 < 1 + 3 * w || (x + 16 * (floor(y / 16) % 2)) % 32 < 1 + 3 * w || random() < w * 0.16 ? 0 : 1),
    denim: (x, y) => (((x - y + 128) % 8) + random() * 2) / 9,
    cork: (x, y) => 0.6 * n(x, y) + 0.4 * random(),
    pits: (x, y) => hypot(cell(x, 8), cell(y, 8)) / 7 + random() * 0.12,
    plaster: (x, y) => n(x, y) * 0.87 + random() * 0.13,
    koi: (x, y) => abs(cell(hypot(cell(x + 16 * (floor(y / 16) % 2), 32), y % 16), 6)) / 3,
    herring: (x, y) => abs(cell(y + abs(cell(x, 32)), 8)) / 4,
    basket: (x, y) => abs(cell((floor(x / 8) + floor(y / 8)) % 2 ? x : y, 8)) / 4,
    knit: (x, y) => abs(cell(x + 3 * cos((y * PI) / 8 + floor(x / 8) * PI), 8)) / 4,
    lace: (x, y) => abs(sin(hypot(cell(x, 16), cell(y, 16)) * 1.17) * cos((x * PI) / 8)),
    quilt: (x, y) => Math.min(abs(cell(x + y, 16)), abs(cell(x - y, 16))) / 5,
    hatch: (x, y) => Math.max(abs(cell(x + y, 16)), abs(cell(x - y, 16))) / 11,
    etch: (x, y) => abs(cell(y + 3 * cos((x * PI) / 32) + 2 * n(x, y), 4)) / 2,
    news: (x, y) => hypot(cell(x + y, 8), cell(x - y, 8)) / 6 + random() * 0.12,
    carve: (x, y) => 0.5 + 0.5 * sin((y * PI) / 2 + sin((x * PI) / 32) + n(x, y) * 4 + random() * 0.8),
    contour: (x, y) => abs(sin(n(x, y) * 25)),
    ordered: (x, y) => masks[0][(y % 4) * 4 + (x % 4)] / 16,
    cluster: (x, y) => masks[1][(y % 4) * 4 + (x % 4)] / 16,
    bands: (x, y) => ((x + y) % 8) / 8,
    bevel: (x, y) => (x % 8 === 0 || y % 8 === 0 ? 0 : x % 8 === 7 || y % 8 === 7 ? 0.3 : 0.95),
    broken: (x, y) => (((x >> 2) + (y >> 2)) % 2 ? random() : 0.85),
    checker: (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 0.99 : 0),
  }[kind];
  return (x, y) => (threshold(x, y) < amount ? 1 : 0);
}

export const motifs = [
  ['vine', 'Climbing vine'],
  ['fern', 'Fern frond'],
  ['ivy', 'Hanging ivy'],
  ['moss', 'Moss'],
  ['wildflower', 'Wildflower patch'],
  ['pine', 'Pine canopy'],
  ['rail', 'Railroad'],
  ['ridge', 'Mountain ridge'],
  ['road', 'Winding road'],
  ['trees', 'Tree line'],
  ['coast', 'Coastline foam'],
  ['cord', 'Twisted cord'],
  ['zip', 'Zipper'],
  ['stitch', 'Blanket stitch'],
  ['braid', 'Braided hair'],
  ['lights', 'String lights'],
  ['film', 'Film perforations'],
  ['tube', 'Neon tube'],
  ['fairy', 'Fireflies'],
  ['bokeh', 'Bokeh'],
  ['aurora', 'Aurora'],
  ['fork', 'Forked lightning'],
  ['water', 'Reflected water'],
  ['speed-lines', 'Speed lines'],
  ['wet', 'Pooled wet ink'],
  ['knife', 'Palette knife'],
  ['bleed', 'Ink bleed'],
];

export function extraBrushes(preset) {
  const all = [];
  const add = (group, id, label, settings) => all.push(preset(group, id, label, { pressure: 0, ...settings }));
  add('Weather', 'wind-rain', 'Windblown rain', {
    tip: 'square',
    angle: 120,
    aspect: 5,
    tipSize: 68,
    spacing: 18,
    count: 3,
    scatter: 175,
    sizeVary: 65,
    flow: 88,
    flowVary: 72,
  });
  add('Weather', 'pine-needles', 'Pine needles', {
    tip: 'blade',
    turn: 'follow',
    angleVary: 34,
    count: 5,
    spacing: 12,
    scatter: 46,
    sizeVary: 52,
    flowVary: 45,
  });
  add('Weather', 'ink-drag', 'Ink drag', {
    tip: 'bristle',
    turn: 'follow',
    aspect: 86,
    spacing: 4,
    sizeVary: 15,
    grain: 32,
    texture: 'fiber',
    flow: 78,
  });
  add('Weather', 'embers', 'Flying embers', {
    tipSize: 31,
    aspect: 34,
    turn: 'follow',
    angleVary: 29,
    count: 5,
    spacing: 18,
    scatter: 168,
    sizeVary: 90,
    flowVary: 38,
    glow: 16,
  });
  add('Weather', 'sea-foam', 'Sea foam', {
    tip: 'ring',
    tipSize: 44,
    count: 5,
    spacing: 15,
    scatter: 115,
    sizeVary: 78,
    flow: 87,
    flowVary: 58,
  });
  add('Weather', 'pottery', 'Pottery border', { tip: 'triangle', turn: 'follow', spacing: 103, grain: 18 });
  const surface = (group, first, last) => {
    for (const [texture, label] of patterns.slice(first, last)) {
      const pixel = group === 'Pixel patterns';
      add(group, 'surface-' + texture, label, {
        texture,
        grain: texture === 'lace' ? 30 : 50,
        spacing: pixel ? 15 : 8,
        ...(pixel ? { tip: 'square' } : {}),
        ...(texture === 'broken' ? { tip: 'ring', spacing: 75 } : {}),
        ...(texture === 'plaster' ? { hardness: 72, sizeVary: 12, grain: 38 } : {}),
      });
    }
  };
  const marks = (group, settings) => {
    for (const [tip, [spacing, other]] of Object.entries(settings))
      add(group, 'mark-' + tip, motifs.find(pair => pair[0] === tip)[1], { tip, spacing, turn: 'follow', ...other });
  };
  surface('Materials', 0, 6);
  surface('Fabric', 6, 12);
  surface('Print', 12, 16);
  marks('Print', { 'speed-lines': [5], bleed: [15, { flow: 45, grain: 18 }] });
  surface('Pixel patterns', 17);
  marks('Foliage', {
    vine: [31],
    fern: [12],
    ivy: [38],
    moss: [24, { turn: 'random', scatter: 55, sizeVary: 58 }],
    wildflower: [41, { scatter: 92, sizeVary: 48, turn: 'random' }],
    pine: [42, { turn: 'fixed', scatter: 45, sizeVary: 36 }],
  });
  marks('Maps', {
    rail: [27],
    ridge: [66, { turn: 'fixed', sizeVary: 30 }],
    road: [45],
    trees: [55, { turn: 'fixed', sizeVary: 35 }],
    coast: [22],
  });
  surface('Maps', 16, 17);
  marks('Trim', { cord: [27], zip: [16], stitch: [34], braid: [30], lights: [65], film: [30] });
  marks('Light', {
    tube: [5, { glow: 35 }],
    fairy: [37, { scatter: 130, sizeVary: 70, glow: 32 }],
    bokeh: [43, { scatter: 120, sizeVary: 75, flow: 45 }],
    aurora: [7, { turn: 'fixed', flow: 26 }],
    fork: [47, { glow: 12 }],
    water: [13, { turn: 'fixed', scatter: 82, sizeVary: 64 }],
  });
  marks('Retouch', { wet: [5, { flow: 62 }], knife: [14, { grain: 24, texture: 'fiber' }] });
  add('Retouch', 'dry-pigment', 'Dry pigment', {
    tip: 'bristle',
    grain: 58,
    texture: 'cork',
    spacing: 8,
    turn: 'follow',
    flow: 76,
  });
  for (const [effect, label] of [
    ['darken', 'Edge darken'],
    ['replace', 'Color replacement'],
    ['lift', 'Texture eraser'],
  ])
    add('Retouch', effect, label, {
      effect,
      spacing: 12,
      flow: effect === 'darken' ? 30 : 100,
      ...(effect === 'lift' ? { grain: 58, texture: 'cork' } : {}),
    });
  return all;
}
