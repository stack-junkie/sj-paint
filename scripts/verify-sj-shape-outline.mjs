// Shape outlines drawn with SJ brushes, chosen from the SJ section of the Outline menu.
export async function verifySjShapeOutline(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const unit = await page.evaluate(async () => {
      const { drawShape } = await import('/src/shapes.js'), { SJ_BRUSHES } = await import('/src/sj-brushes.js');
      const brush = id => SJ_BRUSHES.find(b => b.id === id);
      const draw = (type, options, box = [20, 20, 180, 100]) => { const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 120; const c = canvas.getContext('2d', { willReadFrequently: true });
        drawShape(c, type, ...box, { stroke: '#ff0000', fill: '#0000ff', lineWidth: 8, ...options }); return c.getImageData(0, 0, 200, 120); };
      const at = (image, x, y) => [...image.data.slice((y * 200 + x) * 4, (y * 200 + x) * 4 + 4)];
      const runs = (image, y) => { let count = 0, on = false; for (let x = 0; x < 200; x++) { const now = at(image, x, y)[3] > 128; if (now && !on) count++; on = now; } return count; };
      const ink = image => { let n = 0; for (let i = 3; i < image.data.length; i += 4) if (image.data[i]) n++; return n; };
      const same = (a, b) => a.data.every((v, i) => v === b.data[i]);
      const dotted = { outline: 'sj-dotted', outlineBrush: brush('dotted') }, solid = draw('rectangle', { outline: 'solid' });
      const dots = draw('rectangle', dotted), filled = draw('rectangle', { ...dotted, fillStyle: 'solid' });
      return { dotsTop: runs(dots, 20), solidTop: runs(solid, 20), inside: at(dots, 100, 60)[3], repeat: same(dots, draw('rectangle', dotted)), fill: at(filled, 100, 60), color: at(dots, 20, 20),
        shapes: ['line', 'curve', 'oval', 'rounded-rectangle', 'triangle', 'star5', 'heart', 'cloud-callout', 'oval-callout', 'lightning'].map(type => [type, ink(draw(type, dotted)) > 100, runs(draw(type, { outline: 'sj-ink-pen', outlineBrush: brush('ink-pen') }), 60) >= 1]),
        missing: same(draw('rectangle', { outline: 'sj-gone' }), solid), none: ink(draw('rectangle', { outline: 'none' })), half: at(draw('rectangle', { outline: 'sj-fineliner', outlineBrush: brush('fineliner'), opacity: .5 }), 100, 20)[3] };
    });
    check('a shape outline drawn with an SJ brush follows the outline, repeats exactly and keeps the fill', unit.dotsTop > 4 && unit.solidTop === 1 && unit.inside === 0 && unit.repeat && unit.fill.join() === '0,0,255,255' && unit.color.join() === '255,0,0,255', unit);
    check('every kind of shape path takes an SJ brush outline', unit.shapes.every(([, drawn, inked]) => drawn && inked), unit.shapes);
    check('an outline whose brush is gone draws solid, no outline stays empty and opacity applies once', unit.missing && unit.none === 0 && unit.half > 110 && unit.half < 145, unit);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(300, 200); paintApp.setZoom(1); paintApp.state.primary = '#ff0000'; paintApp.state.size = 10; paintApp.state.outline = 'solid'; paintApp.state.fillStyle = 'none'; });
    await page.locator('[data-tool="rectangle"]').click();
    const opened = await page.evaluate(() => { const start = performance.now(); document.querySelector('#outline').click(); return performance.now() - start; });
    // Samples are drawn once they are on screen, so wait for the first page of them and then for the last one.
    const samples = () => page.waitForFunction(() => { const box = document.querySelector('#menu').getBoundingClientRect(), shown = [...document.querySelectorAll('#menu .sj-outline canvas')].filter(c => { const r = c.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; });
      return shown.length > 0 && shown.every(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v)); });
    await samples();
    const waiting = await page.evaluate(() => [...document.querySelectorAll('#menu .sj-outline canvas')].filter(c => !c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v)).length);
    await page.keyboard.press('End'); await samples(); await page.keyboard.press('Home');
    check('the Outline menu opens at once and draws the samples of SJ brushes as they come on screen', opened < 500 && waiting > 100, { opened, waiting });
    const menu = await page.evaluate(async () => { const { SJ_BRUSHES, changesPaint } = await import('/src/sj-brushes.js');
      const items = [...document.querySelectorAll('#menu button')].map(b => b.dataset.command), heading = document.querySelector('#menu .menu-heading');
      const groups = [...document.querySelectorAll('#menu .menu-heading')].slice(1).map(h => h.textContent).join();
      return { paint: items.slice(0, 7).join(), firstSj: items[7], sj: items.filter(c => c.startsWith('outline:sj-')).length, blend: SJ_BRUSHES.some(b => changesPaint(b) && items.includes('outline:sj-' + b.id)), heading: heading.textContent, badge: Boolean(heading.querySelector('.sj-badge')),
        afterPaint: heading.compareDocumentPosition(document.querySelector('#menu [data-command="outline:watercolor"]')) & Node.DOCUMENT_POSITION_PRECEDING, groups,
        fits: document.querySelector('#menu').getBoundingClientRect().right <= innerWidth, fill: null }; });
    check('the Outline menu keeps the Paint styles first and lists SJ brushes by family in a labeled SJ section', menu.paint === 'outline:none,outline:solid,outline:crayon,outline:marker,outline:oil,outline:natural-pencil,outline:watercolor' &&
      menu.firstSj.startsWith('outline:sj-') && menu.sj >= 60 && !menu.blend && menu.heading === 'SJSJ brushes' && menu.badge && menu.afterPaint && menu.groups === 'Line,Dry media,Paint,Spray and light,Surface and print,Motifs and place,Revise,Construct and move' && menu.fits, menu);
    await page.locator('#menu [data-command="outline:sj-dotted"]').click(); await frame();
    await page.locator('#shape-fill').click(); await frame();
    const fillMenu = await page.evaluate(() => [...document.querySelectorAll('#menu button')].map(b => b.dataset.command).join());
    await page.keyboard.press('Escape');
    const undo = await page.evaluate(() => paintApp.doc.history.index);
    const box = await page.locator('#overlay').boundingBox();
    await page.mouse.move(box.x + 40, box.y + 40); await page.mouse.down(); await page.mouse.move(box.x + 150, box.y + 100, { steps: 4 }); await page.mouse.move(box.x + 240, box.y + 160, { steps: 4 }); await page.mouse.up(); await frame();
    const pending = await page.evaluate(() => { const o = document.querySelector('#overlay'); return o.getContext('2d').getImageData(0, 0, o.width, o.height).data.some((v, i) => i % 4 === 3 && v); });
    await page.locator('[data-tool="pencil"]').click(); await frame();
    const drawn = await page.evaluate(() => { const d = paintApp.doc, c = d.activeLayer.canvas.getContext('2d'), data = c.getImageData(0, 0, d.width, d.height).data, at = (x, y) => [...data.slice((y * d.width + x) * 4, (y * d.width + x) * 4 + 4)];
      let runs = 0, on = false; for (let x = 0; x < d.width; x++) { const now = at(x, 40)[3] > 128; if (now && !on) runs++; on = now; }
      return { runs, corner: at(40, 40).join(), middle: at(140, 100)[3], undo: d.history.index, outline: paintApp.state.outline }; });
    await page.locator('[data-tool="rectangle"]').click(); await page.locator('#outline').click(); await frame();
    const checked = await page.evaluate(() => [...document.querySelectorAll('#menu [aria-checked="true"]')].map(b => b.dataset.command).join());
    await page.keyboard.press('Escape');
    check('a rectangle drawn with the Dotted line outline lands on the layer as dots in one undo step', pending && drawn.runs > 4 && drawn.corner === '255,0,0,255' && drawn.middle === 0 && drawn.undo === undo + 1 && drawn.outline === 'sj-dotted' && checked === 'outline:sj-dotted', { drawn, checked, pending });
    check('the Fill menu has no SJ brushes', fillMenu === 'fillStyle:none,fillStyle:solid,fillStyle:crayon,fillStyle:marker,fillStyle:oil,fillStyle:natural-pencil,fillStyle:watercolor', fillMenu);
  } finally {
    await page.keyboard.press('Escape');
    await page.evaluate(async saved => { await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
