// Holding a stroke that snapped to a shape: when it snaps, what is on screen meanwhile, how the shape follows the hand, and how it ends.
export async function verifySjSnapHold(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, saved: localStorage.getItem('sj-snap') }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const start = (more = {}, [width, height] = [600, 420]) => page.evaluate(({ more, width, height }) => {
    const { doc, state } = paintApp; doc.newDocument(width, height); doc.addLayer('Ink'); paintApp.setZoom(more.zoom ?? 1);
    Object.assign(state, { tool: 'sj-brush', sjBrush: 'ink-pen', primary: '#000000', secondary: '#ffffff', primaryTransparent: false, size: 8, opacity: 1, sjStabilizer: 0, sjSymmetry: 'off', sjSnap: true, ...more }); doc.markSaved(); doc.dispatchEvent(new Event('change'));
  }, { more, width, height }).then(frame);
  const mouse = async () => { const area = await page.locator('#overlay').boundingBox(), zoom = await page.evaluate(() => paintApp.state.zoom); return { to: (x, y) => page.mouse.move(area.x + x * zoom, area.y + y * zoom), by: (x, y, dx, dy) => page.mouse.move(area.x + x * zoom + dx, area.y + y * zoom + dy) }; };
  /** The box around the paint, how much there is, a number for all of it, and the state of the drawing. */
  const look = () => page.evaluate(() => {
    const d = paintApp.doc, { width, height } = d, data = d.paintCanvas.getContext('2d').getImageData(0, 0, width, height).data, box = [width, height, -1, -1]; let sum = 7, painted = 0;
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) { sum = (sum * 31 + data[i] + data[i + 1] * 3 + data[i + 2] * 7 + data[i + 3] * 11) | 0; if (data[i + 3] > 40) { painted++; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); } }
    return { box, painted, sum, steps: d.history.index, open: Boolean(d._transaction) };
  });
  // The graphics card can round a value of a see-through brush up one time and down the next.
  const keep = () => page.evaluate(() => { const d = paintApp.doc; window.__kept = d.paintCanvas.getContext('2d').getImageData(0, 0, d.width, d.height).data; });
  const asKept = () => page.evaluate(() => { const d = paintApp.doc; return d.paintCanvas.getContext('2d').getImageData(0, 0, d.width, d.height).data.every((value, i) => Math.abs(value - window.__kept[i]) <= 1); });
  const corners = [[200, 150], [400, 158], [396, 270], [204, 262], [201, 152]];
  /** Draw a wobbly line or box and leave the button down. */
  const draw = async (at, points = corners) => {
    await at.to(...points[0]); await page.mouse.down();
    for (let i = 1; i < points.length; i++) for (let step = 1; step <= 10; step++) { const off = step === 10 ? 0 : step % 2 ? 2 : -2; await at.to(points[i - 1][0] + (points[i][0] - points[i - 1][0]) * step / 10 + off, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * step / 10 - off); }
  };
  /** Turn the picture over on the screen, or back. */
  const mirror = async on => { await page.evaluate(on => { if (Boolean(window.__over) !== on) { paintApp.actions['mirror-view'](); window.__over = on; } }, on); await frame(); };
  const near = (a, b, off) => a.every((value, i) => Math.abs(value - b[i]) <= off);
  /** Wait until the picture is another than `old` and stays so. A slow machine shows an outline first and paints once the hand rests. */
  const changed = async old => {
    const end = Date.now() + 8000; let now = await look();
    while (Date.now() < end) { await page.waitForTimeout(200); const next = await look(); if (next.sum === now.sum && next.sum !== old.sum) return next; now = next; }
    return now;
  };
  const snapped = async () => { await frame(); return changed(await look()); };
  try {
    await start(); let at = await mouse();
    await draw(at); await frame(); const rough = await look();
    // Every frame from here on is read off the canvas on screen, while the hand trembles on the corner it stopped at.
    await page.evaluate(() => {
      const canvas = document.querySelector('#canvas') ?? [...document.querySelectorAll('canvas')].find(c => c.id !== 'overlay' && c.width === paintApp.doc.width), seen = window.__seen = []; let last;
      const read = now => { const data = canvas.getContext('2d').getImageData(190, 140, 220, 140).data; let dark = 0, sum = 7; for (let i = 0; i < data.length; i += 4) { if (data[i] < 128 && data[i + 3] > 128) dark++; sum = (sum * 31 + data[i]) | 0; } if (sum !== last) seen.push({ now, dark }); last = sum; window.__reading = requestAnimationFrame(read); };
      window.__from = performance.now(); read(performance.now());
    });
    for (let i = 0; i < 24; i++) { await at.by(201, 152, [0, 2, -1, 1, -2][i % 5], [1, -1, 2, 0, -2][i % 5]); await page.waitForTimeout(25); }
    // Starting the wait again at each tremble would put the snap half a second after the last one.
    const trembled = await page.evaluate(() => performance.now() - window.__from); await changed(rough);
    const shown = await page.evaluate(() => { cancelAnimationFrame(window.__reading); return window.__seen.map(({ now, dark }) => ({ after: Math.round(now - window.__from), dark })); }), clean = await look();
    check('a held box snaps once after about half a second although the hand trembles', clean.sum !== rough.sum && shown.length >= 2 && shown.at(-1).after > 300 && shown.at(-1).after < trembled + 350, { shown, trembled, rough, clean });
    check('no frame shows the picture without the stroke or with half of it', shown.every(({ dark }) => dark > Math.min(shown[0].dark, shown.at(-1).dark) * .85), shown);
    check('the box lies where the stroke was', near(clean.box, rough.box, 6), { rough, clean });
    for (const [dx, dy] of [[2, 1], [-2, 2], [1, -2], [0, 0]]) { await at.by(201, 152, dx, dy); await frame(); }
    const still = await look();
    check('trembling after the snap leaves the shape alone', still.sum === clean.sum);
    // A few pixels further the shape moves a few pixels. The far corner goes the other way, because the middle stays.
    await at.to(191, 146); const little = await changed(clean); await at.to(150, 122); const larger = await changed(little);
    const size = ([a, b, c, d]) => [c - a, d - b], middle = ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2];
    check('the first small move does not jump', near(little.box, clean.box, 10) && little.box[0] < clean.box[0], { clean, little });
    // The tremble decides where exactly the hand took hold, which can turn the box by a degree.
    check('moving outward makes the box larger around its middle, with its corner under the pointer', near(middle(larger.box), middle(clean.box), 3) && near(size(larger.box), [303, 175], 14), { larger });
    // A quarter turn around the middle (300, 210).
    await at.to(358, 111); const turned = await changed(larger), [wide, tall] = size(turned.box);
    check('moving around the middle turns it', Math.abs(wide / tall - 120 / 206) < .12, { turned });
    await at.to(201, 152);
    check('moving back gives the same pixels, so nothing is left of the sizes in between', (await changed(turned)).sum === clean.sum);
    await at.to(150, 122); await page.mouse.up(); await frame(); const done = await look();
    check('letting go ends where the hand was, in one step', done.sum === larger.sum && done.steps === rough.steps + 1 && !done.open, { larger, done });
    await page.keyboard.press('Control+z'); await frame(); const undone = await look(); await page.keyboard.press('Control+y'); await frame(); const redone = await look();
    check('one Undo removes it and Redo brings it back', undone.painted === 0 && undone.steps === rough.steps && redone.sum === done.sum, { undone, redone });

    await start(); await draw(at); await snapped(); await at.to(170, 130); await frame(); const before = await look();
    await page.keyboard.press('Escape'); await frame(); await at.to(120, 90); await page.waitForTimeout(700); const gone = await look(); await page.mouse.up(); await frame(); const after = await look();
    check('Escape while holding removes the stroke, and the rest of the gesture does nothing', before.painted > 500 && gone.painted === 0 && !gone.open && after.painted === 0 && after.steps === before.steps, { before, gone, after });

    // A line turns around its start, and its end is under the pointer.
    const slope = [[100, 100], [300, 180]], ends = box => [box[0] + 4, box[1] + 4, box[2] - 4, box[3] - 4];
    await start({ sjBrush: 'fineliner' }); await draw(at, slope); const line = await snapped(); await at.to(420, 320); const longer = await changed(line); await page.mouse.up(); await frame();
    check('a line keeps its start and its end follows the pointer', near(ends(line.box), [100, 100, 300, 180], 4) && near(ends(longer.box), [100, 100, 420, 320], 4), { line, longer });

    // The pencil and the brushes of Paint follow the hand too. Grainy ones keep their grain, so going back gives the same pixels.
    for (const [tool, size] of [['pencil', 4], ['crayon', 14], ['watercolor', 20]]) {
      await start({ tool, size }); await draw(at); await frame(); const rough = await look(); const clean = await changed(rough); await keep();
      await at.to(150, 122); const larger = await changed(clean); await at.to(201, 152); const back = await changed(larger), returned = await asKept(); await page.mouse.up(); await frame(); const done = await look(), ended = await asKept();
      await page.keyboard.press('Control+z'); await frame(); const undone = await look();
      check(`a held box of the ${tool} snaps, resizes and undoes as one step`, clean.sum !== rough.sum && larger.box[0] < clean.box[0] - 30 && returned && ended && done.steps === rough.steps + 1 && undone.painted === 0, { rough, clean, larger, back, returned, done, ended, undone });
      await draw(at); await snapped(); await page.keyboard.press('Escape'); await frame(); const gone = await look(); await page.mouse.up(); await frame();
      check(`Escape takes a held box of the ${tool} back`, gone.painted === 0 && !gone.open && gone.steps === undone.steps, { gone });
    }
    // A line with a corner turns around its start, and its end is under the pointer.
    await start({ tool: 'pencil', size: 4 }); await draw(at, [[150, 100], [250, 250], [380, 120]]); const bent = await snapped(); await at.to(450, 130); const longerBent = await changed(bent); await page.mouse.up(); await frame();
    check('a line with a corner keeps its start and its end follows the pointer', near([bent.box[0], bent.box[2]], [148, 382], 5) && near([longerBent.box[0], longerBent.box[2]], [148, 452], 5), { bent, longerBent });

    for (const zoom of [.5, 4]) {
      await start({ zoom }, zoom < 1 ? [1200, 800] : [160, 110]); at = await mouse(); const on = zoom < 1 ? corners.map(p => p.map(n => n * 2)) : corners.map(p => p.map(n => n * .3 - 20));
      await draw(at, on.map(([x, y]) => [x, y])); const rough = await look(), [x, y] = on.at(-1);
      for (let i = 0; i < 30; i++) { await at.by(x, y, [0, 2, -1, 1, -2][i % 5], [1, -1, 2, 0, -2][i % 5]); await page.waitForTimeout(25); }
      const first = await changed(rough); await at.by(x, y, -1, 2); await frame(); const second = await look(); await page.mouse.up(); await frame();
      check(`a trembling hand snaps and leaves the shape alone at ${zoom * 100}% zoom`, first.sum !== rough.sum && second.sum === first.sum, { rough, first, second });
    }

    await start({ sjSymmetry: 'vertical', sjStabilizer: 12 }); at = await mouse(); const left = corners.map(([x, y]) => [x - 170, y]);
    await draw(at, left); const copies = await snapped(); await page.mouse.up(); await frame();
    const same = await page.evaluate(() => { const d = paintApp.doc, { width, height } = d, data = d.paintCanvas.getContext('2d').getImageData(0, 0, width, height).data; let off = 0, painted = 0; for (let y = 0; y < height; y++) for (let x = 0; x < width / 2; x++) { const a = data[(y * width + x) * 4 + 3], b = data[(y * width + width - 1 - x) * 4 + 3]; if (a) painted++; if (Math.abs(a - b) > 60) off++; } return { off, painted }; });
    check('with the stabilizer and symmetry on, the shape snaps where it was drawn and so does its copy', near(copies.box, [26, 146, 573, 274], 8) && same.painted > 1000 && same.off < same.painted * .02, { copies, same });

    // With Transparent as its color the brush erases. The rough stroke comes back as paint, and the clean shape is cut out instead.
    await start({ sjBrush: 'fineliner', primaryTransparent: true }); await page.evaluate(() => { const { doc } = paintApp; doc.begin('Ink'); const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#3060a0'; c.fillRect(0, 0, 600, 420); doc.commit(); }); await frame();
    await draw(at); const held = await snapped(); await at.to(170, 130); await changed(held);
    const cut = await page.evaluate(() => { const data = paintApp.doc.paintCanvas.getContext('2d').getImageData(0, 0, 600, 420).data, gaps = { row: 0, column: 0, all: 0 }; for (let i = 3; i < data.length; i += 4) if (data[i] < 128) { const at = i >> 2; gaps.all++; if (Math.floor(at / 600) === 210) gaps.row++; if (at % 600 === 300) gaps.column++; } return gaps; });
    await page.mouse.up(); await frame(); await page.evaluate(() => paintApp.doc.undo()); await frame(); const whole = await look();
    check('a brush that erases cuts out the clean shape only', near([cut.row, cut.column], [16, 16], 2) && cut.all > 5000 && cut.all < 7500 && whole.painted === 600 * 420, { cut, whole: whole.painted });

    // The picture turned over on the screen: the pointer and the shape still agree.
    await start({ sjBrush: 'fineliner' }); await mirror(true);
    at = await mouse(); await draw(at, slope); const over = await snapped(); await at.to(420, 320); const turnedOver = await changed(over); await page.mouse.up();
    await mirror(false);
    check('in a mirrored view the end of a line is under the pointer too', near(ends(turnedOver.box), [180, 100, 500, 320], 4), { turnedOver });

    // A light pen gives a thin line. The clean one is as thin.
    await start({ sjBrush: 'brush-pen', size: 30 }); at = await mouse(); const area = await page.locator('#overlay').boundingBox(), pen = await page.context().newCDPSession(page), found = {};
    for (const force of [.15, .9]) {
      const send = (type, x, y) => pen.send('Input.dispatchMouseEvent', { type, x: area.x + x, y: area.y + y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force });
      await send('mousePressed', 100, 200); for (let i = 1; i <= 40; i++) { await send('mouseMoved', 100 + i * 8, 200 + i % 3); if (i % 8 === 0) await frame(); }
      await frame(); const rough = await look(); const clean = await changed(rough); await send('mouseReleased', 420, 201); await frame(); await page.evaluate(() => paintApp.doc.undo()); await frame();
      found[force] = { rough: rough.painted, clean: clean.painted, changed: rough.sum !== clean.sum };
    }
    await pen.detach();
    check('a shape is painted with the pressure of the stroke', Object.values(found).every(({ rough, clean, changed }) => changed && Math.abs(clean / rough - 1) < .25) && found[.9].clean > found[.15].clean * 1.5, found);

    // A brush that takes long to paint waits for the hand to rest, and an outline follows the hand until then.
    await start(); at = await mouse(); await draw(at); const quick = await snapped();
    await page.evaluate(() => { const c = paintApp.doc.paintCanvas.getContext('2d'), put = c.drawImage; let slept = 0; c.drawImage = function (...args) { const now = performance.now(); if (now - slept > 200) { while (performance.now() - now < 70); slept = performance.now(); } return put.apply(this, args); }; window.__quick = () => { delete c.drawImage; }; });
    const marked = () => page.evaluate(() => { const c = document.querySelector('#overlay'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean); });
    await at.to(170, 130); const rested = await changed(quick);
    const waits = []; for (let i = 1; i <= 8; i++) { await at.to(170 - i * 8, 130 - i * 4); await frame(); waits.push({ sum: (await look()).sum, marked: await marked() }); }
    const caught = { sum: (await changed(rested)).sum, marked: await marked() }; await page.evaluate(() => window.__quick()); await page.mouse.up(); await frame();
    check('a slow brush shows an outline while the hand moves and paints the shape when it rests', waits.some(({ sum, marked }, i) => marked && sum === (waits[i - 1] ?? rested).sum) && caught.sum !== rested.sum && !caught.marked && (await look()).sum === caught.sum, { rested, waits, caught });

    // Timers and frames are counted apart, so a frame's number can also be that of a timer of another part of the app.
    await start(); at = await mouse();
    await page.evaluate(() => {
      const { requestAnimationFrame, cancelAnimationFrame, clearTimeout } = window, far = 1e9, stopped = window.__stopped = [];
      window.requestAnimationFrame = work => requestAnimationFrame(work) + far; window.cancelAnimationFrame = id => cancelAnimationFrame(id - far);
      window.clearTimeout = id => { if (id >= far) stopped.push(id); clearTimeout(id); };
      window.__numbers = () => Object.assign(window, { requestAnimationFrame, cancelAnimationFrame, clearTimeout });
    });
    await draw(at); await snapped(); await page.mouse.up(); await frame();
    const strangers = await page.evaluate(() => { window.__numbers(); return window.__stopped.length; });
    check('letting go of a shape stops no timer of another part of the app', strangers === 0, { strangers });

    // Over 33.5 million pixels the stroke keeps its surfaces in main memory.
    await start({ sjBrush: 'fineliner', size: 40, zoom: .1 }, [7000, 5000]); at = await mouse(); await draw(at, corners.map(p => p.map(n => n * 10))); await snapped();
    const huge = await page.evaluate(() => {
      // A clean box crosses this column twice, in two whole sides of the width of the brush.
      const d = paintApp.doc, column = d.paintCanvas.getContext('2d').getImageData(3000, 1300, 1, 1600).data, sides = [];
      for (let y = 0; y < 1600; y++) if (column[y * 4 + 3] > 128) { if (y && column[y * 4 - 1] > 128) sides[sides.length - 1]++; else sides.push(1); }
      return { sides, steps: d.history.index };
    });
    await page.mouse.up(); await frame(); const end = await page.evaluate(() => { const d = paintApp.doc, steps = d.history.index; d.undo(); return { steps, blank: !d.paintCanvas.getContext('2d').getImageData(1800, 1300, 2400, 1600).data.some(Boolean) }; });
    check('on a picture too large for the graphics card it snaps and undoes as one step', huge.sides.length === 2 && huge.sides.every(side => Math.abs(side - 40) <= 2) && end.steps === huge.steps + 1 && end.blank, { huge, end });
  } finally {
    await page.mouse.up(); await mirror(false);
    await page.evaluate(async ({ project, state, saved }) => {
      window.__quick?.(); window.__numbers?.(); for (const name of ['__numbers', '__stopped', '__quick', '__over', '__seen', '__kept', '__from', '__reading']) delete window[name];
      await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.setZoom(state.zoom);
      if (saved === null) localStorage.removeItem('sj-snap'); else localStorage.setItem('sj-snap', saved);
    }, initial);
    await frame();
  }
}
