// Paint edits: what a stroke copies, what undo and cancel restore, and what a partial redraw shows.
export async function verifyPaintTransaction(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const touched = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js');
      const d = new PaintDocument(200, 150), ink = (canvas, color, x, y) => { const c = canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, y, 30, 30); };
      d.begin('Base'); ink(d.activeLayer.canvas, '#ff0000', 0, 0); d.commit(); d.addLayerMask(); d.addLayer('Painted'); d.addLayer('Upper');
      d.selectLayer(d.layers[1].id);
      const others = new Set(d.layers.filter(layer => layer !== d.activeLayer).flatMap(layer => [layer.canvas, layer.mask]).filter(Boolean));
      const proto = CanvasRenderingContext2D.prototype, { getImageData, drawImage } = proto;
      let reads = 0, copies = 0;
      proto.getImageData = function (...args) { if (others.has(this.canvas)) reads++; return getImageData.apply(this, args); };
      proto.drawImage = function (source, ...args) { if (others.has(source)) copies++; return drawImage.call(this, source, ...args); };
      try { d.begin('Stroke', { paint: true }); ink(d.activeLayer.canvas, '#0000ff', 40, 40); d.commit(); }
      finally { Object.assign(proto, { getImageData, drawImage }); }
      const entry = d._undo.at(-1), kept = entry.layers.map(layer => layer.canvas.same ? 'same' : `${layer.canvas.x},${layer.canvas.y},${layer.canvas.data.width}x${layer.canvas.data.height}`);
      return { reads, copies, kept };
    });
    check('a paint edit neither reads nor copies the layers it cannot change', touched.reads === 0 && touched.copies === 0, touched);
    check('undo keeps only the painted rectangle of the painted layer', touched.kept.join() === 'same,40,40,30x30,same', touched);

    const budget = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js');
      const d = new PaintDocument(100, 100); d.addLayer(); d.addLayer();
      d.begin('Stroke', { paint: true }); const paint = d._retainedSnapshotBytes().gesture;
      d.setLayer(d.layers[0].id, { opacity: .5 }); const changed = d._retainedSnapshotBytes().gesture; d.cancel();
      return { paint, changed, after: d._retainedSnapshotBytes().gesture };
    });
    check('an open paint edit counts only the surfaces it copied', budget.paint === 40000 && budget.changed === 120000 && budget.after === 0, budget);

    // Each change runs inside an open paint edit, after a stroke. Cancel and undo must both give back the starting picture.
    const hazards = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js');
      const ink = (canvas, color, x = 0, y = 0, w = 12, h = 12) => { const c = canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, y, w, h); };
      const make = () => {
        const d = new PaintDocument(40, 30);
        d.begin('Base'); ink(d.activeLayer.canvas, '#ff0000'); d.commit(); d.addLayerMask(); d.begin('Mask'); ink(d.activeLayer.mask, '#000000', 5, 5, 4, 4); d.commit();
        d.addLayer('Middle'); d.begin('Middle ink'); ink(d.activeLayer.canvas, 'rgba(0,160,0,0.5)', 8, 8); d.commit(); d.addLayerMask(); d.groupLayer();
        d.addLayer('Upper'); d.begin('Upper ink'); ink(d.activeLayer.canvas, '#0000ff', 20, 10); d.commit();
        d.selectLayer(d.layers[1].id); d.markSaved();
        return d;
      };
      const lower = d => d.layers[0], select = (d, index) => { d.selectLayer(d.layers[index].id); return d.activeLayer; };
      const changes = {
        'nothing else': () => {},
        'a stroke on another layer': d => ink(select(d, 0).canvas, '#ffff00', 2, 2),
        'a stroke on two other layers': d => { ink(select(d, 0).canvas, '#ffff00', 2, 2); ink(select(d, 2).canvas, '#ff00ff', 4, 4); },
        'a stroke on another mask': d => { select(d, 0); ink(d.activeLayer.mask, '#000000', 0, 0, 40, 30); },
        'layer pixels while the mask is edited': d => { ink(d.activeLayer.mask, '#000000', 1, 1); ink(d.activeLayer.canvas, '#00ffff', 1, 1); },
        'a fill on another layer': d => { select(d, 0); d.fill(1, 1, '#123456'); },
        'an effect on another layer': d => { select(d, 2); d.invertColors(); },
        'clear on another layer': d => { select(d, 0); d.clear(); },
        'layer properties, then a direct stroke': d => { d.setLayer(lower(d).id, { opacity: .3, blend: 'multiply' }); ink(lower(d).canvas, '#ffff00', 2, 2); },
        'resize': d => { d.resize(20, 15, { scale: true }); ink(lower(d).canvas, '#ffff00', 2, 2); },
        'canvas size': d => { d.resizeCanvas(50, 20, { offsetX: 3 }); ink(lower(d).canvas, '#ffff00', 2, 2); },
        'flip': d => d.flip(), 'rotate': d => d.rotate(90),
        'a new layer': d => { d.addLayer(); ink(d.activeLayer.canvas, '#ffff00'); ink(lower(d).canvas, '#ffff00'); },
        'a deleted layer': d => d.deleteLayer(lower(d).id), 'a duplicate': d => { d.duplicateLayer(lower(d).id); ink(lower(d).canvas, '#ffff00'); },
        'merge': d => d.mergeDown(d.layers[2].id), 'reorder': d => d.moveLayer(lower(d).id, 2), 'ungroup': d => d.ungroup(d.layers[1].group),
        'an applied mask': d => d.removeLayerMask(lower(d).id, { apply: true }), 'an inverted mask': d => d.invertLayerMask(lower(d).id),
      };
      const shot = d => JSON.stringify(d.serialize()), wrong = [];
      for (const [name, change] of Object.entries(changes)) for (const maskEditing of [false, true]) for (const ending of ['cancel', 'undo', 'redo']) {
        const d = make(), label = `${name}, ${maskEditing ? 'mask' : 'pixels'}, ${ending}`; d.maskEditing = maskEditing;
        const start = shot(d), revision = d.revision, steps = d._undo.length;
        d.begin('Stroke', { paint: true }); ink(d.paintCanvas, '#00ff00', 3, 3, 9, 9); change(d);
        if (ending === 'cancel') d.cancel();
        else {
          d.commit(); const done = shot(d);
          if (d._undo.length !== steps + 1 || !d.dirty) wrong.push(`${label}: history`);
          d.undo(); if (ending === 'redo') { d.redo(); if (shot(d) !== done) wrong.push(`${label}: redo`); d.undo(); }
        }
        if (shot(d) !== start || d.revision !== revision || d.dirty) wrong.push(label);
      }
      return wrong;
    });
    check('cancel, undo and redo are exact whatever else changes during a paint edit', hazards.length === 0, hazards);

    const session = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js');
      const d = new PaintDocument(40, 30), ink = (color, x) => { const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, 0, 10, 10); };
      const pixels = () => d.layers.map(layer => layer.canvas.toDataURL()).join();
      d.begin('Base'); ink('#ff0000', 0); d.commit(); d.addLayer(); d.begin('Upper'); ink('#0000ff', 0); d.commit();
      d.selectRect(0, 0, 8, 8); d.moveSelection(20, 5); const start = pixels();
      d.begin('Stroke', { paint: true }); ink('#00ff00', 12); let thrown = false;
      d.activeLayerId = d.layers[1].id;
      try { d._edit('Fails', () => { throw new Error('no'); }); } catch { thrown = true; }
      const open = Boolean(d._transaction) && d.hasSelectionSession; d.cancel();
      return { thrown, open, restored: pixels() === start, selected: Boolean(d.selection) };
    });
    check('a failed command inside a selection gives the open paint edit its own snapshot back', session.thrown && session.open && session.restored && session.selected, session);

    const settled = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js');
      const d = new PaintDocument(60, 40); d.addLayer(); d.markSaved(); const steps = d._undo.length, revision = d.revision;
      const c = () => d.activeLayer.canvas.getContext('2d');
      d.begin('Nothing', { paint: true }); d.commit(); const empty = d._undo.length === steps && !d.dirty && d.revision === revision;
      d.begin('Same pixels', { paint: true }); c().fillRect(0, 0, 5, 5); c().clearRect(0, 0, 5, 5); d.commit(); const same = d._undo.length === steps && !d.dirty;
      d.begin('Dot', { paint: true }); c().fillRect(0, 0, 5, 5); d.commit(); const dirty = d.dirty && d._undo.length === steps + 1;
      d.undo(); const clean = !d.dirty; d.redo(); d.markSaved(); d.historyJump(0); const jumped = d.dirty; d.historyJump(steps + 1);
      return { empty, same, dirty, clean, jumped, back: !d.dirty };
    });
    check('paint edits that change nothing add no undo step, and saved state follows undo, redo and history jumps', Object.values(settled).every(Boolean), settled);

    const lock = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js');
      const d = new PaintDocument(40, 30); d.setBackground(null);
      const soft = () => { const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = 'rgba(255,0,0,0.5)'; c.fillRect(0, 0, 20, 30); };
      d.begin('Soft'); soft(); d.commit(); d.setLayer(d.activeLayerId, { lockAlpha: true }); d.addLayer();
      const alpha = () => d.composite().getContext('2d').getImageData(5, 5, 1, 1).data[3], before = alpha();
      d.begin('Stroke', { paint: true }); d.activeLayer.canvas.getContext('2d').fillRect(30, 0, 5, 5); const during = alpha(); d.commit();
      return { before, during, after: alpha() };
    });
    check('a stroke leaves the look of the other locked layers alone', lock.before === lock.during && lock.before === lock.after, lock);

    const regions = await page.evaluate(async () => {
      const { PaintDocument, BLEND_MODES } = await import('/src/engine.js');
      const dot = (c, color, x, y, r) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
      const features = {
        plain: () => {}, 'no background': d => d.setBackground(null), opacity: d => d.setLayer(d.activeLayerId, { opacity: .4 }),
        ...Object.fromEntries(BLEND_MODES.slice(1).map(([blend]) => [blend, d => { d.setLayer(d.activeLayerId, { blend }); d.setLayer(d.layers[2].id, { blend, opacity: .7 }); }])),
        mask: d => { d.addLayerMask(); d.begin('Mask'); dot(d.activeLayer.mask.getContext('2d'), 'rgba(0,0,0,.6)', 50, 40, 17); d.commit(); },
        'mask editing': d => { d.addLayerMask(); d.maskEditing = true; },
        'clipped above': d => d.setLayer(d.layers[2].id, { clip: true }), 'clipped itself': d => d.setLayer(d.activeLayerId, { clip: true }),
        'clipped to a masked layer': d => { d.addLayerMask(d.layers[0].id); d.begin('Mask'); dot(d.layers[0].mask.getContext('2d'), '#000', 40, 40, 20); d.commit(); d.setLayer(d.activeLayerId, { clip: true }); },
        'hidden clip base': d => { d.setLayer(d.layers[2].id, { clip: true }); d.setLayer(d.activeLayerId, { visible: false }); },
        'alpha lock': d => d.setLayer(d.activeLayerId, { lockAlpha: true }),
        group: d => { d.groupLayer(); d.setGroup(d.activeLayer.group, { opacity: .5 }); }, 'hidden group': d => { d.groupLayer(d.layers[2].id); d.setGroup(d.layers[2].group, { visible: false }); },
        'floating selection': d => { d.selectRect(20, 15, 40, 30); d.rotate(20); },
      };
      const wrong = [], options = { gpu: undefined, cpu: { willReadFrequently: true } };
      for (const [kind, settings] of Object.entries(options)) for (const [name, apply] of Object.entries(features)) {
        const d = new PaintDocument(97, 83);
        for (let i = 0; i < 3; i++) { if (i) d.addLayer(); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d'); dot(c, `hsl(${i * 110} 80% 45% / .6)`, 30 + i * 12, 35 + i * 6, 25); dot(c, `hsl(${i * 70 + 40} 80% 45%)`, 60 - i * 9, 50, 14); d.commit(); }
        d.selectLayer(d.layers[1].id); apply(d);
        const surface = () => { const canvas = document.createElement('canvas'); canvas.width = d.width; canvas.height = d.height; return canvas.getContext('2d', settings); };
        const partial = surface(), full = surface(), data = c => c.getImageData(0, 0, d.width, d.height).data;
        d.begin('Stroke', { paint: true }); d.renderTo(partial);
        for (const [x, y, r, color] of [[25, 30, 8, '#ff8800'], [48, 44, 11, 'rgba(0,80,255,.5)'], [90, 78, 12, '#00aa44'], [2, 2, 9, 'rgba(90,0,90,.8)']]) {
          dot(d.paintCanvas.getContext('2d'), color, x, y, r);
          d.renderTo(partial, { region: { left: x - r - 1, top: y - r - 1, right: x + r + 1, bottom: y + r + 1 } });
        }
        d.renderTo(full); const a = data(partial), b = data(full); let different = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) different++;
        if (different) wrong.push(`${name}, ${kind}: ${different}`);
      }
      const d = new PaintDocument(20, 20), c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.canvas.width = c.canvas.height = 20;
      c.fillStyle = '#ff0000'; c.fillRect(0, 0, 20, 20);
      d.renderTo(c, { region: { left: 4.5, top: 4.5, right: 8.5, bottom: 8.5 } }); const at = (x, y) => [...c.getImageData(x, y, 1, 1).data].join();
      const edges = [at(3, 4), at(4, 4), at(8, 8), at(9, 8)]; d.renderTo(c, { region: { left: 30, top: 30, right: 40, bottom: 40 } });
      return { wrong, edges, outside: at(0, 0) };
    });
    check('redrawing only the changed region gives the same pixels as a full redraw for every layer feature', regions.wrong.length === 0, regions);
    check('a region covers whole pixels and leaves everything outside it alone', regions.edges.join('|') === '255,0,0,255|255,255,255,255|255,255,255,255|255,0,0,255' && regions.outside === '255,0,0,255', regions);

    const bounded = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js'), wrong = [];
      const shot = d => JSON.stringify(d.serialize()), dot = (canvas, x, y) => { const c = canvas.getContext('2d'); c.fillStyle = 'rgba(0,90,200,.6)'; c.fillRect(x, y, 10, 10); };
      const said = (d, given) => { const kept = given ? d.beginStroke('Stroke') : void d.begin('Stroke', { paint: true }); return (x, y) => { kept?.keep({ left: x, top: y, right: x + 10, bottom: y + 10 }); dot(d.paintCanvas, x, y); }; };
      for (const kind of ['plain', 'alpha lock', 'mask']) for (const given of [true, false]) {
        const d = new PaintDocument(80, 60); d.begin('Base'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = 'rgba(255,0,0,.5)'; c.fillRect(0, 0, 35, 60); d.commit(); d.addLayer(); d.selectLayer(d.layers[0].id);
        if (kind === 'alpha lock') d.setLayer(d.activeLayerId, { lockAlpha: true }); if (kind === 'mask') { d.addLayerMask(); d.maskEditing = true; }
        const start = shot(d), steps = d._undo.length; let ink = said(d, given); ink(28, 20); ink(74, 55); d.commit();
        const done = shot(d), alpha = d.layers[0].canvas.getContext('2d').getImageData(36, 22, 1, 1).data[3]; if (done === start || (kind === 'alpha lock' && alpha)) wrong.push(`${kind} ${given} result`);
        d.undo(); if (shot(d) !== start || d._undo.length !== steps) wrong.push(`${kind} ${given} undo`); d.redo(); if (shot(d) !== done) wrong.push(`${kind} ${given} redo`);
        // Anything other than the stroke can change pixels that the stroke never named.
        d.undo(); ink = said(d, given); ink(2, 2); d.clear(); d.commit(); if (d._undo.length > steps) d.undo(); if (shot(d) !== start) wrong.push(`${kind} ${given} nested change`);
        const count = d._undo.length; const kept = d.beginStroke('Nothing'); kept.keep({ left: 0, top: 0, right: 20, bottom: 20 }); d.commit(); if (d._undo.length !== count) wrong.push(`${kind} ${given} empty`);
      }
      return wrong;
    });
    check('a stroke that says where it paints commits, undoes and redoes like one that does not', bounded.length === 0, bounded);

    const joined = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js'), shot = d => JSON.stringify(d.serialize()), wrong = [];
      const dot = (d, x, kept) => { kept?.keep({ left: x, top: 5, right: x + 10, bottom: 15 }); d.paintCanvas.getContext('2d').fillRect(x, 5, 10, 10); };
      for (const maskEditing of [false, true]) for (const says of [false, true]) {
        const d = new PaintDocument(80, 30); if (maskEditing) { d.addLayerMask(); d.maskEditing = true; }
        const start = shot(d), steps = d._undo.length;
        // The first stroke never ended, so the second one joins its edit. It may not say where it paints.
        dot(d, 5, d.beginStroke('First')); dot(d, 50, says ? d.beginStroke('Second') : void d.begin('Second', { paint: true })); d.commit();
        const done = shot(d), added = d._undo.length - steps; d.undo(); if (added !== 1 || shot(d) !== start) wrong.push(`undo, mask ${maskEditing}, ${says}`); d.redo(); if (shot(d) !== done) wrong.push(`redo, mask ${maskEditing}, ${says}`);
      }
      return wrong;
    });
    check('undo takes back everything in an edit that a second stroke joined', joined.length === 0, joined);

    const reports = await page.evaluate(async () => {
      const { createStroke, BRUSHES } = await import('/src/brushes.js'), { createEraserStroke } = await import('/src/eraser.js'), { createCanvas } = await import('/src/engine.js'), { createSjStroke, SJ_BRUSHES, symmetryMatrices } = await import('/src/sj-brushes.js'), { brushSample } = await import('/scripts/brush-sample.mjs');
      const wrong = [];
      const run = (name, make, optional = false) => {
        const c = createCanvas(160, 120).getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, 160, 120);
        let boxes = []; const stroke = make(c, box => boxes.push(box)); let before = c.getImageData(0, 0, 160, 120).data, calls = 0;
        const step = move => {
          boxes = []; move(); calls += boxes.length; if (optional && !calls) return; const after = c.getImageData(0, 0, 160, 120).data;
          for (let i = 0; i < after.length; i++) if (after[i] !== before[i]) { const x = (i >> 2) % 160, y = Math.floor((i >> 2) / 160); if (!boxes.some(b => x >= b.left && x < b.right && y >= b.top && y < b.bottom)) { wrong.push(`${name} at ${x},${y}`); break; } }
          before = after;
        };
        for (const [x, y] of [[-5, 10], [30, 30], [90, 35], [91, 100], [155, 118]]) step(() => stroke.move(x, y, .7)); step(() => stroke.end());
        if (!calls && !optional) wrong.push(`${name} reports nothing`);
      };
      for (const { id } of BRUSHES) run(id, (c, onPaint) => createStroke(c, id, { size: 14, color: '#ff0000', opacity: .8, seed: 4, onPaint }));
      for (const [name, options] of Object.entries({ erase: {}, fade: { opacity: .5 }, replace: { mode: 'replace', primary: '#808080', secondary: '#00ff00' } })) run(name, (c, onPaint) => createEraserStroke(c, { size: 9, ...options, onPaint }));
      // An SJ brush may report nothing, which makes the editor redraw everything. One that reports must report it all.
      for (const brush of brushSample(SJ_BRUSHES)) for (const mode of ['off', 'radial-6']) run(`${brush.id} ${mode}`, (c, onPaint) => createSjStroke(c, brush, { size: 14, color: '#ff0000', opacity: .8, seed: 4, mirrors: symmetryMatrices(mode, 160, 120), onPaint }), true);
      // Collected dabs must end up as the same picture as dabs put down one move at a time.
      for (const { id } of BRUSHES) {
        const [one, batched] = [false, true].map(batch => {
          const c = createCanvas(160, 120).getContext('2d'), stroke = createStroke(c, id, { size: 14, color: '#ff0000', opacity: .8, seed: 4, batch });
          const ink = () => { const d = c.getImageData(0, 0, 160, 120).data; let sum = 0; for (let i = 3; i < d.length; i += 4) sum += d[i]; return sum; };
          stroke.move(10, 10, .7); stroke.move(30, 30, .7); if (batch && ink()) wrong.push(`${id} paints before flush`);
          stroke.flush(); if (!ink()) wrong.push(`${id} does not flush`);
          stroke.move(90, 35, .7); stroke.move(91, 100, .7); stroke.move(155, 118, .7); stroke.end();
          return ink();
        });
        // The GPU may smooth edges slightly differently when dabs arrive in larger groups.
        if (Math.abs(one - batched) > one * .01) wrong.push(`${id} differs when batched: ${one}, ${batched}`);
      }
      return wrong;
    });
    check('brushes and the eraser report every region they change, and collected dabs paint the same stroke', reports.length === 0, reports);

    // The editor shows a held stroke exactly, whether or not its tool reports regions, and settles the panel at the end.
    const overlay = await page.evaluate(() => {
      const d = paintApp.doc; d.newDocument(300, 200); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = 'rgba(200,40,40,.6)'; c.fillRect(20, 20, 200, 120); d.commit(); d.addLayer('Painted'); d.addLayer('Upper'); d.setLayer(d.activeLayerId, { blend: 'multiply' });
      const u = d.activeLayer.canvas.getContext('2d'); d.begin('Upper'); u.fillStyle = 'rgba(40,200,80,.5)'; u.fillRect(60, 50, 150, 120); d.commit(); d.selectLayer(d.layers[1].id);
      paintApp.setZoom(1); if (!paintApp.state.layers) paintApp.actions.layers();
      const box = document.querySelector('#overlay').getBoundingClientRect(); return { x: box.x, y: box.y };
    });
    const shows = () => page.evaluate(() => {
      const d = paintApp.doc, canvas = document.querySelector('#canvas'), full = document.createElement('canvas'); full.width = d.width; full.height = d.height;
      const c = full.getContext('2d'); d.renderTo(c);
      const a = canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data, b = c.getImageData(0, 0, d.width, d.height).data; let different = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) different++;
      return different;
    });
    const thumb = () => page.evaluate(() => document.querySelector(`[data-thumb="${paintApp.doc.activeLayerId}"]`).toDataURL());
    for (const [tool, lockAlpha] of [['pencil', false], ['watercolor', false], ['sj-brush', false], ['eraser', false], ['pixel-pen', false], ['gradient', false], ['pencil', true]]) {
      await page.evaluate(([tool, lockAlpha]) => { const { doc, state } = paintApp; doc.setLayer(doc.activeLayerId, { lockAlpha }); state.tool = tool; state.size = 24; }, [tool, lockAlpha]); await frame();
      const name = lockAlpha ? `${tool} with alpha lock` : tool, still = await thumb(), different = [];
      await page.mouse.move(overlay.x + 40, overlay.y + 40); await page.mouse.down(); await frame(); different.push(await shows());
      for (const [x, y] of [[90, 60], [140, 130], [230, 150], [260, 30]]) { await page.mouse.move(overlay.x + x, overlay.y + y, { steps: 3 }); await frame(); different.push(await shows()); }
      await page.mouse.up(); await frame(); different.push(await shows());
      check(`${name}: the picture is exact at every point of a held stroke`, different.every(count => count === 0), different);
      if (tool === 'pencil' && !lockAlpha) check('the layer thumbnail shows the stroke after it ends', await thumb() !== still);
      await page.keyboard.press('Control+z'); await frame();
      check(`${name}: the picture is exact after undo`, await shows() === 0);
    }
    await page.evaluate(() => {
      const { doc, state } = paintApp, calls = window.__strokeCalls = []; state.tool = 'pencil'; doc.setLayer(doc.activeLayerId, { lockAlpha: false });
      const renderTo = doc.renderTo; doc.renderTo = function (ctx, options = {}) { calls.push(options.region ? 'region' : 'full'); return renderTo.call(this, ctx, options); }; window.__restoreRender = () => { delete doc.renderTo; delete window.__strokeCalls; return calls; };
    });
    await frame(); await page.evaluate(() => window.__strokeCalls.length = 0);
    await page.mouse.move(overlay.x + 40, overlay.y + 40); await page.mouse.down(); await frame();
    for (let i = 1; i < 6; i++) { await page.mouse.move(overlay.x + 40 + i * 12, overlay.y + 60); await frame(); }
    await page.keyboard.press('Escape'); await page.mouse.up(); await frame();
    const calls = await page.evaluate(() => window.__restoreRender());
    check('a held stroke redraws only what it changed', calls.slice(1, 6).join() === 'region,region,region,region,region' && calls.at(-1) === 'full', calls);

    // A stroke that fails while it moves, when its dabs reach the picture or when it ends leaves the drawing as it was.
    await page.evaluate(() => {
      const d = paintApp.doc; d.newDocument(300, 200); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = 'rgba(200,40,40,.6)'; c.fillRect(20, 20, 200, 120); c.fillStyle = '#2060c0'; c.fillRect(90, 60, 150, 90); d.commit(); d.addLayer('Upper'); d.selectLayer(d.layers[0].id); d.markSaved();
      Object.assign(paintApp.state, { size: 14, opacity: 1, sjBrush: 'ink-pen', sjStabilizer: 0, sjSymmetry: 'off', sjSnap: true, primary: '#108040' });
      const box = document.querySelector('#toast'); window.__toasts = []; window.__toastWatch = new MutationObserver(() => window.__toasts.push(box.textContent)); window.__toastWatch.observe(box, { childList: true });
    });
    const now = () => page.evaluate(() => {
      const d = paintApp.doc, o = document.querySelector('#overlay');
      return { pixels: d.layers.map(layer => [...layer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data].join()).join('|'), steps: d._undo.length, open: Boolean(d._transaction), dirty: d.dirty,
        held: Array.from({ length: 16 }, (_, id) => id).some(id => o.hasPointerCapture(id)), idle: window.dispatchEvent(new Event('beforeunload', { cancelable: true })) };
    });
    const at = async (x, y, steps = 3) => { const b = await page.locator('#overlay').boundingBox(); await page.mouse.move(b.x + x, b.y + y, { steps }); };
    const hold = async () => { await at(40, 40); await page.mouse.down(); await at(90, 70); await frame(); };
    const another = async () => { await at(200, 120); await page.mouse.down(); await at(250, 160); await page.mouse.up(); await frame(); };
    const settle = () => page.waitForTimeout(650); // Longer than the hold that snaps a stroke to a shape.
    const faults = {
      // The surface a brush collects its dabs on refuses to draw.
      move: () => { const proto = OffscreenCanvasRenderingContext2D.prototype, names = ['fill', 'fillRect', 'drawImage'], kept = names.map(name => proto[name]); for (const name of names) proto[name] = () => { throw new Error('Injected failure'); }; window.__repair = () => names.forEach((name, i) => { proto[name] = kept[i]; }); },
      // The layer refuses the finished dabs once, after the old picture has been put back.
      flush: () => { const c = paintApp.doc.activeLayer.canvas.getContext('2d'), draw = c.drawImage; let calls = 0; c.drawImage = function (...args) { if (++calls === 2) throw new Error('Injected failure'); return draw.apply(this, args); }; window.__repair = () => { delete c.drawImage; }; },
    };
    for (const tool of ['sj-brush', 'pencil', 'watercolor']) for (const stage of ['start', 'move', 'flush', 'end', 'snap']) {
      if (stage === 'snap' && tool !== 'sj-brush') continue; // Only SJ brushes snap.
      await page.evaluate(tool => { paintApp.state.tool = tool; }, tool); await frame();
      const before = await now(), arm = () => page.evaluate(faults[['flush', 'end'].includes(stage) ? 'flush' : 'move']); await page.evaluate(() => { window.__toasts.length = 0; });
      if (stage === 'start') await arm(); await hold(); const painted = await now(); if (stage !== 'start') await arm();
      if (stage === 'snap') await settle();
      else if (stage === 'end') await page.evaluate(() => {
        // Both events arrive before the next frame, so the last dabs are put down by the end of the stroke.
        const o = document.querySelector('#overlay'), r = o.getBoundingClientRect(), pointerId = Array.from({ length: 16 }, (_, id) => id).find(id => o.hasPointerCapture(id));
        for (const type of ['pointermove', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType: 'mouse', clientX: r.left + 130, clientY: r.top + 110 }));
      });
      else { await at(130, 110); await frame(); await at(150, 90); await frame(); }
      const broken = await now(); await page.evaluate(() => window.__repair()); await settle(); await page.mouse.up(); await frame();
      const after = await now(), toasts = await page.evaluate(() => [...window.__toasts]);
      // The browser itself gives the pointer back once the real button is up, which the scripted end of a stroke leaves down.
      const cleared = !broken.open && (stage === 'end' || !broken.held) && !after.held && broken.idle && broken.pixels === before.pixels && after.pixels === before.pixels && after.steps === before.steps;
      await another(); const second = await now(); await page.keyboard.press('Control+z'); await frame(); const undone = await now();
      check(`${tool}: a stroke that fails in ${stage} is taken back whole, reported once, and the next stroke undoes exactly`, (stage === 'start') === (painted.pixels === before.pixels) && cleared && toasts.join() === 'Injected failure' &&
        second.steps === before.steps + 1 && second.pixels !== before.pixels && undone.pixels === before.pixels && undone.steps === before.steps,
      { painted: painted.pixels !== before.pixels, broken: { ...broken, pixels: broken.pixels === before.pixels }, after: after.pixels === before.pixels, toasts, steps: [before.steps, after.steps, second.steps, undone.steps], undone: undone.pixels === before.pixels });
    }

    await page.evaluate(() => { Object.assign(paintApp.state, { tool: 'rectangle', outline: 'sj-ink-pen', fillStyle: 'none', size: 8 }); window.__toasts.length = 0; }); await frame();
    const bare = await now(); await at(60, 40); await page.mouse.down(); await at(160, 120); await page.mouse.up(); await frame();
    await page.evaluate(`(${faults.move})(); document.querySelector('[data-tool="pencil"]').click(); window.__repair()`); await frame();
    const refused = await now(), told = await page.evaluate(() => [...window.__toasts]); await page.evaluate(() => { paintApp.state.tool = 'pencil'; }); await another(); const next = await now(); await page.keyboard.press('Control+z'); await frame();
    check('a shape whose brush outline fails is taken back whole, reported once, and the next stroke undoes exactly', refused.pixels === bare.pixels && !refused.open && refused.steps === bare.steps && told.join() === 'Injected failure' && next.steps === bare.steps + 1 && (await now()).pixels === bare.pixels,
      { same: refused.pixels === bare.pixels, open: refused.open, steps: [bare.steps, refused.steps, next.steps], told });

    // What the user can do with the other hand while a stroke is held. Each takes the stroke back first.
    const interruptions = {
      Undo: () => page.keyboard.press('Control+z'), 'a tool shortcut': () => page.keyboard.press('e'), 'the Resize dialog': () => page.keyboard.press('Control+w'),
      'another layer': () => page.evaluate(() => document.querySelector(`#layer-list [data-layer-select="${paintApp.doc.layers[1].id}"]`).click()),
    };
    for (const [name, act] of Object.entries(interruptions)) {
      await page.evaluate(() => { paintApp.state.tool = 'sj-brush'; paintApp.state.size = 14; }); await frame();
      const before = await now(); await hold(); await act(); await frame(); const during = await now();
      if (await page.locator('#dialog[open]').count()) await page.keyboard.press('Escape');
      await at(150, 100); await page.mouse.up(); await frame();
      await page.evaluate(() => { const { doc, state } = paintApp; doc.selectLayer(doc.layers[0].id); state.tool = 'sj-brush'; state.size = 14; }); await frame(); const after = await now();
      await another(); const second = await now(); await page.keyboard.press('Control+z'); await frame(); const undone = await now();
      check(`${name} while a stroke is held takes the stroke back and leaves nothing behind`, !during.open && !during.held && during.pixels === before.pixels && after.pixels === before.pixels && after.steps === before.steps && second.steps === before.steps + 1 && undone.pixels === before.pixels,
        { open: during.open, held: during.held, during: during.pixels === before.pixels, after: after.pixels === before.pixels, steps: [before.steps, after.steps, second.steps], undone: undone.pixels === before.pixels });
    }
    for (const [name, change] of Object.entries({ 'canvas size': () => paintApp.doc.resizeCanvas(360, 170, { offsetX: 12 }), scale: () => paintApp.doc.resize(150, 100, { scale: true }), 'active layer': () => paintApp.doc.selectLayer(paintApp.doc.layers[1].id) })) {
      const before = await now(); await hold(); await page.evaluate(change); await frame(); await at(140, 60); await page.mouse.up(); await frame();
      const after = await now(); await page.keyboard.press('Control+z'); await frame(); const undone = await now();
      check(`a change of ${name} under a held stroke undoes with it in one exact step`, !after.open && after.steps === before.steps + 1 && undone.pixels === before.pixels && undone.steps === before.steps, { open: after.open, steps: [before.steps, after.steps, undone.steps], undone: undone.pixels === before.pixels });
      await page.evaluate(() => paintApp.doc.selectLayer(paintApp.doc.layers[0].id)); await frame();
    }

    const recovery = await page.evaluate(async () => {
      const d = paintApp.doc; d.newDocument(60, 40); d.addLayer(); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d');
      for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(${i * 4},${255 - i * 4},90,${i / 60})`; c.fillRect(i, 0, 1, 40); } d.commit(); d.addLayerMask(); d.selectRect(5, 5, 20, 20);
      const decode = async url => { const image = new Image(); image.src = url; await image.decode(); const canvas = document.createElement('canvas'); canvas.width = 60; canvas.height = 40; const c = canvas.getContext('2d'); c.drawImage(image, 0, 0); return [...c.getImageData(0, 0, 60, 40).data].join(); };
      const pixels = async project => Promise.all(project.layers.flatMap(layer => [layer.png, layer.mask]).filter(Boolean).map(decode)), expected = d.serialize();
      const { toBlob } = HTMLCanvasElement.prototype; let blocking = 0; HTMLCanvasElement.prototype.toBlob = function (...args) { blocking++; return toBlob.apply(this, args); };
      let project; try { const pending = d.recoveryText(); d.cancelSelection(); d.clear(); project = JSON.parse(await pending); } finally { HTMLCanvasElement.prototype.toBlob = toBlob; }
      const bare = value => JSON.stringify({ ...value, layers: value.layers.map(({ png, mask, ...rest }) => ({ ...rest, masked: Boolean(mask), png: png.slice(0, 22) })) });
      return { blocking, same: bare(project) === bare(expected), pixels: (await pixels(project)).join('|') === (await pixels(expected)).join('|') };
    });
    check('a recovery copy holds the drawing as it was when asked, encoded off the drawing thread', recovery.blocking === 0 && recovery.same && recovery.pixels, recovery);
  } finally {
    await page.mouse.up();
    await page.evaluate(() => window.__toastWatch?.disconnect());
    await page.evaluate(async saved => { if (paintApp.state.layers !== saved.state.layers) paintApp.actions.layers(); await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    await frame();
  }
}
