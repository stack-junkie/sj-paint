// Brush textures: no repeats, a new place on every pass, pen handling, textures that follow the stroke.
export async function verifyBrushTextures(page, check) {
  const result = await page.evaluate(async () => {
    const { SJ_BRUSHES, BRUSH_TEXTURES, createSjStroke, normalizeBrush, symmetryMatrices, changesPaint } = await import('/src/sj-brushes.js'), sample = (await import('/scripts/brush-sample.mjs')).brushSample(SJ_BRUSHES);
    const { textureFor } = await import('/src/brush-textures.js');
    const brush = id => SJ_BRUSHES.find(b => b.id === id);
    const surface = (width, height) => { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas.getContext('2d', { willReadFrequently: true }); };
    const line = (from, to, moves, pressure = .5, speed) => Array.from({ length: moves + 1 }, (_, i) => { const t = i / moves, x = from[0] + (to[0] - from[0]) * t, y = from[1] + (to[1] - from[1]) * t;
      return [x, y, pressure, speed ? t * Math.hypot(to[0] - from[0], to[1] - from[1]) / speed : undefined]; });
    const draw = (c, settings, points, options) => { const stroke = createSjStroke(c, settings, { color: '#000000', size: 60, seed: 5, ...options }); for (const point of points) stroke.move(...point); stroke.end(); };
    const alpha = c => { const { width, height } = c.canvas, data = c.getImageData(0, 0, width, height).data; return Float32Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]); };
    // A hard square stroke wide enough to fill the whole canvas, so only the texture shows.
    const flat = { tip: 'square', spacing: 5, pressure: 0 };
    const sheet = (settings, width = 400, height = 300) => { const c = surface(width, height); draw(c, { ...flat, ...settings }, line([width / 2 - 30, height / 2], [width / 2 + 30, height / 2], 4), { size: Math.max(width, height) * 1.3 }); return alpha(c); };
    const removed = values => 1 - values.reduce((sum, v) => sum + v, 0) / values.length / 255;
    // 1 when the picture equals itself moved by (dx, dy), about 0 when the two are unrelated.
    const likeness = (values, width, dx, dy) => { let n = 0, a = 0, b = 0, ab = 0, aa = 0, bb = 0; const height = values.length / width;
      for (let y = 0; y < height - dy; y++) for (let x = 0; x < width - dx; x++) { const p = values[y * width + x], q = values[(y + dy) * width + x + dx]; n++; a += p; b += q; ab += p * q; aa += p * p; bb += q * q; }
      return (ab / n - a / n * b / n) / Math.sqrt((aa / n - (a / n) ** 2) * (bb / n - (b / n) ** 2)); };

    const repeats = {};
    for (const texture of ['dots', 'cloud', 'fiber', 'crackle', 'stone', 'wood', 'cork', 'pits', 'plaster', 'contour', 'carve']) {
      const values = sheet({ texture, grain: 50 }), tile = texture === 'dots' ? 96 : 128;
      repeats[texture] = Math.max(likeness(values, 400, tile, 0), likeness(values, 400, 0, tile), likeness(values, 400, tile, tile));
    }
    const wear = {};
    for (const texture of ['brick', 'denim', 'news', 'broken']) { const values = sheet({ texture, grain: 50 }); let changed = 0; for (let y = 0; y < 300; y++) for (let x = 0; x < 272; x++) if (values[y * 400 + x] !== values[y * 400 + x + 128]) changed++; wear[texture] = changed / (300 * 272); }
    const grid = {};
    for (const texture of ['halftone', 'basket', 'checker', 'ordered', 'cluster']) grid[texture] = likeness(sheet({ texture, grain: 50 }), 400, 16, 0);

    const events = {};
    for (const id of ['cracked-paint', 'storm-cloud', 'stone', 'canvas-paint', 'streaky-brush', 'surface-brick', 'knife'].map(id => id === 'knife' ? 'mark-knife' : id)) {
      const [few, many] = [5, 200].map(moves => { const c = surface(300, 120); draw(c, brush(id), line([50, 50], [250, 70], moves)); return alpha(c); });
      let off = 0, inked = 0; for (let i = 0; i < few.length; i++) { if (few[i] || many[i]) inked++; if (Math.abs(few[i] - many[i]) > 24) off++; }
      events[id] = off / inked;
    }

    // The share of the textured area still bare in the middle of the canvas, and the paths that go over it.
    const organic = ['dots', 'tooth', 'cloud', 'fiber', 'crackle', 'stone', 'weave', 'wood', 'cork', 'pits', 'plaster', 'contour', 'carve', 'etch'], regular = BRUSH_TEXTURES.map(([id]) => id).filter(id => !organic.includes(id));
    const bare = (c, [left, top, right, bottom] = [100, 90, 300, 150]) => { const data = c.getImageData(left, top, right - left, bottom - top).data; let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] < 64) n++; return n / (data.length / 4); };
    const over = [[60, 120], [340, 120]], scrubbed = turns => Array.from({ length: turns }, (_, i) => line(over[i % 2], over[(i + 1) % 2], 24).slice(i ? 1 : 0)).flat();
    const painted = (settings, lists, size = 80) => { const c = surface(400, 240); lists.forEach((points, i) => draw(c, settings, points, { size, seed: `place ${i}` })); return c; };
    const fills = {}, steady = {}, places = {};
    for (const texture of organic) {
      const settings = { ...flat, texture, grain: 50 }, one = bare(painted(settings, [scrubbed(1)]));
      fills[texture] = [one, bare(painted(settings, Array.from({ length: 8 }, () => scrubbed(1)))), bare(painted(settings, [scrubbed(8)]))];
      const [first, second, again] = [1, 2, 1].map(seed => { const c = surface(300, 200); draw(c, settings, line([120, 100], [180, 100], 4), { size: 400, seed }); return alpha(c); });
      places[texture] = { likeness: likeness(Float32Array.from([...first, ...second]), 300, 0, 200), same: first.every((v, i) => v === again[i]), shares: [removed(first), removed(second)] };
    }
    // Whole and empty pixels stay as they are. A pixel on the edge of print is covered in part, so more strokes may only add paint to it.
    for (const texture of regular) {
      const settings = { ...flat, texture, grain: 50, textureLock: 'picture' }, once = alpha(painted(settings, [scrubbed(1)])), often = alpha(painted(settings, [scrubbed(1), scrubbed(1), scrubbed(3)]));
      steady[texture] = once.filter((v, i) => Math.floor(i / 400) > 85 && Math.floor(i / 400) < 155 && i % 400 > 70 && i % 400 < 330 && (v === 0 || v === 255 ? v !== often[i] : v > often[i])).length;
    }
    // Printed patterns have edges that cover pixels in part, at any scale and angle. Pixel patterns only have whole ones.
    const edges = {};
    for (const texture of ['halftone', 'bands', 'hatch', 'news', 'quilt', 'herring', 'koi', 'knit', 'basket', 'brick', 'ordered', 'cluster', 'checker', 'bevel', 'broken', 'dots']) {
      const values = sheet({ texture, grain: 50, textureScale: 400, textureAngle: 20, textureLock: 'picture' }); edges[texture] = values.filter(v => v > 25 && v < 230).length / values.length;
    }
    // The width of every line of a screen turned by 20 degrees, in pixels of paint along a row of the picture.
    const ruled = sheet({ texture: 'bands', grain: 50, textureScale: 200, textureAngle: 20, textureLock: 'picture' }), widths = [];
    for (let y = 0; y < 300; y++) { let sum = 0, whole = false; for (let x = 0; x < 400; x++) { const v = ruled[y * 400 + x]; if (v) sum += v / 255; else { if (sum && whole) widths.push(sum); sum = 0; whole = true; } } }
    // How much of its paint the texture of a built-in brush that lays down paint takes away, after one stroke and after five over the same place.
    // A regular pattern fixed on the picture is left out: it lines up across strokes, so it never fills in.
    const lacking = {}, middle = (settings, strokes) => { const v = alpha(painted(settings, Array.from({ length: strokes }, () => scrubbed(1)))).filter((_, i) => i % 400 >= 100 && i % 400 < 300 && i / 400 >= 100 && i / 400 < 140); return v.reduce((a, b) => a + b, 0) / v.length; };
    for (const settings of sample) if (settings.grain > 0 && !changesPaint(settings) && !(settings.textureLock === 'picture' && regular.includes(settings.texture))) lacking[settings.id] = [1, 5].map(strokes => 1 - middle(settings, strokes) / middle({ ...settings, grain: 0 }, strokes));
    // One pass shows the surface a single huge stamp of the same stroke would show, whatever the path looks like.
    const bend = (from, to, n, at) => Array.from({ length: n + 1 }, (_, i) => [...at(from + (to - from) * i / n), .5]);
    const single = { straight: line([60, 150], [340, 150], 30), corner: [...line([80, 60], [280, 60], 20), ...line([280, 60], [280, 250], 20).slice(1)],
      wobble: bend(0, 1, 240, t => [60 + t * 280 + 3 * Math.sin(t * 251), 150 + 4 * Math.sin(t * 157)]), curve: bend(0, Math.PI, 60, a => [200 + 55 * Math.cos(a), 160 + 55 * Math.sin(a)]), wave: bend(0, 1, 120, t => [60 + t * 280, 150 + 40 * Math.sin(t * 8)]) }, seams = {};
    for (const texture of ['dots', 'cloud', 'crackle']) {
      const settings = { ...flat, tip: 'round', texture, grain: 50 }, all = surface(400, 300); draw(all, settings, [[200, 150, .5]], { size: 900 }); const whole = alpha(all);
      for (const [name, points] of Object.entries(single)) for (const spacing of [2, 12]) {
        const c = surface(400, 300), solid = surface(400, 300); draw(c, { ...settings, spacing }, points); draw(solid, { ...settings, spacing, grain: 0 }, points); const got = alpha(c), full = alpha(solid); let off = 0, inked = 0;
        for (let i = 0; i < got.length; i++) if (full[i] === 255) { inked++; if (Math.abs(got[i] - whole[i]) > 12) off++; }
        seams[`${texture} ${name} ${spacing}`] = off / inked;
      }
    }
    // Where passes meet, a soft texture has no step from one pixel to the next: rows back and forth, an acute corner, a loop and a spiral.
    const joins = { rows: [[120, 130], [480, 150], [120, 230], [480, 260], [120, 340]].flatMap((to, i, all) => i ? line(all[i - 1], to, 20).slice(i > 1 ? 1 : 0) : []), acute: [...line([120, 120], [470, 150], 20), ...line([470, 150], [160, 380], 20).slice(1)],
      loop: bend(0, Math.PI * 4, 120, a => [300 + 130 * Math.cos(a), 250 + 130 * Math.sin(a)]), spiral: bend(0, Math.PI * 8, 200, a => [300 + (10 + a * 5) * Math.cos(a), 250 + (10 + a * 5) * Math.sin(a)]) }, meets = {};
    for (const [name, points] of Object.entries({ once: line([120, 250], [480, 250], 20), ...joins })) { let worst = 0; for (const seed of [1, 2, 3]) {
      const settings = { ...flat, tip: 'round', texture: 'cloud', textureScale: 500, grain: 50 }, c = surface(600, 500), solid = surface(600, 500); draw(c, settings, points, { size: 150, seed }); draw(solid, { ...settings, grain: 0 }, points, { size: 150 }); const got = alpha(c), full = alpha(solid);
      for (let i = 600; i < got.length; i++) if (full[i] === 255) { if (full[i - 1] === 255) worst = Math.max(worst, Math.abs(got[i] - got[i - 1])); if (full[i - 600] === 255) worst = Math.max(worst, Math.abs(got[i] - got[i - 600])); } } meets[name] = worst; }

    // Rubbing one spot with strokes shorter than the brush is wide also fills it.
    const rub = bend(0, 1, 400, t => [200 + 34 * Math.sin(t * 100), 120]), rubbed = {}; for (const texture of ['dots', 'cloud', 'crackle']) rubbed[texture] = [bare(painted({ ...flat, texture, grain: 50 }, [[[200, 120, .5]]]), [185, 100, 215, 140]), bare(painted({ ...flat, texture, grain: 50 }, [rub]), [185, 100, 215, 140])];
    const media = {}; for (const id of ['pastel-soft', 'pastel-oil', 'gouache-streaked', 'water-granular', 'sponge-sea', 'cotton', 'streaky-brush']) media[id] = [[scrubbed(1)], Array.from({ length: 8 }, () => scrubbed(1)), [scrubbed(8)]].map(lists => { const v = alpha(painted(brush(id), lists)).filter((_, i) => i % 400 > 100 && i % 400 < 300 && i / 400 > 100 && i / 400 < 140), m = v.reduce((a, b) => a + b, 0) / v.length; return { bare: v.filter(a => a < 64).length / v.length, uneven: Math.sqrt(v.reduce((sum, a) => sum + (a - m) ** 2, 0) / v.length) / m }; });
    const pinnedMedia = ['brick', 'canvas'].map(texture => { const c = [1, 2].map(seed => { const s = surface(400, 240); draw(s, { ...brush('pastel-soft'), shades: 0, texture, textureScale: 100, textureLock: 'picture' }, line([60, 120], [340, 120], 24), { seed, size: 80 }); return alpha(s); }); return likeness(Float32Array.from([...c[0], ...c[1]]), 400, 0, 240); });

    // Paths that cross themselves, reported by few or many pointer events, and their mirrored copies.
    const zigzag = [[60, 50], [130, 60], [60, 75], [135, 90], [60, 105], [130, 120], [70, 150]], between = moves => zigzag.slice(1).flatMap((to, i) => line(zigzag[i], to, moves).slice(i ? 1 : 0)), repasses = {};
    for (const id of ['cotton', 'charcoal', 'cracked-paint', 'streaky-brush', 'pastel-soft', 'water-granular', 'sponge-sea']) {
      const [few, many] = [1, 40].map(moves => { const c = surface(300, 200); draw(c, brush(id), between(moves), { size: 50 }); return alpha(c); }); let off = 0, inked = 0; for (let i = 0; i < few.length; i++) { if (few[i] || many[i]) inked++; if (Math.abs(few[i] - many[i]) > 24) off++; }
      const twin = surface(300, 200); draw(twin, { ...brush(id), tip: id === 'sponge-sea' ? 'round' : brush(id).tip }, between(6), { size: 50, mirrors: symmetryMatrices('vertical', 300, 200) }); const both = alpha(twin); let apart = 0; for (let y = 0; y < 200; y++) for (let x = 0; x < 150; x++) if (Math.abs(both[y * 300 + x] - both[y * 300 + 299 - x]) > 48) apart++;
      repasses[id] = [off / inked, brush(id).effect === 'watercolor' ? 0 : apart / inked]; // The ragged edge of watercolor is not mirrored.
    }

    // Four and eight copies of a path that crosses itself and both axes. On an axis two copies are equally near.
    const crossing = bend(0, 1, 200, t => [150 + 100 * Math.cos(t * Math.PI * 6), 150 + 60 * Math.sin(t * Math.PI * 10)]), copies = {};
    for (const mode of ['both', 'kaleidoscope']) for (const id of ['charcoal', 'chalk', 'stone']) {
      const matrices = symmetryMatrices(mode, 300, 300), c = surface(300, 300); draw(c, brush(id), crossing, { size: 40, seed: 7, mirrors: matrices }); const values = alpha(c); let off = 0;
      for (const m of matrices) for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) if (Math.abs(values[y * 300 + x] - values[Math.round(m.b * (x + .5) + m.d * (y + .5) + m.f - .5) * 300 + Math.round(m.a * (x + .5) + m.c * (y + .5) + m.e - .5)]) > 48) off++;
      copies[`${mode} ${id}`] = off;
    }

    // Pixels of texture worked out for a pass over a long stroke and for the same pass over bare paper.
    const counted = textureFor('dots', 1), { level } = counted, work = {}; let pixels = 0; counted.level = (batch, count) => { pixels += count; level(batch, count); };
    for (const rows of [0, 10, 40]) {
      const c = surface(600, 600), stroke = createSjStroke(c, { ...flat, tip: 'round', grain: 50, texture: 'dots' }, { color: '#000000', size: 20, seed: 1 });
      for (let row = 0; row < rows; row++) for (const x of row % 2 ? [560, 300, 40] : [40, 300, 560]) stroke.move(x, 30 + row * 13, .5);
      const before = pixels; for (let i = 0; i <= 20; i++) stroke.move(300, 580 - i * 27, .5); stroke.end(); work[rows] = pixels - before;
    }
    counted.level = level;

    // A stamp of a texture that moves with the tip cuts its own paint and leaves the paint under it alone.
    const carried = { ...flat, tip: 'round', grain: 50, texture: 'stone', textureLock: 'tip', spacing: 30 }, steps = surface(400, 200), growing = createSjStroke(steps, carried, { color: '#000000', size: 100, seed: 3 }); let lost = 0, earlier;
    for (let x = 80; x <= 320; x += 30) { growing.move(x, 100); const now = alpha(steps); if (earlier) for (let i = 0; i < now.length; i++) if (now[i] < earlier[i] - 2) lost++; earlier = now; } growing.end();
    const apart = surface(600, 200); draw(apart, { ...carried, spacing: 300 }, line([100, 100], [400, 100], 1), { size: 100 }); const stamps = alpha(apart), cutOf = at => stamps.filter((_, i) => Math.abs(i % 600 - at) < 35 && Math.abs(Math.floor(i / 600) - 100) < 35), alike = likeness(Float32Array.from([...cutOf(100), ...cutOf(400)]), 69, 0, 69);

    // Which way the lines of a regular design lean in each of twelve stamps: the mean product of the steps across and down.
    const leans = {}; for (const texture of ['denim', 'bands']) { const c = surface(1200, 100); draw(c, { ...flat, grain: 50, texture, textureLock: 'tip', spacing: 160 }, line([50, 50], [1150, 50], 11), { size: 60 }); const v = alpha(c);
      leans[texture] = Array.from({ length: 12 }, (_, n) => { let sum = 0; for (let y = 35; y < 65; y++) for (let x = n * 96 + 35; x < n * 96 + 65; x++) sum += (v[y * 1200 + x + 1] - v[y * 1200 + x]) * (v[y * 1200 + x + 1200] - v[y * 1200 + x]); return Math.round(sum / 900); }); }

    // With next to no grain a texture that moves with the tip leaves a stamp and its details as they are without it, in every mirrored copy.
    const colors = c => c.getImageData(0, 0, 300, 300).data, detailed = {};
    for (const settings of [{ tip: 'wet' }, { tip: 'tube' }, { tip: 'road' }, { tip: 'cord' }, { tip: 'braid' }, { tip: 'round', effect: 'darken' }]) {
      const [with1, without] = [1, 0].map(grain => { const c = surface(300, 300); if (settings.effect) { c.fillStyle = '#c0a060'; c.fillRect(0, 0, 300, 300); }
        draw(c, normalizeBrush({ spacing: 5, pressure: 0, texture: 'tooth', textureLock: 'tip', ...settings, grain }), line([40, 60], [110, 100], 20), { color: '#2040c0', secondaryColor: '#ffd040', size: 40, mirrors: symmetryMatrices('both', 300, 300) }); return colors(c); });
      let off = 0, inked = 0; for (let i = 0; i < without.length; i += 4) { if (settings.effect ? without[i] !== 192 : without[i + 3]) inked++; if ([0, 1, 2, 3].some(n => Math.abs(with1[i + n] - without[i + n]) > 48)) off++; }
      detailed[settings.effect ?? settings.tip] = +(off / inked).toFixed(3);
    }
    // Once the hairs are dry, going on over the same paint changes nothing. The paint is the same however often it is shown.
    const dried = {};
    for (const id of ['acrylic-dry', 'thick-dry', 'wash-split', 'gouache-streaked']) {
      const passesOf = (turns, every) => { const c = surface(400, 160), stroke = createSjStroke(c, { ...brush(id), pickup: 0, load: 20 }, { color: '#000000', size: 60, seed: 4, batch: true }); let n = 0;
        for (let turn = 0; turn < turns; turn++) for (let i = turn ? 1 : 0; i <= 40; i++) { const t = turn % 2 ? 1 - i / 40 : i / 40; stroke.move(60 + 280 * t, 70 + turn % 3 * 6, .5); if (++n % every === 0) stroke.flush(); } stroke.end(); return alpha(c); };
      const wet = passesOf(2, 7), dry = passesOf(10, 7), often = passesOf(10, 1), differ = (a, b) => a.filter((v, i) => Math.abs(v - b[i]) > 16).length / a.filter(v => v).length; dried[id] = [+differ(wet, dry).toFixed(3), +differ(dry, often).toFixed(3)];
    }

    // The mean of four strokes, because each one shows another piece of the texture.
    const coverage = (texture, pressure, speed) => [1, 2, 3, 4].reduce((sum, seed) => sum + coverageOf(texture, pressure, speed, seed) / 4, 0), coverageOf = (texture, pressure, speed, seed) => { const c = surface(400, 140); draw(c, { ...flat, grain: 50, texture }, line([60, 70], [340, 70], 40, pressure, speed), { size: 80, seed }); return 1 - removed(alpha(c).filter((_, i) => i % 400 > 120 && i % 400 < 300 && i / 400 > 45 && i / 400 < 95)); };
    const handling = {};
    for (const texture of ['crackle', 'cloud', 'dots', 'brick']) handling[texture] = { light: coverage(texture, .1), neutral: coverage(texture, .5), hard: coverage(texture, 1), slow: coverage(texture, .5, .05), fast: coverage(texture, .5, 5) };
    // A pen that presses harder along the way must not leave a visible step across the stroke.
    const ramp = surface(500, 140); draw(ramp, { ...flat, grain: 50, texture: 'dots' }, line([60, 70], [440, 70], 60).map(([x, y], i) => [x, y, i < 30 ? .1 : 1]), { size: 80 });
    const rampAlpha = alpha(ramp), columns = Array.from({ length: 24 }, (_, i) => { let sum = 0; for (let x = 100 + i * 12; x < 112 + i * 12; x++) for (let y = 40; y < 100; y++) sum += rampAlpha[y * 500 + x]; return sum / 255 / 720; });
    const rampStep = Math.max(...columns.slice(1).map((v, i) => Math.abs(v - columns[i]))), rampGain = columns.at(-1) - columns[0];

    // How much more the paint changes across the stroke than along it.
    const streaks = (settings, from, to, options) => { const c = surface(300, 300); draw(c, settings, line(from, to, 24), { size: 80, ...options }); return alpha(c); };
    const change = (values, dx, dy, left, top, right, bottom) => { let sum = 0; for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) sum += Math.abs(values[y * 300 + x] - values[(y + dy) * 300 + x + dx]); return sum; };
    const follow = { ...flat, turn: 'follow', grain: 50, texture: 'fiber', textureLock: 'stroke' };
    const across = streaks(follow, [60, 150], [240, 150]), down = streaks(follow, [150, 60], [150, 240]), pinned = streaks({ ...follow, textureLock: 'picture' }, [150, 60], [150, 240]);
    const runs = { across: change(across, 0, 4, 60, 120, 240, 176) / change(across, 4, 0, 60, 120, 236, 180), down: change(down, 4, 0, 120, 60, 176, 240) / change(down, 0, 4, 120, 60, 180, 236),
      pinned: change(pinned, 4, 0, 120, 60, 176, 240) / change(pinned, 0, 4, 120, 60, 180, 236), start: change(down, 4, 0, 125, 30, 170, 80) / change(down, 0, 4, 125, 30, 174, 76) };
    const mirrored = streaks(follow, [60, 150], [140, 130], { mirrors: symmetryMatrices('vertical', 300, 300), size: 60 }); let uneven = 0;
    for (let y = 0; y < 300; y++) for (let x = 0; x < 150; x++) if (Math.abs(mirrored[y * 300 + x] - mirrored[y * 300 + 299 - x]) > 48) uneven++;

    // The same line drawn smooth and with a pointer that shakes by 2 pixels: how much more the paint changes across each than along it.
    const wobble = n => { const v = Math.sin(n * 127.1) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
    const shaky = Object.fromEntries(['streaky-brush', 'wood-grain', 'ink-drag', 'mark-knife'].map(id => [id, [0, 2].map(shake => {
      const c = surface(600, 300), stroke = createSjStroke(c, brush(id), { color: '#000000', size: 80, seed: 5 });
      for (let i = 0; i <= 192; i++) stroke.move(60 + i * 2.5 + wobble(i) * shake, 150 + wobble(i + 500) * shake, .5); stroke.end();
      const data = c.getImageData(0, 0, 600, 300).data, at = (x, y) => data[(y * 600 + x) * 4 + 3]; let along = 0, across = 0;
      for (let y = 125; y < 175; y++) for (let x = 150; x < 450; x++) { along += Math.abs(at(x, y) - at(x + 4, y)); across += Math.abs(at(x, y) - at(x, y + 4)); }
      return across / along; })]));

    // A texture that moves with the tip must not repeat inside one large stamp.
    const stamp = surface(400, 400); draw(stamp, { ...flat, grain: 50, texture: 'crackle', textureLock: 'tip' }, [[200, 200, .5]], { size: 380 });
    const tip = likeness(alpha(stamp).filter((_, i) => i % 400 >= 20 && i % 400 < 380 && i / 400 >= 20 && i / 400 < 380), 360, 128, 0);

    const missed = [], unmatched = [];
    // Accelerated canvases may soften an edge differently when the same shapes arrive in other groups, so compare without them.
    const { getContext } = OffscreenCanvas.prototype;
    OffscreenCanvas.prototype.getContext = function (kind, options) { return getContext.call(this, kind, { ...options, willReadFrequently: true }); };
    for (const settings of [...sample, normalizeBrush({ id: 'turned', angle: 30, grain: 50, texture: 'crackle', textureLock: 'tip', turn: 'follow' })]) {
      const c = surface(240, 160); c.fillStyle = '#4080c0'; c.fillRect(60, 0, 60, 160); c.fillStyle = '#c04020'; c.fillRect(150, 30, 50, 130);
      const boxes = []; let before = c.getImageData(0, 0, 240, 160).data, hit = false, badBox = false;
      const stroke = createSjStroke(c, settings, { color: '#20a040', size: 34, seed: 9, onPaint: box => boxes.push(box) });
      for (const step of [() => stroke.move(70, 60), () => stroke.move(130, 90), () => stroke.move(205, 120), () => stroke.move(236, 140), () => stroke.end()]) {
        boxes.length = 0; step(); const after = c.getImageData(0, 0, 240, 160).data;
        if (boxes.some(b => !(b.left >= 0 && b.top >= 0 && b.right <= 240 && b.bottom <= 160 && b.left < b.right && b.top < b.bottom))) badBox = true;
        for (let i = 0; i < after.length; i += 4) if (after[i] !== before[i] || after[i + 1] !== before[i + 1] || after[i + 2] !== before[i + 2] || after[i + 3] !== before[i + 3]) {
          const x = i / 4 % 240, y = Math.floor(i / 960); if (!boxes.some(b => x >= b.left && x < b.right && y >= b.top && y < b.bottom)) hit = true; }
        before = after;
      }
      if (hit || badBox) missed.push(settings.id);
      // The same stroke put on the canvas in two batches: nothing until flush, the same pixels after, and boxes that cover them all.
      const picture = () => { const g = surface(240, 160); g.fillStyle = '#4080c0'; g.fillRect(60, 0, 60, 160); g.fillStyle = '#c04020'; g.fillRect(150, 30, 50, 130); return g; };
      const b = picture(), blank = picture().getImageData(0, 0, 240, 160).data, painted = [], batched = createSjStroke(b, settings, { color: '#20a040', size: 34, seed: 9, batch: true, onPaint: box => painted.push(box) });
      batched.move(70, 60); batched.move(130, 90); const early = painted.length; batched.flush(); batched.move(205, 120); batched.move(236, 140); batched.end();
      const result = b.getImageData(0, 0, 240, 160).data; let off = 0, outside = false;
      for (let i = 0; i < result.length; i += 4) {
        if (Math.max(...[0, 1, 2, 3].map(n => Math.abs(result[i + n] - before[i + n]))) > 2) off++;
        if ([0, 1, 2, 3].some(n => result[i + n] !== blank[i + n]) && !painted.some(box => i / 4 % 240 >= box.left && i / 4 % 240 < box.right && i / 960 >= box.top && Math.floor(i / 960) < box.bottom)) outside = true;
      }
      if (early || off || outside) unmatched.push([settings.id, early, off, outside]);
    }
    OffscreenCanvas.prototype.getContext = getContext;
    const old = normalizeBrush({ id: 'custom-3', texture: 'crackle', grain: 40, textureScale: 250, textureAngle: 30, textureLock: 'tip' });
    return { repeats, wear, grid, edges, lines: [Math.min(...widths), Math.max(...widths)], events, fills, steady, places, seams, meets, rubbed, media, pinnedMedia, repasses, copies, work, leans, detailed, dried, lost, alike, handling, rampStep, rampGain, runs, uneven, tip, missed, unmatched,
      old: [old.texture, old.grain, old.textureScale, old.textureAngle, old.textureLock],
      locks: { none: normalizeBrush({}).textureLock, organic: organic.map(texture => normalizeBrush({ texture, textureLock: 'image' }).textureLock), regular: regular.map(texture => normalizeBrush({ texture, textureLock: 'image' }).textureLock), pinned: normalizeBrush({ texture: 'cloud', textureLock: 'picture' }).textureLock, kept: normalizeBrush({ texture: 'brick', textureLock: 'stroke' }).textureLock, twice: normalizeBrush(normalizeBrush({ texture: 'cloud', textureLock: 'picture' })).textureLock },
      shaky,
      lacking,
      following: ['streaky-brush', 'wood-grain', 'wispy-cloud', 'ink-drag', 'mark-knife'].map(id => brush(id).textureLock),
      everyTexture: BRUSH_TEXTURES.map(([texture]) => [texture, removed(sheet({ texture, grain: 50 }))]) };
  });
  check('organic brush textures do not repeat every tile', Object.values(result.repeats).every(v => v < .5), result.repeats);
  check('regular patterns keep their grid and their wear does not repeat', Object.values(result.wear).every(v => v > .02) && Object.values(result.grid).every(v => v > .99), { wear: result.wear, grid: result.grid });
  check('a textured stroke looks the same however many pointer events report it', Object.values(result.events).every(v => v < .02), result.events);
  check('an organic texture sits in a new place on every stroke and repeats for the same seed', Object.values(result.places).every(p => Math.abs(p.likeness) < .35 && p.same && Math.abs(p.shares[0] - p.shares[1]) < .12), result.places);
  check('going over a place again, in new strokes or the same one, fills the gaps of an organic texture', Object.values(result.fills).every(([one, strokes, scrubbed]) => one > .1 && strokes < one * .2 && scrubbed < one * .35), result.fills);
  check('a built-in brush that lays down textured paint fills in where it is painted over again', Object.keys(result.lacking).length > 40 && Object.values(result.lacking).every(([one, five]) => one < .05 || five < one * .5), result.lacking);
  check('a texture fixed on the picture stays lined up across strokes and passes', Object.values(result.steady).length === 18 && Object.values(result.steady).every(v => v === 0) && result.pinnedMedia.every(v => v > .9), { steady: result.steady, media: result.pinnedMedia });
  check('a scaled halftone dot and other print have edges of partly covered pixels, and pixel patterns have none', Object.entries(result.edges).every(([texture, v]) => ['ordered', 'cluster', 'checker', 'bevel', 'broken', 'dots'].includes(texture) ? v === 0 : v > .02), result.edges);
  check('the lines of a turned line screen are all equally thick', result.lines[1] - result.lines[0] < .3, result.lines);
  check('one pass is one surface without seams or filled gaps, on any path and spacing', Object.values(result.seams).every(v => v < .005), result.seams);
  check('passes meet without a step in the texture', Object.values(result.meets).every(v => v < 40), result.meets);
  check('rubbing one spot fills its gaps', Object.values(result.rubbed).every(([one, many]) => one > .1 && many < one * .35), result.rubbed);
  check('natural media, following and soft brushes fill in where they go again', Object.values(result.media).every(([one, strokes, scrubbed]) => one.bare > .05 ? strokes.bare < one.bare * .35 && scrubbed.bare < one.bare * .5 : strokes.uneven < one.uneven * .7 && scrubbed.uneven < one.uneven * .8), result.media);
  check('passes of one stroke depend on the path alone and match between mirrored copies', Object.values(result.repasses).every(([off, apart]) => off < .02 && apart < .02), result.repasses);
  check('four and eight mirrored copies of a path that crosses itself match', Object.values(result.copies).every(v => v === 0), result.copies);
  check('a pass over a long stroke works out no more texture than over bare paper', result.work[0] > 5000 && result.work[10] < result.work[0] * 2 && result.work[40] < result.work[10] * 1.2, result.work);
  check('a regular design that moves with the tip leans the same way in every stamp', Object.values(result.leans).every(v => v.every(lean => Math.abs(lean) > 100 && Math.sign(lean) === Math.sign(v[0]))), result.leans);
  check('the details of a stamp stay on it when its texture moves with the tip', Object.values(result.detailed).every(v => v < .06), result.detailed);
  check('a pass that leaves no paint does not fill the texture', Object.values(result.dried).every(([more, shown]) => more < .01 && shown < .001), result.dried);
  check('a texture that moves with the tip cuts each stamp alone and differently', result.lost === 0 && Math.abs(result.alike) < .5, { lost: result.lost, alike: result.alike });
  check('saved brushes get a new place each pass unless they are fixed on the picture', result.locks.none === 'pass' && result.locks.organic.every(v => v === 'pass') && result.locks.regular.every(v => v === 'pass') && result.locks.pinned === 'picture' && result.locks.twice === 'picture' && result.locks.kept === 'stroke', result.locks);
  check('pressing harder or moving slower fills in more of a texture', Object.entries(result.handling).every(([texture, h]) => { const least = texture === 'brick' ? .003 : .03; return h.light < h.neutral - least && h.neutral < h.hard - least && h.fast < h.neutral - least && h.neutral < h.slow - least; }), result.handling);
  check('a change of pen pressure fades into the texture', result.rampGain > .15 && result.rampStep < result.rampGain * .45, { step: result.rampStep, gain: result.rampGain });
  check('a texture that follows the stroke runs along it in any direction, from the first dab', result.runs.across > 1.8 && result.runs.down > 1.8 && result.runs.start > 1.5 && result.runs.pinned < 1 && Math.abs(result.runs.down / result.runs.across - 1) < .4, result.runs);
  check('a shaky line keeps the streaks of a following texture along its path', Object.values(result.shaky).every(([smooth, shaken]) => smooth > 3 && shaken > smooth * .5), result.shaky);
  check('mirrored copies of a following texture match', result.uneven <= 40, result.uneven);
  check('a texture that moves with the tip does not repeat inside one stamp', result.tip < .5, result.tip);
  check('streak brushes follow the stroke, and saved texture settings load unchanged', result.following.every(v => v === 'stroke') && result.old.join() === 'crackle,40,250,30,tip', { old: result.old, following: result.following });
  check('onPaint reports every changed pixel of every brush', result.missed.length === 0, result.missed);
  check('a batched stroke waits for flush or the end and matches the unbatched one, with every brush', result.unmatched.length === 0, result.unmatched);
  check('every texture leaves some paint and removes some', result.everyTexture.every(([, v]) => v > .05 && v < .85), result.everyTexture);
}
