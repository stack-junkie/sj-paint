// By color puts a palette of very many colors in order while the window keeps answering. Runs on a page of its own with its own
// storage, so the palettes and the drawing of the other checks are left alone.

// Every pixel of the picture has a color of its own.
const WIDTH = 1000, HEIGHT = 500, COLORS = WIDTH * HEIGHT;

export async function verifyPaletteSort(page, check) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() }), errors = [];
  try {
    const own = await context.newPage();
    own.on('pageerror', error => errors.push(error.message));
    await own.goto(page.url()); await own.waitForFunction(() => window.paintApp);
    // How long sorting takes in one go here, to compare the pauses of the window with on a slow computer too.
    const alone = await own.evaluate(async ([WIDTH, HEIGHT]) => {
      const { doc } = paintApp; doc.newDocument(WIDTH, HEIGHT); doc.begin();
      const image = new ImageData(WIDTH, HEIGHT), colors = new Uint32Array(WIDTH * HEIGHT);
      for (let i = 0; i < colors.length; i++) { const v = colors[i] = i * 33 % 0x1000000; image.data.set([v >> 16, v >> 8 & 255, v & 255, 255], i * 4); }
      doc.activeLayer.canvas.getContext('2d').putImageData(image, 0, 0); doc.commit();
      const { sortByColor } = await import('/src/palette-order.js'), { loose } = await import('/src/palette.js'); window.colors = colors;
      const start = performance.now(); window.sorted = sortByColor([loose(colors.slice().sort())]); return performance.now() - start;
    }, [WIDTH, HEIGHT]);
    const t = tools(own, Math.max(100, alone / 4));
    await fromPicture(own, check, t, alone); await arranging(own, check, t); await stopping(own, check, t);
  } finally { await context.close(); }
  check('Sorting a large palette raises no errors', errors.length === 0, errors);
}

function tools(page, limit) {
  const menu = page.locator('.pal-arrange select'), submit = page.locator('#dialog button[type=submit]');
  // The longest time the window could not answer until the swatches are there.
  const watch = () => page.evaluate(() => { let last = performance.now(); window.longest = 0; window.timer = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 5); });
  const sorted = async () => {
    await page.waitForFunction(() => document.querySelector('.pal-arrange select').value === 'color' && document.querySelector('.pal-group') && !document.querySelector('#dialog button[type=submit]').disabled, null, { polling: 100 });
    return page.evaluate(() => { clearInterval(timer); return Math.round(longest); });
  };
  const save = async name => { if (name) await page.locator('#dialog [name=title]').fill(name); await submit.click(); await page.waitForFunction(() => !document.querySelector('#dialog[open]') && document.querySelector('#pal-grid [data-color]')); };
  // Whether the palette on screen has exactly the rows that sorting them in one go gives. Export does nothing while the palette is being saved.
  const matches = rows => page.evaluate(async rows => {
    const had = window.paintDesktop; let saved;
    window.paintDesktop = { setTitle() {}, exportPalette: async data => { saved = data; } };
    try { while (!saved) { document.querySelector('[data-pal="export"]').click(); await new Promise(resolve => setTimeout(resolve, 50)); } } finally { if (had) window.paintDesktop = had; else delete window.paintDesktop; }
    return JSON.stringify(JSON.parse(saved.text).rows) === JSON.stringify(window[rows].map(row => ({ ...row, colors: Array.from(row.colors, v => v > 0xffffff ? null : v) })));
  }, rows);
  const option = async id => { if (await page.locator('#pal-more').isHidden()) await page.locator('[data-pal="more"]').click(); await page.locator(`[data-pal="${id}"]`).click(); };
  return { menu, submit, watch, sorted, save, matches, option, limit };
}

async function fromPicture(page, check, { menu, watch, sorted, save, matches, limit }, alone) {
  await page.evaluate(() => { paintApp.actions['palette-from-picture'](); });
  await page.locator('#dialog[open] [name=kind]').waitFor(); await watch();
  await page.locator('#dialog [name=kind]').selectOption('all'); const longest = await sorted();
  const seen = { order: await menu.inputValue(), count: await page.locator('.pal-arrange p').first().textContent(), hint: await page.locator('.pal-arrange .pal-hint').textContent() };
  check('Palette from picture sorts very many colors by color while the window keeps answering', longest < limit, { longest, limit, alone });
  check('The first 200 sorted colors are shown with the count of all', seen.order === 'color' && seen.count === `${COLORS.toLocaleString('en-US')} colors` && seen.hint.startsWith('Showing the first 200 colors.'), seen);
  await save('Many');
  check('The sorted palette has exactly the rows of the order By color', await matches('sorted'));
}

async function arranging(page, check, { menu, watch, sorted, save, matches, option, limit }) {
  // Names on colors, a family with an original and an empty slot all have to come back in their places.
  const text = await page.evaluate(async () => {
    const { importPalette, serializePalette } = await import('/src/palette-import.js'), { sortByColor } = await import('/src/palette-order.js'), { EMPTY, loose } = await import('/src/palette.js');
    const list = [...colors.subarray(0, 200000)]; list[150000] = EMPTY;
    const rows = [loose(list, list.map((v, i) => i % 3 || v === EMPTY ? '' : 'Color ' + i)), { name: 'Sky', base: 1, colors: Uint32Array.of(0x91bbff, 0x3b82f6, 0x0e1a30), labels: ['', 'Noon', ''] }];
    const text = serializePalette({ name: 'Mixed', rows }); window.mixed = sortByColor((await importPalette(new File([text], 'Mixed.json'))).rows); return text;
  });
  await page.locator('#pal-file').setInputFiles({ name: 'Mixed.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.locator('#dialog[open] .pal-group').first().waitFor(); await save();
  await option('arrange'); await page.locator('.pal-group').first().waitFor(); await watch(); await menu.selectOption('color'); const longest = await sorted();
  check('Arrange colors sorts a large palette by color while the window keeps answering', longest < limit, { longest, limit });
  await save();
  check('Names, families and empty slots of a large palette are in exactly the order By color', await matches('mixed'));
}

async function stopping(page, check, { menu, option }) {
  await option('arrange'); await page.locator('.pal-group').first().waitFor();
  const found = await page.locator('.pal-rows').innerHTML();
  // Choose By color and look again in a later turn, while the colors are still being sorted.
  const start = () => page.evaluate(async () => {
    const menu = document.querySelector('.pal-arrange select'); menu.value = 'color'; menu.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve));
    return { hint: document.querySelector('.pal-arrange .pal-hint').textContent, swatches: document.querySelectorAll('.pal-group').length, disabled: document.querySelector('#dialog button[type=submit]').disabled };
  });
  // The browser reports the end of a worker a moment later.
  const stopped = async () => { for (let n = 0; page.workers().length && n < 100; n++) await page.waitForTimeout(10); return !page.workers().length; };
  const swatches = () => page.locator('.pal-rows [data-at]').evaluateAll(cells => cells.map(cell => cell.title).join()), as = await swatches();
  const during = await start();
  check('While the colors are sorted the dialog says so and cannot be saved', during.hint === 'Sorting colors…' && !during.swatches && during.disabled, during);
  await menu.selectOption('found');
  check('Choosing As found stops the sorting and shows that order', await page.locator('.pal-rows').innerHTML() === found && await stopped());
  await start(); await menu.selectOption('custom');
  check('Choosing Custom stops the sorting and starts from the order as found', await stopped() && await swatches() === as && await menu.inputValue() === 'custom');
  const before = await page.locator('#pal-count').textContent();
  await start(); await page.locator('#dialog-cancel').click();
  check('Cancel works while the colors are sorted and leaves the palette alone', !await page.locator('#dialog').isVisible() && await stopped() && await page.locator('#pal-count').textContent() === before);
}
