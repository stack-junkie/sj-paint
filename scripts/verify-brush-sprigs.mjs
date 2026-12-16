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

    const ends = {}, lift = {}, events = {}, growth = {}, broken = {};
    for (const settings of sprigs) {
      const strokes = Object.fromEntries([5, 6, 7, 8].map(seed => { const c = surface(1200, 200); draw(c, settings, [100, 100], [1100, 100], 100, { seed }); return [seed, pixels(c)]; }));
      // The tones of one or two small sprigs are up to chance, so the ends are measured on several strokes.
      const [start, middle, end] = [[70, 130], [500, 700], [1060, 1160]].map(([from, to]) => {
        let tall = 0, light = 0, inked = 0;
        for (const seed of [5, 6, 7, 8]) {
          const data = strokes[seed]; let top = 200, bottom = 0;
          for (let y = 0; y < 200; y++) for (let x = from; x < to; x++) { const i = (y * 1200 + x) * 4; if (data[i + 3] > 127) { top = Math.min(top, y); bottom = Math.max(bottom, y); light += data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11; inked++; } }
          tall += bottom - top;
        }
        return [tall, light / inked];
      });
      ends[settings.id] = { start: start[0] / middle[0], end: end[0] / middle[0], pale: [start[1] - middle[1], end[1] - middle[1]] };

      // Everything but the last small sprig is on the canvas before the pen lifts.
      const live = surface(800, 200), stroke = createSjStroke(live, settings, { color: '#3a8a3a', size: 60, seed: 5, batch: true });
      for (let x = 100; x <= 700; x += 10) stroke.move(x, 100, .5);
      stroke.flush(); const before = pixels(live); stroke.end(); const after = pixels(live); let changed = 0, inked = 0;
      for (let i = 0; i < after.length; i += 4) { if (after[i + 3]) inked++; if ([0, 1, 2, 3].some(n => after[i + n] !== before[i + n])) changed++; }
      lift[settings.id] = changed / inked;

      // How thick the stroke is at each distance behind the pointer while it is still being drawn, as an average of many strokes.
      const back = [15, 45, 75, 110, 150, 190, 260], thick = back.map(() => 0); let gaps = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const g = surface(760, 160), moving = createSjStroke(g, settings, { color: '#3a8a3a', size: 46, seed, batch: true });
        for (let x = 60; x <= 660; x += 6) moving.move(x, 80, .5);
        moving.flush(); const d = pixels(g), column = x => { let top = 160, bottom = 0; for (let y = 0; y < 160; y++) if (d[(y * 760 + x) * 4 + 3] > 80) { top = Math.min(top, y); bottom = Math.max(bottom, y + 1); } return Math.max(0, bottom - top); };
        back.forEach((far, i) => { for (let x = 660 - far - 14; x < 660 - far + 14; x++) thick[i] += column(x) / 28 / 12; });
        for (let x = 500; x < 640; x++) if (!column(x)) gaps++;
        moving.end();
      }
      growth[settings.id] = thick.map(v => +v.toFixed(1)); broken[settings.id] = gaps;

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
    // A preview is short, so its sprigs still reach their full size in the middle.
    const middle = settings => { const c = surface(240, 60); drawBrushSample(c, settings, { color: '#202020', size: 12 }); const d = pixels(c); let ink = 0; for (let y = 0; y < 60; y++) for (let x = 90; x < 150; x++) if (d[(y * 240 + x) * 4 + 3] > 127) ink++; return ink; };
    const grownPreviews = sprigs.filter(b => middle(b) < middle({ ...b, taper: 0 }) * .6).map(b => b.id);
    return { growth, broken, grownPreviews, ids: sprigs.map(b => b.id).sort(), steady: sprigs.filter(b => !b.angleVary || !b.sizeVary).map(b => b.id), loose, variety, ends, lift, events, tapped, light, tones: tones.size, palette, outlines, strongest, uneven, samples: new Set(samples.map(([url]) => url)).size, faintest: Math.min(...samples.map(([, ink]) => ink)),
      search: Object.entries(subjects).filter(([text, id]) => !searchBrushes(SJ_BRUSHES, text).some(b => b.id === id)), custom: searchBrushes([normalizeBrush({ id: 'custom-1', label: 'Mine', tip: 'sprig-butterflies' })], 'butterfly').length,
      older: SJ_BRUSHES.find(b => b.id === 'mark-ivy')?.label };
  }, SUBJECTS);
  check('the eighteen sprig brushes are there and the older Hanging ivy brush keeps its id', result.ids.join() === Object.values(SUBJECTS).sort().join() && result.older === 'Hanging ivy', result.ids);
  check('every sprig brush has at least six different sprigs and never stamps one twice in a row', Object.values(result.variety).every(([kinds, repeats]) => kinds >= 6 && repeats === 0), result.variety);
  check('every sprig brush varies the turn and size of its sprigs, and the links of a chain still join', result.steady.length === 0 && result.loose.every(empty => empty === 0), { steady: result.steady, loose: result.loose });
  // The links of a chain keep their length, so the last one narrows less than other sprigs do.
  check('a sprig stroke starts and ends small and pale', Object.entries(result.ends).every(([id, { start, end, pale }]) => start < .75 && end < (id === 'sprig-chain' ? .85 : .75) && pale.every(v => v > 8)), result.ends);
  // Sprigs on a stem grow over five brush sizes, 230 pixels here. The others grow over three.
  const stemmed = ['ivy', 'cherry', 'autumn', 'fern', 'eucalyptus', 'wisteria', 'rose', 'pine', 'seaweed', 'coral'].map(name => `sprig-${name}`);
  check('a plant starts thin at the pointer and thickens steadily over about five brush sizes while it is drawn', stemmed.every(id => {
    const [tip, ...rest] = result.growth[id], full = rest.at(-1);
    return tip < full * .5 && rest.slice(0, -1).every((v, i) => v > [tip, ...rest][i]) && rest[2] > full * .45 && rest[2] < full * .85;
  }), result.growth);
  check('the thin end of a plant is one connected line', stemmed.every(id => result.broken[id] === 0), result.broken);
  check('a library preview still shows full sprigs', result.grownPreviews.length === 0, result.grownPreviews);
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

    // --- The pointer ---
    const pointer = () => page.evaluate(() => {
      const host = document.querySelector('#brush-cursor'), canvas = host.querySelector('canvas'), edge = getComputedStyle(host), at = host.getBoundingClientRect(), over = document.querySelector('#overlay').getBoundingClientRect();
      const m = new DOMMatrix(getComputedStyle(canvas).transform), shown = !host.hidden && !canvas.hidden, c = canvas.getContext('2d'), d = shown ? c.getImageData(0, 0, canvas.width, canvas.height).data : [];
      let black = 0, white = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) { if (d[i] < 60) black++; else if (d[i] > 200) white++; }
      const middle = m.transformPoint(new DOMPoint(canvas.width / 2, canvas.height / 2));
      return { off: Math.hypot(middle.x, middle.y), ring: !host.hidden && edge.borderTopWidth === '1px' && edge.borderTopStyle === 'solid', shown, black, white, at: [at.left + at.width / 2 - over.left, at.top + at.height / 2 - over.top], angle: Math.atan2(m.b, m.a) * 180 / Math.PI, across: m.d,
        wide: canvas.width * Math.hypot(m.a, m.b), url: shown ? canvas.toDataURL() : '' };
    });
    const choose = async (id, size = 40, zoom = 1) => { await page.evaluate(([id, size, zoom]) => { Object.assign(paintApp.state, { sjBrush: id, size }); paintApp.setZoom(zoom); }, [id, size, zoom]); await frame(); };
    const place = async () => { const b = await page.locator('#overlay').boundingBox(); return (x, y, steps = 1) => page.mouse.move(b.x + x, b.y + y, { steps }); };
    let to = await place();
    const outlines = {};
    for (const id of Object.values(SUBJECTS)) { await choose(id); await to(200, 150); await to(260, 150, 12); outlines[id] = await pointer(); }
    check('every sprig brush shows its own outline at the pointer, in black with a white edge, and no ring', new Set(Object.values(outlines).map(o => o.url)).size === 18 && Object.values(outlines).every(o => o.shown && !o.ring && o.black > 60 && o.white > 20 && o.off < 1 && Math.hypot(o.at[0] - 260, o.at[1] - 150) < 1),
      Object.fromEntries(Object.entries(outlines).map(([id, { url, ...o }]) => [id, o])));
    await choose('ink-pen'); await to(250, 150); const ring = await pointer();
    check('a brush without sprigs keeps the ring', ring.ring && !ring.shown, ring);

    await choose('sprig-ivy'); await to(60, 60); await to(200, 60, 20); const right = await pointer();
    await to(200, 72, 4); const turning = await pointer(); await to(200, 160, 12); const down = await pointer();
    for (let i = 0; i < 30; i++) await to(200 + i % 2, 160 + (i >> 1) % 2);
    const resting = await pointer();
    await page.mouse.down(); await to(60, 160, 20); const drawing = await pointer(); await page.mouse.up(); await to(61, 160); const after = await pointer();
    const turns = { right: right.angle, turning: turning.angle, down: down.angle, resting: resting.angle, drawing: Math.abs(drawing.angle), after: Math.abs(after.angle) };
    check('the outline turns smoothly toward the movement while hovering and drawing, and an unsteady hand does not turn it', Math.abs(turns.right) < 4 && turns.turning > 8 && turns.turning < 82 && Math.abs(turns.down - 90) < 8 && Math.abs(turns.resting - turns.down) < 3 && turns.drawing > 170 && turns.after > 165, turns);

    await choose('sprig-birds'); await to(300, 100); await to(100, 100, 20); const left = await pointer();
    check('birds stay upright when the pointer runs left', Math.abs(left.angle) > 170 && left.across > 0, { angle: left.angle, across: left.across });

    await choose('sprig-ivy', 40, 1); to = await place(); await to(100, 100); const small = (await pointer()).wide;
    await choose('sprig-ivy', 80, 1); const doubled = (await pointer()).wide;
    await choose('sprig-ivy', 40, 2); to = await place(); await to(120, 120); const zoomed = (await pointer()).wide;
    const module = await page.evaluate(async () => {
      const { createSprigCursor } = await import('/src/sprig-cursor.js'), { sprigOutline } = await import('/src/brush-sprigs.js'), { SJ_BRUSHES, stampsSprigs } = await import('/src/sj-brushes.js'), ivy = SJ_BRUSHES.find(b => b.id === 'sprig-ivy');
      const show = (brush, width) => { const host = document.createElement('div'), cursor = createSprigCursor(host); document.body.append(host); cursor.follow(0, 0, width); for (let y = 5; y <= 300; y += 5) cursor.follow(0, y, width); cursor.draw(brush, width); const canvas = host.firstChild, m = new DOMMatrix(getComputedStyle(canvas).transform); host.remove(); return { wide: canvas.width * Math.hypot(m.a, m.b), angle: Math.atan2(m.b, m.a) * 180 / Math.PI, pixels: canvas.width * canvas.height }; };
      return { half: show({ ...ivy, tipSize: 50 }, 80).wide, fixed: show({ ...ivy, turn: 'fixed', angle: 30 }, 40).angle, huge: show(ivy, 4000),
        stamps: [ivy, { ...ivy, effect: 'blur' }, { ...ivy, effect: 'smudge' }, { ...ivy, mask: 'x' }, { ...ivy, tip: 'round', secondTip: 'sprig-fern' }, SJ_BRUSHES.find(b => b.id === 'ink-pen'), { ...ivy, effect: 'darken' }, { ...ivy, effect: 'static' }].map(brush => stampsSprigs(brush)), colored: stampsSprigs({ ...ivy, effect: 'static' }, [[0xff0000]]),
        cut: SJ_BRUSHES.filter(b => b.group === 'Sprigs').filter(b => { const { width, height } = sprigOutline(b, 200, 2), d = sprigOutline(b, 200, 2).getContext('2d').getImageData(0, 0, width, height).data; for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if ((!x || !y || x === width - 1 || y === height - 1) && d[(y * width + x) * 4 + 3] > 60) return true; return false; }).map(b => b.id) };
    });
    const ratio = v => v / small;
    check('the outline follows brush size, zoom and tip size', [doubled, zoomed].every(v => ratio(v) > 1.8 && ratio(v) < 2.1) && Math.abs(ratio(module.half) - 1) < .1, { small, doubled, zoomed, half: module.half });
    check('a brush that does not follow the stroke keeps its angle at the pointer', Math.abs(module.fixed - 30) < .5, module.fixed);
    check('a huge outline is enlarged instead of drawn at full size', module.huge.pixels < 4e6 && module.huge.wide > 3000, module.huge);
    check('only brushes that stamp sprigs count as sprig brushes', module.stamps.join() === 'true,false,false,false,true,false,false,false' && module.colored, { stamps: module.stamps, colored: module.colored });
    check('no outline is cut off at its edge', module.cut.length === 0, module.cut);
  } finally {
    await page.evaluate(async saved => { await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, saved);
    await frame();
  }
}
