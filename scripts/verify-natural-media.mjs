// Natural media brushes: what each behavior does to the paint, and the promises every stroke keeps.
export async function verifyNaturalMedia(page, check) {
  const result = await page.evaluate(async () => {
    const { SJ_BRUSHES, createSjStroke, normalizeBrush, symmetryMatrices, searchBrushes, BRUSH_FIELDS } = await import('/src/sj-brushes.js');
    const { MEDIA_EFFECTS } = await import('/src/natural-media.js'), effects = MEDIA_EFFECTS.map(([id]) => id);
    const presets = SJ_BRUSHES.filter(b => effects.includes(b.effect)), brush = id => SJ_BRUSHES.find(b => b.id === id);
    const surface = (width = 300, height = 160, fill) => { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; const c = canvas.getContext('2d', { willReadFrequently: true }); if (fill) { c.fillStyle = fill; c.fillRect(0, 0, width, height); } return c; };
    const pixels = c => c.getImageData(0, 0, c.canvas.width, c.canvas.height).data;
    const line = (from, to, moves = 30, pressure = .5) => Array.from({ length: moves + 1 }, (_, i) => { const t = i / moves; return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, pressure, t * 400]; });
    const draw = (c, settings, points, options) => { const stroke = createSjStroke(c, settings, { color: '#c03020', size: 50, seed: 7, cloneFrom: { dx: 25, dy: 10 }, ...options }); for (const p of points) stroke.move(...p); stroke.end(); return pixels(c); };
    const light = (data, i) => data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11;
    const region = (data, width, left, top, right, bottom, read) => { const values = []; for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) values.push(read(data, (y * width + x) * 4)); return values; };
    const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length, spread = values => { const m = mean(values); return Math.sqrt(mean(values.map(v => (v - m) ** 2))); };
    const alpha = (data, i) => data[i + 3];
    const base = { turn: 'follow', angle: 90, pressure: 0, pickup: 0, load: 100, shades: 0 };

    // Thick paint: a ridge is lit on its upper left and dark on its lower right, and a second pass makes the paint higher.
    const lone = { ...base, effect: 'thick', relief: 80, bristles: 3 };
    const slanted = draw(surface(300, 300, '#ffffff'), lone, line([60, 240], [240, 60]), { color: '#808080' });
    const faces = { lit: 0, dark: 0, right: 0, wrong: 0 };
    for (let y = 100; y < 200; y++) for (let x = 100; x < 200; x++) { const at = (y * 300 + x) * 4, v = light(slanted, at), ahead = light(slanted, at + 301 * 4 * 3); if (v > 150 && v < 250) faces.lit++; if (v < 100) faces.dark++; if (v > 150 && v < 250 && ahead < v) faces.right++; else if (v < 100 && ahead < v - 20) faces.wrong++; }
    const ridges = (points, settings) => spread(region(draw(surface(), { ...base, effect: 'thick', relief: 50, bristles: 30, ...settings }, points, { color: '#808080' }), 300, 100, 68, 200, 92, light));
    const pile = { flat: ridges(line([40, 80], [260, 80]), { relief: 0 }), once: ridges(line([40, 80], [260, 80])), twice: ridges([...line([40, 80], [260, 80]), ...line([260, 80], [40, 80]).slice(1)]) };
    const dry = surface(); draw(dry, { ...base, effect: 'thick', relief: 90, bristles: 12 }, line([150, 10], [150, 150]), { color: '#808080' }); const before = pixels(dry);
    const over = draw(dry, { ...base, effect: 'thick', relief: 20, bristles: 60 }, line([40, 80], [260, 80]), { color: '#606060', size: 30 });
    pile.old = mean([0, 1, 2, 3, 4, 5].map(n => spread(region(over, 300, 128, 72 + n * 2, 172, 73 + n * 2, light)))); pile.clean = mean([0, 1, 2, 3, 4, 5].map(n => spread(region(over, 300, 60, 72 + n * 2, 104, 73 + n * 2, light)))); pile.seen = before.some(v => v);

    // Bristles: shades across the stroke, color picked up and carried on, and paint that runs out.
    const hairs = draw(surface(), { ...base, effect: 'bristles', bristles: 40, shades: 80 }, line([40, 80], [260, 80])), shade = new Set(); for (let y = 60; y < 100; y++) shade.add(light(hairs, (y * 300 + 150) * 4) | 0);
    const red = surface(600, 120); red.fillStyle = '#00ff00'; red.fillRect(60, 0, 80, 120);
    const carried = draw(red, { ...base, effect: 'bristles', pickup: 80, bristles: 60 }, line([20, 60], [560, 60], 80), { color: '#ff0000' }), greenAt = x => mean(region(carried, 600, x, 50, x + 6, 70, (d, i) => d[i + 1]));
    const short = draw(surface(900, 100), { ...base, effect: 'bristles', load: 35, bristles: 50 }, line([40, 50], [860, 50], 120)), covered = (x, data = short, w = 900, top = 30, bottom = 70) => mean(region(data, w, x, top, x + 40, bottom, alpha)) / 255;
    const press = p => mean(region(draw(surface(), { ...base, pressure: 30, effect: 'bristles', bristles: 50 }, line([40, 80], [260, 80], 30, p)), 300, 100, 50, 200, 110, alpha));
    const blendSource = () => { const c = surface(); c.fillStyle = '#0000ff'; c.fillRect(0, 0, 120, 160); c.fillStyle = '#ffff00'; c.fillRect(120, 0, 180, 160); return c; };
    const blended = draw(blendSource(), brush('blend-bristle'), line([60, 80], [200, 80]));
    const bristles = { shades: shade.size, green: [greenAt(30), greenAt(180), greenAt(500)], covered: [covered(80), covered(780)], press: [press(.05), press(1)], dragged: mean(region(blended, 300, 124, 70, 134, 90, (d, i) => d[i + 2])), own: region(blended, 300, 100, 60, 200, 100, (d, i) => d[i] > d[i + 1] + 12 ? 1 : 0).some(Boolean) };

    // Watercolor: dark edge, grain, and a crossing that shows both strokes.
    const wash = { effect: 'watercolor', pressure: 0, flow: 45, bleed: 0, pooling: 80, texture: 'tooth' }, sheet = () => surface(300, 160, '#ffffff');
    const washed = draw(sheet(), wash, line([50, 80], [250, 80])), rowLight = y => mean(region(washed, 300, 100, y, 200, y + 1, light)), rows = Array.from({ length: 40 }, (_, i) => rowLight(48 + i));
    const smoothWash = spread(region(washed, 300, 100, 72, 200, 88, light)), grainy = spread(region(draw(sheet(), { ...wash, grain: 80 }, line([50, 80], [250, 80])), 300, 100, 72, 200, 88, light));
    const crossed = sheet(); draw(crossed, wash, line([50, 80], [250, 80]), { color: '#e0b020' }); const both = draw(crossed, wash, line([150, 5], [150, 155]), { color: '#2060c0' });
    const patch = (x, y) => mean(region(both, 300, x - 8, y - 8, x + 8, y + 8, light));
    const water = { edge: Math.min(...rows.slice(0, 20)), middle: mean(rows.slice(28, 36)), smoothWash, grainy, cross: patch(150, 80), one: patch(80, 80), two: patch(150, 25) };

    // Particles: each kind leaves the brush in its own way, and the same seed paints the same trails.
    const fly = (motion, options) => draw(surface(400, 400), { effect: 'particles', motion, trails: 40, trail: 60, force: 60, tipSize: 5, scatter: motion === 'spring' ? 140 : 20, flow: 80, pressure: 0 }, line([100, 150], [300, 150], 50), { color: '#000000', ...options });
    const middle = data => { let sum = 0, weight = 0; for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) { const a = data[(y * 400 + x) * 4 + 3]; sum += a * y; weight += a; } return sum / weight; };
    const outside = data => region(data, 400, 0, 0, 400, 120, alpha).concat(region(data, 400, 0, 180, 400, 400, alpha)).filter(a => a > 20).length;
    const kinds = ['flow', 'fall', 'spring'].map(kind => fly(kind)), particles = { middle: kinds.map(middle), outside: kinds.map(outside), repeat: fly('flow').join() === kinds[0].join(), other: fly('flow', { seed: 8 }).join() !== kinds[0].join() };
    const held = surface(), loose = createSjStroke(held, brush('particle-silk'), { color: '#000000', size: 50, seed: 2 }); for (const p of line([60, 80], [240, 80])) loose.move(...p); loose.end();
    const done = pixels(held).join(); loose.move(100, 20); loose.flush(); loose.end(); await new Promise(resolve => setTimeout(resolve, 60)); particles.still = pixels(held).join() === done;

    // Dripping: the painted line stays, and drops run down from it to different depths, each ending in a wider bead.
    const wetLine = draw(surface(400, 400), { ...brush('particle-drips'), sizeVary: 0 }, line([60, 80], [340, 80], 50), { color: '#000000', size: 60 }), wide = y => region(wetLine, 400, 0, y, 400, y + 1, alpha).filter(a => a > 128).length;
    const drops = []; for (let x = 0; x < 400; x++) { let y = 399; while (y >= 0 && wetLine[(y * 400 + x) * 4 + 3] < 128) y--; drops.push(y); }
    const tips = drops.map((y, x) => [x, y]).filter(([x, y]) => y > 125 && y === Math.max(...drops.slice(Math.max(0, x - 8), x + 9)) && drops[x - 1] !== y), across = (x, y) => { let from = x, to = x; while (wetLine[(y * 400 + from) * 4 + 3] > 128) from--; while (wetLine[(y * 400 + to) * 4 + 3] > 128) to++; return to - from; };
    const drips = { band: region(wetLine, 400, 60, 70, 340, 90, alpha).every(a => a === 255), above: region(wetLine, 400, 0, 0, 400, 55, alpha).every(a => a === 0), tips: tips.length, depths: new Set(tips.map(([, y]) => y >> 2)).size, beads: tips.filter(([x, y]) => across(x, y - 4) > across(x, y - 20)).length, ink: wide(80) };

    // Every particle asks for its color once. A tiny brush must not let go of hundreds per pixel, and a huge one not of thousands.
    const { createParticles } = await import('/src/media-particles.js'), release = (settings, size, length) => { let count = 0;
      const medium = createParticles({ brush: normalizeBrush({ ...brush('particle-silk'), ...settings }), size, opacity: 1, random: () => Math.random, ink: () => { count++; return [0, 0, 0]; } });
      const painter = medium.begin({ each() {}, touch() {} }, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, grow: 1, flip: 1 }); for (let x = 0; x <= length; x += medium.spacing) painter.step({ x, y: 0, direction: 0, travel: x, moved: x ? medium.spacing : 0, pressure: 1, scale: 1 }); painter.lift({ x: length, y: 0 }); return count / length; };
    const released = { tiny: Math.max(...['flow', 'fall', 'drip'].map(motion => release({ motion, trails: 100 }, 1, 300))), silk: release({}, 1, 300), huge: release({ trails: 100, trail: 100, tipSize: 100 }, 500, 1500) * 1500 };

    // Warp: a smooth picture stays smooth, and paint moves the way the brush says.
    const ramp = () => { const c = surface(), g = c.createLinearGradient(0, 0, 300, 0); g.addColorStop(0, '#000000'); g.addColorStop(1, '#ffffff'); c.fillStyle = g; c.fillRect(0, 0, 300, 160); return c; };
    const warp = { effect: 'warp', hardness: 0, pressure: 0, flow: 100 }, dotted = () => { const c = surface(300, 160, '#ffffff'); c.fillStyle = '#000000'; c.beginPath(); c.arc(150, 80, 12, 0, 7); c.fill(); return c; };
    const ink = data => region(data, 300, 0, 0, 300, 160, light).filter(v => v < 128).length, jiggle = [...line([150, 80], [152, 80], 2), ...line([152, 80], [150, 80], 2).slice(1)];
    const flow = draw(ramp(), { ...warp, warp: 'push' }, [...line([80, 80], [220, 80]), ...line([220, 80], [80, 60]).slice(1)], { size: 80 });
    let tear = 0, seethrough = 0; for (let y = 0; y < 160; y++) for (let x = 0; x < 299; x++) { const at = (y * 300 + x) * 4; if (flow[at + 3] < 255) seethrough++; if (y < 159) tear = Math.max(tear, Math.abs(flow[at] - flow[at + 1200])); }
    const striped = () => { const c = surface(300, 160, '#ffffff'); c.fillStyle = '#000000'; c.fillRect(146, 0, 8, 160); return c; }, spin = kind => { const data = draw(striped(), { ...warp, warp: kind }, jiggle, { size: 100 }); let x = 0, n = 0; for (let i = 130; i < 170; i++) if (light(data, (60 * 300 + i) * 4) < 128) { x += i; n++; } return x / n; };
    const pushed = draw(striped(), { ...warp, warp: 'push' }, line([150, 80], [180, 80]), { size: 60 });
    const warps = { dot: ink(pixels(dotted())), pinch: ink(draw(dotted(), { ...warp, warp: 'pinch' }, jiggle, { size: 100 })), bulge: ink(draw(dotted(), { ...warp, warp: 'bulge' }, jiggle, { size: 100 })), twirl: spin('twirl'), untwirl: spin('untwirl'), tear, seethrough,
      push: [light(pushed, (80 * 300 + 150) * 4), Math.min(...region(pushed, 300, 165, 80, 185, 81, light)), light(pushed, (20 * 300 + 150) * 4)] };

    // Dodge and burn: lighter and darker in the same hue, see-through pixels left alone.
    const hue = ([r, g, b]) => { const high = Math.max(r, g, b), low = Math.min(r, g, b), d = high - low; return d ? 60 * (high === r ? (g - b) / d : high === g ? 2 + (b - r) / d : 4 + (r - g) / d) : 0; };
    const colors = ['#8a4a2a', '#2a6a9a', '#4a8a3a', '#9a3a8a'], tone = (effect, tones = 'all', list = colors) => { const c = surface(); list.forEach((v, i) => { c.fillStyle = v; c.fillRect(i * 60 + 30, 20, 60, 120); }); const old = pixels(c), next = draw(c, { effect, tones, hardness: 50, flow: 60, pressure: 0 }, line([10, 80], [290, 80]));
      return { colors: list.map((_, i) => { const at = (80 * 300 + i * 60 + 60) * 4, a = [...old.slice(at, at + 3)], b = [...next.slice(at, at + 3)]; return { change: light(b, 0) - light(a, 0), hue: Math.abs(hue(b) - hue(a)) }; }), empty: next[(80 * 300 + 12) * 4 + 3] }; };
    const grays = ['#202020', '#808080', '#e8e8e8'], tones = { dodge: tone('dodge'), burn: tone('burn'), shadows: tone('dodge', 'shadows', grays), highlights: tone('burn', 'highlights', grays) };

    // What every natural media preset keeps to: number of pointer events, see-through edges, symmetry.
    const events = {}, fringes = {}, uneven = {};
    for (const preset of presets) {
      const picture = () => { const c = surface(); c.fillStyle = '#4080c0'; c.fillRect(60, 0, 60, 160); c.fillStyle = '#f0e0c0'; c.fillRect(90, 0, 30, 160); c.fillStyle = '#c04020'; c.fillRect(150, 30, 50, 130); return c; };
      const [few, many] = [4, 200].map(moves => draw(picture(), preset, line([40, 60], [260, 100], moves)));
      let off = 0, changed = 0; const blank = pixels(picture()); for (let i = 0; i < few.length; i += 4) { if ([0, 1, 2, 3].some(n => few[i + n] !== blank[i + n])) changed++; if ([0, 1, 2, 3].some(n => Math.abs(few[i + n] - many[i + n]) > 24)) off++; }
      events[preset.id] = changed ? off / changed : 1;
      // Red paint over a red square on an empty layer can only leave red, however see-through.
      const c = surface(); c.fillStyle = 'rgba(255,0,0,.9)'; c.beginPath(); c.arc(150, 80, 50, 0, 7); c.fill();
      const plain = draw(c, { ...preset, shades: 0, relief: 0, hueVary: 0 }, line([40, 80], [260, 80]), { color: '#ff0000', secondaryColor: '#ff0000' }); let worst = 0;
      if (preset.effect !== 'burn') for (let i = 0; i < plain.length; i += 4) if (plain[i + 3] > 24) worst = Math.max(worst, 255 - plain[i], preset.effect === 'dodge' ? 0 : Math.max(plain[i + 1], plain[i + 2]));
      fringes[preset.id] = worst;
      const twin = surface(); twin.fillStyle = '#808080'; twin.fillRect(90, 50, 120, 60); const copies = draw(twin, { ...preset, grain: 0, relief: 0 }, line([40, 60], [130, 100]), { mirrors: symmetryMatrices('vertical', 300, 160), size: 30 }); let left = 0, right = 0, apart = 0;
      for (let y = 0; y < 160; y++) for (let x = 0; x < 150; x++) { const a = copies[(y * 300 + x) * 4 + 3], b = copies[(y * 300 + 299 - x) * 4 + 3]; left += a; right += b; if (Math.abs(a - b) > 48) apart++; }
      uneven[preset.id] = preset.effect === 'watercolor' ? Math.abs(left / right - 1) < .06 ? 0 : 999 : apart;
    }
    const plain = { id: 'custom-9', label: 'Old', tip: 'leaf', effect: 'smudge', spacing: 33, grain: 12, texture: 'stone' }, loaded = normalizeBrush(plain);
    return { faces, pile, bristles, water, particles, drips, released, warps, tones, events, fringes, uneven, count: SJ_BRUSHES.filter(b => /^(thick|oil|acrylic|gouache|water|wash|pastel|sponge|knife|particle|blend|warp|photo)-/.test(b.id)).length,
      search: presets.filter(b => !searchBrushes(SJ_BRUSHES, `${b.label} ${b.group}`).includes(b)).map(b => b.id), found: ['impasto', 'liquify', 'sumi', 'motion'].map(word => searchBrushes(SJ_BRUSHES, word).length),
      old: Object.keys(plain).every(key => loaded[key] === plain[key] || key === 'group'), used: effects.filter(effect => !presets.some(b => b.effect === effect)), fields: BRUSH_FIELDS.length };
  });
  const { faces, pile, bristles, water, particles, drips, warps, tones } = result, most = values => Math.max(...Object.values(values)), over = (values, limit) => Object.entries(values).filter(([, v]) => !(v <= limit));
  check('thick paint has ridges lit from the upper left that a second pass raises', faces.lit > 100 && faces.dark > 100 && faces.wrong < faces.right * .05 && pile.flat < 1 && pile.once > 8 && pile.twice > pile.once * 1.1, { faces, pile });
  check('thick paint laid over dry ridges shows them', pile.old > pile.clean * 1.5, pile);
  check('bristles have separate shades, carry picked up color on, run dry and spread when pressed', bristles.shades > 12 && bristles.green[0] < 5 && bristles.green[1] > 30 && bristles.green[2] < bristles.green[1] * .5 && bristles.covered[0] > .8 && bristles.covered[1] < .4 && bristles.press[1] > bristles.press[0] * 1.3, bristles);
  check('a blender drags the paint it finds and adds none', bristles.dragged > 30 && !bristles.own, bristles);
  check('watercolor pools at its edge, settles into grain and stays transparent at a crossing', water.edge < water.middle - 15 && water.grainy > water.smoothWash * 1.5 && water.cross < Math.min(water.one, water.two) - 10 && water.cross > 25, water);
  check('flowing, falling and springing particles travel outside the brush, fall down and repeat from a seed', particles.outside.every(v => v > 150) && particles.middle[1] > particles.middle[0] + 20 && Math.abs(particles.middle[2] - 150) < 25 && particles.repeat && particles.other, particles);
  check('drips leave the painted line whole and run down from it to different depths, each ending in a bead', drips.band && drips.above && drips.tips >= 5 && drips.depths >= 4 && drips.beads >= drips.tips * .7, drips);
  check('a tiny or huge particle brush lets go of a limited number of particles', result.released.tiny < 10 && result.released.silk > 1 && result.released.huge < 100, result.released);
  check('particles have landed when the stroke ends', particles.still);
  check('warp pinches, bulges, twirls and pushes without tearing a smooth picture', warps.pinch < warps.dot * .8 && warps.bulge > warps.dot * 1.2 && warps.twirl > 152 && warps.untwirl < 148 && warps.tear < 40 && warps.seethrough === 0 && warps.push[0] > 200 && warps.push[1] < 100 && warps.push[2] < 10, warps);
  check('dodge lightens and burn darkens without changing the hue', tones.dodge.colors.every(c => c.change > 12 && c.hue < 3) && tones.burn.colors.every(c => c.change < -12 && c.hue < 3) && tones.dodge.empty === 0 && tones.burn.empty === 0, tones);
  check('dodge and burn can keep to shadows or highlights', tones.shadows.colors[0].change > 4 && tones.shadows.colors[2].change < 1 && tones.highlights.colors[2].change < -12 && tones.highlights.colors[0].change > -1, tones);
  check('a natural media stroke looks the same however many pointer events report it', over(result.events, .03).length === 0, over(result.events, .03));
  check('natural media leave no dark or colored fringe on a see-through layer', over(result.fringes, 14).length === 0, over(result.fringes, 14));
  check('natural media paint mirrored copies', over(result.uneven, 40).length === 0, over(result.uneven, 40));
  check('about forty natural media presets cover every behavior and can be found by name, group and subject', result.count >= 40 && result.used.length === 0 && result.search.length === 0 && result.found.every(Boolean), { count: result.count, used: result.used, search: result.search, found: result.found, most: most(result.events) });
  check('custom brushes saved before natural media load unchanged', result.old);
  await verifyInEditor(page, check);
}

/** Undo, canceling, alpha lock and masks belong to the editor, so these strokes go through it. */
async function verifyInEditor(page, check) {
  const ids = ['thick-bristle', 'oil-round', 'water-round', 'particle-silk', 'particle-spring', 'particle-drips', 'web-spider', 'curve-bent-ribbon', 'shape-outlined-panes', 'shape-speed-boxes', 'grid-crossing-fans', 'warp-twirl', 'photo-dodge', 'photo-burn', 'tone-color-glaze', 'tone-poster', 'mixer-mosaic', 'mixer-water-fringe'];
  const result = await page.evaluate(async ids => {
    const { doc, state } = paintApp, overlay = document.querySelector('#overlay'), kept = { ...state }, own = ['setPointerCapture', 'releasePointerCapture', 'hasPointerCapture'];
    overlay.setPointerCapture = overlay.releasePointerCapture = () => {}; overlay.hasPointerCapture = () => false;
    const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const send = (type, x, y) => { const r = overlay.getBoundingClientRect(); overlay.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'pen', pressure: .6, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x * state.zoom, clientY: r.top + y * state.zoom })); };
    const shot = (c = doc.activeLayer.canvas) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.join(), alphas = () => { const d = doc.activeLayer.canvas.getContext('2d').getImageData(0, 0, 240, 160).data; return d.filter((_, i) => i % 4 === 3).join(); };
    const wrong = [];
    try {
      paintApp.setZoom(1); state.tool = 'sj-brush'; state.size = 40; state.primary = '#205090'; state.sjStabilizer = 5;
      for (const symmetry of ['off', 'both']) for (const id of ids) {
        doc.newDocument(240, 160); doc.addLayer(); doc.begin('Picture'); const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#c08040'; c.fillRect(40, 30, 80, 90); c.fillStyle = 'rgba(40,120,60,.5)'; c.fillRect(120, 50, 70, 60); doc.commit();
        state.sjBrush = id; state.sjSymmetry = symmetry; const start = shot(), steps = doc._undo.length;
        send('pointerdown', 50, 60); for (let i = 1; i <= 8; i++) { send('pointermove', 50 + i * 14, 60 + i * 5); if (i === 4) await frame(); }
        send('pointercancel', 160, 100); await frame();
        if (shot() !== start || doc._undo.length !== steps) wrong.push(`${id} ${symmetry} leaves a trace when canceled`);
        send('pointerdown', 50, 60); for (let i = 1; i <= 8; i++) { send('pointermove', 50 + i * 14, 60 + i * 5); if (i === 4) await frame(); }
        send('pointerup', 162, 100); const done = shot(); await frame();
        if (shot() !== done) wrong.push(`${id} ${symmetry} paints after the end`);
        if (done === start || doc._undo.length !== steps + 1) wrong.push(`${id} ${symmetry} is not one step`);
        doc.undo(); if (shot() !== start) wrong.push(`${id} ${symmetry} undo`); doc.redo(); if (shot() !== done) wrong.push(`${id} ${symmetry} redo`); doc.undo();
        doc.setLayer(doc.activeLayerId, { lockAlpha: true }); const cover = alphas();
        send('pointerdown', 50, 60); send('pointermove', 110, 80); send('pointermove', 170, 95); send('pointerup', 170, 95);
        if (alphas() !== cover || shot() === start) wrong.push(`${id} ${symmetry} alpha lock`);
      }
      state.sjSymmetry = 'off'; const unmasked = [];
      for (const id of ['thick-bristle', 'web-spider', 'shape-filled-loops', 'grid-crossing-fans']) {
        state.sjBrush = id; doc.newDocument(240, 160); doc.addLayer(); doc.addLayerMask(); doc.maskEditing = true;
        const layer = shot(), old = shot(doc.activeLayer.mask), onMask = doc.paintCanvas === doc.activeLayer.mask;
        send('pointerdown', 50, 60); send('pointermove', 110, 70); send('pointermove', 150, 110); send('pointerup', 150, 110);
        if (!onMask || shot() !== layer || shot(doc.activeLayer.mask) === old) unmasked.push(id);
      }
      return { wrong, unmasked };
    } finally { for (const name of own) delete overlay[name]; Object.assign(state, kept); }
  }, ids);
  check('a natural media stroke is one Undo, leaves nothing when canceled, and respects alpha lock, with and without symmetry', result.wrong.length === 0, result.wrong);
  check('natural media paint on a layer mask', result.unmasked.length === 0, result.unmasked);
}
