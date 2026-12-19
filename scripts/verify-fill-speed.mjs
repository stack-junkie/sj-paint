// The faster region finder, mask painter, distance transform, line art fill and selection outline give the same results as the old ones
// (scripts/fill-reference.mjs) on a few hundred small random pictures.
export async function verifyFillSpeed(page, check) {
  const initial = await page.evaluate(() => paintApp.doc.serialize());
  const result = await page.evaluate(async () => {
    const ref = await import('/scripts/fill-reference.mjs');
    const { matchRegion, paintMask } = await import('/src/engine.js');
    const { chamfer } = await import('/src/sj-effects.js');
    const { lineArtRegion } = await import('/src/sj-fill.js');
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
    const dimension = () => pick([1, 2, 3, 5, 8, 13, 24, 37, 4, 7]);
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

      for (const value of [0x01020304, 0xffffffff]) {
        counts.paint = (counts.paint ?? 0) + 1;
        const base = new Uint32Array(data.buffer.slice(0)), a = base.slice(), b = base.slice();
        const boxOld = ref.paintMaskOld(a, old, value, w, h), boxNow = paintMask(b, now, value, w, h);
        if (!same(a, b) || JSON.stringify(boxOld) !== JSON.stringify(boxNow)) fail('paintMask', label);
      }

      counts.chamfer = (counts.chamfer ?? 0) + 1;
      const seeds = Uint8Array.from({ length: w * h }, () => random() < pick([0, .02, .2, .6, 1]) ? 1 : 0);
      const dOld = ref.chamferOld(w, h, p => seeds[p]), dNow = chamfer(w, h, p => seeds[p]);
      if (!same(dOld, dNow)) fail('chamfer', `${w}x${h}`);

      counts.lineArt = (counts.lineArt ?? 0) + 1;
      const options = { tolerance: pick([0, 0, 10, 60]), gap: pick([0, 0, 1, 2, 4, 6, 40]), expand: pick([0, 0, 1, 3]) };
      const wanted = ref.lineArtRegionOld(data, w, h, x, y, options);
      for (const method of ['auto', 'balls', 'distance']) {
        const got = lineArtRegion(data, w, h, x, y, { ...options, method });
        if (!same(wanted, got)) fail('lineArtRegion', `${label} ${JSON.stringify(options)} ${method}`);
      }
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
    const d = paintApp.doc, scratch = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };
    for (let round = 0; round < 90; round++) {
      const w = pick([3, 6, 9, 16, 25, 40]), h = pick([2, 5, 8, 17, 30]), kind = kinds[round % kinds.length], data = pixels(w, h, kind);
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
    return { failures, counts };
  });
  await page.evaluate(project => paintApp.doc.load(project), initial);
  check('the faster region finder, mask painter, distance transform, line art fill and outline match the old ones on random pictures', result.failures.length === 0, result);
}
