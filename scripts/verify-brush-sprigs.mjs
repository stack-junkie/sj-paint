// Sprig brushes: variety, tapered ends, tones, palettes, search, previews and Undo.
const SUBJECTS = { ivy: 'sprig-ivy', 'cherry blossom': 'sprig-cherry', 'autumn leaves': 'sprig-autumn', fern: 'sprig-fern', eucalyptus: 'sprig-eucalyptus', wisteria: 'sprig-wisteria', 'rose vine': 'sprig-rose', 'pine garland': 'sprig-pine', seaweed: 'sprig-seaweed',
  coral: 'sprig-coral', butterfly: 'sprig-butterflies', bird: 'sprig-birds', 'fish school': 'sprig-fish', feather: 'sprig-feathers', gem: 'sprig-gems', mushroom: 'sprig-mushrooms', 'barbed wire': 'sprig-wire', chain: 'sprig-chain' };

export async function verifyBrushSprigs(page, check) {
  const result = await page.evaluate(async subjects => {
    const { SJ_BRUSHES, createSjStroke, drawBrushSample, normalizeBrush, searchBrushes, symmetryMatrices } = await import('/src/sj-brushes.js');
    const sprigs = SJ_BRUSHES.filter(b => b.group === 'Sprigs'), brush = id => SJ_BRUSHES.find(b => b.id === id);
    const surface = (width, height) => { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas.getContext('2d', { willReadFrequently: true }); };
    const draw = (c, settings, [x0, y0], [x1, y1], moves, options) => {
      const stroke = createSjStroke(c, settings, { color: '#3a8a3a', size: 60, seed: 5, ...options });
      for (let i = 0; i <= moves; i++) stroke.move(x0 + (x1 - x0) * i / moves, y0 + (y1 - y0) * i / moves, .5);
      stroke.end();
    };
    const pixels = c => c.getImageData(0, 0, c.canvas.width, c.canvas.height).data;

    // Sprigs spread far apart, told apart by their outline alone.
    const variety = {};
    for (const settings of sprigs) {
      const size = 40, gap = 120, count = 24, c = surface(gap * count, 160);
      draw(c, { ...settings, spacing: 300, taper: 0, sizeVary: 0, angleVary: 0 }, [gap / 2, 80], [gap * count - gap / 2 + 1, 80], 200, { size });
      const shapes = Array.from({ length: count }, (_, i) => {
        const data = c.getImageData(i * gap, 0, gap, 160).data, inked = [];
        // A stem that joins two sprigs runs along the middle rows.
        const joined = data[(80 * gap + 1) * 4 + 3] > 0;
        for (let y = 0; y < 160; y++) if (!joined || Math.abs(y - 79.5) > 6) for (let x = 0; x < gap; x++) if (data[(y * gap + x) * 4 + 3] > 127) inked.push([x, y]);
        return inked;
      });
      const set = (shape, flip) => { const left = Math.min(...shape.map(p => p[0])), ys = shape.map(p => flip ? 159 - p[1] : p[1]), top = Math.min(...ys); return new Set(shape.map(([x], i) => (x - left) + ',' + (ys[i] - top))); };
      const same = (a, b) => [false, true].some(flip => { const p = set(a), q = set(b, flip); let off = 0; for (const key of p) if (!q.has(key)) off++; for (const key of q) if (!p.has(key)) off++; return off < (p.size + q.size) * .04; });
      const kinds = []; let repeats = 0;
      shapes.forEach((shape, i) => { if (i && same(shape, shapes[i - 1])) repeats++; if (!kinds.some(kind => same(kind, shape))) kinds.push(shape); });
      variety[settings.id] = [kinds.length, repeats];
    }

    const ends = {}, lift = {}, events = {};
    for (const settings of sprigs) {
      const c = surface(800, 200), data = (draw(c, settings, [100, 100], [700, 100], 60), pixels(c));
      const part = (from, to) => { let top = 200, bottom = 0, light = 0, inked = 0; for (let y = 0; y < 200; y++) for (let x = from; x < to; x++) { const i = (y * 800 + x) * 4; if (data[i + 3] > 127) { top = Math.min(top, y); bottom = Math.max(bottom, y); light += data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11; inked++; } } return [bottom - top, light / inked]; };
      const [start, middle, end] = [part(70, 130), part(300, 500), part(660, 760)];
      ends[settings.id] = { start: start[0] / middle[0], end: end[0] / middle[0], pale: [start[1] - middle[1], end[1] - middle[1]] };

      // Everything but the last small sprig is on the canvas before the pen lifts.
      const live = surface(800, 200), stroke = createSjStroke(live, settings, { color: '#3a8a3a', size: 60, seed: 5, batch: true });
      for (let x = 100; x <= 700; x += 10) stroke.move(x, 100, .5);
      stroke.flush(); const before = pixels(live); stroke.end(); const after = pixels(live); let changed = 0, inked = 0;
      for (let i = 0; i < after.length; i += 4) { if (after[i + 3]) inked++; if ([0, 1, 2, 3].some(n => after[i + n] !== before[i + n])) changed++; }
      lift[settings.id] = changed / inked;

      const [few, many] = [3, 300].map(moves => { const g = surface(400, 160); draw(g, settings, [40, 60], [360, 110], moves, { size: 40 }); return pixels(g); });
      let off = 0, total = 0; for (let i = 3; i < few.length; i += 4) { if (few[i] || many[i]) total++; if (Math.abs(few[i] - many[i]) > 24) off++; }
      events[settings.id] = off / total;
    }

    // Columns of a long straight chain that no link crosses.
    const loose = [1, 2, 3, 4, 5, 6].map(seed => { const c = surface(1600, 120); draw(c, { ...brush('sprig-chain'), taper: 0 }, [40, 60], [1560, 60], 100, { seed, size: 80 }); const d = pixels(c); let empty = 0; for (let x = 60; x < 1480; x++) { let inked = false; for (let y = 0; y < 120; y++) inked ||= d[(y * 1600 + x) * 4 + 3] > 200; if (!inked) empty++; } return empty; });

    const tap = surface(200, 200), single = createSjStroke(tap, brush('sprig-ivy'), { color: '#3a8a3a', size: 60, seed: 5 }); single.move(80, 100, .5); single.end();
    const tapped = pixels(tap).reduce((sum, v, i) => sum + (i % 4 === 3 && v > 127 ? 1 : 0), 0);

    const long = surface(1400, 200); draw(long, brush('sprig-ivy'), [60, 100], [1340, 100], 60);
    const longData = pixels(long), half = (from, to) => { let sum = 0, n = 0; for (let y = from; y < to; y++) for (let x = 200; x < 1200; x++) { const i = (y * 1400 + x) * 4; if (longData[i + 3] > 200) { sum += longData[i + 1]; n++; } } return sum / n; };
    const light = { above: half(40, 92), below: half(108, 160) };
    const tones = new Set(); for (let i = 0; i < longData.length; i += 4) if (longData[i + 3] === 255) tones.add(longData[i + 1] >> 4);

    // Share of inked pixels that are mostly green.
    const green = options => { const c = surface(500, 160); draw(c, brush('sprig-ivy'), [50, 80], [450, 80], 40, options); const d = pixels(c); let hits = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { n++; if (d[i + 1] > d[i] + 12 && d[i + 1] > d[i + 2] + 12) hits++; } return hits / n; };
    // The palette choices, as the palette panel hands them to a brush. No color in them is green.
    const { brushColorMode } = await import('/src/palette-brush-mode.js'), { loose: list } = await import('/src/palette.js'), { drawShape } = await import('/src/shapes.js');
    const rows = [list([0x001020, 0xc03030, 0x3040c0]), list([0x00000a, 0xa02060])], select = document.createElement('select');
    for (const value of ['paint', 'family', 'all', 'picked']) select.add(new Option(value, value));
    const mode = brushColorMode(select), palette = { plain: green({}) }, outlines = {};
    const outline = brushPalette => {
      const c = surface(400, 300); drawShape(c, 'rectangle', 80, 70, 320, 230, { stroke: '#3a8a3a', fill: '#ffffff', lineWidth: 50, outline: 'sj-sprig-ivy', outlineBrush: brush('sprig-ivy'), brushPalette });
      const d = pixels(c); let hits = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { n++; if (d[i + 1] > d[i] + 12 && d[i + 1] > d[i + 2] + 12) hits++; } return hits / n;
    };
    outlines.plain = outline(null);
    for (const [name, choose, selection] of [['Shade family', () => { select.value = 'family'; }, [1]], ['Whole palette', () => { select.value = 'all'; }], ['Selected colors', () => mode.use(Uint32Array.of(0x001020, 0xc03030))]]) {
      choose(); const colors = mode.colors(rows, selection);
      for (const [into, paint] of [[palette, () => green({ palette: colors })], [outlines, () => outline(colors)]]) try { into[name] = paint(); } catch (error) { into[name] = error.message; }
    }

    const faint = surface(500, 160); draw(faint, brush('sprig-ivy'), [50, 80], [450, 80], 40, { opacity: .5 });
    const strongest = pixels(faint).reduce((most, v, i) => i % 4 === 3 ? Math.max(most, v) : most, 0);
    const twin = surface(400, 200); draw(twin, brush('sprig-ivy'), [30, 60], [150, 120], 30, { size: 40, mirrors: symmetryMatrices('vertical', 400, 200) });
    const twinData = pixels(twin); let uneven = 0; for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) if (Math.abs(twinData[(y * 400 + x) * 4 + 3] - twinData[(y * 400 + 399 - x) * 4 + 3]) > 48) uneven++;

    const samples = sprigs.map(settings => { const c = surface(120, 40); drawBrushSample(c, settings, { color: '#202020', size: 12 }); return [c.canvas.toDataURL(), pixels(c).reduce((sum, v, i) => sum + (i % 4 === 3 && v > 60 ? 1 : 0), 0)]; });
    return { ids: sprigs.map(b => b.id).sort(), steady: sprigs.filter(b => !b.angleVary || !b.sizeVary).map(b => b.id), loose, variety, ends, lift, events, tapped, light, tones: tones.size, palette, outlines, strongest, uneven, samples: new Set(samples.map(([url]) => url)).size, faintest: Math.min(...samples.map(([, ink]) => ink)),
      search: Object.entries(subjects).filter(([text, id]) => !searchBrushes(SJ_BRUSHES, text).some(b => b.id === id)), custom: searchBrushes([normalizeBrush({ id: 'custom-1', label: 'Mine', tip: 'sprig-butterflies' })], 'butterfly').length,
      older: SJ_BRUSHES.find(b => b.id === 'mark-ivy')?.label };
  }, SUBJECTS);
  check('the eighteen sprig brushes are there and the older Hanging ivy brush keeps its id', result.ids.join() === Object.values(SUBJECTS).sort().join() && result.older === 'Hanging ivy', result.ids);
  check('every sprig brush has at least six different sprigs and never stamps one twice in a row', Object.values(result.variety).every(([kinds, repeats]) => kinds >= 6 && repeats === 0), result.variety);
  check('every sprig brush varies the turn and size of its sprigs, and the links of a chain still join', result.steady.length === 0 && result.loose.every(empty => empty === 0), { steady: result.steady, loose: result.loose });
  // The links of a chain keep their length, so the last one narrows less than other sprigs do.
  check('a sprig stroke starts and ends small and pale', Object.entries(result.ends).every(([id, { start, end, pale }]) => start < .75 && end < (id === 'sprig-chain' ? .85 : .75) && pale.every(v => v > 8)), result.ends);
  check('lifting the pen changes no more than the tip of a sprig stroke', Object.values(result.lift).every(v => v < .04), result.lift);
  check('a sprig stroke is the same however many pointer events report it', Object.values(result.events).every(v => v < .02), result.events);
  check('a tap stamps one whole sprig', result.tapped > 500, result.tapped);
  check('ivy mixes light and dark leaves, with the light ones mostly on the upper side', result.tones >= 6 && result.light.above > result.light.below + 20, { light: result.light, tones: result.tones });
  const recolored = ({ plain, ...sampled }) => plain > .8 && Object.values(sampled).length === 3 && Object.values(sampled).every(share => share < .05);
  check('every palette choice replaces the leaf tones', recolored(result.palette), result.palette);
  check('an outline drawn with a sprig brush takes its leaf tones from the palette too', recolored(result.outlines), result.outlines);
  check('opacity applies once where sprigs overlap, and symmetry mirrors them', result.strongest > 120 && result.strongest <= 130 && result.uneven <= 40, { strongest: result.strongest, uneven: result.uneven });
  check('every sprig brush is found by its subject, also in a custom copy', result.search.length === 0 && result.custom === 1, result.search);
  check('every sprig brush has its own clear preview', result.samples === 18 && result.faintest > 150, { samples: result.samples, faintest: result.faintest });

  const saved = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } })), frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    await page.evaluate(() => { paintApp.doc.newDocument(500, 300); paintApp.setZoom(1); Object.assign(paintApp.state, { primary: '#3a8a3a', size: 40, sjBrush: 'sprig-ivy', sjStabilizer: 8, sjSymmetry: 'both' }); });
    await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await frame();
    const picture = () => page.evaluate(() => { const { canvas } = paintApp.doc.activeLayer; return [...canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data]; }), blank = await picture(), steps = await page.evaluate(() => paintApp.doc._undo.length);
    // Undo history may round a soft edge by one level.
    const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 2);
    const box = await page.locator('#overlay').boundingBox();
    await page.mouse.move(box.x + 30, box.y + 40); await page.mouse.down(); await page.mouse.move(box.x + 120, box.y + 120, { steps: 12 }); await page.mouse.move(box.x + 220, box.y + 60, { steps: 12 }); await page.mouse.up(); await frame();
    const drawn = await picture(), taken = await page.evaluate(() => paintApp.doc._undo.length) - steps;
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    const undone = await picture();
    await page.evaluate(() => paintApp.doc.redo()); await frame();
    const redone = await picture(), undo = { taken, drawn: !same(drawn, blank), undone: same(undone, blank), redone: same(redone, drawn) };
    check('one Undo takes back a whole sprig stroke drawn with symmetry and the stabilizer, and Redo returns it', undo.taken === 1 && undo.drawn && undo.undone && undo.redone, undo);
  } finally {
    await page.evaluate(async saved => { await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, saved);
    await frame();
  }
}
