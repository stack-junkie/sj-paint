import { createRecentFiles } from '../electron/recent-files.cjs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const output = fileURLToPath(new URL('../output/', import.meta.url));

export async function verifyRecentFiles(page, check) {
  const directory = await mkdtemp(join(tmpdir(), 'sj-recent-files-'));
  const store = createRecentFiles(join(directory, 'profile'));
  const browser = page.context().browser();
  const errors = [], opened = [];
  const contexts = [];
  // The same answers the main process gives: open the file, or report it gone and forget it.
  const bridge = {
    list: () => store.list(),
    async open(id) {
      opened.push(id);
      const filePath = await store.pathFor(id);
      if (!filePath) return { missing: true };
      try { return { b64: (await readFile(filePath)).toString('base64'), name: filePath.split(/[\\/]/).at(-1) }; }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await store.forget(id);
        return { missing: true, name: filePath.split(/[\\/]/).at(-1) };
      }
    },
  };
  async function launch(viewport, { desktop = 'full' } = {}) {
    const context = await browser.newContext({ viewport });
    contexts.push(context);
    const editor = await context.newPage();
    editor.on('pageerror', error => errors.push(error.message));
    if (desktop === 'full') {
      await editor.exposeFunction('__list', bridge.list);
      await editor.exposeFunction('__open', bridge.open);
    }
    await editor.addInitScript(mode => {
      if (mode === 'full') window.paintDesktop = {
        listRecent: () => window.__list(),
        openRecent: async id => {
          const result = await window.__open(id);
          return result.missing ? result : { bytes: Uint8Array.from(atob(result.b64), c => c.charCodeAt(0)), name: result.name };
        },
        setTitle() {}, confirmSaveChanges: async () => window.__answer ?? 'discard',
        onCloseRequested() {}, finishClose: async () => {},
      };
      else if (mode === 'partial') window.paintDesktop = { setTitle() {}, confirmSaveChanges: async () => 'discard', onCloseRequested() {} };
    }, desktop);
    await editor.goto(page.url());
    await editor.waitForFunction(() => window.paintApp);
    editor.setDefaultTimeout(6000);
    return editor;
  }
  const file = async (folder, name) => {
    const path = join(directory, folder, name);
    await mkdir(join(directory, folder), { recursive: true });
    await writeFile(path, Buffer.from(PNG, 'base64'));
    await store.record(path);
    return path;
  };
  const trigger = editor => editor.locator('#menu [data-submenu=recent]');
  const items = editor => editor.locator('#submenu [data-recent-file]');
  const openFileMenu = async editor => {
    await editor.locator('.menubar [data-menu=file]').click();
    await editor.locator('#menu:not([hidden])').waitFor();
  };
  const submenuOpen = editor => editor.locator('#submenu').evaluate(el => !el.hidden);
  const dirty = editor => editor.evaluate(() => {
    const d = paintApp.doc;
    d.begin('Paint');
    const c = d.activeLayer.canvas.getContext('2d');
    c.fillStyle = '#1379b1'; c.fillRect(0, 0, 1, 1);
    d.commit();
  });
  const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
  try {
    // Without the desktop bridge, and with a bridge that has no recent methods, the entry is disabled.
    for (const mode of ['none', 'partial']) {
      const bare = await launch({ width: 1000, height: 700 }, { desktop: mode });
      await openFileMenu(bare);
      check(`Recent is listed and disabled with ${mode === 'none' ? 'no desktop bridge' : 'a partial desktop bridge'}`,
        await trigger(bare).isDisabled() && (await trigger(bare).textContent()).includes('Recent'));
      const order = await bare.evaluate(() => [...document.querySelectorAll('#menu button')].slice(1, 4).map(b => b.firstElementChild.textContent));
      check('Recent sits under Open project', order.join('|') === 'Open|Open project|Recent', order);
      await bare.keyboard.press('Escape');
    }
    const empty = await launch({ width: 1000, height: 700 });
    await openFileMenu(empty);
    check('Recent is disabled while the list is empty', await trigger(empty).isDisabled());
    await empty.keyboard.press('Escape');

    await file('old', 'old1.png'); await file('old', 'old2.png');
    await file('north', 'sketch.png'); await file('south', 'sketch.png');
    for (const name of ['a.png', 'b.png', 'c.png', 'd.png']) await file('work', name);
    const longName = 'a very long drawing file name that keeps going past any menu width we would reasonably draw.png';
    await file('work', longName);
    await file('work', 'e.png');

    const editor = await launch({ width: 1000, height: 700 });
    await openFileMenu(editor);
    check('Recent is enabled once there are files', await trigger(editor).isEnabled());
    check('the submenu is closed until asked for', !await submenuOpen(editor));

    // Hover
    const box = async locator => (await locator.boundingBox());
    const t = await box(trigger(editor));
    await editor.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
    await editor.locator('#submenu:not([hidden])').waitFor();
    const names = await items(editor).evaluateAll(list => list.map(b => b.querySelector('.recent-name').textContent));
    check('hover opens the submenu with up to nine files, newest first',
      names.join('|') === ['e.png', longName, 'd.png', 'c.png', 'b.png', 'a.png', 'sketch.png', 'sketch.png', 'old2.png'].join('|'), names);
    const folders = await items(editor).evaluateAll(list => list.map(b => b.querySelector('.recent-folder')?.textContent ?? null));
    check('only files that share a name show their folder', folders.join('|') === '||||||south|north|', folders);
    const long = items(editor).nth(1);
    check('a long name is cut with an ellipsis and keeps its full name in the tooltip',
      await long.evaluate(b => { const s = b.querySelector('.recent-name'); return s.scrollWidth > s.clientWidth && getComputedStyle(s).textOverflow === 'ellipsis' && b.title; }) === longName);
    check('the submenu sits beside the menu inside the window', await editor.evaluate(() => {
      const m = document.querySelector('#menu').getBoundingClientRect(), s = document.querySelector('#submenu').getBoundingClientRect();
      return s.left >= m.right - 4 && s.right <= innerWidth && s.top >= 0 && s.bottom <= innerHeight;
    }));
    check('the Recent entry reports it is expanded', await trigger(editor).getAttribute('aria-expanded') === 'true');

    // Pointing at another entry closes it
    const save = await box(editor.locator('#menu [data-command=save]'));
    await editor.mouse.move(save.x + save.width / 2, save.y + save.height / 2);
    check('pointing at another File entry closes the submenu', !await submenuOpen(editor));
    check('the Recent entry reports it is collapsed', await trigger(editor).getAttribute('aria-expanded') === 'false');
    await editor.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
    await editor.locator('#submenu:not([hidden])').waitFor();
    const above = await box(editor.locator('#menu [data-command=open-project]'));
    await editor.mouse.move(above.x + above.width / 2, above.y + above.height / 2);
    check('pointing at the entry above closes it too', !await submenuOpen(editor));

    // Diagonal path
    await editor.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
    await editor.locator('#submenu:not([hidden])').waitFor();
    const target = await box(items(editor).nth(5));
    await editor.mouse.move(target.x + 30, target.y + target.height / 2, { steps: 30 });
    await settle(700);
    check('a diagonal move from Recent into the submenu keeps it open', await submenuOpen(editor));
    check('the pointer ended on a submenu entry', await editor.evaluate(() => document.querySelector('#submenu button:hover') !== null));

    // Picking opens, with the same name rules as Open
    await items(editor).nth(5).click();
    await editor.waitForFunction(() => paintApp.state.name === 'a');
    check('picking a recent file opens it and closes the menu', opened.length === 1 &&
      await editor.evaluate(() => document.querySelector('#menu').hidden && document.querySelector('#submenu').hidden));
    check('the opened drawing is not marked as having unsaved changes', await editor.evaluate(() => !paintApp.doc.dirty));

    // Keyboard
    await openFileMenu(editor);
    for (let i = 0; i < 3; i++) await editor.keyboard.press('ArrowDown');
    check('Recent is reached with the arrow keys', await editor.evaluate(() => document.activeElement.dataset.submenu === 'recent'));
    await editor.keyboard.press('ArrowRight');
    check('Right arrow opens the submenu and focuses the first file', await submenuOpen(editor) &&
      await editor.evaluate(() => document.activeElement === document.querySelector('#submenu button')));
    await editor.keyboard.press('ArrowDown');
    check('Down arrow moves inside the submenu', await editor.evaluate(() => document.activeElement === document.querySelectorAll('#submenu button')[1]));
    await editor.keyboard.press('ArrowUp'); await editor.keyboard.press('ArrowUp');
    check('Up arrow wraps to the last file', await editor.evaluate(() => document.activeElement === [...document.querySelectorAll('#submenu button')].at(-1)));
    await editor.keyboard.press('Home');
    check('Home goes to the first file', await editor.evaluate(() => document.activeElement === document.querySelector('#submenu button')));
    await editor.keyboard.press('ArrowLeft');
    check('Left arrow closes the submenu and returns focus to Recent', !await submenuOpen(editor) &&
      await editor.evaluate(() => document.activeElement.dataset.submenu === 'recent') && !await editor.locator('#menu').evaluate(m => m.hidden));
    await editor.keyboard.press('Enter');
    check('Enter opens the submenu', await submenuOpen(editor) &&
      await editor.evaluate(() => document.activeElement === document.querySelector('#submenu button')));
    await editor.keyboard.press('Escape');
    check('Escape closes the submenu, returns focus to Recent and keeps the menu',
      !await submenuOpen(editor) && await editor.evaluate(() => document.activeElement.dataset.submenu === 'recent') &&
      !await editor.locator('#menu').evaluate(m => m.hidden));
    await editor.keyboard.press('Escape');
    check('a second Escape closes the menu', await editor.locator('#menu').evaluate(m => m.hidden));
    await openFileMenu(editor);
    await editor.mouse.move(t.x + t.width / 2, t.y - t.height / 2);
    await trigger(editor).hover();
    await editor.locator('#submenu:not([hidden])').waitFor();
    await editor.keyboard.press('ArrowLeft');
    check('Left arrow closes a submenu opened by hover and focuses Recent', !await submenuOpen(editor) &&
      await editor.evaluate(() => document.activeElement.dataset.submenu === 'recent'));
    await editor.keyboard.press('Escape');
    await openFileMenu(editor);
    for (let i = 0; i < 3; i++) await editor.keyboard.press('ArrowDown');
    await editor.keyboard.press('Enter');
    await editor.keyboard.press('ArrowDown');
    await editor.keyboard.press('Enter');
    await editor.waitForFunction(name => paintApp.state.name === name, longName.replace(/\.[^.]+$/, ''));
    check('Enter on a file in the submenu opens it', opened.length === 2 &&
      await editor.evaluate(() => document.querySelector('#menu').hidden));

    // Click opens the submenu and a click elsewhere closes everything
    await openFileMenu(editor);
    await trigger(editor).click();
    check('clicking Recent opens the submenu', await submenuOpen(editor));
    await editor.mouse.click(5, 690);
    check('clicking outside closes the menu and the submenu', await editor.evaluate(() => document.querySelector('#menu').hidden && document.querySelector('#submenu').hidden));

    // Unsaved changes
    await dirty(editor);
    await editor.evaluate(() => { window.__answer = 'cancel'; });
    const before = opened.length, nameBefore = await editor.evaluate(() => paintApp.state.name);
    await openFileMenu(editor);
    await trigger(editor).click();
    await items(editor).nth(3).click();
    await settle(300);
    check('canceling the unsaved changes question opens nothing', opened.length === before &&
      await editor.evaluate(() => paintApp.doc.dirty) && await editor.evaluate(() => paintApp.state.name) === nameBefore);
    await editor.evaluate(() => { window.__answer = 'discard'; });
    await openFileMenu(editor);
    await trigger(editor).click();
    await items(editor).nth(3).click();
    await editor.waitForFunction(() => paintApp.state.name === 'c');
    check('choosing not to save opens the recent file', opened.length === before + 1 && await editor.evaluate(() => !paintApp.doc.dirty));

    // A file that is gone
    await dirty(editor);
    const gone = (await store.list()).find(entry => entry.name === 'b.png');
    await unlink(await store.pathFor(gone.id));
    const countBefore = (await store.list()).length;
    await openFileMenu(editor);
    await trigger(editor).click();
    await editor.locator(`#submenu [data-recent-file="${gone.id}"]`).click();
    await editor.locator('#toast:not([hidden])').waitFor();
    const message = await editor.locator('#toast').textContent();
    check('a missing file gives a readable message that names the file without its folder',
      message.includes('b.png') && message.includes('removed from Recent') && !message.includes(directory) && !/[\\/]work/.test(message), message);
    check('a missing file leaves the current drawing as it was', await editor.evaluate(() => paintApp.doc.dirty && paintApp.state.name === 'c'));
    check('a missing file leaves the list', (await store.list()).length === countBefore - 1);
    await openFileMenu(editor);
    await trigger(editor).hover();
    await editor.locator('#submenu:not([hidden])').waitFor();
    check('the submenu no longer lists it', await items(editor).count() === countBefore - 1 &&
      !(await items(editor).evaluateAll(list => list.map(b => b.querySelector('.recent-name').textContent))).includes('b.png'));
    await editor.keyboard.press('Escape'); await editor.keyboard.press('Escape');

    // A file recorded while the menu is open appears without reopening it
    await file('work', 'f.png');
    await openFileMenu(editor);
    await trigger(editor).hover();
    await editor.locator('#submenu:not([hidden])').waitFor();
    await editor.waitForFunction(() => document.querySelector('#submenu button')?.textContent.includes('f.png'));
    check('a file added elsewhere shows up in the open submenu', (await items(editor).first().textContent()).includes('f.png'));

    // Screenshots
    await mkdir(output, { recursive: true });
    for (const theme of ['light', 'dark']) {
      await editor.keyboard.press('Escape'); await editor.keyboard.press('Escape');
      await editor.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
      await openFileMenu(editor);
      await trigger(editor).hover();
      await editor.locator('#submenu:not([hidden])').waitFor();
      await editor.screenshot({ path: join(output, `recent-files-${theme}.png`) });
    }
    check('the open submenu was captured in both themes', (await stat(join(output, 'recent-files-light.png'))).size > 0 && (await stat(join(output, 'recent-files-dark.png'))).size > 0);

    // Small window
    const small = await launch({ width: 420, height: 320 });
    await openFileMenu(small);
    await trigger(small).scrollIntoViewIfNeeded();
    // Narrow windows cover part of the menu. The left of the Recent entry stays reachable.
    await trigger(small).hover({ position: { x: 20, y: 15 } });
    await small.locator('#submenu:not([hidden])').waitFor();
    const fits = await small.evaluate(() => {
      const s = document.querySelector('#submenu').getBoundingClientRect();
      return { ok: s.left >= 0 && s.top >= 0 && s.right <= innerWidth + .5 && s.bottom <= innerHeight + .5, s: [s.left, s.top, s.right, s.bottom], w: innerWidth, h: innerHeight };
    });
    check('the submenu stays inside a small window', fits.ok, fits);
    await small.locator('#submenu button').first().click();
    check('a submenu in a small window still opens files', await small.evaluate(() => document.querySelector('#submenu').hidden));
    // Space as a custom shortcut
    const custom = await launch({ width: 1000, height: 700 });
    await custom.evaluate(() => localStorage.setItem('sj-custom-shortcuts', JSON.stringify([{ shortcut: 'Space', target: 'tool:eraser' }])));
    await custom.reload();
    await custom.waitForFunction(() => window.paintApp);
    await openFileMenu(custom);
    await trigger(custom).click();
    const openedBefore = opened.length, toolBefore = await custom.evaluate(() => paintApp.state.tool);
    await custom.locator('#submenu button').first().focus();
    await custom.keyboard.press('Space');
    await settle(300);
    check('Space opens the focused recent file when it is also a custom shortcut', opened.length === openedBefore + 1 &&
      toolBefore !== 'eraser' && await custom.evaluate(() => paintApp.state.tool) === toolBefore);
    check('the page raised no errors', errors.length === 0, errors);
  } finally {
    for (const context of contexts) await context.close();
    await rm(directory, { recursive: true, force: true });
  }
}
