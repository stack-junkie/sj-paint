// Dragging a selection redraws only what changed. What is on screen must still be what a full redraw gives.
const SIZES = { ordinary: [900, 600], large: [17000, 420] };

export async function verifySelectionDrag(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => {
    const pixels = canvas => {
      // Reading the screen canvas itself would move it off the graphics card.
      const held = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }), ctx = held.getContext('2d');
      ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, held.width, held.height).data;
    };
    const screen = document.querySelector('#canvas'), { drawImage } = CanvasRenderingContext2D.prototype;
    window.dragCheck = {
      build([width, height]) {
        const { doc } = paintApp; doc.newDocument(width, height); let seed = 5;
        const next = n => (seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (seed >>> 8) % n);
        const fill = (canvas, alpha) => { const c = canvas.getContext('2d'); for (let i = 0; i < 160; i++) { c.fillStyle = `hsl(${next(360)} 70% 50% / ${alpha})`; c.fillRect(next(Math.min(width, 1400)), next(height), 20 + next(90), 10 + next(70)); } };
        fill(doc.activeLayer.canvas, 1);
        for (const settings of [{ opacity: .8 }, { blend: 'multiply' }, { lockAlpha: true }, { clip: true }, { blend: 'screen', opacity: .6 }]) { doc.addLayer(); fill(doc.activeLayer.canvas, .7); doc.setLayer(doc.activeLayerId, settings); }
        for (const index of [1, 3]) { doc.selectLayer(doc.layers[index].id); doc.selectRect(90 + index * 60, 80, 200, 180); doc.addLayerMask(doc.activeLayerId, { fromSelection: true }); doc.commitSelection(); }
      },
      /** Compare the screen with a full redraw of the document. `far` counts the pixels more than 4 steps off. */
      compare() {
        const { doc } = paintApp, seen = pixels(screen), full = doc.composite(), s = document.querySelector('#stage').getBoundingClientRect(), c = screen.getBoundingClientRect(), k = c.width / screen.width;
        const wanted = Object.assign(document.createElement('canvas'), { width: screen.width, height: screen.height }), ctx = wanted.getContext('2d');
        ctx.drawImage(full, Math.round((s.left - c.left) / k), Math.round((s.top - c.top) / k)); full.width = full.height = 0;
        const b = ctx.getImageData(0, 0, wanted.width, wanted.height).data; let far = 0, most = 0;
        for (let i = 0; i < b.length; i += 4) { const d = Math.max(Math.abs(seen[i] - b[i]), Math.abs(seen[i + 1] - b[i + 1]), Math.abs(seen[i + 2] - b[i + 2]), Math.abs(seen[i + 3] - b[i + 3])); if (d > 4) far++; most = Math.max(most, d); }
        return { far, most, share: far / (b.length / 4) };
      },
      /** Count the changed surfaces in main memory that are sent to the screen canvas until `stop` is called. */
      watch() {
        let sent = 0; const written = new WeakSet();
        CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) {
          if (this.canvas === screen && written.has(source) && source.getContext('2d').getContextAttributes().willReadFrequently) sent++;
          written.add(this.canvas); return drawImage.call(this, source, ...rest);
        };
        return () => { CanvasRenderingContext2D.prototype.drawImage = drawImage; return sent; };
      },
    };
  });
  const place = (kind, index) => page.evaluate(([kind, index]) => {
    const { doc, state } = paintApp, g = doc.getSelectionGeometry({ zoom: state.zoom }), s = document.querySelector('#stage').getBoundingClientRect();
    const [x, y] = kind === 'move' ? g.center : kind === 'rotate' ? g.rotationHandle : g.handles[index];
    return [s.left + x * state.zoom, s.top + y * state.zoom];
  }, [kind, index]);
  try {
    for (const [size, dimensions] of Object.entries(SIZES)) {
      await page.evaluate(dimensions => { dragCheck.build(dimensions); paintApp.state.tool = 'select'; paintApp.state.transparentSelection = false; paintApp.setZoom(1); const v = document.querySelector('#viewport'); v.scrollLeft = v.scrollTop = 0; }, dimensions);
      await frames();
      for (const [layer, wand] of [[0], [2], [2, true], [3], [4], [5]]) {
        await page.evaluate(([layer, wand]) => { const { doc } = paintApp; doc.selectLayer(doc.layers[layer].id); doc.selectRect(250, 150, 220, 160); if (wand) { doc.commitSelection(); doc.selectByColor(300, 200, { tolerance: 40, contiguous: false }); } }, [layer, wand]);
        await frames();
        const name = `${size} picture, layer ${layer + 1} of 6${wand ? ', magic wand' : ''}`, during = [];
        for (const [kind, index, dx, dy] of [['move', 0, 47, 31], ['resize', 4, 60, 44], ['rotate', 0, 70, 50], ['move', 0, -90, -40]]) {
          const [x, y] = await place(kind, index), stop = await page.evaluateHandle(() => dragCheck.watch());
          await page.mouse.move(x, y); await page.mouse.down(); await frames();
          for (let step = 1; step <= 3; step++) { await page.mouse.move(x + dx * step / 3, y + dy * step / 3); await frames(); during.push({ kind, step, ...await page.evaluate(() => dragCheck.compare()) }); }
          const sent = await stop.evaluate(stop => stop()); during.at(-1).sent = sent;
          await page.mouse.up(); await frames(); during.push({ kind, step: 'released', ...await page.evaluate(() => dragCheck.compare()) });
        }
        // The smoothed rim of a turned or scaled selection may come out a little different on the graphics card.
        check(`Selection drag: the screen shows a full redraw in every frame, ${name}`, during.every(item => item.step === 'released' ? item.far === 0 : item.share < .004 && item.most < 100), during.filter(item => item.far));
        if (size === 'ordinary') check(`Selection drag: no changed surface is sent to the screen from main memory, ${name}`, during.every(item => !item.sent), during.map(item => item.sent).filter(Boolean));
        await page.evaluate(() => paintApp.doc.commitSelection()); await frames();
        const dropped = await page.evaluate(() => dragCheck.compare()); await page.evaluate(() => paintApp.doc.undo()); await frames();
        const undone = await page.evaluate(() => dragCheck.compare());
        check(`Selection drag: the screen shows a full redraw after the drop and after undo, ${name}`, dropped.far === 0 && undone.far === 0, { dropped, undone });
      }
    }
    // What changes during a drag besides the selection must show as well, and a canceled drag must leave nothing behind.
    await page.evaluate(dimensions => { const { doc } = paintApp; dragCheck.build(dimensions); doc.selectLayer(doc.layers[2].id); doc.selectRect(250, 150, 220, 160); }, SIZES.ordinary); await frames();
    const [x, y] = await place('move');
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 20, { steps: 3 }); await frames();
    const pixels = await page.evaluate(() => {
      const { doc } = paintApp, held = doc.composite().getContext('2d', { willReadFrequently: true }).getImageData(0, 0, doc.width, doc.height).data; doc.commit(); doc.commitSelection();
      const kept = doc.composite().getContext('2d', { willReadFrequently: true }).getImageData(0, 0, doc.width, doc.height).data; doc.undo(); return held.every((value, i) => value === kept[i]);
    });
    check('Selection drag: a copy of the picture made during a drag has the pixels that the drop leaves', pixels, pixels);
    await page.mouse.up(); await frames();
    await page.evaluate(() => paintApp.doc.selectRect(250, 150, 220, 160)); await frames();
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 20, { steps: 3 }); await frames();
    const changed = [];
    await page.evaluate(() => { paintApp.setZoom(2); }); await frames(); changed.push(await page.evaluate(() => dragCheck.compare()));
    await page.evaluate(() => { paintApp.setZoom(1); paintApp.doc.setSelectionTransparency(false); }); await frames(); changed.push(await page.evaluate(() => dragCheck.compare()));
    await page.keyboard.press('Escape'); await page.mouse.up(); await frames(); changed.push(await page.evaluate(() => dragCheck.compare()));
    check('Selection drag: the screen shows a full redraw after a zoom, another change and a cancel during a drag', changed.every(item => item.share < .004 && item.most < 100) && changed.at(-1).far === 0, changed);
    const reading = await page.evaluate(() => {
      const { doc } = paintApp, proto = CanvasRenderingContext2D.prototype, { getImageData } = proto; dragCheck.build([900, 600]); doc.selectLayer(doc.layers[0].id);
      doc.markSaved(); const steps = doc.history.labels.length; let reads = 0; doc.selectRect(250, 150, 220, 160); doc.beginSelectionTransform({ kind: 'move' }, [300, 200]);
      proto.getImageData = function (...box) { reads++; return getImageData.apply(this, box); };
      const states = [];
      try { for (const to of [[340, 230], [360, 250], [300, 200]]) { doc.updateSelectionTransform(to); states.push(doc.dirty); } } finally { proto.getImageData = getImageData; }
      doc.commit(); doc.commitSelection(); const still = { dirty: doc.dirty, steps: doc.history.labels.length - steps };
      doc.selectRect(250, 150, 220, 160); doc.beginSelectionTransform({ kind: 'move' }, [300, 200]); doc.updateSelectionTransform([340, 230]); doc.commit(); const moved = doc.dirty; doc.commitSelection();
      return { reads, states, still, moved, steps: doc.history.labels.length - steps };
    });
    check('Selection drag: no frame reads pixels back to see what changed', reading.reads === 0, reading);
    check('Selection drag: a drag back to where it began is not a change, and a drag elsewhere is one', JSON.stringify([reading.states, reading.still, reading.moved, reading.steps]) === '[[true,true,false],{"dirty":false,"steps":0},true,1]', reading);
  } finally {
    await page.mouse.up();
    await page.evaluate(async initial => {
      const { doc, state } = paintApp; delete window.dragCheck; doc.cancel(); await doc.load(initial.project); Object.assign(state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    await frames();
  }
}
