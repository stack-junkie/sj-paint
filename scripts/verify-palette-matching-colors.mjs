// Matching colors for Color 1 in the SJ Palette, and the empty slots that keep groups of swatches apart. Runs on a page of its own
// with its own storage, so the palettes and the drawing of the other checks are left alone.
export async function verifyPaletteMatchingColors(page, check) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() }), errors = [];
  try {
    const own = await context.newPage();
    own.on('pageerror', error => errors.push(error.message));
    await own.goto(page.url()); await own.waitForFunction(() => window.paintApp);
    await own.evaluate(() => paintApp.actions['sj-palette']()); await own.locator('#sj-palette').waitFor();
    const t = tools(own);
    await suggestions(own, check, t); await emptySlots(own, check, t);
  } finally { await context.close(); }
  check('Matching colors and empty slots raise no errors', errors.length === 0, errors);
}

function tools(page) {
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const look = () => page.evaluate(() => ({
    swatches: [...document.querySelectorAll('#pal-grid [data-pos]')].map(b => b.dataset.color ?? '_').join(' '), count: document.querySelector('#pal-count').textContent,
    sets: [...document.querySelectorAll('#pal-suggest > [role=group]')].map(g => [...g.children].map(b => b.dataset.color).join(' ')),
    title: document.querySelector('#pal-suggest-color').textContent, colors: [paintApp.state.primary, paintApp.state.secondary].join(' '), value: document.querySelector('#pal-value').textContent,
    toast: document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent }));
  const shows = async wanted => { await page.waitForFunction(wanted => [...document.querySelectorAll('#pal-grid [data-pos]')].map(b => b.dataset.color ?? '_').join(' ') === wanted, wanted); await frames(); };
  const color1 = value => page.evaluate(value => { const button = document.createElement('button'); button.dataset.color = value; document.body.append(button); button.click(); button.remove(); }, value);
  const menu = async id => { if (await page.locator('#pal-more').isHidden()) await page.locator('[data-pal="more"]').click(); await page.locator(`[data-pal="${id}"]`).click(); await frames(); };
  const swatch = n => page.locator('#pal-grid [data-pos]').nth(n);
  const paste = async codes => {
    await page.locator('[data-pal="sources"]').click(); await page.locator('[data-pal="add"]').click(); await page.locator('#dialog [name=codes]').fill(codes);
    await page.locator('#dialog [name=darker]').fill('0'); await page.locator('#dialog [name=lighter]').fill('0'); await page.locator('#dialog button[type=submit]').click(); await frames();
  };
  const hideToast = () => page.evaluate(() => { document.querySelector('#toast').hidden = true; });
  return { frames, look, shows, color1, menu, swatch, paste, hideToast };
}

async function suggestions(page, check, { frames, look, shows, color1, hideToast }) {
  // A muted color, so every hue fits in sRGB at its chroma and the browser's own oklch() gives the exact colors.
  await color1('#8a7060');
  await page.locator('[data-pal="sources"]').click(); await page.locator('[data-pal="match"]').focus(); await page.keyboard.press('Enter'); await frames();
  const labels = await page.locator('#pal-suggest > span:not([role])').allTextContents(), opened = await look();
  const expected = await page.evaluate(() => [[180], [-30, 30], [120, 240]].map(turns => turns.map(turn => {
    const c = document.createElement('canvas').getContext('2d'); c.fillStyle = `oklch(from #8a7060 l c calc(h + ${turn}))`; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
  })));
  const channels = value => [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16));
  const close = opened.sets.every((set, i) => set.split(' ').length === expected[i].length && set.split(' ').every((value, j) => channels(value).every((n, k) => Math.abs(n - expected[i][j][k]) <= 1)));
  check('Matching colors shows the complementary, analogous and triadic colors of Color 1', labels.join() === 'Complementary,Analogous,Triadic' && opened.title === '#8A7060' && close, { labels, opened, expected });
  check('From the keyboard the first suggestion gets the focus, and nothing is in the palette yet', opened.swatches === '' && await page.evaluate(() => document.activeElement.getAttribute('aria-label')?.startsWith('Complementary #')), opened);

  const triadic = opened.sets[2].split(' '), add = id => page.locator(`[data-match="${id}"]`);
  await add('triadic').click(); await page.locator('#dialog[open] [name=title]').fill('Matches'); await page.locator('#dialog button[type=submit]').click(); await shows(triadic.join(' '));
  check('With no palette yet, adding a set asks for a name and starts one', await page.locator('#pal-names').inputValue() === 'Matches', await look());
  await add('analogous').click(); const five = [...triadic, ...opened.sets[1].split(' ')].join(' '); await shows(five);
  await page.locator('[data-pal="undo"]').click(); await shows(triadic.join(' '));
  check('Adding a set is one palette undo step', true);
  await hideToast(); await add('triadic').click(); await page.locator('#toast').waitFor(); const twice = await look();
  check('Adding a set skips the colors the palette has and says so', twice.swatches === triadic.join(' ') && twice.toast === 'Skipped 2 duplicate colors.', twice);

  const [first] = opened.sets[0].split(' ');
  await page.locator('#pal-suggest .pal-swatch').first().click(); await frames(); const used = await look();
  check('A click on a suggestion makes it Color 1, and the suggestions follow', used.colors.startsWith(first) && used.title.toLowerCase() === first && used.sets[0] !== opened.sets[0] && used.swatches === triadic.join(' '), { first, used });
  await page.locator('#pal-suggest .pal-swatch').nth(1).click({ button: 'right' }); await frames(); const second = await look();
  check('A right click makes it Color 2', second.colors === `${first} ${used.sets[1].split(' ')[0]}` && second.title === used.title, second);
  await page.locator('.palette [data-color="#7f7f7f"]').click(); await frames(); const gray = await look();
  check('A gray suggests that gray', gray.title === '#7F7F7F' && gray.sets.join(' ') === Array(5).fill('#7f7f7f').join(' '), gray);
  await hideToast(); await add('analogous').click(); await shows([...triadic, '#7f7f7f'].join(' ')); const once = await look();
  check('Adding the set of a gray adds it once', once.toast === 'Skipped 1 duplicate color.', once);
  await page.locator('[data-pal="match-close"]').click();
  check('The suggestions close', !await page.locator('#pal-suggest').isVisible() && await page.evaluate(() => document.activeElement.dataset.pal) === 'sources');
}

async function emptySlots(page, check, { frames, look, shows, menu, swatch, paste }) {
  await menu('new'); await page.locator('#dialog [name=title]').fill('Slots'); await page.locator('#dialog button[type=submit]').click(); await frames();
  await paste('#ff8080 #800000 #0000ff #000080'); await shows('#ff8080 #800000 #0000ff #000080');
  await swatch(1).click(); const before = await look(); await menu('slot'); await shows('#ff8080 #800000 _ #0000ff #000080'); const made = await look();
  check('Add empty slot puts one after the selected swatch and the count stays the same', made.count === '4 colors' && made.value === 'Empty slot', made);
  await swatch(2).click(); await swatch(2).click({ button: 'right' }); const clicked = await look();
  check('A click on an empty slot leaves Color 1 and Color 2 alone', clicked.colors === before.colors, { before, clicked });
  check('An empty slot cannot be edited or given shades', await page.locator('[data-pal="edit"]').isDisabled() && await page.locator('[data-pal="shades"]').isDisabled());
  await page.reload(); await page.waitForFunction(() => window.paintApp); await page.locator('#sj-palette').waitFor(); await shows(made.swatches);
  check('Empty slots survive a restart', (await look()).count === '4 colors', await look());

  await swatch(2).focus(); await page.keyboard.press('Delete'); await shows('#ff8080 #800000 #0000ff #000080'); await page.locator('[data-pal="undo"]').click(); await shows(made.swatches);
  check('Delete removes an empty slot and undo brings it back', true);
  await swatch(0).click(); await menu('arrange');
  const cell = await page.locator('#pal-preview .pal-slot').getAttribute('title'); await page.locator('[data-at="0,2"]').focus(); await page.keyboard.press('ArrowLeft'); const spoken = await page.locator('.pal-spoken').textContent();
  await page.locator('.pal-arrange select').selectOption('color'); await page.locator('#dialog button[type=submit]').click(); await shows('#800000 #ff8080 _ #000080 #0000ff');
  check('Arrange colors moves an empty slot like a swatch, and By color sorts each group on its own', cell === 'Empty slot' && spoken === 'Empty slot, 2 of 5', { cell, spoken });

  const file = await page.evaluate(async () => {
    const had = window.paintDesktop; let saved;
    window.paintDesktop = { setTitle() {}, exportPalette: async data => { saved = data; } };
    try { document.querySelector('[data-pal="export"]').click(); while (!saved) await new Promise(resolve => setTimeout(resolve, 20)); } finally { if (had) window.paintDesktop = had; else delete window.paintDesktop; }
    return saved;
  });
  await page.locator('#pal-file').setInputFiles({ name: file.suggestedName, mimeType: 'application/json', buffer: Buffer.from(file.text) });
  await page.locator('#dialog[open] #pal-preview .pal-slot').waitFor(); await page.locator('#dialog [name=title]').fill('Back'); await page.locator('#dialog button[type=submit]').click();
  await page.waitForFunction(() => document.querySelector('#pal-names').value === 'Back'); await frames();
  check('Empty slots survive export and import', (await look()).swatches === '#800000 #ff8080 _ #000080 #0000ff', { file, seen: await look() });

  await menu('select'); for (const n of [0, 2, 3]) await swatch(n).click();
  await page.locator('[data-pal="use"]').click(); const picked = await page.locator('#pal-mode option[value=picked]').textContent();
  check('Use for brush takes only the colors of the checked swatches', picked === 'Selected colors (2)', picked);
  // Mostly slots, so a brush that took one for a color would show it.
  await menu('new'); await page.locator('#dialog [name=title]').fill('Brush'); await page.locator('#dialog button[type=submit]').click(); await frames(); await paste('#c00000');
  for (let n = 1; n < 6; n++) { await menu('slot'); await shows(['#c00000', ...Array(n).fill('_')].join(' ')); }
  await page.locator('[data-pal="more"]').click(); await page.locator('#pal-mode').selectOption('all');
  const ink = await page.evaluate(async () => {
    const { doc, state, setZoom } = paintApp; doc.newDocument(300, 200); doc.setBackground(null); setZoom(1); document.querySelector('[data-tool="sj-brush"]').click(); state.size = 24; state.primary = '#00ff00';
    const overlay = document.querySelector('#overlay'); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = overlay.getBoundingClientRect(); return [r.left, r.top, document.querySelector('#pal-mode').value];
  });
  const stage = await page.locator('#stage').boundingBox(); await page.mouse.move(stage.x + 40, stage.y + 100); await page.mouse.down(); await page.mouse.move(stage.x + 260, stage.y + 100, { steps: 12 }); await page.mouse.up(); await frames();
  const painted = await page.evaluate(() => { const d = paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(0, 0, 300, 200).data; let red = 0, other = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { if (d[i] > 150 && d[i + 1] < 60 && d[i + 2] < 60) red++; else other++; } return { red, other }; });
  check('A brush that takes its colors from the palette never takes an empty slot', ink[2] === 'all' && painted.red > 500 && painted.other === 0, { ink, painted });
}
