// While the Color picker's button is held, a loupe at the pointer shows the color there beside the one in use. Letting go takes the
// color, Escape does not, and a command swaps back. Runs on a page of its own, so the drawing of the other checks is left alone.
import { png } from './verify-reference-window.mjs';

// The picture is made of blocks of 40 pixels. Each has a color of its own, so a wrong place gives a wrong color.
const BLOCK = 40, WIDTH = 800, HEIGHT = 600;
const blockColor = (x, y) => [20 + Math.floor(x / BLOCK) * 11, 15 + Math.floor(y / BLOCK) * 14, 120];
const rgb = color => `rgb(${color.join(', ')})`, hex = color => '#' + color.map(n => n.toString(16).padStart(2, '0')).join('');
const refColor = (x, y) => [x * 30, y * 40, 100];
const FIRST = '#123456', SECOND = '#fedcba', rgbOf = value => rgb([1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16)));

export async function verifyPickerLoupe(page, check) {
  const browser = page.context().browser(), errors = [];
  for (const deviceScaleFactor of [1, 1.5]) {
    const context = await browser.newContext({ viewport: page.viewportSize(), deviceScaleFactor });
    try {
      const own = await context.newPage();
      own.on('pageerror', error => errors.push(error.message));
      await own.goto(page.url()); await own.waitForFunction(() => window.paintApp);
      await holding(own, check, deviceScaleFactor);
      if (deviceScaleFactor !== 1) continue;
      await swapping(own, check); await reference(own, check); await largePicture(own, check);
    } finally { await context.close(); }
  }
  check('The color picker loupe raises no errors', errors.length === 0, errors);
}

function tools(page) {
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const loupe = () => page.evaluate(() => {
    const loupe = document.querySelector('#picker-loupe'), r = loupe.getBoundingClientRect(), color = name => getComputedStyle(loupe.querySelector(name)).backgroundColor;
    return { shown: !loupe.hidden && r.width > 0, fresh: color('.loupe-new'), current: color('.loupe-current'), box: [r.left, r.top, r.right, r.bottom], window: [innerWidth, innerHeight] };
  });
  const colors = () => page.evaluate(() => [paintApp.state.primary, paintApp.state.secondary]);
  const setColors = () => page.evaluate(both => { [paintApp.state.primary, paintApp.state.secondary] = both; }, [FIRST, SECOND]);
  const history = () => page.evaluate(() => { const { doc } = paintApp; return JSON.stringify([doc.history, doc.dirty, doc.revision, doc.canUndo, doc.canRedo]); });
  const picker = () => page.evaluate(() => { document.querySelector('[data-tool="picker"]').click(); });
  /** Where a place in the picture is on screen, worked out from the two sides of the picture. */
  const at = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('#stage').getBoundingClientRect(), z = paintApp.state.zoom, mirrored = document.querySelector('#view-label').textContent !== '';
    return [mirrored ? r.right - x * z : r.left + x * z, r.top + y * z]; }, [x, y]);
  const go = async (x, y) => page.mouse.move(...await at(x, y));
  const action = name => page.evaluate(name => paintApp.actions[name](), name);
  return { frames, loupe, colors, setColors, history, picker, at, go, action };
}

async function holding(page, check, density) {
  const { frames, loupe, colors, setColors, history, picker, go, action } = tools(page), on = density === 1 ? '' : ` on a ${density}x display`;
  await page.evaluate(([BLOCK, WIDTH, HEIGHT]) => {
    const { doc } = paintApp; doc.newDocument(WIDTH, HEIGHT); doc.begin(); const c = doc.activeLayer.canvas.getContext('2d');
    for (let y = 0; y < HEIGHT; y += BLOCK) for (let x = 0; x < WIDTH; x += BLOCK) { c.fillStyle = `rgb(${20 + x / BLOCK * 11} ${15 + y / BLOCK * 14} 120)`; c.fillRect(x, y, BLOCK, BLOCK); }
    doc.commit(); paintApp.setZoom(1);
  }, [BLOCK, WIDTH, HEIGHT]);
  await picker(); await frames();
  const before = await history();
  for (const mirrored of [false, true]) {
    const view = (mirrored ? ' in the mirrored view' : '') + on;
    if (mirrored) { await action('mirror-view'); await frames(); }
    for (const [button, slot, name] of [['left', 0, 'Color 1'], ['right', 1, 'Color 2']]) {
      await setColors(); await go(100, 60); const idle = await loupe();
      await page.mouse.down({ button }); const pressed = await loupe();
      await go(260, 140); const moved = await loupe(), during = await colors();
      await page.mouse.up({ button }); const after = await loupe(), taken = await colors();
      const wanted = [FIRST, SECOND]; const inUse = rgbOf(wanted[slot]); wanted[slot] = hex(blockColor(260, 140));
      check(`Holding the ${button} button shows the color under the pointer beside ${name}${view}`, !idle.shown && pressed.shown && pressed.fresh === rgb(blockColor(100, 60)) && pressed.current === inUse
        && moved.fresh === rgb(blockColor(260, 140)) && moved.current === inUse && during.join() === [FIRST, SECOND].join(), { pressed, moved, during });
      check(`Letting go of the ${button} button takes the color for ${name} and hides the loupe${view}`, !after.shown && taken.join() === wanted.join(), { after, taken, wanted });
      await setColors(); await go(100, 60); await page.mouse.down({ button }); await go(260, 140); await page.keyboard.press('Escape'); const gone = await loupe();
      await go(300, 300); await page.mouse.up({ button }); const kept = await colors();
      check(`Escape while the ${button} button is held keeps the old color${view}`, !gone.shown && !(await loupe()).shown && kept.join() === [FIRST, SECOND].join(), { gone, kept });
    }
    // Drag along every side of the part of the canvas that shows, and out of the window.
    const wrong = [], side = await page.evaluate(() => { const v = document.querySelector('#viewport').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return [Math.max(v.left, s.left) + 1, Math.max(v.top, s.top) + 1, Math.min(v.right, s.right) - 20, Math.min(v.bottom, s.bottom) - 20]; });
    const [left, top, right, bottom] = side, middle = [(left + right) / 2, (top + bottom) / 2], size = page.viewportSize();
    const places = [[left, top], [middle[0], top], [right, top], [right, middle[1]], [right, bottom], [middle[0], bottom], [left, bottom], [left, middle[1]],
      [1, 1], [size.width - 1, 1], [size.width - 1, size.height - 1], [1, size.height - 1], [-60, 300], [size.width + 60, 300], [500, size.height + 60], [500, -60]];
    await page.mouse.move(...middle); await page.mouse.down();
    for (const place of places) {
      await page.mouse.move(...place); const { shown, box: [l, t, r, b], window: [w, h] } = await loupe(), covers = place[0] >= l && place[0] <= r && place[1] >= t && place[1] <= b;
      if (!shown || l < 0 || t < 0 || r > w || b > h || covers) wrong.push({ place, box: [l, t, r, b] });
    }
    await page.keyboard.press('Escape'); await page.mouse.up();
    check(`The loupe stays in the window and clear of the pointer at every edge of the canvas${view}`, !wrong.length, wrong);
  }
  await page.evaluate(() => paintApp.doc.selectRect(10, 10, 50, 50)); await setColors(); await go(100, 60); await page.mouse.down(); await page.keyboard.press('Escape'); await page.mouse.up();
  const kept = [(await colors()).join(), await page.evaluate(() => Boolean(paintApp.doc.selection))]; await page.evaluate(() => paintApp.doc.cancelSelection());
  check(`Escape while holding ends the pick and keeps the selection${on}`, kept[0] === [FIRST, SECOND].join() && kept[1], kept);
  // A pointer dragged off the picture gives the closest color that shows, not one that is scrolled out of sight.
  await action('mirror-view'); await page.evaluate(() => { paintApp.setZoom(4); }); await frames();
  await page.evaluate(() => { const v = document.querySelector('#viewport'); v.scrollLeft = v.scrollTop = 900; }); await frames();
  const edge = await page.evaluate(() => { const v = document.querySelector('#viewport'), r = v.getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return { x: r.left, y: r.top + 200, at: [(r.left - s.left) / 4, (r.top + 200 - s.top) / 4] }; });
  await page.mouse.move(edge.x + 300, edge.y); await page.mouse.down(); await page.mouse.move(2, edge.y); const off = await loupe();
  check(`Beside the canvas the loupe shows the closest color in sight${on}`, off.fresh === rgb(blockColor(...edge.at)), { off, edge });
  const still = off.fresh; await page.mouse.move(edge.x + 300, edge.y); const here = await loupe(); await page.mouse.wheel(0, 320); await page.waitForTimeout(150); await frames(); const scrolled = await loupe();
  check(`A scroll while holding shows the color that came under the pointer${on}`, still !== here.fresh && scrolled.fresh !== here.fresh, { here, scrolled });
  await page.keyboard.press('Escape'); await page.mouse.up();
  await page.evaluate(() => { paintApp.setZoom(1); }); await frames(); await page.evaluate(() => { const v = document.querySelector('#viewport'); v.scrollLeft = v.scrollTop = 0; }); await frames();
  check(`Picking with the loupe leaves the document and its undo steps alone${on}`, await history() === before, { before, after: await history() });
}

async function swapping(page, check) {
  const { frames, colors, setColors, history, picker, go } = tools(page), one = hex(blockColor(100, 60)), two = hex(blockColor(260, 140));
  const other = await page.context().newPage();
  try {
    await other.goto(page.url()); await other.waitForFunction(() => window.paintApp); const start = await tools(other).colors();
    await other.evaluate(() => paintApp.actions['swap-color']()); const message = await other.locator('#toast').innerText();
    check('Swapping before any pick changes nothing and says why', /Pick a color/.test(message) && (await tools(other).colors()).join() === start.join(), message);
  } finally { await other.close(); await page.bringToFront(); await frames(); }
  const before = await history(), pick = async (x, y, options) => { await go(x, y); await page.mouse.down(options); await page.mouse.up(options); };
  const menu = async () => { await page.locator('[data-menu="sj"]').click(); const item = page.locator('#menu [data-command="swap-color"]'), count = await item.count(); if (count) await item.click(); await frames(); return count; };
  await setColors(); await picker(); await pick(100, 60);
  const listed = await menu(), back = await colors(); await menu(); const again = await colors();
  check('The SJ menu command brings back the color from before the last pick, and then the picked one', listed === 1 && back.join() === [FIRST, SECOND].join() && again.join() === [one, SECOND].join(), { listed, back, again });
  await page.evaluate(() => { localStorage.setItem('sj-custom-shortcuts', JSON.stringify([{ shortcut: 'X', target: 'command:swap-color' }])); });
  await page.evaluate(() => { void paintApp.actions['custom-shortcuts'](); }); const offered = await page.locator('#dialog option[value="command:swap-color"]').count(); await page.locator('#dialog-cancel').click();
  const keyed = await page.context().newPage();
  try {
    await keyed.goto(page.url()); await keyed.waitForFunction(() => window.paintApp); const t = tools(keyed);
    await t.picker(); await t.setColors(); await t.frames(); const blank = (await t.go(100, 60), await keyed.mouse.down({ button: 'right' }), await keyed.mouse.up({ button: 'right' }), await t.colors());
    await keyed.keyboard.press('x'); const swapped = await t.colors(); await keyed.keyboard.press('x'); const returned = await t.colors();
    check('A custom shortcut swaps Color 2 after a right button pick', offered > 0 && blank.join() === [FIRST, '#ffffff'].join() && swapped.join() === [FIRST, SECOND].join() && returned.join() === blank.join(), { offered, blank, swapped, returned });
  } finally { await keyed.evaluate(() => localStorage.removeItem('sj-custom-shortcuts')); await keyed.close(); await page.bringToFront(); await frames(); }
  const swap = async () => { await page.evaluate(() => paintApp.actions['swap-color']()); return (await colors())[0]; };
  await setColors(); await pick(100, 60); await pick(260, 140); await pick(260, 140); const last = [await swap(), await swap()];
  check('The swap goes back to the last color a pick replaced, also after the same color is picked twice', last.join() === [one, two].join(), last);
  // A color chosen some other way in between does not take the place of the picked one.
  await page.evaluate(() => document.querySelector('[data-color="#22b14c"]').click()); const chosen = (await colors())[0], after = [await swap(), await swap()];
  check('After another color is chosen the swap still goes between the two of the last pick', chosen === '#22b14c' && after.join() === [one, two].join(), { chosen, after });
  await page.mouse.down(); const held = await swap(); await page.keyboard.press('Escape'); await page.mouse.up();
  check('The swap does nothing while a button is held', held === two, held);
  check('Swapping colors adds no undo step and leaves the document alone', await history() === before, null);
}

/** The Reference window has the same loupe. */
async function reference(page, check) {
  const { frames, loupe, colors, setColors, history, picker } = tools(page), before = await history();
  await page.evaluate(() => { if (document.querySelector('#reference-panel').hidden) paintApp.actions.reference(); }); await frames();
  const chooser = page.waitForEvent('filechooser'); await page.locator('#reference-panel [data-action="reference-open"]').click();
  await (await chooser).setFiles({ name: 'small.png', mimeType: 'image/png', buffer: png(8, 6, (x, y) => [...refColor(x, y), 255]) });
  await page.waitForFunction(() => paintApp.reference.has()); await frames(); await picker(); await frames();
  const at = (x, y) => page.evaluate(([x, y]) => { const { view } = paintApp.reference.state(), r = document.querySelector('#reference-panel .ref-view').getBoundingClientRect(); return [r.left + view.x + (x + .5) * view.zoom, r.top + view.y + (y + .5) * view.zoom]; }, [x, y]);
  const go = async (x, y) => page.mouse.move(...await at(x, y));
  for (const [button, slot] of [['left', 0], ['right', 1]]) {
    await setColors(); await go(3, 2); await page.mouse.down({ button }); const pressed = await loupe(); await go(6, 4); const moved = await loupe(), during = await colors();
    await page.mouse.up({ button }); const taken = await colors(), hidden = !(await loupe()).shown, wanted = [FIRST, SECOND], inUse = rgbOf(wanted[slot]); wanted[slot] = hex(refColor(6, 4));
    const inside = moved.box[0] >= 0 && moved.box[1] >= 0 && moved.box[2] <= moved.window[0] && moved.box[3] <= moved.window[1];
    check(`The loupe shows both colors over the Reference window with the ${button} button, and letting go takes the color`, pressed.shown && pressed.fresh === rgb(refColor(3, 2)) && pressed.current === inUse && moved.fresh === rgb(refColor(6, 4))
      && moved.current === inUse && during.join() === [FIRST, SECOND].join() && hidden && inside && taken.join() === wanted.join(), { pressed, moved, during, taken });
  }
  // Escape ends the pick and nothing else: the selection stays.
  await page.evaluate(() => paintApp.doc.selectRect(10, 10, 50, 50)); await setColors(); await go(3, 2); await page.mouse.down(); await page.keyboard.press('Escape'); const gone = !(await loupe()).shown;
  await page.mouse.up(); const kept = await colors(), selected = await page.evaluate(() => Boolean(paintApp.doc.selection)); await page.evaluate(() => paintApp.doc.cancelSelection());
  check('Escape over the Reference window keeps the old color and the selection', gone && kept.join() === [FIRST, SECOND].join() && selected, { gone, kept, selected });
  await go(3, 2); await page.mouse.down(); await page.mouse.move(700, 400); const away = await loupe(); await page.evaluate(() => paintApp.reference.clear()); const cleared = !(await loupe()).shown; await page.mouse.up();
  const [x, y] = [away.fresh.match(/\d+/g)[0] / 30, away.fresh.match(/\d+/g)[1] / 40];
  check('A pointer dragged off the reference picture shows its closest color, and clearing the picture ends the pick', Number.isInteger(x) && Number.isInteger(y) && away.fresh.endsWith('100)') && cleared && (await colors()).join() === [FIRST, SECOND].join(), { away, cleared });
  await page.evaluate(() => paintApp.actions.reference());
  check('Picking from the Reference window leaves the document alone', await history() === before, { before, after: await history() });
}

/** The cost of a move must not grow with the picture, so a move reads no more than a row of it and draws a band of it at most. */
async function largePicture(page, check) {
  const { frames, loupe, picker } = tools(page);
  await page.evaluate(() => {
    const { doc } = paintApp; doc.newDocument(12000, 9000); doc.begin(); const c = doc.activeLayer.canvas.getContext('2d');
    for (let i = 0; i < 40; i++) { c.fillStyle = `hsl(${i * 9} 70% 50%)`; c.fillRect(i * 300, i * 225, 3000, 2000); } doc.commit();
    paintApp.setZoom(1);
  });
  await picker(); await frames();
  const run = async name => {
    await page.mouse.move(400, 400); await page.mouse.down(); await frames();
    const made = await page.evaluate(async () => {
      const seen = { read: 0, made: 0 }, proto = CanvasRenderingContext2D.prototype, { getImageData } = proto, { createElement } = document, overlay = document.querySelector('#overlay'), times = [];
      proto.getImageData = function (x, y, w, h) { seen.read = Math.max(seen.read, w * h); return getImageData.apply(this, arguments); };
      document.createElement = function (tag) { if (tag === 'canvas') seen.made++; return createElement.apply(this, arguments); };
      try {
        for (let i = 0; i < 30; i++) {
          const move = new PointerEvent('pointermove', { pointerId: 1, clientX: 300 + i * 17, clientY: 350 + i * 9, buttons: 1, bubbles: true });
          await new Promise(requestAnimationFrame); const from = performance.now(); overlay.dispatchEvent(move); times.push(performance.now() - from);
        }
      } finally { proto.getImageData = getImageData; document.createElement = createElement; }
      return { ...seen, median: times.sort((a, b) => a - b)[15] };
    });
    const shown = (await loupe()).shown; await page.keyboard.press('Escape'); await page.mouse.up();
    check(`Moving the loupe over a 12000 x 9000 picture ${name} reads a row of it and makes no surface`, shown && made.read > 0 && made.read <= 12000 && made.made === 0, made);
  };
  await run('with one layer');
  await page.evaluate(() => { const { doc } = paintApp; doc.selectRect(200, 200, 500, 400); doc._setSelectionTransform([.8, .6, -.6, .8, 300, 100]); });
  await run('with a turned selection');
  await page.evaluate(() => { const { doc } = paintApp; doc.cancelSelection(); doc.newDocument(); });
}
