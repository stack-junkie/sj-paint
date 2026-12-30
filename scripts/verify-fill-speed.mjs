// The region finder, distance transform, line art fill, selection outline, fill, wand and color picker give the same results as the old ones
// (scripts/fill-reference.mjs) on a few hundred small random pictures. On a large picture they run in slices, which can be ended, and
// nothing edits the drawing in between.
export async function verifyFillSpeed(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const result = await page.evaluate(async () => {
    const ref = await import('/scripts/fill-reference.mjs');
    const { matchRegion, inSlices } = await import('/src/pixel-region.js');
    const { chamfer } = await import('/src/sj-effects.js');
    const { lineArtRegion, lineFillSteps } = await import('/src/sj-fill.js');
    const { traceMask } = await import('/src/selection-outline.js');
    let state = 12345;
    const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
    const int = n => Math.floor(random() * n), pick = list => list[int(list.length)];
    const failures = [], counts = {};
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const fail = (name, detail) => { if (failures.length < 12) failures.push(`${name}: ${detail}`); };
    const pixels = (w, h, kind) => {
      const data = new Uint8ClampedArray(w * h * 4), put = (x, y, r, g, b, a = 255) => { if (x >= 0 && y >= 0 && x < w && y < h) data.set([r, g, b, a], (y * w + x) * 4); };
      const palette = [[255, 255, 255, 255], [0, 0, 0, 255], [200, 30, 30, 255], [0, 0, 0, 0], [20, 200, 20, 128], [250, 250, 250, 255]];
      if (kind === 'noise') for (let i = 0; i < w * h; i++) data.set(random() < .5 ? pick(palette) : [int(256), int(256), int(256), int(256)], i * 4);
      else if (kind === 'flat') for (let i = 0; i < w * h; i++) data.set(palette[0], i * 4);
      else if (kind === 'clear') for (let i = 0; i < w * h; i++) data.set([int(256), int(256), int(256), 0], i * 4);
      else {
        for (let i = 0; i < w * h; i++) data.set(kind === 'seethrough' ? [255, 255, 255, 0] : palette[0], i * 4);
        if (kind === 'spiral') { let x = w >> 1, y = h >> 1, dx = 1, dy = 0, run = 1, steps = 0; for (let n = 0; n < w * h * 2; n++) { put(x, y, 0, 0, 0); x += dx; y += dy; if (++steps === run) { steps = 0; [dx, dy] = [-dy, dx]; if (!dy) run += 2; } } }
        else if (kind === 'lines' || kind === 'seethrough') for (let n = 0, count = 1 + int(5); n < count; n++) {
          const vertical = random() < .5, at = int(vertical ? w : h), diagonal = random() < .3, shade = pick([[0, 0, 0, 255], [30, 30, 30, 255], [0, 0, 0, 128]]);
          for (let i = 0; i < Math.max(w, h); i++) { if (diagonal) put(i, i + at - (h >> 1), ...shade); else if (vertical) put(at, i, ...shade); else put(i, at, ...shade); }
        }
        else for (let n = 0, count = 1 + int(6); n < count; n++) { const x0 = int(w), y0 = int(h), c = pick(palette); for (let y = y0; y < Math.min(h, y0 + 1 + int(10)); y++) for (let x = x0; x < Math.min(w, x0 + 1 + int(10)); x++) put(x, y, ...c); }
      }
      return data;
    };
    const kinds = ['noise', 'flat', 'clear', 'spiral', 'lines', 'seethrough', 'blocks'];
    const dimension = () => pick([1, 2, 3, 5, 8, 13, 24, 37, 4, 7, 32, 33, 64, 70]);
    for (let round = 0; round < 360; round++) {
      const w = dimension(), h = dimension(), kind = kinds[round % kinds.length], data = pixels(w, h, kind);
      // A seed at the center of a spiral lands on its line, so the others come from anywhere.
      const x = random() < .3 ? int(w) : Math.min(w - 1, w >> 1), y = random() < .3 ? int(h) : Math.min(h - 1, h >> 1);
      const tolerance = pick([0, 0, 1, 10, 60, 255, 300, -5, 0.5]), contiguous = random() < .6;
      const allowed = random() < .3 ? Uint8Array.from({ length: w * h }, () => random() < .8 ? 1 : 0) : null;
      const label = `${kind} ${w}x${h} at ${x},${y} tolerance ${tolerance} ${contiguous ? 'contiguous' : 'global'}${allowed ? ' allowed' : ''}`;
      counts.match = (counts.match ?? 0) + 1;
      const old = ref.matchRegionOld(data, w, h, x, y, tolerance, contiguous, allowed), now = matchRegion(data, w, h, x, y, tolerance, contiguous, allowed);
      if (!(now instanceof Uint8Array) || !same(old, now)) fail('matchRegion', label);
      // An array that does not start on a word boundary takes another path in the finder.
      const shifted = new Uint8ClampedArray(w * h * 4 + 4); shifted.set(data, 4);
      if (round % 7 === 0 && !same(old, matchRegion(shifted.subarray(4), w, h, x, y, tolerance, contiguous, allowed))) fail('matchRegion unaligned', label);

      counts.chamfer = (counts.chamfer ?? 0) + 1;
      const seeds = Uint8Array.from({ length: w * h }, () => random() < pick([0, .02, .2, .6, 1]) ? 1 : 0);
      const dOld = ref.chamferOld(w, h, p => seeds[p]), dNow = chamfer(w, h, p => seeds[p]);
      if (!same(dOld, dNow)) fail('chamfer', `${w}x${h}`);

      counts.lineArt = (counts.lineArt ?? 0) + 1;
      const options = { tolerance: pick([0, 0, 10, 60]), gap: pick([0, 0, 1, 2, 4, 6, 40]), expand: pick([0, 0, 1, 3]) };
      const wanted = ref.lineArtRegionOld(data, w, h, x, y, options);
      if (!same(wanted, lineArtRegion(data, w, h, x, y, options))) fail('lineArtRegion', `${label} ${JSON.stringify(options)}`);
      // The distance to the nearest seed of the old two pass transform is 3 * max + min of the offsets.
      if (round % 3 === 0) {
        let wrong = 0;
        for (let p = 0; p < w * h && !wrong; p++) {
          let best = 1e9;
          for (let q = 0; q < w * h; q++) if (seeds[q]) { const dx = Math.abs((p % w) - (q % w)), dy = Math.abs(((p / w) | 0) - ((q / w) | 0)); best = Math.min(best, 3 * Math.max(dx, dy) + Math.min(dx, dy)); }
          if (best !== dOld[p]) wrong = 1;
        }
        if (wrong) fail('chamfer closed form', `${w}x${h}`);
      }

      counts.outline = (counts.outline ?? 0) + 1;
      for (const mask of [old, seeds, Uint8Array.from(old, v => v * pick([1, 2, 255]))]) {
        const t = ref.traceOutlineOld(mask, w, h), flat = [], area = [];
        traceMask(mask, w, h, (...piece) => flat.push(piece), (x, y, length) => area.push(x, y, length, 1));
        // Horizontal pieces and runs come in the old order. Vertical pieces may come in another, and the stroke is the same.
        const pieces = list => { const out = []; for (let i = 0; i < list.length; i += 4) out.push(list.slice(i, i + 4)); return out; };
        const order = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3], horizontal = piece => piece[1] === piece[3];
        const oldPieces = pieces(t.edge);
        const upright = list => JSON.stringify(list.filter(piece => !horizontal(piece)).sort(order));
        if (!same(t.area, area) || JSON.stringify(oldPieces.filter(horizontal)) !== JSON.stringify(flat.filter(horizontal)) || upright(oldPieces) !== upright(flat)) fail('outline', label);
      }
    }
    // The document's magic wand, fill and invert selection against the same steps made with the old functions.
    const d = paintApp.doc, scratch = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
    // A transparent hit may reuse the layer, but it must still make an editable selection.
    d.newDocument(65, 9);
    const layer = d.activeLayer.canvas, ink = layer.getContext('2d');
    ink.clearRect(0, 0, 65, 9); ink.fillRect(32, 0, 1, 9);
    d.markSaved();
    d.selectByColor(0, 0);
    if (d.activeLayer.canvas !== layer || d.selection.canvas.width !== 32 || d.dirty) fail('clear wand', 'source copied or changed');
    d.invertSelection();
    if (!d.selection.canvas.getContext('2d').getImageData(32, 0, 1, 1).data[3]) fail('clear wand', 'invert lost paint');
    d.commitSelection();
    if (d.dirty || !d.activeLayer.canvas.getContext('2d').getImageData(32, 0, 1, 1).data[3]) fail('clear wand', 'deselect lost paint');
    d.selectByColor(0, 0, { tolerance: 255 });
    if (!d.selection.canvas.getContext('2d').getImageData(32, 0, 1, 1).data[3]) fail('clear wand', 'tolerance lost paint');
    d.commitSelection();
    for (let round = 0; round < 90; round++) {
      const w = pick([3, 6, 9, 16, 25, 40, 64, 77]), h = pick([2, 5, 8, 17, 30, 45]), kind = kinds[round % kinds.length], data = pixels(w, h, kind);
      d.newDocument(w, h);
      d.activeLayer.canvas.getContext('2d').putImageData(new ImageData(data.slice(), w, h), 0, 0);
      const shown = () => d.composite({ onlyActive: true }).getContext('2d').getImageData(0, 0, w, h).data;
      const tolerance = pick([0, 0, 5, 40, 120]), contiguous = random() < .6, label = `${kind} ${w}x${h} tolerance ${tolerance} ${contiguous ? 'contiguous' : 'global'}`;
      if (round % 3) {
        counts.wand = (counts.wand ?? 0) + 1;
        let expected = null;
        for (let step = 0; step < 3; step++) {
          const x = int(w), y = int(h), mode = step ? pick(['add', 'subtract', 'replace']) : 'replace', area = ref.matchRegionOld(shown(), w, h, x, y, tolerance, contiguous);
          if (mode === 'replace' || !expected) expected = Uint8Array.from(area);
          else for (let i = 0; i < area.length; i++) if (area[i]) expected[i] = mode === 'add' ? 1 : 0;
          const applied = d.selectByColor(x, y, { tolerance, contiguous, mode });
          const got = d.selection ? d.selectionMask() : new Uint8Array(w * h);
          if (applied === false && mode === 'subtract') { expected = d.selection ? d.selectionMask() : null; continue; }
          if (!same(expected, got)) { fail('wand', `${label} step ${step} ${mode}`); break; }
        }
        if (d.selection) {
          const before = d.selectionMask();
          d.invertSelection();
          const inverted = d.selection ? d.selectionMask() : new Uint8Array(w * h);
          if (!same(Uint8Array.from(before, v => v ? 0 : 1), inverted)) fail('invert selection', label);
        }
      } else {
        counts.fill = (counts.fill ?? 0) + 1;
        const x = int(w), y = int(h), ctx = scratch(w, h), color = '#12345678';
        ctx.putImageData(d.activeLayer.canvas.getContext('2d').getImageData(0, 0, w, h), 0, 0);
        const image = ctx.getImageData(0, 0, w, h), words = new Uint32Array(image.data.buffer), replacement = 0x78563412, seed = y * w + x;
        let box = null;
        if (words[seed] !== replacement) box = tolerance < 1 ? ref.floodOld(words, replacement, w, h, seed) : ref.paintMaskOld(words, ref.matchRegionOld(image.data, w, h, x, y, tolerance, true), replacement, w, h);
        if (box) ctx.putImageData(image, 0, 0, box.x, box.y, box.width, box.height);
        d.fill(x, y, '#12345678', tolerance);
        if (!same(ctx.getImageData(0, 0, w, h).data, d.activeLayer.canvas.getContext('2d').getImageData(0, 0, w, h).data)) fail('fill', label);
      }
    }
    // Several layers with every setting that changes how they are drawn, and sometimes a floating selection that was moved or turned. A search
    // that reads the picture in bands, all at once or in slices, finds what one of the whole composite finds.
    const exact = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const hex = list => `#${[...list].map(v => v.toString(16).padStart(2, '0')).join('')}`;
    for (let round = 0; round < 72; round++) {
      const w = pick([5, 31, 32, 66]), h = pick([9, 32, 40, 70]), draw = ctx => {
        for (let i = 0; i < 12; i++) { ctx.fillStyle = `hsl(${int(6) * 60} 80% 50% / ${pick([1, 1, .5])})`; ctx.beginPath(); ctx.ellipse(int(w), int(h), 1 + int(w / 2), 1 + int(h / 3), random() * 3, 0, 7); ctx.fill(); } };
      d.newDocument(w, h);
      for (let layer = 0; layer < 3; layer++) {
        if (layer) d.addLayer();
        draw(d.activeLayer.canvas.getContext('2d'));
        d.setLayer(d.activeLayerId, { blend: pick(['normal', 'normal', 'multiply', 'difference']), opacity: pick([1, 1, .6]), clip: layer > 0 && random() < .3 });
        if (random() < .3) { d.addLayerMask(); draw(d.activeLayer.mask.getContext('2d')); }
      }
      d.selectLayer(pick(d.layers).id); d.setBackground(pick(['#ffffff', null]));
      const floating = round % 3;
      if (floating) {
        d.selectRect(1, 1, 3 + int(w / 2), 3 + int(h / 2));
        if (floating === 1) d.translateSelection(int(5) - 2, int(5) - 2); else d._setSelectionTransform([.8, .6, -.6, .8, 4.5, 2]);
      }
      const x = int(w), y = int(h), tolerance = pick([0, 10, 60]), label = `layers round ${round} ${w}x${h} at ${x},${y} tolerance ${tolerance} ${['no', 'moved', 'turned'][floating]} selection`;
      const seen = exact(d.composite()), own = exact(d.composite({ onlyActive: true })), layerPixels = exact(d.activeLayerImage());
      counts.layers = (counts.layers ?? 0) + 1;
      if (d.colorAt(x, y) !== hex(seen.subarray((y * w + x) * 4, (y * w + x) * 4 + 3))) fail('picker', label);
      const run = steps => round % 2 ? inSlices(steps) : (() => { let step; do step = steps.next(); while (!step.done); return step.value; })();
      const steps = round % 9, base = scratch(w, h), color = [30, 60, 90, pick([255, 128])], word = new Uint32Array(Uint8Array.from(color).buffer)[0];
      if (steps < 3) {
        const sampleAll = random() < .7, wanted = ref.matchRegionOld(sampleAll ? seen : own, w, h, x, y, tolerance, true);
        await run(d.selectByColorSteps(x, y, { tolerance, sampleAll }));
        if (!same(wanted, d.selectionMask())) fail('wand', label);
        if (!same(layerPixels, exact(d.activeLayerImage()))) fail('wand changed the picture', label);
        continue;
      }
      const image = new ImageData(layerPixels.slice(), w, h), words = new Uint32Array(image.data.buffer);
      if (steps < 6) {
        const options = { tolerance, gap: pick([0, 2, 5]), expand: pick([0, 2]), onlyActive: random() < .3 };
        ref.paintMaskOld(words, ref.lineArtRegionOld(options.onlyActive ? own : seen, w, h, x, y, options), word, w, h);
        await run(lineFillSteps(d, x, y, color, options));
      } else {
        // The color goes through a canvas on its way in, which can move a see-through one by a step.
        base.fillStyle = hex(color); base.fillRect(0, 0, 1, 1);
        const through = new Uint32Array(base.getImageData(0, 0, 1, 1).data.buffer)[0];
        if (words[y * w + x] !== through) ref.paintMaskOld(words, ref.matchRegionOld(layerPixels, w, h, x, y, tolerance, true), through, w, h);
        await run(d.fillSteps(x, y, hex(color), { tolerance, putDown: true }));
      }
      base.putImageData(image, 0, 0);
      if (d.selection || !same(exact(base.canvas), exact(d.activeLayer.canvas))) fail(steps < 6 ? 'line fill' : 'fill', label);
      const after = exact(d.activeLayer.canvas);
      while (d.canUndo) d.undo();
      while (d.canRedo) d.redo();
      if (!same(after, exact(d.activeLayer.canvas))) fail('redo', label);
    }
    return { failures, counts };
  });
  check('the region finder, distance transform, line art fill, outline, fill, wand and color picker match the old ones on random pictures', result.failures.length === 0, result);

  // A picture just over the size that is searched in slices, with noise, so that a search takes a while.
  try {
    await page.evaluate(() => {
      const d = paintApp.doc, size = 5900, tile = document.createElement('canvas'), t = tile.getContext('2d'), image = t.createImageData(512, 512);
      tile.width = tile.height = 512; let seed = 7;
      for (let i = 0; i < image.data.length; i++) { seed = Math.imul(seed, 1664525) + 1013904223 | 0; image.data[i] = i % 4 === 3 ? 255 : seed >>> 24; }
      t.putImageData(image, 0, 0);
      d.newDocument(size, size); d.begin('Noise');
      const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = c.createPattern(tile, 'repeat'); c.fillRect(0, 0, size, size);
      // Most of the noise is near this gray, so an area that starts here reaches all over the picture.
      c.fillStyle = '#808080'; c.fillRect(size / 2 - 100, size / 2 - 100, 200, 200); d.commit();
      paintApp.setZoom(.1);
      Object.assign(paintApp.state, { tolerance: 45, primary: '#ff0000', opacity: 1, wandContiguous: true, wandMode: 'replace' });
      // Two numbers over a spread of the pixels, and everything else that a canceled command must leave alone.
      window.largeState = () => {
        const data = d.activeLayer.canvas.getContext('2d').getImageData(0, 1000, size, 64).data; let sum = 0; for (let i = 0; i < data.length; i += 97) sum = Math.imul(sum ^ data[i], 16777619);
        return JSON.stringify([sum, d.history, d.revision, Boolean(d.selection), d.hasSelectionSession, d.layers.length]);
      };
      window.clickLarge = tool => {
        paintApp.state.tool = tool; const overlay = document.querySelector('#overlay'), box = overlay.getBoundingClientRect(), at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, pointerId: 1, button: 0, bubbles: true };
        overlay.setPointerCapture = () => {}; overlay.dispatchEvent(new PointerEvent('pointerdown', at));
      };
      window.searching = () => document.querySelector('.search-progress[open]') !== null;
    });
    const ended = () => page.waitForFunction(() => !searching(), null, { timeout: 60000 });
    const toast = () => page.evaluate(() => document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent);
    const state = () => page.evaluate(() => largeState());
    const before = await state(), results = {};
    for (const [tool, way] of [['fill', 'Escape'], ['wand', 'button'], ['line-fill', 'Escape']]) {
      await page.evaluate(tool => clickLarge(tool), tool);
      const open = await page.evaluate(() => searching());
      if (way === 'Escape') await page.keyboard.press('Escape'); else await page.locator('.search-progress button').click();
      await ended();
      results[tool] = { open, same: await state() === before, toast: await toast() };
    }
    check('Escape or Cancel ends a search of a large picture and leaves the drawing and its history as they were', Object.values(results).every(r => r.open && r.same && r.toast.endsWith('canceled.')), results);

    // The pictures are read in bands. Here the read fails after some of them, in the search and then while the new picture is painted.
    const failed = {};
    for (const [tool, reads] of [['wand', 40], ['wand', 300], ['fill', 40], ['line-fill', 40]]) {
      await page.evaluate(([tool, reads]) => {
        const real = CanvasRenderingContext2D.prototype.getImageData; let left = reads; window.readFailed = false;
        CanvasRenderingContext2D.prototype.getImageData = function (...box) { if (!left--) { CanvasRenderingContext2D.prototype.getImageData = real; window.readFailed = true; throw new Error('Read failed.'); } return real.apply(this, box); };
        clickLarge(tool);
      }, [tool, reads]);
      await ended();
      failed[`${tool} ${reads}`] = { reached: await page.evaluate(() => readFailed), same: await state() === before, toast: await toast() };
    }
    check('a search of a large picture that fails leaves the drawing and its history as they were', Object.values(failed).every(r => r.reached && r.same && r.toast.includes('Read failed.')), failed);

    // Keys and clicks go nowhere while it runs, and the window keeps drawing frames.
    const held = await page.evaluate(async () => {
      const gaps = []; let last = performance.now(), on = true;
      const tick = now => { gaps.push(now - last); last = now; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      clickLarge('fill'); let closed;
      const done = new Promise(resolve => { closed = setInterval(() => { if (!searching()) { clearInterval(closed); resolve(); } }, 10); });
      await new Promise(resolve => setTimeout(resolve, 60));
      const open = searching(), top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }));
      const result = { open, covered: !top?.closest('#app'), selected: Boolean(paintApp.doc.selection) };
      await done; on = false;
      return { ...result, longest: Math.round(Math.max(...gaps)), history: paintApp.doc.history.labels.at(-1), focus: document.activeElement.id };
    });
    check('keys and clicks cannot edit the drawing while a large picture is searched, and then the fill is one step', held.open && held.covered && !held.selected && held.history === 'Fill' && held.focus === 'overlay', held);
    await page.evaluate(() => paintApp.doc.undo());
    const undone = await state();

    const edited = await page.evaluate(async () => {
      clickLarge('fill'); await new Promise(resolve => setTimeout(resolve, 40));
      const open = searching(); paintApp.doc.addLayer(); return { open, labels: paintApp.doc.history.labels };
    });
    await ended(); edited.toast = await toast(); edited.after = await page.evaluate(() => paintApp.doc.history.labels);
    await page.evaluate(() => paintApp.doc.undo());
    check('a search ends without a trace when something else changes the drawing', edited.open && edited.toast.includes('drawing changed') && edited.after.join() === edited.labels.join() && JSON.parse(await state())[0] === JSON.parse(undone)[0], edited);

    const fresh = await page.evaluate(async () => { clickLarge('wand'); await new Promise(resolve => setTimeout(resolve, 40)); const open = searching(); paintApp.doc.newDocument(40, 30); return { open }; });
    await ended(); Object.assign(fresh, await page.evaluate(() => { const d = paintApp.doc; return { size: [d.width, d.height], steps: d.history.labels.length, selection: Boolean(d.selection), dirty: d.dirty }; }));
    check('a new document ends a search and stays as it is', fresh.open && fresh.size.join() === '40,30' && !fresh.steps && !fresh.selection && !fresh.dirty, fresh);
  } finally {
    // The scripted clicks have no pointer to capture. The suites after this one do.
    await page.evaluate(async ({ project, state }) => { delete document.querySelector('#overlay').setPointerCapture; for (const name of ['largeState', 'clickLarge', 'searching', 'readFailed']) delete window[name]; await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.setZoom(state.zoom); paintApp.doc.markSaved(); }, initial);
  }
}
