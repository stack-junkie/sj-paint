// Add colors > Color picker: clicks on the picture add swatches to the palette until Done, Escape or the choice of a tool. Runs on a
// page of its own with its own storage, so the palettes and the drawing of the other checks are left alone.

// The picture is made of blocks of 40 pixels, each with a color of its own. The last column of blocks is empty.
const BLOCK = 40, WIDTH = 800, HEIGHT = 400;
const blockColor = (x, y) => '#' + [20 + Math.floor(x / BLOCK) * 11, 15 + Math.floor(y / BLOCK) * 14, 120].map(n => n.toString(16).padStart(2, '0')).join('');

export async function verifyPalettePick(page, check) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() }), errors = [];
  try {
    const own = await context.newPage();
    own.on('pageerror', error => errors.push(error.message));
    await own.goto(page.url()); await own.waitForFunction(() => window.paintApp);
    await own.evaluate(([BLOCK, WIDTH, HEIGHT]) => {
      const { doc, state } = paintApp; doc.newDocument(WIDTH, HEIGHT); doc.setBackground(null); doc.begin();
      const c = doc.activeLayer.canvas.getContext('2d'); c.clearRect(0, 0, WIDTH, HEIGHT);
      for (let y = 0; y < HEIGHT; y += BLOCK) for (let x = 0; x < WIDTH - BLOCK; x += BLOCK) { c.fillStyle = `rgb(${20 + x / BLOCK * 11} ${15 + y / BLOCK * 14} 120)`; c.fillRect(x, y, BLOCK, BLOCK); }
      doc.commit(); paintApp.setZoom(1); state.primary = '#123456'; state.secondary = '#fedcba';
      document.querySelector('[data-tool="fill"]').click(); paintApp.actions['sj-palette']();
    }, [BLOCK, WIDTH, HEIGHT]);
    await own.locator('#sj-palette').waitFor();
    const t = tools(own);
    await picking(own, check, t); await ending(own, check, t); await drafts(own, check, t);
  } finally { await context.close(); }
  check('Picking colors for the palette raises no errors', errors.length === 0, errors);
}

function tools(page) {
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const look = () => page.evaluate(() => {
    const line = document.querySelector('#pal-picking'), { doc, state } = paintApp;
    return { on: line.getClientRects().length > 0, says: line.querySelector('span').textContent, cursor: document.querySelector('#overlay').style.cursor, tool: state.tool,
      swatches: [...document.querySelectorAll('#pal-grid [data-pos]')].map(b => b.dataset.color), chosen: document.querySelector('#pal-grid .chosen')?.dataset.color, value: document.querySelector('#pal-value').textContent.toLowerCase(),
      colors: [state.primary, state.secondary].join(), history: JSON.stringify([doc.history, doc.dirty, doc.revision, doc.canUndo, doc.canRedo]),
      toast: document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent, loupe: !document.querySelector('#picker-loupe').hidden };
  });
  const at = (x, y) => page.evaluate(([x, y]) => {
    const r = document.querySelector('#stage').getBoundingClientRect(), z = paintApp.state.zoom, mirrored = document.querySelector('#view-label').textContent !== '';
    return [mirrored ? r.right - x * z : r.left + x * z, r.top + y * z];
  }, [x, y]);
  const click = async (x, y, options) => { await page.mouse.move(...await at(x, y)); await page.mouse.down(options); await page.mouse.up(options); };
  const saved = async count => { await page.waitForFunction(count => document.querySelectorAll('#pal-grid [data-pos]').length === count, count); await frames(); };
  const start = async () => {
    if (await page.locator('#pal-sources').isHidden()) await page.locator('[data-pal="sources"]').click();
    await page.locator('[data-pal="pick"]').click(); await page.locator('#pal-picking').waitFor(); await frames();
  };
  const hideToast = () => page.evaluate(() => { document.querySelector('#toast').hidden = true; });
  return { frames, look, at, click, saved, start, hideToast };
}

async function picking(page, check, { frames, look, at, click, saved, hideToast }) {
  await page.locator('[data-pal="sources"]').click();
  const entries = await page.locator('#pal-sources button').allTextContents();
  check('Add colors lists Color picker after From picture', entries.indexOf('Color picker') === entries.indexOf('From picture…') + 1 && entries.includes('Color picker'), entries);
  await page.locator('[data-pal="pick"]').focus(); await page.keyboard.press('Enter');
  await page.locator('#dialog[open] [name=title]').waitFor(); await page.locator('#dialog-cancel').click(); await frames();
  const refused = await look();
  check('With no palette yet, canceling the name leaves picking off', !refused.on && !refused.swatches.length, refused);
  await page.locator('[data-pal="sources"]').click(); await page.locator('[data-pal="pick"]').focus(); await page.keyboard.press('Enter');
  await page.locator('#dialog[open] [name=title]').fill('Picked'); await page.keyboard.press('Enter');
  await page.locator('#pal-picking').waitFor(); await frames();
  const before = await look(), named = await page.locator('#pal-names').inputValue();
  check('With no palette yet, Color picker from the keyboard starts one and then picks for it', before.on && named === 'Picked' && !before.swatches.length, { before, named });
  check('The panel says what a click does, with a Done button that has the keyboard', before.says === 'Click the picture to add colors' && await page.evaluate(() => document.activeElement.textContent) === 'Done', before);

  await page.mouse.move(...await at(100, 60)); await page.mouse.down(); const held = await look();
  await page.mouse.up(); await saved(1); const first = await look();
  check('The pointer is the cursor of the Color picker and the loupe shows while the button is held', before.tool === 'fill' && held.cursor === 'copy' && held.loupe && !first.loupe, held);
  check('A click on the picture adds its color and selects the new swatch', first.swatches.join() === blockColor(100, 60) && first.chosen === blockColor(100, 60) && first.value === blockColor(100, 60), first);
  await click(260, 140); await saved(2); await click(300, 300); await saved(3);
  const more = await look(), wanted = [[100, 60], [260, 140], [300, 300]].map(place => blockColor(...place));
  check('Picking stays on for more colors', more.on && more.swatches.join() === wanted.join() && more.chosen === wanted[2], more);
  await hideToast(); await click(110, 70); await page.locator('#toast').waitFor(); const twice = await look();
  check('A color the palette already has is not added and a message says so', twice.swatches.join() === wanted.join() && twice.toast === 'Skipped 1 duplicate color.' && twice.on, twice);
  await hideToast(); await click(WIDTH - 10, 60); await page.locator('#toast').waitFor(); const clear = await look();
  check('A fully transparent pixel adds nothing', clear.swatches.join() === wanted.join() && /transparent/.test(clear.toast) && clear.on, clear);
  check('Picking leaves Color 1, Color 2, the tool, the drawing and its undo steps alone', [first, more, twice, clear].every(seen => seen.colors === before.colors && seen.history === before.history && seen.tool === 'fill'), { before, clear });
  const undo = page.locator('[data-pal="undo"]'), left = [];
  for (const count of [2, 1, 0]) { await undo.click(); await saved(count); left.push((await look()).swatches.length); }
  check('Undo palette edit takes the picks back one by one while picking stays on', left.join() === '2,1,0' && (await look()).on, left);
  await click(100, 60); await saved(1);
  await Promise.all([click(260, 140).then(() => click(300, 300))]); await saved(3);
  check('Quick clicks in a row all arrive', (await look()).swatches.join() === wanted.join(), await look());
  await page.evaluate(() => paintApp.actions['mirror-view']()); await frames(); await click(180, 100); await saved(4);
  const mirrored = await look(); await page.evaluate(() => paintApp.actions['mirror-view']()); await frames();
  check('In the mirrored view a click adds the color that shows there', mirrored.on && mirrored.chosen === blockColor(180, 100), mirrored);
  await page.mouse.move(...await at(60, 60)); await page.mouse.down(); await page.keyboard.press('Escape'); const let_go = await look(); await page.mouse.up(); await frames(); const kept = await look();
  check('Escape while the button is held drops that pick and keeps picking on', !let_go.loupe && kept.on && kept.swatches.length === 4, { let_go, kept });
}

async function ending(page, check, { frames, look, at, click, start }) {
  const count = (await look()).swatches.length, history = (await look()).history;
  await page.mouse.move(...await at(60, 60)); await page.keyboard.press('Escape'); await frames(); const escaped = await look();
  check('Escape turns picking off and the tool from before is active', !escaped.on && escaped.tool === 'fill' && escaped.cursor === 'crosshair' && escaped.history === history, escaped);
  await start(); await page.locator('#pal-grid [data-pos]').first().focus(); await page.keyboard.press('Escape'); await frames();
  check('Escape works from a swatch too', !(await look()).on, await look());
  await start(); await page.locator('[data-pal="pick-done"]').click(); await frames(); const done = await look();
  check('Done turns picking off and the tool from before is active', !done.on && done.tool === 'fill' && done.swatches.length === count, done);
  const ways = {
    'the ribbon': [() => page.locator('[data-tool="eraser"]').click(), 'eraser'],
    'the Color picker of the ribbon': [() => page.locator('[data-tool="picker"]').click(), 'picker'],
    'the tool that is already chosen': [() => page.locator('[data-tool="picker"]').click(), 'picker'],
    'a key': [() => page.keyboard.press('b'), null],
    'a shape': [() => page.locator('[data-tool="line"]').click(), 'line'],
    'the SJ bar': [() => page.locator('#sj-bar-items [data-tool="sj-brush"]').click(), 'sj-brush'],
    'another brush while one is in use': [async () => { await page.locator('[data-menu="sj-brushes"]').click(); await page.locator('#menu [data-command^="sjbrush:"]').nth(1).click(); }, 'sj-brush'],
    'the quick menu': [async () => { await page.mouse.move(...await at(300, 200)); await page.evaluate(() => paintApp.actions['quick-menu']()); await page.locator('#quick-menu [data-command^="sjbrush:"]').first().click(); }, 'sj-brush'],
  }, wrong = [];
  for (const [way, [choose, tool]] of Object.entries(ways)) {
    await start(); const on = (await look()).on; await choose(); await frames(); const seen = await look();
    if (!on || seen.on || tool && seen.tool !== tool || seen.cursor === 'copy' && seen.tool !== 'picker' || seen.history !== history) wrong.push({ way, on, seen });
  }
  check('Choosing a tool in any way turns picking off and gives that tool', !wrong.length, wrong);
  await start(); await page.evaluate(() => paintApp.actions['hide-panels']()); await frames(); await page.evaluate(() => paintApp.actions['hide-panels']()); await frames();
  const hidden = await look(); await start(); await page.locator('[data-pal="close"]').click(); await frames(); await page.evaluate(() => paintApp.actions['sj-palette']()); await frames(); const closed = await look();
  await start(); await page.locator('[data-pal="done"]').click(); await frames(); const compact = await look(); await page.locator('[data-pal="builder"]').click(); await frames();
  check('Hiding the panels, closing the palette and Finish palette turn picking off', !hidden.on && !closed.on && !compact.on && !(await look()).on && compact.cursor !== 'copy', { hidden, closed, compact });
  await page.locator('[data-tool="pencil"]').click(); await click(60, 200); await frames(); const drawn = await look();
  check('After picking, a click draws again', drawn.history !== history && drawn.swatches.length === count, drawn);
}

async function drafts(page, check, { frames, look, at, click, saved, start }) {
  const drag = async (from, to) => { await page.mouse.move(...await at(...from)); await page.mouse.down(); await page.mouse.move(...await at(...to), { steps: 4 }); await page.mouse.up(); await frames(); };
  let count = (await look()).swatches.length;
  await page.locator('[data-tool="select"]').click(); await drag([400, 100], [500, 200]); await start();
  const before = await look(); await click(440, 140); await saved(++count); const inside = await look(); await click(600, 300); await saved(++count); const outside = await look();
  const selection = await page.evaluate(() => Boolean(paintApp.doc.selection));
  check('A floating selection stays while colors are picked in it and beside it', selection && inside.chosen === blockColor(440, 140) && outside.chosen === blockColor(600, 300) && outside.history === before.history, { selection, inside, outside, before });
  await page.keyboard.press('Escape'); await frames();
  check('Escape ends picking before it lets go of the selection', !(await look()).on && await page.evaluate(() => Boolean(paintApp.doc.selection)));
  await page.keyboard.press('Escape'); await frames();
  const undos = () => page.evaluate(() => paintApp.doc.history.index);
  await page.locator('[data-tool="rectangle"]').click(); let steps = await undos(); await drag([40, 300], [120, 360]); await start(); const shape = [steps, await undos()];
  await click(60, 120); await saved(++count); shape.push(await undos()); await page.keyboard.press('Escape');
  await page.locator('[data-tool="text"]').click(); steps = await undos(); await click(200, 20); await page.locator('.text-editor').fill('Text'); await start(); const text = [steps, await undos(), await page.locator('.text-editor').count()];
  await click(20, 220); await saved(++count); text.push(await undos(), await page.locator('.text-editor').count()); const last = await look(); await page.keyboard.press('Escape'); await frames();
  check('An open shape or text is applied when picking starts, and clicks then only pick', shape.join() === [shape[0], shape[0] + 1, shape[0] + 1].join() && text.join() === [text[0], text[0] + 1, 0, text[0] + 1, 0].join() && last.chosen === blockColor(20, 220) && (await look()).tool === 'text', { shape, text, last });
}
