import { VERSION } from '../src/version.js';

const NEWER = { current: '0.16.0', available: true, canDownload: true, canInstall: false, version: '0.17.0' };
const CURRENT = { current: '0.16.0', available: false, canDownload: false, canInstall: false, version: '0.16.0' };
const FAILED_TEXT = 'The check did not work. Check your connection and try again.';

// A stand-in for the desktop bridge, so no network is used. It runs inside the page.
function installFakeBridge(options) {
  if (options.checksOff) localStorage.setItem('sj-update-check', 'off');
  const state = window.__update = { answer: options.answer, checks: 0, downloads: 0, installs: 0, installArgs: -1, done: null, progress: null, confirms: 0, choice: 'cancel', finished: [] };
  const transfer = counter => async (...args) => {
    if (counter === 'installs') state.installArgs = args.length;
    if (!args.length) state[counter]++;
    state.progress?.(45);
    return new Promise(resolve => { state.done = resolve; });
  };
  window.paintDesktop = {
    setTitle: () => {},
    updateManagedByStore: async () => Boolean(state.store),
    updateInstallFailed: async () => Boolean(options.installFailed),
    checkForUpdate: async () => { state.checks++; if (state.answer instanceof Error) throw state.answer; return state.answer; },
    onUpdateProgress: callback => { state.progress = callback; return () => { state.progress = null; }; },
    downloadUpdate: transfer('downloads'),
    installUpdate: transfer('installs'),
    cancelUpdate: () => state.done?.('canceled'),
    // The desktop side asks to close; the unsaved question and its answer are scripted.
    onCloseRequested: callback => { window.__close = callback; return () => {}; },
    confirmSaveChanges: async () => { state.confirms++; return state.choice; },
    finishClose: async request => { state.finished.push(request); return request.allow; },
  };
}

// Holds only the timers of an hour or more, so a test can jump ahead. Short timers and frames stay
// real: Playwright's clock also replaces requestAnimationFrame, and under load it can stop calling it.
function installLongTimers() {
  const { setTimeout: start, clearTimeout: stop } = window;
  const held = new Map();
  let now = 0, next = -1;
  window.setTimeout = (callback, delay, ...args) => {
    if (!(delay >= 3600000)) return start.call(window, callback, delay, ...args);
    held.set(next, { at: now + delay, run: () => callback(...args) });
    return next--;
  };
  window.clearTimeout = id => { if (!held.delete(id)) stop.call(window, id); };
  // Like a computer waking up: every timer that is due runs once.
  window.__jump = hours => {
    now += hours * 3600000;
    for (const [id, timer] of [...held]) if (timer.at <= now && held.delete(id)) timer.run();
  };
}

// The update notice, button, dialog, File menu item, About and Settings.
export async function verifyUpdateNotice(page, check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const saved = await page.evaluate(() => ({ check: localStorage.getItem('sj-update-check'), dismissed: localStorage.getItem('sj-update-dismissed') }));
  const notice = () => page.evaluate(() => ({ hidden: document.querySelector('#update-notice').hidden, text: document.querySelector('#update-text').textContent }));
  const button = () => page.evaluate(() => { const b = document.querySelector('#update-available'); return { hidden: b.hidden, title: b.title, label: b.getAttribute('aria-label'), text: b.textContent }; });
  const answer = value => page.evaluate(value => { window.__update.answer = value instanceof Object && value.__error ? new Error('offline') : value; }, value instanceof Error ? { __error: true } : value);
  const dialogText = () => page.evaluate(() => document.querySelector('#dialog[open]')?.innerText ?? '');
  const closeDialog = async () => { if (await page.locator('#dialog[open]').count()) { await page.keyboard.press('Escape'); await frame(); } };
  const startup = async () => {
    await page.evaluate(() => { void paintApp.checkForUpdates({ startup: true }); });
    await page.locator('#dialog[open] .update-prompt').waitFor({ timeout: 3000 });
  };
  const fileItem = async () => { await page.locator('[data-menu="file"]').click(); await page.locator('[data-command="check-for-updates"]').click(); };
  try {
    const start = await notice();
    await page.evaluate(() => { localStorage.removeItem('sj-update-check'); localStorage.removeItem('sj-update-dismissed'); window.__bridge = window.paintDesktop; });
    await page.evaluate(installFakeBridge, { answer: NEWER });

    // About: the check, with its three results.
    await page.locator('[data-menu="file"]').click();
    await page.locator('[data-command="about"]').click();
    const about = await page.evaluate(async () => {
      const logo = document.querySelector('.about-paint img');
      await logo.decode();
      return { logo: logo.naturalWidth, title: document.querySelector('#dialog-title').textContent, lines: [...document.querySelectorAll('.about-paint p')].map(p => p.textContent) };
    });
    check('About displays the app logo, current version and project credit', about.logo > 0 && about.title === 'SJ Paint' &&
      about.lines.join('|') === 'Version ' + VERSION + '|SJ Paint is a Stack-Junkie.com project', about);
    const aboutResult = async () => {
      await page.locator('#about-check').click();
      await page.waitForFunction(() => { const t = document.querySelector('#about-update-result')?.textContent; return t && t !== 'Checking…'; });
      return page.evaluate(() => ({ text: document.querySelector('#about-update-result').textContent, see: !document.querySelector('#about-update-open').hidden }));
    };
    await answer(CURRENT); const aboutCurrent = await aboutResult();
    await answer(new Error('offline')); const aboutFailed = await aboutResult();
    const beforeNewer = await button();
    await answer(NEWER); const aboutNewer = await aboutResult();
    check('About checks for updates and says up to date, check failed, or newer version', aboutCurrent.text === 'SJ Paint 0.16.0 is up to date.' && !aboutCurrent.see &&
      aboutFailed.text === FAILED_TEXT && !aboutFailed.see && beforeNewer.hidden && aboutNewer.text === 'Version 0.17.0 is available. You have 0.16.0.' && aboutNewer.see, { aboutCurrent, aboutFailed, aboutNewer });
    await page.locator('#about-update-open').click();
    await page.locator('#dialog[open] .update-prompt').waitFor({ timeout: 3000 });
    await page.locator('#dialog-cancel').click(); await frame();

    // File menu: the same check.
    await answer(CURRENT); await fileItem();
    await page.waitForFunction(() => /up to date/.test(document.querySelector('#dialog[open]')?.innerText ?? ''));
    const fileCurrent = await dialogText(); await closeDialog();
    await answer(new Error('offline')); await fileItem();
    await page.waitForFunction(() => /connection/.test(document.querySelector('#dialog[open]')?.innerText ?? ''));
    const fileFailed = await dialogText(); await closeDialog();
    await answer(NEWER); await fileItem();
    await page.locator('#dialog[open] .update-prompt').waitFor({ timeout: 3000 });
    const fileNewer = await dialogText(); await closeDialog();
    check('File has Check for updates with the same three results', /SJ Paint 0\.16\.0 is up to date\./.test(fileCurrent) && fileFailed.includes(FAILED_TEXT) && /0\.17\.0 is available/.test(fileNewer), { fileCurrent, fileFailed, fileNewer });
    check('A newer version shows the Update available button and no notice', !(await button()).hidden && (await notice()).hidden);

    // An automatic check that fails says nothing.
    await page.evaluate(() => { window.__update.answer = new Error('offline'); });
    const quiet = await page.evaluate(async () => ({ result: await paintApp.checkForUpdates({ automatic: true }), dialog: document.querySelector('dialog[open]') !== null, toast: !document.querySelector('#toast').hidden }));
    await answer(NEWER);
    check('An automatic check that fails shows nothing', quiet.result === null && !quiet.dialog && !quiet.toast, quiet);

    // The button.
    const shown = await button();
    const place = await page.evaluate(() => { const b = document.querySelector('#update-available').getBoundingClientRect(), s = document.querySelector('[data-action="settings"]').getBoundingClientRect(), m = document.querySelector('.menubar').getBoundingClientRect();
      return { beforeSettings: b.right <= s.left, inside: b.top >= m.top && b.bottom <= m.bottom, small: b.height < 36 && b.width < 160 }; });
    check('The Update available button is small, at the right end of the menu bar, and names the version', !shown.hidden && shown.text === 'Update available' &&
      shown.title.includes('0.17.0') && shown.label.includes('0.17.0') && place.beforeSettings && place.inside && place.small, { shown, place });
    await startup();
    await page.locator('#dialog-cancel').click(); await frame();
    check('Remind me later closes only the dialog: the button stays, nothing is skipped', !(await button()).hidden && (await notice()).hidden &&
      await page.evaluate(() => !localStorage.getItem('sj-update-dismissed') && !window.__update.downloads));
    await page.locator('#update-available').click();
    await page.locator('#dialog[open] .update-prompt').waitFor({ timeout: 3000 });
    const downloadLabel = await page.locator('#dialog button[type="submit"]').textContent();
    check('The button opens the update dialog, with Download update where the app cannot install', downloadLabel === 'Download update', downloadLabel);
    await page.locator('#dialog-alternate').click(); await frame();
    const skipped = await button();
    await page.evaluate(() => paintApp.checkForUpdates({ automatic: true })); await frame();
    const stillSkipped = await button();
    await page.evaluate(() => paintApp.checkForUpdates({ manual: true })); await frame();
    const again = await button();
    check('Skip this version hides the button, an automatic check keeps it hidden, and a manual check shows it again', skipped.hidden && stillSkipped.hidden && !again.hidden &&
      await page.evaluate(() => !localStorage.getItem('sj-update-dismissed')), { skipped, stillSkipped, again });

    // Download where the app cannot install (portable, Linux).
    await startup();
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    const layout = await page.evaluate(() => { const n = document.querySelector('#update-notice').getBoundingClientRect(), s = document.querySelector('.statusbar').getBoundingClientRect(); return n.bottom <= s.top + 1 && n.height > 0 && n.height < 50; });
    check('Download starts a desktop transfer without an address and shows progress above the status bar', await page.evaluate(() => window.__update.downloads) === 1 && /45%/.test((await notice()).text) && layout);
    await page.locator('[data-action="update-download"]').click(); await frame();
    check('Cancel leaves the update available', /canceled/.test((await notice()).text) && !(await button()).hidden);
    await page.locator('[data-action="update-download"]').click(); await page.evaluate(() => window.__update.done('failed')); await frame();
    check('A failed download offers a retry', /Try again/.test((await notice()).text));
    await page.locator('[data-action="update-download"]').click(); await page.evaluate(() => window.__update.done('saved')); await frame();
    check('A verified package gives next steps and the button stays', /Downloads/.test((await notice()).text) && await page.locator('[data-action="update-download"]').isHidden() && !(await button()).hidden);
    await page.locator('[data-action="update-dismiss"]').click(); await frame();
    check('Closing the notice leaves the button', (await notice()).hidden && !(await button()).hidden);

    // Update and restart where the app can install.
    await page.evaluate(() => { window.__update.answer = { current: '0.16.0', available: true, canDownload: true, canInstall: true, version: '0.17.0' }; return paintApp.checkForUpdates({ manual: true }); });
    await page.locator('#update-available').click();
    await page.locator('#dialog[open] .update-prompt').waitFor({ timeout: 3000 });
    const installLabel = await page.locator('#dialog button[type="submit"]').textContent();
    const downloadsBefore = await page.evaluate(() => window.__update.downloads);
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    const installing = await page.evaluate(() => ({ installs: window.__update.installs, args: window.__update.installArgs, downloads: window.__update.downloads }));
    check('Update and restart asks the desktop app to install, passing nothing', installLabel === 'Update and restart' && installing.installs === 1 && installing.args === 0 && installing.downloads === downloadsBefore, { installLabel, installing });
    await page.evaluate(() => window.__update.progress(100)); await frame();
    const closing = await notice();
    check('While the app closes for the install the notice has no Cancel', /Closing SJ Paint/.test(closing.text) && await page.locator('[data-action="update-download"]').isHidden(), closing);
    await page.evaluate(() => window.__update.done('canceled')); await frame();
    check('Canceling the close leaves the update available with its button', /canceled/.test((await notice()).text) && !(await button()).hidden &&
      await page.locator('[data-action="update-download"]').textContent() === 'Update and restart');
    await page.locator('[data-action="update-download"]').click(); await page.evaluate(() => window.__update.done('failed')); await frame();
    check('A failed install start offers a retry', /Try again/.test((await notice()).text) && !(await button()).hidden);
    await page.locator('[data-action="update-dismiss"]').click();

    // Later versions show again after a skip.
    await page.evaluate(() => { window.__update.answer = NEWER_FN(); function NEWER_FN() { return { current: '0.16.0', available: true, canDownload: true, canInstall: false, version: '0.17.0' }; } return paintApp.checkForUpdates({ manual: true }); });
    await page.evaluate(() => document.querySelector('#update-available').click()); await page.locator('#dialog-alternate').click(); await frame();
    await answer({ ...NEWER, version: '0.18.0' });
    await page.evaluate(() => paintApp.checkForUpdates({ automatic: true })); await frame();
    const next = await button();
    check('A later version shows the button again after a skip', !next.hidden && next.title.includes('0.18.0'), next);
    await answer({ current: '0.18.0', available: false, version: '0.18.0' });
    await page.evaluate(() => paintApp.checkForUpdates({ automatic: true })); await frame();
    check('An up to date answer hides the button', (await button()).hidden);
    const malformed = await page.evaluate(async () => { window.__update.answer = { current: '0.16.0', available: true, canDownload: true, version: 'https://example.com' }; return paintApp.checkForUpdates({ manual: true }); });
    check('A malformed answer counts as a failed check', malformed === null && (await button()).hidden);

    // Settings.
    await page.evaluate(() => { localStorage.removeItem('sj-update-dismissed'); window.__update.answer = { current: '0.16.0', available: true, canDownload: true, canInstall: false, version: '0.18.0' }; });
    await page.locator('[data-action="settings"]').click(); await frame();
    const box = await page.evaluate(() => document.querySelector('#dialog input[name="updates"]')?.checked);
    await page.locator('#update-check-now').click();
    await page.waitForFunction(() => /available|up to date|did not/.test(document.querySelector('#update-check-result').textContent));
    const manual = await page.evaluate(() => ({ result: document.querySelector('#update-check-result').textContent, button: !document.querySelector('#update-available').hidden }));
    await page.locator('#update-get').click(); await frame();
    check('Settings can download directly', await page.locator('#update-check-result').textContent().then(text => /45%/.test(text)));
    await page.locator('#update-get').click(); await frame();
    await page.locator('#dialog input[name="updates"]').uncheck(); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const off = await page.evaluate(() => ({ stored: localStorage.getItem('sj-update-check') }));
    await page.locator('[data-action="settings"]').click(); await frame();
    const remembered = await page.evaluate(() => document.querySelector('#dialog input[name="updates"]').checked);
    await page.locator('#dialog input[name="updates"]').check(); await page.locator('#dialog button[type="submit"]').click(); await frame();
    check('Settings can check now, and turns the automatic checks off and on', box === true && manual.result === 'Version 0.18.0 is available. You have 0.16.0.' && manual.button && off.stored === 'off' && remembered === false &&
      await page.evaluate(() => localStorage.getItem('sj-update-check')) === null, { box, manual, off, remembered });

    // A store install is updated by its store.
    await page.evaluate(() => {
      window.__update.store = true;
      window.__update.answer = { current: '0.16.0', available: false, version: '0.16.0', canDownload: false, canInstall: false, storeManaged: true };
      document.querySelector('#update-available').hidden = true;
    });
    await fileItem();
    await page.waitForFunction(() => /store/.test(document.querySelector('#dialog[open]')?.innerText ?? ''));
    const storeFile = await dialogText(); await closeDialog();
    await page.evaluate(() => paintApp.checkForUpdates({ startup: true })); await frame();
    await page.locator('[data-action="settings"]').click(); await frame();
    const store = await page.evaluate(() => ({ note: document.querySelector('#update-store-note')?.textContent, row: document.querySelectorAll('#update-check-now, #update-get, input[name="updates"]').length, prompt: !!document.querySelector('.update-prompt'), hidden: document.querySelector('#update-notice').hidden, button: document.querySelector('#update-available').hidden }));
    await page.locator('#dialog button[type="submit"]').click(); await frame();
    check('A store install says the store updates the app and never offers a download', /The store updates this app\./.test(storeFile) && store.note === 'The store updates this app.' && store.row === 0 && !store.prompt && store.hidden && store.button &&
      await page.evaluate(() => localStorage.getItem('sj-update-check')) === null, { storeFile, store });

    await verifyAutomaticChecks(page, check);
  } finally {
    if (await page.locator('#dialog[open]').count()) await page.keyboard.press('Escape');
    await page.evaluate(saved => { window.paintDesktop = window.__bridge; if (window.paintDesktop === undefined) delete window.paintDesktop; delete window.__bridge; delete window.__update; document.querySelector('#update-notice').hidden = true; document.querySelector('#update-available').hidden = true;
      for (const [key, value] of [['sj-update-check', saved.check], ['sj-update-dismissed', saved.dismissed]]) if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); }, saved);
    await frame();
  }
}

// Fresh pages with held long timers: the 4 hour check, Settings turning it off, and the reopened app after a failed install start.
async function verifyAutomaticChecks(page, check) {
  const url = page.url();
  const open = async options => {
    const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
    const fresh = await context.newPage();
    fresh.once('close', () => { void context.close(); });
    await fresh.addInitScript(installFakeBridge, options);
    await fresh.addInitScript(installLongTimers);
    await fresh.goto(url);
    await fresh.waitForFunction(checksOff => window.paintApp && (checksOff || window.__update.checks > 0), Boolean(options.checksOff));
    return fresh;
  };
  const fresh = await open({ answer: NEWER });
  try {
    const frame = () => fresh.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await fresh.locator('#dialog[open] .update-prompt').waitFor({ timeout: 3000 });
    await fresh.locator('#dialog-cancel').click(); await frame();
    const checks = () => fresh.evaluate(() => window.__update.checks);
    const jump = hours => fresh.evaluate(hours => window.__jump(hours), hours);
    const first = await checks();
    await fresh.evaluate(() => { window.__update.answer = { current: '0.16.0', available: true, canDownload: true, canInstall: false, version: '0.19.0' }; });
    await jump(3.98); await frame();
    const early = await checks();
    await jump(0.03); await frame();
    const later = await fresh.evaluate(() => ({ checks: window.__update.checks, dialog: document.querySelector('dialog[open]') !== null, title: document.querySelector('#update-available').title, hidden: document.querySelector('#update-available').hidden }));
    check('The app checks again after 4 hours, only shows the button, and opens no dialog', first === 1 && early === 1 && later.checks === 2 && !later.dialog && !later.hidden && later.title.includes('0.19.0'), { first, early, later });
    await jump(12); await frame();
    check('A long sleep leads to one check, not a pile of them', await checks() === 3);
    await fresh.locator('[data-action="settings"]').click(); await frame();
    await fresh.locator('#dialog input[name="updates"]').uncheck(); await fresh.locator('#dialog button[type="submit"]').click(); await frame();
    await jump(9); await frame();
    const off = await checks();
    await fresh.locator('[data-action="settings"]').click(); await frame();
    await fresh.locator('#dialog input[name="updates"]').check(); await fresh.locator('#dialog button[type="submit"]').click(); await frame();
    await jump(4.01); await frame();
    check('Settings turns the 4 hour check off, and on again', off === 3 && await checks() === 4, { off });
  } finally { await fresh.close(); }
  await verifyCloseDuringUpdate(open, check);
  for (const checksOff of [false, true]) {
    const reopened = await open({ answer: NEWER, installFailed: true, checksOff });
    try {
      await reopened.waitForFunction(() => !document.querySelector('#update-notice').hidden);
      await reopened.waitForTimeout(300);
      const state = await reopened.evaluate(() => ({ dialog: document.querySelector('dialog[open]') !== null, text: document.querySelector('#update-text').textContent, hidden: document.querySelector('#update-notice').hidden }));
      check(`After a failed install start the reopened app says so and names a way to try again that works${checksOff ? ' with automatic checks off' : ''}`,
        !state.hidden && /could not start the update/.test(state.text) && state.text.includes('File > Check for updates') && !state.dialog, state);
    } finally { await reopened.close(); }
  }
}

// The close that Update and restart asks for must ask the unsaved question and lose nothing, whatever is open.
async function verifyCloseDuringUpdate(open, check) {
  const fresh = await open({ answer: NEWER });
  try {
    const frame = () => fresh.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await fresh.locator('#dialog[open] .update-prompt').waitFor({ timeout: 3000 });
    await fresh.locator('#dialog-cancel').click(); await frame();
    // The document itself: the canvas on screen is only redrawn at the next frame.
    const pixels = async () => { await frame(); return fresh.evaluate(() => paintApp.doc.composite().toDataURL()); };
    const blank = await pixels();
    const box = await fresh.locator('#overlay').boundingBox();
    const stroke = async (x, y, release = true) => {
      await fresh.mouse.move(box.x + x, box.y + y); await fresh.mouse.down();
      await fresh.mouse.move(box.x + x + 60, box.y + y + 20, { steps: 5 });
      if (release) await fresh.mouse.up();
    };
    const ask = async (choice, id) => {
      await fresh.evaluate(choice => { window.__update.choice = choice; window.__update.confirms = 0; window.__update.finished = []; }, choice);
      await fresh.evaluate(id => window.__close(id), id);
      return fresh.evaluate(() => ({ confirms: window.__update.confirms, finished: window.__update.finished, dialog: document.querySelector('#dialog[open]') !== null, dirty: document.title.includes('•') }));
    };
    await fresh.getByRole('button', { name: 'Pencil', exact: true }).click();
    await stroke(20, 20);
    const drawn = await pixels();
    const cases = [];
    // Settings and the resize dialog open over a dirty drawing.
    for (const [name, open] of [['Settings', () => fresh.locator('[data-action="settings"]').click()], ['Resize', () => fresh.locator('[data-action="resize"]').click()]]) {
      await open(); await frame();
      const canceled = await ask('cancel', 'a');
      cases.push([`${name} open, Cancel`, canceled.confirms === 1 && canceled.finished.length === 1 && canceled.finished[0].allow === false && canceled.dialog && await pixels() === drawn, canceled]);
      const discarded = await ask('discard', 'b');
      cases.push([`${name} open, Don't save`, discarded.confirms === 1 && discarded.finished[0]?.allow === true, discarded]);
      await fresh.keyboard.press('Escape'); await frame();
    }
    // A text box in use.
    await fresh.getByRole('button', { name: 'Text', exact: true }).click();
    await fresh.mouse.click(box.x + 120, box.y + 120); await fresh.keyboard.type('Kept');
    const typed = await fresh.evaluate(() => document.querySelector('.text-editor')?.value);
    const text = await ask('cancel', 'c');
    text.typed = typed;
    await frame();
    const textKept = await fresh.evaluate(() => paintApp.doc.layers.length > 0 && !document.querySelector('.text-editor'));
    cases.push(['text box in use, Cancel', text.confirms === 1 && text.finished[0]?.allow === false && await pixels() !== drawn, { ...text, textKept }]);
    // An unfinished shape.
    const withText = await pixels();
    await fresh.locator('[data-tool="rectangle"]').click();
    await stroke(200, 100);
    const shape = await ask('cancel', 'd');
    await frame();
    cases.push(['unfinished shape, Cancel', shape.confirms === 1 && shape.finished[0]?.allow === false && await pixels() !== withText, shape]);
    // A stroke with the button still held.
    await fresh.getByRole('button', { name: 'Pencil', exact: true }).click();
    await stroke(40, 200, false);
    const held = await ask('cancel', 'e');
    await fresh.mouse.up();
    cases.push(['stroke in progress, Cancel', held.finished.length === 1 && held.finished[0].allow === false, held]);
    const failing = cases.filter(([, ok]) => !ok);
    check('The close from Update and restart asks the unsaved question and loses nothing with a dialog open, text, a shape or a stroke in progress', failing.length === 0 && blank !== drawn, failing);
  } finally { await fresh.close(); }
}
