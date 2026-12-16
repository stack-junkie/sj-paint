// Brush textures: no repeats, one surface under separate strokes, pen handling, textures that follow the stroke.
export async function verifyBrushTextures(page, check) {
  const result = await page.evaluate(async () => {
    const { SJ_BRUSHES, BRUSH_TEXTURES, createSjStroke, normalizeBrush, symmetryMatrices } = await import('/src/sj-brushes.js');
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

    // Two separate strokes over the same place leave the same cracks open as either one alone.
    const strokes = [line([60, 90], [240, 90], 12), line([70, 110], [230, 110], 12)], cracked = { ...flat, grain: 50, texture: 'crackle' };
    const [first, second, both] = [[0], [1], [0, 1]].map(list => { const c = surface(300, 200); for (const i of list) draw(c, cracked, strokes[i], { size: 90 }); return alpha(c); });
    let open = 0, kept = 0, filled = 0;
    for (let y = 70; y < 130; y++) for (let x = 80; x < 220; x++) { const i = y * 300 + x; if (first[i] === 0 && second[i] === 0) { open++; if (both[i] === 0) kept++; } if (both[i] > 200) filled++; }

    const coverage = (texture, pressure, speed) => { const c = surface(400, 140); draw(c, { ...flat, grain: 50, texture }, line([60, 70], [340, 70], 40, pressure, speed), { size: 80 }); return 1 - removed(alpha(c).filter((_, i) => i % 400 > 120 && i % 400 < 300 && i / 400 > 45 && i / 400 < 95)); };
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
    const across = streaks(follow, [60, 150], [240, 150]), down = streaks(follow, [150, 60], [150, 240]), pinned = streaks({ ...follow, textureLock: 'image' }, [150, 60], [150, 240]);
    const runs = { across: change(across, 0, 4, 60, 120, 240, 176) / change(across, 4, 0, 60, 120, 236, 180), down: change(down, 4, 0, 120, 60, 176, 240) / change(down, 0, 4, 120, 60, 180, 236),
      pinned: change(pinned, 4, 0, 120, 60, 176, 240) / change(pinned, 0, 4, 120, 60, 180, 236), start: change(down, 4, 0, 125, 30, 170, 80) / change(down, 0, 4, 125, 30, 174, 76) };
    const mirrored = streaks(follow, [60, 150], [140, 130], { mirrors: symmetryMatrices('vertical', 300, 300), size: 60 }); let uneven = 0;
    for (let y = 0; y < 300; y++) for (let x = 0; x < 150; x++) if (Math.abs(mirrored[y * 300 + x] - mirrored[y * 300 + 299 - x]) > 48) uneven++;

    // A texture that moves with the tip must not repeat inside one large stamp.
    const stamp = surface(400, 400); draw(stamp, { ...flat, grain: 50, texture: 'crackle', textureLock: 'tip' }, [[200, 200, .5]], { size: 380 });
    const tip = likeness(alpha(stamp).filter((_, i) => i % 400 >= 20 && i % 400 < 380 && i / 400 >= 20 && i / 400 < 380), 360, 128, 0);

    const missed = [], unmatched = [];
    // Accelerated canvases may soften an edge differently when the same shapes arrive in other groups, so compare without them.
    const { getContext } = OffscreenCanvas.prototype;
    OffscreenCanvas.prototype.getContext = function (kind, options) { return getContext.call(this, kind, { ...options, willReadFrequently: true }); };
    for (const settings of [...SJ_BRUSHES, normalizeBrush({ id: 'turned', angle: 30, grain: 50, texture: 'crackle', textureLock: 'tip', turn: 'follow' })]) {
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
    return { repeats, wear, grid, events, surface: { open, kept, filled }, handling, rampStep, rampGain, runs, uneven, tip, missed, unmatched,
      old: [old.texture, old.grain, old.textureScale, old.textureAngle, old.textureLock, normalizeBrush({}).textureLock], following: ['streaky-brush', 'wood-grain', 'wispy-cloud', 'ink-drag', 'mark-knife'].map(id => brush(id).textureLock),
      everyTexture: BRUSH_TEXTURES.map(([texture]) => [texture, removed(sheet({ texture, grain: 50 }))]) };
  });
  check('organic brush textures do not repeat every tile', Object.values(result.repeats).every(v => v < .5), result.repeats);
  check('regular patterns keep their grid and their wear does not repeat', Object.values(result.wear).every(v => v > .02) && Object.values(result.grid).every(v => v > .99), { wear: result.wear, grid: result.grid });
  check('a textured stroke looks the same however many pointer events report it', Object.values(result.events).every(v => v < .02), result.events);
  check('separate strokes keep the cracks open where both leave them open', result.surface.open > 300 && result.surface.kept === result.surface.open && result.surface.filled > 4000, result.surface);
  check('pressing harder or moving slower fills in more of a texture', Object.entries(result.handling).every(([texture, h]) => { const least = texture === 'brick' ? .003 : .03; return h.light < h.neutral - least && h.neutral < h.hard - least && h.fast < h.neutral - least && h.neutral < h.slow - least; }), result.handling);
  check('a change of pen pressure fades into the texture', result.rampGain > .15 && result.rampStep < result.rampGain * .45, { step: result.rampStep, gain: result.rampGain });
  check('a texture that follows the stroke runs along it in any direction, from the first dab', result.runs.across > 1.8 && result.runs.down > 1.8 && result.runs.start > 1.5 && result.runs.pinned < 1 && Math.abs(result.runs.down / result.runs.across - 1) < .4, result.runs);
  check('mirrored copies of a following texture match', result.uneven <= 40, result.uneven);
  check('a texture that moves with the tip does not repeat inside one stamp', result.tip < .5, result.tip);
  check('streak brushes follow the stroke, and saved texture settings load unchanged', result.following.every(v => v === 'stroke') && result.old.join() === 'crackle,40,250,30,tip,image', { old: result.old, following: result.following });
  check('onPaint reports every changed pixel of every brush', result.missed.length === 0, result.missed);
  check('a batched stroke waits for flush or the end and matches the unbatched one, with every brush', result.unmatched.length === 0, result.unmatched);
  check('every texture leaves some paint and removes some', result.everyTexture.every(([, v]) => v > .05 && v < .85), result.everyTexture);
}
