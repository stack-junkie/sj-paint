// Snap shapes: which strokes are recognized, the toggle on the SJ bar and in the SJ menu, and which tools it works with.
import { recognizeShape, shapePath, createHoldWatch, HOLD } from '../src/sj-snap.js';
import { CORNERED_SHAPES, OTHER_STROKES, ROUGH_SHAPES, roughStroke } from './rough-strokes.mjs';

export async function verifySjSnap(page, check) {
  const SIZES = [40, 100, 200, 450], TIMES = 40;
  const wrong = kind => Array.from({ length: TIMES }, (_, i) => ({ seed: i * 7919 + kind.length, size: SIZES[i % 4] })).map(setting => ({ ...setting, type: recognizeShape(roughStroke(kind, setting))?.type ?? null }))
    .filter(({ type }) => type !== (ROUGH_SHAPES.includes(kind) ? kind : CORNERED_SHAPES[kind] ?? null));
  for (const kind of ROUGH_SHAPES) { const missed = wrong(kind); check(`rough strokes of a${/^[aeiou]/.test(kind) ? 'n' : ''} ${kind} are recognized at every size`, missed.length <= TIMES * .05, missed); }
  // These come after the five above, so one that could be a careless circle, arc or rectangle is taken for that or left as drawn.
  const rough = Object.keys(CORNERED_SHAPES).map(kind => [kind, TIMES - wrong(kind).length]);
  check('rough corners, bent lines and other polygons are recognized most of the time', rough.every(([, right]) => right >= TIMES * .65), rough);
  const taken = OTHER_STROKES.map(kind => [kind, wrong(kind)]).filter(([, list]) => list.length);
  check('scribbles, hatching, zigzags, letters and other strokes are left as drawn', taken.reduce((sum, [, list]) => sum + list.length, 0) <= 1, taken);

  const near = (a, b, off) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= off;
  const drawn = [[100, 100], [160, 118], [240, 141], [300, 160]], line = recognizeShape(drawn);
  check('a line keeps the ends of the stroke', line?.type === 'line' && near(line.points[0], drawn[0], .01) && near(line.points[1], drawn[3], .01), line);
  // A box drawn from its lower right corner to the left, with sides a few degrees off.
  const loop = [[300, 203], [98, 197], [103, 96], [302, 102], [299, 200]].flatMap((corner, i, all) => i ? Array.from({ length: 20 }, (_, n) => [0, 1].map(at => all[i - 1][at] + (corner[at] - all[i - 1][at]) * (n + 1) / 20)) : [corner]);
  const box = recognizeShape(loop), [a, b, c, d] = box?.points ?? [];
  check('a box comes out level with square corners, and starts and runs as it was drawn', box?.type === 'rectangle' && a[1] === b[1] && b[0] === c[0] && c[1] === d[1] && d[0] === a[0] && near(a, [300, 200], 4) && near(b, [100, 200], 4) && near(c, [100, 99], 4), box);
  const through = (...points) => points.flatMap((corner, i, all) => i ? Array.from({ length: 20 }, (_, n) => [0, 1].map(at => all[i - 1][at] + (corner[at] - all[i - 1][at]) * (n + 1) / 20)) : [corner]);
  const exact = [['polyline', [[100, 100], [220, 120], [180, 240]]], ['polyline', [[60, 200], [140, 80], [210, 210], [300, 90]]], ['quad', [[200, 60], [330, 130], [200, 200], [70, 130]]], ['polygon', [[200, 60], [300, 135], [262, 250], [138, 250], [100, 135]]]]
    .map(([type, points]) => ({ type, points, found: recognizeShape(through(...points, ...type === 'polyline' ? [] : [points[0]])) }));
  check('a line with corners, a diamond and a pentagon keep their corners, in the order they were drawn', exact.every(({ type, points, found }) => found?.type === type && found.closed === (type !== 'polyline') && found.points.length === points.length && points.every((p, i) => near(p, found.points[i], 4))), exact);
  const round = recognizeShape(Array.from({ length: 80 }, (_, i) => [200 + Math.cos(-i / 79 * 6.3) * 80, 200 + Math.sin(-i / 79 * 6.3) * 76])), reach = round?.points.map(p => Math.hypot(p[0] - 200, p[1] - 200)) ?? [];
  check('a nearly round stroke becomes a circle that starts and turns as it was drawn', round?.type === 'ellipse' && Math.max(...reach) - Math.min(...reach) < .5 && Math.abs(reach[0] - 78) < 1 && near(round.points[0], [278, 200], 2) && round.points[5][1] < 200, round?.points.slice(0, 6));
  check('a dot and a short mark are left alone', [[[5, 5]], [[0, 0], [3, 3]], [[0, 0], [5, 0], [8, 4]]].every(stroke => recognizeShape(stroke) === null));
  const path = shapePath({ points: [[0, 0], [30, 0], [30, 30]], closed: true }, 3);
  check('the path of a closed shape has every corner and ends where it starts', [[0, 0], [30, 0], [30, 30]].every(corner => path.some(p => near(p, corner, 1e-9))) && near(path[0], path.at(-1), 1e-9) && path.slice(1).every((p, i) => near(p, path[i], 3.001)), path.length);

  // The half second counts from when the hand arrived, however much it trembles there.
  const watch = createHoldWatch(); let due;
  for (let t = 0; t <= 200; t += 8) due = watch.move(t, 0, t);
  const arrived = due; const trembling = Array.from({ length: 30 }, (_, i) => watch.move(200 + [1.9, -1.4, 0, 1.4, -1.9][i % 5], [0, 1.4, -1.9, 1.2, -.5][i % 5], 216 + i * 16));
  const moved = watch.move(230, 0, 720);
  check('a trembling hand does not start the wait again, and moving on does', HOLD.wait === 500 && arrived <= 200 + 500 && trembling.every(time => time >= 600 && time <= 700) && moved === 1220, { arrived, trembling, moved });

  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, saved: localStorage.getItem('sj-snap') }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const toggle = page.locator('#sj-snap'), entry = page.locator('#menu [data-command="sj-snap"]');
  const choose = (tool, more = {}) => page.evaluate(({ tool, more }) => { Object.assign(paintApp.state, { tool, primary: '#000000', size: 6, opacity: 1, sjBrush: 'ink-pen', sjStabilizer: 0, sjSymmetry: 'off', ...more }); paintApp.doc.dispatchEvent(new Event('change')); }, { tool, more }).then(frame);
  const inMenu = async () => { await page.locator('[data-menu="sj"]').click(); const on = await entry.getAttribute('aria-checked'); await page.keyboard.press('Escape'); return on; };
  const pixels = () => page.evaluate(() => { const d = paintApp.doc, data = d.paintCanvas.getContext('2d').getImageData(0, 0, d.width, d.height).data; let sum = 7, painted = 0; for (let i = 0; i < data.length; i++) { sum = (sum * 31 + data[i]) | 0; if (i % 4 === 3 && data[i]) painted++; } return { sum, painted }; });
  // A wobbly box. With `hold` the pointer stays on it for longer than it takes to snap.
  const draw = async hold => {
    const area = await page.locator('#overlay').boundingBox(), corners = [[40, 40], [240, 46], [236, 160], [44, 154], [40, 42]];
    await page.mouse.move(area.x + 40, area.y + 40); await page.mouse.down();
    for (let i = 1; i < corners.length; i++) for (let step = 1; step <= 10; step++) await page.mouse.move(...[0, 1].map(n => area[n ? 'y' : 'x'] + corners[i - 1][n] + (corners[i][n] - corners[i - 1][n]) * step / 10 + (step % 2 ? 2 : -2) * (n ? -1 : 1)));
    await frame(); const before = await pixels();
    if (hold) await page.waitForTimeout(900);
    const after = await pixels(); await page.mouse.up(); await frame();
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    return { before, after, changed: before.sum !== after.sum };
  };
  try {
    await page.evaluate(() => { paintApp.doc.newDocument(300, 220); paintApp.setZoom(1); paintApp.state.sjSnap = false; });
    await choose('sj-brush');
    const places = await page.evaluate(() => ['#sj-symmetry', '#sj-snap', '#sj-brush-options [data-action="sj-brush-edit"]'].map(id => { const { left, top, height } = document.querySelector(id).getBoundingClientRect(); return { left, middle: top + height / 2 }; }));
    check('the toggle is on the SJ bar right after Symmetry, off and in line with it', !await toggle.isChecked() && places[0].left < places[1].left && places[1].left < places[2].left && places.every(({ middle }) => Math.abs(middle - places[0].middle) < 4), places);
    const off = await draw(true);
    check('with the toggle off, holding still leaves the stroke as drawn', !off.changed && off.before.painted > 300, off);
    await toggle.click(); await frame();
    const on = { checked: await toggle.isChecked(), menu: await inMenu(), saved: await page.evaluate(() => localStorage.getItem('sj-snap')) }, quick = await draw(false), held = await draw(true);
    check('the toggle turns it on, in the SJ menu too, and only a held stroke snaps', on.checked && on.menu === 'true' && on.saved === 'on' && !quick.changed && held.changed, { on, quick, held });
    // A new window reads the choice as the app does when it starts.
    const later = await page.context().newPage(); let started;
    try { await later.goto(page.url()); await later.locator('#overlay').waitFor(); started = await later.evaluate(() => paintApp.state.sjSnap); } finally { await later.close(); }
    check('the choice is remembered for the next session', started === true, started);
    const PAINT = ['pencil', 'brush', 'calligraphy', 'calligraphy-pen', 'airbrush', 'oil', 'crayon', 'marker', 'natural-pencil', 'watercolor'];
    const kept = {};
    for (const tool of [...PAINT, 'eraser', 'pixel-pen']) { await choose(tool); if (tool === 'eraser') await page.evaluate(() => { const { doc } = paintApp; doc.begin('Ink'); doc.activeLayer.canvas.getContext('2d').fillRect(0, 0, 300, 220); doc.commit(); }); kept[tool] = await draw(true); if (tool === 'eraser') await page.evaluate(() => paintApp.doc.undo()); }
    check('with the toggle on, a held stroke of the pencil and of every brush of Paint snaps', PAINT.every(tool => kept[tool].changed && kept[tool].after.painted > 100), kept);
    check('the eraser and the pixel pen still leave a held stroke as drawn', ['eraser', 'pixel-pen'].every(tool => !kept[tool].changed), kept);
    await choose('sj-brush'); await page.locator('[data-menu="sj"]').click(); await entry.click(); await frame();
    check('the SJ menu turns it off again', !await toggle.isChecked() && await page.evaluate(() => localStorage.getItem('sj-snap')) === 'off');
    await choose('pencil'); const without = await draw(true); await page.locator('[data-menu="sj"]').click(); await entry.click(); await frame(); const viaMenu = await draw(true);
    check('with the pencil the SJ menu turns it on, and off it paints as before', !await toggle.isVisible() && !without.changed && viaMenu.changed, { without, viaMenu });
  } finally {
    await page.mouse.up();
    await page.evaluate(async ({ project, state, saved }) => {
      await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.setZoom(state.zoom);
      if (saved === null) localStorage.removeItem('sj-snap'); else localStorage.setItem('sj-snap', saved);
    }, initial);
    await frame();
  }
}
