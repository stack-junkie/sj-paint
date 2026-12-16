// Natural media presets. The group names double as search words, with a few more here.
export const mediaCollections = {
  'Thick paint': 'impasto ridges relief texture heavy',
  Oils: 'painting bristle canvas wet blend',
  Acrylics: 'painting bristle plastic flat',
  Gouache: 'painting opaque matte poster',
  Watercolor: 'water wet wash pigment paper transparent',
  'Ink wash': 'sumi water brush painting wet',
  Pastels: 'chalk dry drawing paper crayon',
  Sponges: 'dab texture natural',
  'Palette knives': 'impasto scrape spread blade',
  Particles: 'trails light motion physics fantasy',
  Blenders: 'mix smear soften blend',
  Warp: 'distort liquify push bend',
  Photo: 'retouch light exposure dodge burn',
};

export function mediaBrushes(preset) {
  const all = [], add = (group, base) => (id, label, settings) => all.push(preset(group, id, label, { ...base, ...settings }));
  // A brush that lies flat across the stroke and turns with it.
  const led = { turn: 'follow', angle: 90, pressure: 30 };

  const thick = add('Thick paint', { ...led, effect: 'thick' });
  thick('thick-bristle', 'Heavy bristle', { relief: 65, bristles: 44, load: 85, pickup: 25, shades: 35 });
  thick('thick-flat', 'Loaded flat', { relief: 55, bristles: 60, aspect: 18, load: 90, pickup: 15, shades: 25 });
  thick('thick-ridges', 'Deep ridges', { relief: 100, bristles: 20, load: 100, pickup: 10, shades: 20 });
  thick('thick-dry', 'Crusty drag', { relief: 80, bristles: 50, load: 45, pickup: 20, shades: 45, grain: 42, texture: 'weave', textureScale: 130 });

  const oil = add('Oils', { ...led, effect: 'bristles' });
  oil('oil-round', 'Oil round', { bristles: 70, load: 75, pickup: 45, shades: 35 });
  oil('oil-filbert', 'Oil filbert', { bristles: 80, aspect: 45, load: 70, pickup: 60, shades: 30, flow: 85 });
  oil('oil-coarse', 'Coarse hog hair', { bristles: 30, load: 55, pickup: 35, shades: 70 });
  oil('oil-glazed', 'Wet into wet', { bristles: 110, load: 60, pickup: 90, shades: 20, flow: 70 });

  const acrylic = add('Acrylics', { ...led, effect: 'bristles' });
  acrylic('acrylic-flat', 'Acrylic flat', { bristles: 90, aspect: 14, load: 85, pickup: 5, shades: 18 });
  acrylic('acrylic-dry', 'Acrylic dry brush', { bristles: 55, aspect: 25, load: 36, pickup: 0, shades: 25, grain: 48, texture: 'weave' });
  acrylic('acrylic-body', 'Acrylic gel', { effect: 'thick', relief: 35, bristles: 70, aspect: 30, load: 90, pickup: 5, shades: 15 });

  const gouache = add('Gouache', { ...led, effect: 'bristles' });
  gouache('gouache-flat', 'Gouache flat', { bristles: 130, aspect: 20, load: 92, pickup: 12, shades: 8 });
  gouache('gouache-round', 'Gouache round', { bristles: 140, load: 75, pickup: 25, shades: 12, pressure: 60, taper: 1 });
  gouache('gouache-streaked', 'Streaky gouache', { bristles: 70, aspect: 30, load: 45, pickup: 10, shades: 22, grain: 26, texture: 'tooth', textureScale: 100 });

  const water = add('Watercolor', { effect: 'watercolor', texture: 'tooth', pressure: 60 });
  water('water-round', 'Round wash', { flow: 45, pooling: 65, bleed: 12, grain: 40 });
  water('water-granular', 'Granulating wash', { flow: 50, pooling: 40, bleed: 20, grain: 90, textureScale: 120 });
  water('water-bloom', 'Wet bloom', { flow: 40, pooling: 80, bleed: 75, grain: 25 });
  water('water-fine', 'Fine wash liner', { flow: 70, tipSize: 45, pooling: 70, bleed: 6, grain: 20, taper: 1, pressure: 80 });

  const wash = add('Ink wash', { effect: 'watercolor', texture: 'tooth', pressure: 80 });
  wash('wash-pale', 'Pale ink wash', { flow: 28, pooling: 35, bleed: 30, grain: 30 });
  wash('wash-bleeding', 'Bleeding ink', { flow: 85, pooling: 20, bleed: 100, grain: 25 });
  wash('wash-split', 'Split hair ink', { ...led, effect: 'bristles', bristles: 60, load: 48, pickup: 0, shades: 12, grain: 10, flow: 90, pressure: 80, speed: 30, taper: 1 });

  const pastel = add('Pastels', { ...led, effect: 'bristles', texture: 'tooth', pickup: 12, load: 100 });
  pastel('pastel-soft', 'Soft pastel stick', { bristles: 90, aspect: 45, shades: 18, grain: 47, textureScale: 75, flow: 85 });
  pastel('pastel-hard', 'Hard pastel edge', { bristles: 70, aspect: 12, tipSize: 70, shades: 10, grain: 52, textureScale: 70, pickup: 0 });
  pastel('pastel-oil', 'Oil pastel', { effect: 'thick', relief: 25, bristles: 60, aspect: 60, shades: 25, grain: 30, textureScale: 110, pickup: 30 });

  const sponge = add('Sponges', { pressure: 0, turn: 'random', texture: 'tooth', textureLock: 'tip' });
  sponge('sponge-sea', 'Sea sponge', { tip: 'splat', spacing: 30, sizeVary: 20, scatter: 20, flow: 90, flowVary: 30, grain: 36, textureScale: 190 });
  sponge('sponge-fine', 'Fine sponge', { hardness: 65, spacing: 24, sizeVary: 25, flow: 75, flowVary: 45, grain: 52, textureScale: 90 });
  sponge('sponge-kitchen', 'Cut sponge', { tip: 'square', turn: 'fixed', spacing: 88, angleVary: 8, flow: 85, grain: 46, texture: 'pits', textureScale: 110 });

  const knife = add('Palette knives', { ...led, effect: 'thick', aspect: 5, pressure: 10, shades: 12 });
  knife('knife-spread', 'Spreading knife', { relief: 45, bristles: 26, load: 80, pickup: 45 });
  knife('knife-edge', 'Knife edge', { relief: 75, bristles: 11, tipSize: 35, load: 70, pickup: 20 });
  knife('knife-scrape', 'Scraping knife', { relief: 30, bristles: 30, load: 42, pickup: 80, grain: 38, texture: 'weave', textureScale: 150 });

  const particles = add('Particles', { effect: 'particles', pressure: 0 });
  particles('particle-silk', 'Silk current', { motion: 'flow', trails: 55, trail: 80, force: 50, tipSize: 3, scatter: 60, flow: 30, shades: 60 });
  particles('particle-plume', 'Curling plume', { motion: 'flow', trails: 36, trail: 55, force: 85, tipSize: 8, scatter: 30, flow: 22, shades: 50, sizeVary: 60 });
  particles('particle-fountain', 'Falling sparks', { motion: 'fall', trails: 26, trail: 60, force: 60, tipSize: 4, scatter: 40, flow: 85, shades: 70, sizeVary: 60 });
  particles('particle-drips', 'Running drips', { motion: 'fall', trails: 9, trail: 70, force: 12, tipSize: 14, scatter: 90, flow: 70, shades: 30, sizeVary: 70 });
  particles('particle-spring', 'Spring ribbons', { motion: 'spring', trails: 26, trail: 70, force: 25, tipSize: 3, scatter: 70, flow: 60, shades: 60 });
  particles('particle-orbit', 'Loose coils', { motion: 'spring', trails: 5, trail: 80, force: 60, tipSize: 5, scatter: 80, flow: 75, shades: 70, sizeVary: 40 });

  const blender = add('Blenders', { ...led, effect: 'bristles', load: 0, pickup: 100, shades: 0, pressure: 20 });
  blender('blend-bristle', 'Bristle blender', { bristles: 60, flow: 85 });
  blender('blend-soft', 'Soft fan blender', { bristles: 150, aspect: 30, flow: 35 });
  blender('blend-thick', 'Ridged blender', { effect: 'thick', relief: 35, bristles: 45, flow: 90 });

  const warp = add('Warp', { effect: 'warp', hardness: 0, pressure: 0 });
  warp('warp-push', 'Push', { warp: 'push', flow: 85 });
  warp('warp-pinch', 'Pinch', { warp: 'pinch', flow: 50 });
  warp('warp-bulge', 'Bulge', { warp: 'bulge', flow: 50 });
  warp('warp-twirl', 'Twirl', { warp: 'twirl', flow: 60 });

  const photo = add('Photo', { hardness: 0, pressure: 60 });
  photo('photo-dodge', 'Dodge', { effect: 'dodge', flow: 22 });
  photo('photo-burn', 'Burn', { effect: 'burn', flow: 25 });
  photo('photo-shadows', 'Open shadows', { effect: 'dodge', tones: 'shadows', flow: 35 });
  photo('photo-highlights', 'Tame highlights', { effect: 'burn', tones: 'highlights', flow: 30 });
  return all;
}
