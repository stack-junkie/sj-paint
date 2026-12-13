// The update notice and its setting. The desktop bridge is replaced, so no network is used.
export async function verifyUpdateNotice(page, check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const saved = await page.evaluate(() => ({ check: localStorage.getItem('sj-update-check'), dismissed: localStorage.getItem('sj-update-dismissed') }));
  const notice = () => page.evaluate(() => ({ hidden: document.querySelector('#update-notice').hidden, text: document.querySelector('#update-text').textContent }));
  try {
    const start = await notice();
    await page.evaluate(() => { localStorage.removeItem('sj-update-check'); localStorage.removeItem('sj-update-dismissed'); window.__bridge = window.paintDesktop; window.__update = { answer: { current: '0.16.0', available: true, canDownload: true, version: '0.17.0' }, checks: 0, downloads: 0 };
      window.paintDesktop = { setTitle: () => {}, checkForUpdate: async () => { window.__update.checks++; if (window.__update.answer instanceof Error) throw window.__update.answer; return window.__update.answer; }, onUpdateProgress: cb => { window.__update.progress = cb; return () => { delete window.__update.progress; }; },
        downloadUpdate: async (...args) => { if (!args.length) window.__update.downloads++; window.__update.progress(45); return new Promise(resolve => { window.__update.done = resolve; }); },
        cancelUpdate: () => window.__update.done('canceled') }; });
    const found = await page.evaluate(() => paintApp.checkForUpdates()); await frame();
    const shown = await notice();
    const layout = await page.evaluate(() => { const n = document.querySelector('#update-notice').getBoundingClientRect(), s = document.querySelector('.statusbar').getBoundingClientRect(); return n.bottom <= s.top + 1 && n.height > 0 && n.height < 50; });
    check('without the desktop app there is no update notice, and a newer version shows one above the status bar', start.hidden && found.available && !shown.hidden && /0\.17\.0 is available\. You have 0\.16\.0\./.test(shown.text) && layout, { start, shown, layout });
    await page.locator('[data-action="update-download"]').click(); await frame();
    check('Download starts a desktop transfer without an address and shows progress', await page.evaluate(() => window.__update.downloads) === 1 && /45%/.test((await notice()).text));
    await page.locator('[data-action="update-download"]').click(); await frame();
    check('Cancel leaves the update available', /canceled/.test((await notice()).text));
    await page.locator('[data-action="update-download"]').click(); await page.evaluate(() => window.__update.done('failed')); await frame();
    check('A failed download offers a retry', /Try again/.test((await notice()).text));
    await page.locator('[data-action="update-download"]').click(); await page.evaluate(() => window.__update.done('saved')); await frame();
    check('A verified package gives installation instructions', /Downloads/.test((await notice()).text) && await page.locator('[data-action="update-download"]').isHidden());
    await page.locator('[data-action="update-dismiss"]').click(); await frame();
    const dismissed = await notice(), stored = await page.evaluate(() => localStorage.getItem('sj-update-dismissed'));
    await page.evaluate(() => paintApp.checkForUpdates()); await frame();
    const quiet = await notice();
    await page.evaluate(() => { window.__update.answer = { current: '0.16.0', available: true, canDownload: true, version: '0.18.0' }; return paintApp.checkForUpdates(); }); await frame();
    const next = await notice();
    check('a dismissed version stays hidden at the next check, and a later version shows again', dismissed.hidden && stored === '0.17.0' && quiet.hidden && !next.hidden && /0\.18\.0/.test(next.text), { dismissed, stored, quiet, next });
    await page.evaluate(() => { window.__update.answer = { current: '0.18.0', available: false, version: '0.18.0' }; return paintApp.checkForUpdates(); }); await frame();
    const current = await notice();
    const failed = await page.evaluate(async () => { window.__update.answer = new Error('offline'); const a = await paintApp.checkForUpdates(); window.__update.answer = { current: '0.16.0', available: true, canDownload: true, version: 'https://example.com' }; return [a, await paintApp.checkForUpdates()]; });
    check('an up to date app hides the notice, and a failed or malformed check shows nothing', current.hidden && failed[0] === null && failed[1] === null && (await notice()).hidden, { current, failed });
    // Settings.
    await page.evaluate(() => { window.__update.answer = { current: '0.16.0', available: true, canDownload: true, version: '0.18.0' }; });
    await page.locator('[data-action="settings"]').click(); await frame();
    const box = await page.evaluate(() => document.querySelector('#dialog input[name="updates"]')?.checked);
    await page.locator('#update-check-now').click();
    await page.waitForFunction(() => /available|newest|did not/.test(document.querySelector('#update-check-result').textContent));
    const manual = await page.evaluate(() => ({ result: document.querySelector('#update-check-result').textContent, notice: !document.querySelector('#update-notice').hidden }));
    await page.locator('#update-get').click(); await frame();
    check('Settings can download directly', await page.locator('#update-check-result').textContent().then(text => /45%/.test(text)));
    await page.locator('#update-get').click(); await frame();
    await page.locator('#dialog input[name="updates"]').uncheck(); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const off = await page.evaluate(() => ({ stored: localStorage.getItem('sj-update-check'), hidden: document.querySelector('#update-notice').hidden }));
    await page.locator('[data-action="settings"]').click(); await frame();
    const remembered = await page.evaluate(() => document.querySelector('#dialog input[name="updates"]').checked);
    await page.locator('#dialog input[name="updates"]').check(); await page.locator('#dialog button[type="submit"]').click(); await frame();
    check('Settings can check now, and turns the startup check off and on', box === true && manual.result === 'Version 0.18.0 is available.' && manual.notice && off.stored === 'off' && off.hidden && remembered === false &&
      await page.evaluate(() => localStorage.getItem('sj-update-check')) === null, { box, manual, off, remembered });
  } finally {
    if (await page.locator('#dialog[open]').count()) await page.locator('#dialog-cancel').click();
    await page.evaluate(saved => { window.paintDesktop = window.__bridge; if (window.paintDesktop === undefined) delete window.paintDesktop; delete window.__bridge; delete window.__update; document.querySelector('#update-notice').hidden = true;
      for (const [key, value] of [['sj-update-check', saved.check], ['sj-update-dismissed', saved.dismissed]]) if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); }, saved);
    await frame();
  }
}
