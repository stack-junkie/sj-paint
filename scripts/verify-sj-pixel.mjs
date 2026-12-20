// Pixel art set: the pixel pen, whole number scaling with hard edges, and a palette from the picture.
export async function verifySjPixel(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, colors: localStorage.getItem('paint-colors') }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const unit = await page.evaluate(async () => {
      const { createPixelStroke, scaledSize } = await import('/src/sj-pixel.js');
      const run = (options, points) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 16; const c = canvas.getContext('2d', { willReadFrequently: true });
        const stroke = createPixelStroke(c, { color: '#ff0000', ...options }); for (const [x, y] of points) stroke.move(x, y); stroke.end();
        const data = c.getImageData(0, 0, 16, 16).data, cells = []; let soft = 0;
        for (let i = 0; i < 256; i++) { if (data[i * 4 + 3]) cells.push(`${i % 16},${i >> 4}`); if (data[i * 4 + 3] % 255) soft++; }
        return { cells: cells.join(' '), soft, alpha: data[3 + (points[0][1] * 16 + points[0][0]) * 4] }; };
      // A stair, and a path that goes right two cells and then down.
      const steps = [[0.5, 0.5], [1.5, 0.5], [2.5, 0.5], [2.5, 1.5], [2.5, 2.5]], stair = [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5], [2.5, 1.5], [2.5, 2.5]];
      return { plain: run({ perfect: false }, stair), perfect: run({ perfect: true }, stair), corner: run({ perfect: true }, steps), jump: run({ perfect: true }, [[0.5, 0.5], [7.5, 3.5]]),
        block: run({ size: 4, perfect: false }, [[5, 6]]), faint: run({ opacity: .5, perfect: false }, [[3, 3], [3.2, 3.4], [3.6, 3.1]]), sizes: [scaledSize(10, 3), scaledSize(10, -3), scaledSize(1, -8)] };
    });
    check('the pixel pen fills whole cells with hard edges, and pixel perfect removes the corner cell of each L shaped step', unit.plain.cells === '0,0 1,0 1,1 2,1 2,2' && unit.perfect.cells === '0,0 1,1 2,2' &&
      unit.corner.cells === '0,0 1,0 2,1 2,2' && unit.plain.soft === 0 && unit.perfect.soft === 0, unit);
    check('fast movement leaves an unbroken line, larger sizes snap to a grid, and a cell is painted once per stroke', unit.jump.cells.split(' ').length === 8 && unit.block.cells.split(' ').length === 16 && unit.block.cells.startsWith('4,4') &&
      unit.faint.cells === '3,3' && unit.faint.alpha === 128 && unit.sizes.join() === '30,3,1', unit);

    await page.evaluate(() => { paintApp.doc.newDocument(32, 24); paintApp.setZoom(8); Object.assign(paintApp.state, { primary: '#ff0000', size: 1, opacity: 1 }); });
    await page.locator('#sj-bar [data-tool="pixel-pen"]').click(); await frame();
    const chosen = await page.evaluate(() => ({ tool: paintApp.state.tool, options: !document.querySelector('#pixel-pen-options').hidden, perfect: document.querySelector('#pixel-perfect').checked }));
    const area = await page.locator('#overlay').boundingBox(), at = (x, y) => [area.x + x * 8 + 4, area.y + y * 8 + 4];
    await page.mouse.move(...at(2, 2)); await page.mouse.down(); for (const [x, y] of [[3, 2], [3, 3], [4, 3], [4, 4], [10, 4]]) await page.mouse.move(...at(x, y)); await page.mouse.up(); await frame();
    const drawn = await page.evaluate(() => { const d = paintApp.doc, data = d.activeLayer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data, cells = []; let soft = 0;
      for (let i = 0; i < d.width * d.height; i++) { if (data[i * 4 + 3]) cells.push(`${i % d.width},${Math.floor(i / d.width)}`); if (data[i * 4 + 3] % 255 || (data[i * 4 + 3] && data[i * 4] !== 255)) soft++; }
      return { cells: cells.join(' '), soft, undo: d.history.labels.at(-1) }; });
    check('Pixel pen is an SJ bar tool that draws a pixel perfect line as one undo step', chosen.tool === 'pixel-pen' && chosen.options && chosen.perfect && drawn.cells === '2,2 3,3 4,4 5,4 6,4 7,4 8,4 9,4 10,4' && drawn.soft === 0 && drawn.undo === 'Pixel pen', { chosen, drawn });

    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"pixel-scale\"]').click(); await page.locator('#dialog select[name="factor"]').selectOption('3'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const larger = await page.evaluate(() => { const d = paintApp.doc, data = d.activeLayer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data; let soft = 0, painted = 0;
      for (let i = 3; i < data.length; i += 4) { if (data[i]) painted++; if (data[i] % 255) soft++; } return { size: [d.width, d.height], soft, painted, corner: data[(6 * d.width + 6) * 4 + 3], outside: data[(5 * d.width + 6) * 4 + 3], undo: d.history.labels.at(-1) }; });
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"pixel-scale\"]').click(); await page.locator('#dialog select[name="factor"]').selectOption('-3'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const smaller = await page.evaluate(() => { const d = paintApp.doc, data = d.activeLayer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data, cells = [];
      for (let i = 0; i < d.width * d.height; i++) if (data[i * 4 + 3] === 255) cells.push(`${i % d.width},${Math.floor(i / d.width)}`); return { size: [d.width, d.height], cells: cells.join(' ') }; });
    check('Pixel scale multiplies the picture with hard edges and divides it back exactly', larger.size.join() === '96,72' && larger.soft === 0 && larger.painted === 81 && larger.corner === 255 && larger.outside === 0 && larger.undo === 'Resize' &&
      smaller.size.join() === '32,24' && smaller.cells === drawn.cells, { larger, smaller });

    const scaling = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js'), { redrawInBackground } = await import('/src/redraw-job.js');
      const bytes = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.join();
      const look = d => JSON.stringify([d.width, d.height, d.revision, d.dirty, d.canUndo, d.canRedo, d.history, d.hasSelectionSession, d.activeLayerId, d.selection && [bytes(d.selection.canvas), d.selection.transform, d.selection.layerId], d.layers.map(layer => bytes(layer.canvas))]);
      const make = moved => { const d = new PaintDocument(32, 24); d.begin('Ink'); const c = d.paintCanvas.getContext('2d'); c.fillStyle = '#ff000080'; c.fillRect(0, 0, 32, 24); c.fillStyle = '#0000ff'; c.fillRect(4, 4, 8, 8); d.commit(); d.markSaved();
        d.selectRect(3, 3, 12, 12); if (moved) d.translateSelection(6, 5); return d; };
      const scale = (d, draw) => d.resize(96, 72, { scale: true, target: 'document', smooth: false, draw }), result = {};
      for (const moved of [false, true]) {
        const d = make(moved), before = look(d), stop = new AbortController(), running = scale(d, (job, surfaces) => redrawInBackground(job, surfaces, { signal: stop.signal })), during = look(d);
        stop.abort(); const answer = await running, after = look(d); d.cancelSelection(); const given = look(d), other = make(moved); other.cancelSelection();
        const here = make(moved), away = make(moved); scale(here); await scale(away, (job, surfaces) => redrawInBackground(job, surfaces));
        const pixels = item => [item.width, item.height, ...item.layers.map(layer => bytes(layer.canvas))].join(), same = pixels(here) === pixels(away) && here.history.labels.join() === away.history.labels.join(); here.undo(); away.undo();
        result[moved ? 'moved' : 'still'] = { answer, during: during === before, after: after === before, given: given.replace(d.activeLayerId, '') === look(other).replace(other.activeLayerId, ''), same, undone: pixels(here) === pixels(away) };
      }
      return result;
    });
    check('a canceled Pixel scale leaves a floating selection, the pixels and the history as they were', Object.values(scaling).every(item => item.answer === false && item.during && item.after && item.given), scaling);
    check('Pixel scale puts a floating selection down and gives the same picture when a worker draws it', Object.values(scaling).every(item => item.same && item.undone), scaling);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(20, 10); d.begin('colors'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff0000'; c.fillRect(0, 0, 20, 10); c.fillStyle = '#0000ff'; c.fillRect(10, 0, 10, 10); d.commit(); });
    await page.locator('#sj-bar [data-action="palette-from-picture"]').click(); await frame();
    await page.locator('#pal-preview .pal-loose span').first().waitFor();
    await page.locator('#dialog button[type="submit"]').click();
    await page.locator('#sj-palette [data-color]').first().waitFor();
    const palette = await page.evaluate(() => ({ saved: localStorage.getItem('paint-colors'), slots: [...document.querySelectorAll('#sj-palette [data-color]')].map(button => button.dataset.color) }));
    check('Palette from picture saves the two colors in SJ Palette and preserves ribbon colors', palette.saved === initial.colors && palette.slots.length === 2 && palette.slots.includes('#ff0000') && palette.slots.includes('#0000ff'), palette);
    await page.locator('#sj-palette [data-color="#ff0000"]').click();
    await page.locator('#sj-palette [data-color="#0000ff"]').click({button:'right'});
    check('SJ swatches choose the primary and secondary colors', await page.evaluate(() => paintApp.state.primary === '#ff0000' && paintApp.state.secondary === '#0000ff'));
    await page.locator('[data-pal="more"]').click();
    await page.locator('[data-pal="remove"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#pal-grid [data-pos]').length === 1);
    await page.locator('[data-pal="undo"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#pal-grid [data-pos]').length === 2);
    check('The builder has a labeled finish action and keeps advanced options tucked away', await page.locator('[data-pal="done"]').textContent() === 'Finish palette' && !await page.locator('#pal-mode').isVisible());
    await page.locator('[data-pal="done"]').click(); await frame();
    const compact = await page.evaluate(() => {
      const panel = document.querySelector('#sj-palette');
      return panel.dataset.side === 'float' && panel.offsetWidth < 260 && !panel.querySelector('[data-pal="add"]').offsetWidth;
    });
    await page.locator('#sj-palette [data-color="#0000ff"]').click();
    await page.locator('#sj-palette [data-color="#ff0000"]').click({button:'right'});
    check('Undo restores deleted colors and compact swatches set both colors', compact &&
      await page.evaluate(() => paintApp.state.primary === '#0000ff' && paintApp.state.secondary === '#ff0000'));
    await page.locator('[data-pal="shades"]').click();
    const shadeCount = parseInt(await page.locator('#pal-preview p').textContent(), 10);
    await page.getByRole('button', { name: 'Add to palette', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('#pal-grid [data-pos]').length > 2);
    const shades = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('#pal-grid [data-pos]')];
      return { size: new Set(cells.map(b => b.dataset.color)).size, count: cells.length,
        shapes: new Set(cells.map(b => b.offsetWidth + 'x' + b.offsetHeight)).size,
        compact: document.querySelector('#sj-palette').dataset.side === 'float' };
    });
    check('Make shades in the compact palette saves equally sized swatches and retains the source once', shades.compact && shades.shapes === 1 && shades.count === shades.size && shades.count === shadeCount + 2, shades);
    await page.locator('[data-pal="builder"]').click();
    await page.locator('[data-pal="undo"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#pal-grid [data-pos]').length === 2);
    await page.locator('[data-pal="done"]').click();
    for (const side of ['left','right','top','bottom']) {
      await page.locator('#pal-position').selectOption(side); await frame();
      if (side === 'left') await checkPaletteDrag(page, check);
      const docked = await page.evaluate(side => {
        const panel = document.querySelector('#sj-palette'), area = document.querySelector('#viewport');
        const bounds = panel.getBoundingClientRect(), canvas = area.getBoundingClientRect();
        return panel.dataset.side === side && panel.querySelector('[data-color]').offsetHeight > 0 &&
          (side === 'left' ? bounds.right <= canvas.left : side === 'right' ? bounds.left >= canvas.right :
            side === 'top' ? bounds.bottom <= canvas.top : bounds.top >= canvas.bottom);
      }, side);
      check('Compact SJ Palette docks at the ' + side + ' without covering the viewport', docked);
    }
    await page.locator('[data-pal="builder"]').click(); await frame();
    check('Edit returns to the palette builder', await page.locator('[data-pal="sources"]').isVisible());
    await page.locator('[data-pal="sources"]').click();
    const sources = await page.locator('#pal-sources button:visible').allTextContents();
    check('Add colors groups manual entry, file import, picture extraction, the color picker and matching colors', sources.join() === 'Enter or paste colors…,Import palette…,From picture…,Color picker,Matching colors', sources);
    await page.locator('[data-pal="sources"]').click();
    const layers = page.locator('.layers-group [data-action="layers"]');
    const opened = !await page.locator('#layers-panel').isVisible();
    if (opened) await layers.click();
    await frame();
    const split = page.locator('[data-dock="right"] .pane-split:not(.pane-depth)').first();
    const originalHeight = (await page.locator('#layers-panel').boundingBox()).height;
    await split.press('ArrowDown'); await frame();
    check('The divider resizes Layers and the palette together', (await page.locator('#layers-panel').boundingBox()).height > originalHeight);
    await page.locator('#layers-panel .pane-toggle').click(); await frame();
    const floating = await page.locator('#layers-panel.floating-pane').count();
    await page.locator('#layers-panel .pane-toggle').click(); await frame();
    check('Layers floats and returns to the last dock', floating === 1 && await page.locator('[data-dock="right"] #layers-panel').isVisible());
    await page.locator('#sj-palette .pane-toggle').click();
    await page.locator('[data-menu="sj"]').click();
    await page.locator('[data-command="reset-viewports"]').click(); await frame();
    check('Reset restores the builder and leaves its colors intact', await page.locator('[data-dock="right"] #pal-grid [data-pos]').count() === 2);
    await page.evaluate(() => {
      const d = paintApp.doc;
      d.newDocument(480, 230);
      d.begin('Swatch sheet');
      const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = '#202027';
      c.fillRect(0, 0, 480, 230);
      c.fillStyle = '#eeeeee';
      c.font = 'bold 17px sans-serif';
      c.fillText('Ocean', 20, 28);
      c.fillText('Rose', 20, 135);
      ['#13253a', '#244368', '#4177a2', '#639dc4', '#a1d0e8'].forEach((v,i) => {
        c.fillStyle = v;
        c.fillRect(20 + 90*i, 40, 80, 60);
      });
      ['#481029', '#862346', '#b63b61', '#dd6d88', '#ffb6be'].forEach((v,i) => {
        c.fillStyle = v;
        c.beginPath();
        c.arc(60 + 90*i, 182, 31, 0, 2*Math.PI);
        c.fill();
      });
      d.commit();
    });
    await page.locator('#sj-bar [data-action="palette-from-picture"]').click();
    await page.locator('#dialog select[name=kind]').selectOption('swatches');
    const matches = page.locator('.pal-match');
    await matches.first().waitFor();
    check('Swatch review shows rectangles and circles, hiding the count limit', await matches.count() === 10 &&
      !await page.locator('#dialog input[name=count]').isVisible());
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    for (const value of ['light','dark']) {
      await page.evaluate(value => document.documentElement.dataset.theme = value, value);
      await page.locator('#dialog').screenshot({ path: 'output/swatch-review-' + value + '.png' });
    }
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    await matches.first().click();
    await page.locator('.pal-review input').uncheck();
    check('Exclusion survives switching to a flat palette', await page.locator('.pal-review strong').textContent() === '9 colors');
    await page.locator('.pal-review input').check();
    await page.locator('.pal-map canvas').click({position:{x:8,y:8}});
    check('Clicking the image samples a missed color', await page.locator('.pal-point').getAttribute('title') === '#202027');
    await page.locator('.pal-point').click();
    await matches.first().click();
    await page.locator('#dialog button[type="submit"]').click();
    const groups = page.locator('#pal-grid .pal-keep-row');
    await groups.first().waitFor();
    const rows = await groups.evaluateAll(els => els.map(el => [...el.children].map(b => b.dataset.color)));
    check('Restored swatches save in separate reading-order rows', rows.length === 2 && rows[0].length === 5 &&
      rows[0][0] === '#13253a' && rows[1][4] === '#ffb6be', rows);
    await page.evaluate(() => paintApp.doc.selectRect(0, 0, 480, 110));
    await page.locator('#sj-bar [data-action="palette-from-picture"]').click();
    await page.locator('#dialog select[name=kind]').selectOption('swatches');
    await page.locator('#dialog select[name=source]').selectOption('Selection');
    await page.waitForFunction(() => document.querySelector('.pal-map canvas')?.height === 110);
    check('Detection uses only the selected part of the picture', await matches.count() === 5);
    await page.locator('#dialog select[name=kind]').selectOption('exact');
    await page.locator('#pal-preview .pal-loose span').first().waitFor();
    check('Returning to exact colors restores the limit and clears the map',
      await page.locator('#dialog input[name=count]').isEnabled() && await matches.count() === 0);
    await page.locator('#dialog-cancel').click();
    await page.evaluate(() => paintApp.doc.deselect());
    if (opened) await layers.click();
    await page.locator('[data-pal="close"]').click();
  } finally {
    await page.evaluate(async saved => { if (saved.colors === null) localStorage.removeItem('paint-colors'); else localStorage.setItem('paint-colors', saved.colors);
      await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}

async function checkPaletteDrag(page, check) {
  await page.evaluate(() => {
    paintApp.doc.newDocument(320, 160);
    paintApp.setZoom(1);
    paintApp.state.size = 30;
  });
  await page.locator('#sj-bar [data-tool="sj-brush"]').click();
  await page.locator('#sj-brush-pick').click();
  await page.locator('#menu [data-command="sjbrush:mark-water"]').click();
  const grid = await page.locator('#pal-grid').boundingBox();
  const canvas = await page.locator('#overlay').boundingBox();
  // A selection from the palette footer across the canvas used to start a
  // native text drag on the next left stroke, cancelling the paint gesture.
  await page.mouse.move(grid.x + 15, grid.y + grid.height - 12);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width + 14, canvas.y + 90, { steps: 8 });
  await page.mouse.up();
  const covered = await page.evaluate(() => getSelection().containsNode(document.querySelector('#overlay'), true));
  const before = await page.evaluate(() => paintApp.doc._undo.length);
  for (const [button, y] of [['left', 40], ['right', 120]]) {
    await page.mouse.move(canvas.x + 40, canvas.y + y);
    await page.mouse.down({ button });
    await page.mouse.move(canvas.x + 260, canvas.y + y, { steps: 8 });
    await page.mouse.up({ button });
  }
  const after = await page.evaluate(() => {
    const doc = paintApp.doc, c = doc.activeLayer.canvas.getContext('2d');
    return { undo: doc._undo.length, painted: [0, 80].map(y => c.getImageData(0, y, 320, 80).data.some((v, i) => i % 4 === 3 && v)) };
  });
  check('Left and right brushes both paint after dragging across a docked palette',
    !covered && after.undo === before + 2 && after.painted.every(Boolean), { covered, before, after });
  const drops = await page.evaluate(() => {
    const view = document.querySelector('#viewport');
    const hover = transfer => {
      view.dispatchEvent(new DragEvent('dragover', { dataTransfer: transfer, cancelable: true }));
      return view.classList.contains('drop-target');
    };
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'Palette label');
    const text = hover(transfer);
    transfer.items.add(new File([''], 'drawing.png'));
    const file = hover(transfer);
    view.dispatchEvent(new DragEvent('dragleave'));
    return { text, file, cleared: !view.classList.contains('drop-target') };
  });
  check('Only dragged files highlight the canvas for dropping', !drops.text && drops.file && drops.cleared, drops);
}
