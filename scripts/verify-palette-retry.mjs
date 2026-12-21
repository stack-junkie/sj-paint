// Retry after a palette could not be saved. Every request a change makes to the palette storage fails once, and after Retry the panel,
// the stored palettes and the undo steps have to be what the change gives without a failure. Each try has storage of its own.

const AQUA = 'Aqua: #ff0000 #00ff00 #0000ff', BLUE = 'Blue: #123456';
const changes = {
  'deleting a color': {
    ready: ({ remove }) => remove(), act: ({ remove }) => remove(),
    shown: 'Aqua: #0000ff', stored: ['Aqua: #0000ff', BLUE], undone: ['Aqua: #00ff00 #0000ff', AQUA],
  },
  'undoing an edit': {
    ready: async ({ remove }) => { await remove(); await remove(); }, act: ({ press }) => press('undo'),
    shown: 'Aqua: #00ff00 #0000ff', stored: ['Aqua: #00ff00 #0000ff', BLUE], undone: [AQUA],
  },
  'deleting a palette': { act: ({ press, confirm }) => press('delete').then(() => confirm()), shown: BLUE, stored: [BLUE], undone: [AQUA] },
  'renaming a palette': {
    act: ({ press, confirm }) => press('rename').then(() => confirm('Coral')),
    shown: AQUA.replace('Aqua', 'Coral'), stored: [BLUE, AQUA.replace('Aqua', 'Coral')], undone: [AQUA],
  },
  'duplicating a palette': {
    act: ({ press, confirm }) => press('duplicate').then(() => confirm('Coral')),
    shown: AQUA.replace('Aqua', 'Coral'), stored: [AQUA, BLUE, AQUA.replace('Aqua', 'Coral')], undone: [AQUA],
  },
};

export async function verifyPaletteRetry(page, check) {
  const errors = [];
  for (const [name, change] of Object.entries(changes)) {
    const expected = { shown: change.shown, stored: change.stored, undone: change.undone }, clean = await attempt(page, change, 0, errors);
    check(`Without a failure, ${name} works and can be undone`, same(clean.seen, expected) && !clean.offered, clean);
    const wrong = [];
    let requests = 0;
    for (let offered = true; offered; ) {
      const result = await attempt(page, change, requests + 1, errors);
      offered = result.offered;
      if (offered) requests++;
      if (!same(result.seen, expected)) wrong.push({ request: requests, ...result });
    }
    check(`Retry after a failure of any storage request gives the same as ${name} once`, requests > 1 && !wrong.length, { requests, wrong, expected });
  }
  check('Retrying a palette change raises no errors', errors.length === 0, errors);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Make a change whose storage request number `failing` fails, press Retry when it is offered, and look at the result.
async function attempt(page, { ready, act }, failing, errors) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
  try {
    const own = await context.newPage();
    own.on('pageerror', error => errors.push(error.message));
    await own.addInitScript(() => {
      window.failing = window.pending = 0;
      const count = (type, names) => { for (const name of names) {
        const original = type.prototype[name];
        type.prototype[name] = function (...args) { if (window.failing && !--window.failing) throw Error('The storage failed.'); return original.apply(this, args); };
      } };
      count(IDBObjectStore, ['add', 'put', 'delete', 'get', 'getAll', 'getAllKeys', 'openCursor']);
      const open = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) { const made = open.apply(this, args); window.pending++; for (const end of ['complete', 'abort']) made.addEventListener(end, () => window.pending--); return made; };
      count(IDBDatabase, ['transaction']);
    });
    await own.goto(page.url()); await own.waitForFunction(() => window.paintApp);
    await own.evaluate(async () => {
      const { paletteStore } = await import('/src/palette-store.js'), { loose } = await import('/src/palette.js'), store = await paletteStore();
      for (const [name, ...colors] of [['Aqua', 0xff0000, 0x00ff00, 0x0000ff], ['Blue', 0x123456]]) await store.write({ name, rows: [loose(colors)] });
    });
    await own.reload(); await own.waitForFunction(() => window.paintApp); await own.evaluate(() => paintApp.actions['sj-palette']()); await own.locator('#pal-grid [data-pos]').first().waitFor();
    const t = tools(own);
    await ready?.(t); await own.evaluate(failing => { window.failing = failing; }, failing); await act(t);
    const offered = await own.locator('[data-pal="retry"]').isVisible();
    await own.evaluate(() => { window.failing = 0; });
    if (offered) { await own.locator('[data-pal="retry"]').click(); await t.settled(); }
    const seen = { shown: await t.shown(), stored: await t.stored(), undone: [] };
    while (seen.undone.length < 4 && await own.locator('[data-pal="undo"]').isVisible()) { await t.press('undo'); seen.undone.push(await t.shown()); }
    return { offered, seen };
  } finally { await context.close(); }
}

function tools(page) {
  // No storage work is open, and none was started by the end of the last.
  const settled = () => page.evaluate(async () => {
    let idle = 0;
    while (idle < 3) { await new Promise(resolve => requestAnimationFrame(resolve)); idle = window.pending ? 0 : idle + 1; }
  });
  const press = async id => {
    if (id !== 'undo' && await page.locator('#pal-more').isHidden()) await page.locator('[data-pal="more"]').click();
    await page.locator(`[data-pal="${id}"]`).click(); await settled();
  };
  const confirm = async name => { if (name) await page.locator('#dialog [name=title]').fill(name); await page.locator('#dialog button[type=submit]').click(); await settled(); };
  const remove = async () => { await page.locator('#pal-grid [data-pos]').first().focus(); await page.keyboard.press('Delete'); await settled(); };
  const shown = () => page.evaluate(() => `${document.querySelector('#pal-names').value}: ${[...document.querySelectorAll('#pal-grid [data-pos]')].map(b => b.dataset.color).join(' ')}`);
  const stored = () => page.evaluate(async () => {
    const { paletteStore } = await import('/src/palette-store.js'), { hex } = await import('/src/palette.js'), store = await paletteStore();
    return Promise.all((await store.names()).map(async name => `${name}: ${(await store.read(name)).rows.flatMap(row => [...row.colors]).map(v => hex(v).toLowerCase()).join(' ')}`));
  });
  return { settled, press, confirm, remove, shown, stored };
}
