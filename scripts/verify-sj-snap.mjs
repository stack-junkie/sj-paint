// Snap shapes: the shape recognizer, and holding still at the end of a stroke to clean it up.
export async function verifySjSnap(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const unit = await page.evaluate(async () => {
      const { recognizeShape, shapePath } = await import('/src/sj-snap.js');
      let seed = 7; const noise = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - .5) * 4;
      const side = (a, b) => Array.from({ length: 20 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 20 + noise(), a[1] + (b[1] - a[1]) * i / 20 + noise()]);
      const loop = (...corners) => corners.flatMap((corner, i) => side(corner, corners[(i + 1) % corners.length]));
      const round = (cx, cy, rx, ry, turn = 6.4) => Array.from({ length: 80 }, (_, i) => [cx + Math.cos(i / 79 * turn) * rx + noise(), cy + Math.sin(i / 79 * turn) * ry + noise()]);
      const type = points => recognizeShape(points)?.type ?? null;
      const box = recognizeShape(loop([20, 20], [220, 26], [216, 140], [24, 136])), line = recognizeShape(side([10, 10], [200, 120]));
      const circle = recognizeShape(round(100, 100, 60, 62)), xs = circle.points.map(p => p[0]), ys = circle.points.map(p => p[1]);
      return { line: line.type, linePoints: line.points.length, box: box.type, boxCorners: box.points.map(p => p.map(Math.round).join()).sort().join(' '), closed: box.closed,
        triangle: type(loop([100, 10], [190, 160], [10, 160])), circle: circle.type, circleSize: [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].map(Math.round),
        ellipse: type(round(100, 100, 90, 40)), arc: type(round(100, 100, 80, 80, 2.2)), corner: type([...side([10, 10], [10, 150]), ...side([10, 150], [160, 150])]),
        scribble: type(Array.from({ length: 200 }, (_, i) => [i + 40 * Math.sin(i / 3), 100 + 60 * Math.sin(i / 5)])), tiny: type([[0, 0], [3, 3]]),
        path: shapePath({ points: [[0, 0], [30, 0], [30, 30]], closed: true }, 3).length };
    });
    check('the recognizer finds lines, level rectangles, triangles, circles, ellipses, arcs and corners', unit.line === 'line' && unit.linePoints === 2 && unit.box === 'quad' && unit.closed &&
      new Set(unit.boxCorners.split(' ').map(p => p.split(',')[0])).size === 2 && new Set(unit.boxCorners.split(' ').map(p => p.split(',')[1])).size === 2 &&
      unit.triangle === 'triangle' && unit.circle === 'ellipse' && Math.abs(unit.circleSize[0] - unit.circleSize[1]) <= 2 && unit.ellipse === 'ellipse' && unit.arc === 'arc' && unit.corner === 'polyline', unit);
    check('unclear and tiny strokes are left alone, and a shape path returns to its start', unit.scribble === null && unit.tiny === null && unit.path > 30, unit);

    await page.evaluate(() => { paintApp.doc.newDocument(300, 220); paintApp.setZoom(1); Object.assign(paintApp.state, { primary: '#000000', size: 3, opacity: 1 }); });
    await page.locator('[data-tool="pencil"]').first().click(); await frame();
    const area = await page.locator('#overlay').boundingBox();
    // A wobbly box from (40,40) to (240,160), ending where it began, with the pointer held still or not before release.
    const draw = async hold => {
      const corners = [[40, 40], [240, 46], [236, 160], [44, 154], [40, 42]];
      await page.mouse.move(area.x + corners[0][0], area.y + corners[0][1]); await page.mouse.down();
      for (let i = 1; i < corners.length; i++) for (let step = 1; step <= 10; step++) {
        const a = corners[i - 1], b = corners[i];
        await page.mouse.move(area.x + a[0] + (b[0] - a[0]) * step / 10 + (step % 2 ? 2 : -2), area.y + a[1] + (b[1] - a[1]) * step / 10 + (step % 2 ? -2 : 2));
      }
      if (hold) await page.waitForTimeout(hold);
      await page.mouse.up(); await frame();
      // The longest unbroken run of paint in any row: a clean box has a full width edge, a wobbly one does not.
      return page.evaluate(() => { const d = paintApp.doc, data = d.activeLayer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data; let best = 0, painted = 0;
        for (let y = 0; y < d.height; y++) for (let x = 0, run = 0; x < d.width; x++) { if (data[(y * d.width + x) * 4 + 3]) { painted++; run++; best = Math.max(best, run); } else run = 0; }
        return { run: best, painted, undo: d.history.index }; });
    };
    // Snap shapes is off the SJ bar by default, so it is reached from the SJ menu.
    const entry = page.locator('#menu [data-command="sj-snap"]');
    const openMenu = () => page.locator('[data-menu="sj"]').click();
    const state = async () => { await openMenu(); const value = { pressed: await entry.getAttribute('aria-checked'), icon: await entry.locator('.menu-glyph svg').evaluate(svg => svg.getBoundingClientRect().width) }; await page.keyboard.press('Escape'); return value; };
    const toggle = async () => { await openMenu(); await entry.click(); await frame(); };
    const off = { ...await state(), drawn: await draw(900) };
    await page.evaluate(() => paintApp.doc.undo());
    check('Snap shapes is an SJ menu toggle that starts off, and holding still then leaves the stroke as drawn', off.pressed === 'false' && off.icon === 16 && off.drawn.run < 100 && off.drawn.painted > 300, off);
    await toggle();
    const pressed = (await state()).pressed, quick = await draw(0);
    await page.evaluate(() => paintApp.doc.undo());
    const held = await draw(900), steps = held.undo;
    await page.evaluate(() => paintApp.doc.undo());
    const undone = await page.evaluate(() => { const d = paintApp.doc; return { index: d.history.index, blank: !d.activeLayer.canvas.getContext('2d').getImageData(0, 0, d.width, d.height).data.some(Boolean) }; });
    check('with it on, a stroke released at once stays freehand and a held stroke becomes a clean box in one undo step', pressed === 'true' && quick.run < 100 && held.run > 180 && undone.index === steps - 1 && undone.blank, { quick, held, undone });
    await toggle();
    check('the toggle turns off again', (await state()).pressed === 'false' && await page.evaluate(() => !paintApp.state.sjSnap));
  } finally {
    await page.evaluate(async saved => { await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
