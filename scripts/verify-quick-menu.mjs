// The quick menu opens at the pointer with favorite brushes, recent colors, zoom and view commands. It closes on a choice, Escape
// or a click outside and never paints. Runs on pages of its own, so the drawing and the settings of the other checks are left alone.
const BOTH = [{ shortcut: 'Q', target: 'command:quick-menu' }, { shortcut: 'MouseBack', target: 'command:quick-menu' }];
const FAVORITES = ['soft-round', 'leaves', 'not-a-brush', 'stars', 'grass'];
const MANY = ['soft-round', 'leaves', 'stars', 'grass', 'chalk', 'rainbow', 'raindrops', 'oil-paint', 'sparkles'];
const STORED = { 'sj-custom-shortcuts': BOTH, 'sj-brush-favorites': FAVORITES, 'sj-recent-brushes': ['stars'], 'sj-recent-colors': ['#ed1c24', '#22b14c', '#3f48cc'] };

export async function verifyQuickMenu(parent, check) {
  const browser = parent.context().browser(), errors = [];
  const visit = async (run, stored = STORED) => {
    const context = await browser.newContext({ viewport: parent.viewportSize(), deviceScaleFactor: 1 });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(parent.url());
      await page.evaluate(stored => { for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, JSON.stringify(value)); }, stored);
      await page.reload();
      await ready(page);
      await run(page, check, await tools(page, context));
    } finally { await context.close(); }
  };
  await visit(offered, {});
  for (const part of [opening, edges, choosing, outside, keyboard, mouseButton, openWork, views]) await visit(part);
  await visit(full, { ...STORED, 'sj-brush-favorites': MANY, 'sj-recent-colors': ['#ed1c24', '#22b14c', '#3f48cc', '#fff200', '#ffffff', '#000000', '#a349a4', '#ff7f27'] });
  await visit(noFavorites, { ...STORED, 'sj-brush-favorites': ['not-a-brush'], 'sj-recent-brushes': ['gone', 'grass', 'stars'] });
  await visit(nothingYet, { 'sj-custom-shortcuts': BOTH });
  check('The quick menu raises no errors', errors.length === 0, errors);
}

const ready = page => page.waitForFunction(() => window.paintApp && document.querySelector('#sj-palette'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function tools(page, context) {
  const protocol = await context.newCDPSession(page);
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await frames();
  await page.evaluate(() => {
    paintApp.doc.newDocument(800, 600); paintApp.setZoom(1); document.querySelector('[data-tool="pencil"]').click();
    // A context menu the app did not stop would be the one of the browser.
    window.menus = 0; window.addEventListener('contextmenu', event => { if (!event.defaultPrevented) window.menus++; });
  });
  await frames();
  const item = value => page.locator(`#quick-menu :is([data-command="${value}"], [data-color="${value}"])`);
  return {
    frames, item,
    shown: () => page.evaluate(() => Boolean(document.querySelector('#quick-menu')?.getClientRects().length)),
    /** The circle: its sides, its middle and the window. */
    box: () => page.evaluate(() => {
      const r = document.querySelector('#quick-menu .quick-disc').getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, middle: [r.left + r.width / 2, r.top + r.height / 2], window: [innerWidth, innerHeight] };
    }),
    listed: kind => page.evaluate(kind => [...document.querySelectorAll(`#quick-menu .quick-${kind} button`)].map(b => b.dataset.command ?? b.dataset.color), kind),
    caption: () => page.locator('#quick-menu .quick-caption').innerText(),
    focused: () => page.evaluate(() => { const a = document.activeElement; return a.closest('#quick-menu') ? a.dataset.command ?? a.dataset.color ?? 'menu' : a.id || a.tagName; }),
    state: () => page.evaluate(() => { const { tool, sjBrush, primary, secondary, zoom } = paintApp.state; return { tool, sjBrush, primary, secondary, zoom }; }),
    /** What painting, panning, an undo step or a context menu would change. */
    drawing: () => page.evaluate(() => {
      const { doc } = paintApp, v = document.querySelector('#viewport');
      return JSON.stringify([doc.composite().toDataURL(), doc._undo.length, doc.revision, v.scrollLeft, v.scrollTop, window.menus]);
    }),
    /** Press the mouse Back button, which Playwright's mouse does not have. */
    back: async (x, y, { buttons = 0, release = true } = {}) => {
      await protocol.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'back', buttons: buttons | 8, x, y, clickCount: 1 });
      if (release) await protocol.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'back', buttons, x, y, clickCount: 1 });
    },
    mouse: (type, button, buttons, [x, y]) => protocol.send('Input.dispatchMouseEvent', { type, button, buttons, x, y, clickCount: 1 }),
    /** The middle of the part of the canvas that shows. */
    spot: () => page.evaluate(() => {
      const v = document.querySelector('#viewport').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect();
      return [(Math.max(v.left, s.left) + Math.min(v.right, s.right)) / 2, (Math.max(v.top, s.top) + Math.min(v.bottom, s.bottom)) / 2].map(Math.round);
    }),
    zoomedIn: async () => { await page.evaluate(() => { paintApp.setZoom(4); const v = document.querySelector('#viewport'); v.scrollLeft = v.scrollTop = 300; }); await frames(); },
  };
}

async function offered(page, check) {
  await page.evaluate(() => { void paintApp.actions['custom-shortcuts'](); });
  await page.locator('#dialog .shortcut-rows').waitFor();
  const found = await page.evaluate(() => ({
    option: document.querySelectorAll('#dialog .shortcut-row:first-child option[value="command:quick-menu"]').length,
    set: [...document.querySelectorAll('#dialog .shortcut-row select')].map(select => select.value),
  }));
  check('Custom shortcuts offers the quick menu and gives it no default', found.option === 1 && found.set.length > 0 && !found.set.includes('command:quick-menu'), found);
}

async function opening(page, check, t) {
  const before = [await t.drawing(), await t.state()], [x, y] = await t.spot();
  await page.mouse.move(x, y); await page.keyboard.press('q');
  check('Its key opens the quick menu', await t.shown());
  const box = await t.box(), brushes = await t.listed('brushes'), colors = await t.listed('colors'), commands = await t.listed('commands'), caption = await t.caption();
  check('It is a circle around the pointer', Math.abs(box.middle[0] - x) <= 1 && Math.abs(box.middle[1] - y) <= 1 && Math.abs(box.right - box.left - (box.bottom - box.top)) < 1, { box, x, y });
  check('It lists the favorite brushes that exist, in the order of the Brush library', same(brushes, ['sjbrush:soft-round', 'sjbrush:leaves', 'sjbrush:stars', 'sjbrush:grass']) && /favorite/i.test(caption), { brushes, caption });
  check('It lists the recent colors, newest first', same(colors, ['#ed1c24', '#22b14c', '#3f48cc']), colors);
  check('It has the zoom and view commands', same(commands, ['zoom-out', 'zoom-in', 'zoom-100', 'fit', 'mirror-view', 'hide-panels', 'swap-color']), commands);
  check('It carries the SJ badge', await page.locator('#quick-menu .sj-badge').isVisible());
  await page.locator('#quick-menu canvas[data-ready="true"]').nth(3).waitFor();
  check('Every brush shows its stroke', await page.evaluate(() => [...document.querySelectorAll('#quick-menu canvas')].every(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 40))));
  await t.item('sjbrush:stars').hover();
  check('Pointing at a brush names it', await t.caption() === 'Stars', await t.caption());
  await page.keyboard.press('q');
  check('The same key closes it', !await t.shown());
  await page.keyboard.press('q'); await page.keyboard.press('Escape');
  check('Escape closes it', !await t.shown());
  for (let i = 0; i < 3; i++) await page.keyboard.down('q');
  await page.keyboard.up('q');
  check('Holding the key opens it once', await t.shown());
  await page.keyboard.press('Escape');
  check('Opening and closing it changes nothing', same([await t.drawing(), await t.state()], before));
}

async function edges(page, check, t) {
  const { width, height } = page.viewportSize(), wrong = [];
  for (const [x, y] of [[1, 1], [width / 2, 1], [width - 2, 1], [width - 2, height / 2], [width - 2, height - 2], [width / 2, height - 2], [1, height - 2], [1, height / 2]]) {
    await page.mouse.move(x, y); await page.keyboard.press('q');
    const { left, top, right, bottom } = await t.box();
    // It moves in from the pointer only as far as it has to.
    const close = (pointer, low, high) => pointer >= low - 12 && pointer <= high + 12;
    if (left < 0 || top < 0 || right > width || bottom > height || !close(x, left, right) || !close(y, top, bottom)) wrong.push({ at: [x, y], left, top, right, bottom });
    await page.keyboard.press('Escape');
  }
  check('It stays in the window at every edge and corner', !wrong.length, wrong);
  await page.mouse.move(width - 2, height - 2); await page.keyboard.press('q');
  await page.setViewportSize({ width: 800, height: 600 }); await t.frames();
  const small = await t.box();
  check('It stays in the window when the window becomes smaller', await t.shown() && small.left >= 0 && small.top >= 0 && small.right <= 800 && small.bottom <= 600, small);
}

async function choosing(page, check, t) {
  const before = await t.drawing(), spot = await t.spot();
  const open = async () => { await page.mouse.move(...spot); await page.keyboard.press('q'); };
  const choose = async (value, options) => { await open(); await t.item(value).click(options); await t.frames(); return !await t.shown(); };
  let closed = [await choose('sjbrush:leaves')];
  const brush = await t.state();
  check('Choosing a brush switches to it and closes the menu', closed[0] && brush.tool === 'sj-brush' && brush.sjBrush === 'leaves', brush);
  await open();
  check('Only the brush in use is marked', await t.item('sjbrush:leaves').getAttribute('aria-checked') === 'true' && await page.locator('#quick-menu [aria-checked="true"]').count() === 1);
  await page.keyboard.press('Escape');
  closed = [await choose('#22b14c')]; const one = await t.state();
  closed.push(await choose('#3f48cc', { button: 'right' })); const two = await t.state();
  closed.push(await choose('#ed1c24', { modifiers: ['Shift'] })); const three = await t.state();
  check('A color goes to Color 1, or to Color 2 with the right button or Shift, and closes the menu', closed.every(Boolean) && same([one, two, three].map(s => [s.primary, s.secondary]), [['#22b14c', '#ffffff'], ['#22b14c', '#3f48cc'], ['#22b14c', '#ed1c24']]), { closed, one, two, three });
  await open(); const colors = await t.listed('colors'); await page.keyboard.press('Escape');
  check('The last color chosen is first the next time', same(colors, ['#ed1c24', '#3f48cc', '#22b14c']), colors);
  check('Choosing brushes and colors paints nothing', await t.drawing() === before);
  closed = [await choose('zoom-in')]; const closer = (await t.state()).zoom;
  closed.push(await choose('zoom-out')); const farther = (await t.state()).zoom;
  await choose('zoom-in'); closed.push(await choose('zoom-100'));
  check('The zoom commands zoom and close the menu', closed.every(Boolean) && closer === 1.25 && farther === 1 && (await t.state()).zoom === 1, { closed, closer, farther });
  await page.evaluate(() => paintApp.setZoom(4)); await choose('fit');
  check('Fit to window fits the picture', (await t.state()).zoom <= 1, await t.state());
  await page.evaluate(() => {
    const { doc } = paintApp; doc.begin(); const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#123456'; c.fillRect(0, 0, 800, 600); doc.commit();
    document.querySelector('[data-tool="picker"]').click();
  });
  await page.mouse.click(...spot); const picked = (await t.state()).primary; await choose('swap-color');
  check('Swap goes back to the color from before the last pick', picked === '#123456' && (await t.state()).primary === '#22b14c', [picked, await t.state()]);
}

async function outside(page, check, t) {
  await t.zoomedIn();
  const before = [await t.drawing(), await t.state()], [x, y] = await t.spot(), wrong = [];
  const inside = async selector => { const box = await page.locator(selector).first().boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  const places = { 'the canvas': [x + 260, y + 150], 'the other side of the canvas': [x - 260, y + 150], 'a tool': await inside('[data-tool="eraser"]'), 'a color': await inside('.palette [data-color="#ed1c24"]') };
  for (const [name, place] of Object.entries(places)) for (const button of ['left', 'middle', 'right']) {
    await page.mouse.move(x, y); await page.keyboard.press('q'); const open = await t.shown();
    await page.mouse.move(...place); await page.mouse.down({ button }); await page.mouse.move(place[0] - 30, place[1] - 20, { steps: 3 }); await page.mouse.move(...place); await page.mouse.up({ button }); await t.frames();
    if (!open || await t.shown()) wrong.push(`${button} on ${name} left it ${open ? 'open' : 'closed'}`);
    const now = [await t.drawing(), await t.state()];
    if (!same(now, before)) { wrong.push(`${button} on ${name} did something`); before.splice(0, 2, ...now); }
  }
  check('A press outside closes it and paints, pans and chooses nothing, with any button', !wrong.length, wrong);
  await page.mouse.move(x, y); await page.keyboard.press('q'); await page.mouse.click(x, y); await page.mouse.wheel(0, 200); await t.frames();
  check('A click on its empty middle and the wheel do nothing', await t.shown() && same([await t.drawing(), await t.state()], before), await t.state());
  await page.keyboard.press('Escape');
  await page.mouse.down(); await page.mouse.move(x + 60, y + 10, { steps: 4 }); await page.mouse.up(); await t.frames();
  check('The next stroke paints as usual', await page.evaluate(() => paintApp.doc._undo.length) === JSON.parse(before[0])[1] + 1);
}

async function keyboard(page, check, t) {
  const before = await t.drawing();
  await page.locator('#overlay').focus(); await page.keyboard.press('q');
  const start = [await t.shown(), await t.focused()], tabbed = [], { middle } = await t.box(), view = await page.evaluate(() => { const r = document.querySelector('#viewport').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  check('Without a pointer in the window it opens in the middle of the workspace', [0, 1].every(i => Math.abs(middle[i] - view[i]) <= 1), { middle, view });
  for (let i = 0; i < 14; i++) { await page.keyboard.press('Tab'); tabbed.push(await t.focused()); }
  await page.keyboard.press('Tab'); const around = await t.focused(); await page.keyboard.press('Shift+Tab'); const backwards = await t.focused();
  check('Tab visits every item and stays in the menu', same(start, [true, 'menu']) && new Set(tabbed).size === 14 && !tabbed.includes('menu') && around === tabbed[0] && backwards === tabbed[13], { start, tabbed, around, backwards });
  await page.keyboard.press('End'); const end = [await t.focused(), await t.caption()]; await page.keyboard.press('Home'); const home = [await t.focused(), await t.caption()];
  check('Home and End go to the first and the last item, and the middle names it', same(home, ['sjbrush:soft-round', 'Soft round']) && end[0] === 'swap-color' && /swap/i.test(end[1]), { home, end });
  await page.keyboard.press('ArrowRight'); const second = await t.focused(); await page.keyboard.press('Enter'); await t.frames();
  check('Enter chooses the item and gives the keyboard back to the canvas', second === 'sjbrush:leaves' && (await t.state()).sjBrush === 'leaves' && !await t.shown() && await t.focused() === 'overlay', [second, await t.state(), await t.focused()]);
  await page.keyboard.press('q'); await t.item('#3f48cc').focus(); await page.keyboard.press('Space'); await t.frames(); const one = await t.state();
  await page.keyboard.press('q'); await t.item('#22b14c').focus(); await page.keyboard.press('Shift+Enter'); await t.frames(); const two = await t.state();
  check('Space gives Color 1 and Shift+Enter Color 2', one.primary === '#3f48cc' && two.secondary === '#22b14c' && two.primary === '#3f48cc' && !await t.shown(), { one, two });
  check('The keyboard in the menu paints nothing', await t.drawing() === before);

  // These keys would change the picture or its selection behind the menu.
  await page.evaluate(() => { const { doc } = paintApp; doc.begin(); doc.activeLayer.canvas.getContext('2d').fillRect(10, 10, 50, 50); doc.commit(); doc.selectRect(10, 10, 20, 20); }); await t.frames();
  const work = () => page.evaluate(() => JSON.stringify([paintApp.doc.composite().toDataURL(), paintApp.doc._undo.length, paintApp.doc.getSelectionGeometry()?.bounds])), picture = await work();
  await page.keyboard.press('q');
  for (const key of ['ArrowLeft', 'Delete', 'Control+z', 'Control+i']) await page.keyboard.press(key);
  const open = [await t.shown(), await work() === picture]; await page.keyboard.press('Escape');
  check('Editing keys and Escape leave the picture and its selection alone while the menu is open', same(open, [true, true]) && await work() === picture && !await t.shown(), open);

  const other = await page.context().newPage();
  try {
    await other.goto(page.url());
    await other.evaluate(() => localStorage.setItem('sj-custom-shortcuts', JSON.stringify([{ shortcut: 'Space', target: 'command:quick-menu' }, { shortcut: 'E', target: 'tool:eraser' }, { shortcut: 'F', target: 'tool:fill', hold: true }])));
    await other.reload(); await ready(other); const o = await tools(other, page.context());
    await other.locator('#overlay').focus(); for (let i = 0; i < 3; i++) await other.keyboard.down('Space'); await other.keyboard.up('Space');
    const held = await o.shown(); await other.keyboard.press('e'); await o.frames();
    check('Space can open it without choosing anything, and a tool key closes it and switches tools', held && !await o.shown() && (await o.state()).tool === 'eraser', [held, await o.state()]);
    await other.keyboard.press('Space'); const again = await o.shown(); await other.keyboard.down('f'); const lent = [await o.shown(), (await o.state()).tool]; await other.keyboard.up('f');
    check('A key with While held closes it and lends its tool', again && same(lent, [false, 'fill']) && (await o.state()).tool === 'eraser', lent);
  } finally { await other.close(); }
}

/** More favorites than places, and a full ring of colors. */
async function full(page, check, t) {
  await page.mouse.move(...await t.spot()); await page.keyboard.press('q');
  const brushes = await t.listed('brushes');
  check('Of more than eight favorites it shows the first eight', same(brushes, MANY.slice(0, 8).map(id => 'sjbrush:' + id)) && (await t.listed('colors')).length === 8, brushes);
  const over = await page.evaluate(() => {
    const items = [...document.querySelectorAll('#quick-menu button')].map(b => { const r = b.getBoundingClientRect(); return [b.ariaLabel, r.left + r.width / 2, r.top + r.height / 2, r.width / 2]; });
    return items.flatMap(([name, x, y, half], at) => items.slice(at + 1).filter(other => Math.hypot(other[1] - x, other[2] - y) < half + other[3]).map(other => [name, other[0]]));
  });
  check('No two items touch', !over.length, over);
  const items = await page.evaluate(() => [...document.querySelectorAll('#quick-menu button')].map(b => { const r = b.getBoundingClientRect(); return [b.dataset.command ?? b.dataset.color, [r.left + r.width / 2, r.top + r.height / 2]]; }));
  const where = new Map(items), seen = new Set([items[0][0]]), queue = [...seen], wrong = [];
  while (queue.length) {
    const from = queue.shift();
    for (const [key, axis, sign] of [['ArrowUp', 1, -1], ['ArrowDown', 1, 1], ['ArrowLeft', 0, -1], ['ArrowRight', 0, 1]]) {
      await t.item(from).focus(); await page.keyboard.press(key); const to = await t.focused();
      if (to !== from && (where.get(to)[axis] - where.get(from)[axis]) * sign <= 0) wrong.push([from, key, to]);
      if (!seen.has(to)) { seen.add(to); queue.push(to); }
    }
  }
  check('The arrow keys reach every item and go the way they point', seen.size === items.length && !wrong.length, { seen: [...seen], wrong });
}

async function mouseButton(page, check, t) {
  await t.zoomedIn();
  const before = [await t.drawing(), await t.state()], [x, y] = await t.spot();
  await page.mouse.move(x, y); await t.back(x, y); await t.frames();
  const open = await t.shown(), box = open && await t.box();
  await page.mouse.move(x + 40, y + 30, { steps: 3 }); await t.back(x + 40, y + 30); await t.frames();
  check('A mouse button opens it at the pointer and closes it again, and paints, pans and opens no other menu', open && Math.abs(box.middle[0] - x) <= 1 && Math.abs(box.middle[1] - y) <= 1 && !await t.shown() && same([await t.drawing(), await t.state()], before), { open, box });
  // The button stays down while the left one chooses a brush, and while it presses outside.
  await page.mouse.move(x, y); await t.back(x, y, { release: false });
  const brush = await t.item('sjbrush:stars').boundingBox(), at = [brush.x + brush.width / 2, brush.y + brush.height / 2];
  await t.mouse('mouseMoved', 'none', 8, at); await t.mouse('mousePressed', 'left', 9, at); await t.mouse('mouseReleased', 'left', 8, at); await t.frames();
  const chosen = [await t.shown(), (await t.state()).sjBrush]; await t.mouse('mouseReleased', 'back', 0, at);
  await page.mouse.move(x, y); await t.back(x, y, { release: false }); const away = [x + 260, y + 150], further = [x + 200, y + 150];
  await t.mouse('mouseMoved', 'none', 8, away); await t.mouse('mousePressed', 'left', 9, away); await t.mouse('mouseMoved', 'left', 9, further); await t.mouse('mouseReleased', 'left', 8, further); await t.mouse('mouseReleased', 'back', 0, further); await t.frames();
  check('A choice and a press outside also work while the button is still down', same(chosen, [false, 'stars']) && !await t.shown() && await t.drawing() === before[0], chosen);
  // During a stroke it stays away and the stroke goes on.
  await page.locator('[data-tool="pencil"]').first().click(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 40, y, { steps: 4 });
  await t.back(x + 40, y, { buttons: 1 }); const during = [await t.shown()]; await page.keyboard.press('q'); during.push(await t.shown());
  await page.mouse.move(x + 80, y, { steps: 4 }); await page.mouse.up(); await t.frames();
  const ink = await page.evaluate(([x, y]) => {
    const s = document.querySelector('#stage').getBoundingClientRect(), c = paintApp.doc.activeLayer.canvas.getContext('2d');
    return [...[x + 10, x + 70].map(px => c.getImageData(Math.floor((px - s.left) / 4), Math.floor((y - s.top) / 4), 1, 1).data[3]), paintApp.doc._undo.length];
  }, [x, y]);
  check('It does not open during a stroke, and the stroke goes on', same(during, [false, false]) && ink[0] > 0 && ink[1] > 0 && ink[2] === JSON.parse(before[0])[1] + 1, { during, ink });
}

async function openWork(page, check, t) {
  const [x, y] = await t.spot(), drag = async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 4 }); await page.mouse.up(); await t.frames(); };
  const undo = () => page.evaluate(() => paintApp.doc._undo.length), settled = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  const picture = () => page.evaluate(() => document.querySelector('#canvas').toDataURL() + document.querySelector('#overlay').toDataURL());
  await page.locator('.toolbar [data-tool="rectangle"]').click(); await drag([x - 80, y - 60], [x + 80, y + 60]);
  const steps = await undo(), shape = await picture();
  await page.keyboard.press('q'); const open = await t.shown(); await page.keyboard.press('Escape'); await t.frames();
  check('An open shape stays open behind the menu and after Escape', open && await undo() === steps && !await settled() && await picture() === shape, [open, await undo(), steps]);
  await page.keyboard.press('q'); await t.item('#ed1c24').click(); await t.frames();
  check('A color from the menu goes to the open shape', await undo() === steps && !await settled() && await picture() !== shape);
  await page.keyboard.press('q'); await t.item('sjbrush:grass').click(); await t.frames();
  check('Choosing a brush puts the shape down first', await undo() === steps + 1 && (await t.state()).sjBrush === 'grass', [await undo(), steps]);

  await page.locator('.toolbar [data-tool="select"]').click(); await drag([x - 90, y - 70], [x + 20, y + 20]); await drag([x - 40, y - 30], [x, y]);
  const floating = () => page.evaluate(() => JSON.stringify([paintApp.doc.getSelectionGeometry()?.bounds, paintApp.doc._undo.length])), moved = await floating();
  await page.keyboard.press('q'); await page.mouse.move(x + 300, y); await page.mouse.down(); await page.mouse.up(); await page.keyboard.press('q'); await page.keyboard.press('Escape'); await t.frames();
  check('A floating selection keeps its place through a click outside and Escape', await floating() === moved, [moved, await floating()]);
  await page.evaluate(() => paintApp.doc.deselect());

  await page.locator('.toolbar [data-tool="text"]').click(); await page.mouse.click(x, y); const editor = page.locator('textarea.text-editor, #stage textarea').first(); await editor.waitFor(); await editor.focus();
  await page.keyboard.type('qq'); await t.back(x + 200, y);
  check('It stays away while text is typed', await editor.inputValue() === 'qq' && !await t.shown());
  await page.keyboard.press('Escape'); await page.locator('.menubar [data-action=settings]').click(); await page.locator('dialog[open]').waitFor(); await page.keyboard.press('q'); await t.back(x, y);
  check('It stays away while a dialog is open', !await t.shown());
}

async function views(page, check, t) {
  const before = await t.drawing(), [x, y] = await t.spot(), hidden = () => page.evaluate(() => document.body.classList.contains('panels-hidden')), label = () => page.locator('#view-label').innerText();
  const open = async (dx = 0) => { await page.mouse.move(x + dx, y); await page.keyboard.press('q'); };
  await page.locator('[data-menu="sj"]').click();
  const entry = await page.locator('#menu [data-command="quick-menu"]').boundingBox(), at = [entry.x + 30, entry.y + 10];
  await page.mouse.click(...at); await t.frames();
  const shown = await t.shown(), box = shown && await t.box(), menu = await page.locator('#menu').isVisible();
  const placed = shown && [0, 1].every(i => { const half = (box.right - box.left) / 2; return Math.abs(box.middle[i] - Math.min(Math.max(at[i], half), box.window[i] - half)) <= 12; });
  check('The SJ menu opens it at the pointer', placed && !menu, { box, at, menu });
  await page.keyboard.press('Escape'); await page.mouse.move(x, y);
  await page.locator('[data-menu="sj"]').focus(); await page.keyboard.press('Enter'); await page.keyboard.type('quick menu'); await page.keyboard.press('Enter'); await t.frames();
  const typed = [await t.shown(), await t.focused()]; await page.keyboard.press('Home'); await page.keyboard.press('Enter'); await t.frames();
  check('The SJ menu also opens it with the keyboard, which goes on in it', same(typed, [true, 'menu']) && !await t.shown() && (await t.state()).sjBrush === 'soft-round', [typed, await t.state()]);

  const choose = async value => { await open(); await t.item(value).click(); await t.frames(); };
  await choose('mirror-view'); const mirrored = await label();
  await open(-100); const there = await t.box(), marked = await t.item('mirror-view').getAttribute('aria-checked'); await page.keyboard.press('Escape');
  check('It turns the mirrored view on, and opens at the pointer there', mirrored !== '' && Math.abs(there.middle[0] - (x - 100)) <= 1 && marked === 'true', { mirrored, there, marked });
  await choose('mirror-view');
  check('It turns the mirrored view off', await label() === '');
  await choose('hide-panels'); const gone = await hidden();
  await open(); const name = await t.item('hide-panels').getAttribute('aria-label'), without = await t.shown(); await page.keyboard.press('Escape'); await t.frames();
  check('It hides the panels, opens without them, and Escape closes only the menu', gone && without && name === 'Show panels' && await hidden(), { gone, without, name });
  await choose('hide-panels');
  check('It brings the panels back', !await hidden());
  check('The view commands leave the picture alone', same(JSON.parse(await t.drawing()).slice(0, 3), JSON.parse(before).slice(0, 3)));
}

async function noFavorites(page, check, t) {
  await page.mouse.move(...await t.spot()); await page.keyboard.press('q');
  const brushes = await t.listed('brushes'), caption = await t.caption();
  check('With no favorite it shows the recent brushes and says so', same(brushes, ['sjbrush:grass', 'sjbrush:stars']) && /recent/i.test(caption), { brushes, caption });
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.querySelector('[data-tool="sj-brush"]').click(); }); await page.locator('#sj-brush-pick').click(); await page.locator('#brush-search').fill('leaves'); await page.locator('#menu [data-brush-fav="leaves"]').click(); await page.keyboard.press('Escape'); await t.frames();
  await page.locator('#overlay').focus(); await page.keyboard.press('q');
  check('A brush starred in the Brush library is in the menu at once', same(await t.listed('brushes'), ['sjbrush:leaves']), await t.listed('brushes'));
}

async function nothingYet(page, check, t) {
  await page.mouse.move(...await t.spot()); await page.keyboard.press('q');
  const caption = await t.caption(), commands = await t.listed('commands');
  check('With no favorite and no recent brush it says how to add one', (await t.listed('brushes')).length === 0 && /star/i.test(caption) && commands.length === 7, { caption, commands });
  await t.item('zoom-in').click(); await t.frames();
  check('Its commands work without brushes and colors', (await t.state()).zoom === 1.25, await t.state());
}
