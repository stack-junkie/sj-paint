// Custom shortcuts through the real popup, keys and mouse buttons. A context of its own keeps saved shortcuts away from the other checks.
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('../output/', import.meta.url));
const STORAGE_KEY = 'sj-custom-shortcuts';
const DEFAULTS = ['tool:fill B', 'tool:text T', 'tool:picker I', 'tool:zoom Z', 'tool:pencil P', 'tool:eraser E', 'tool:select S'];

export async function verifyCustomShortcuts(parent, check) {
  const context = await parent.context().browser().newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // An earlier history entry gives a mouse Back press somewhere to go.
    const ready = () => page.waitForFunction(() => window.paintApp && document.querySelector('#sj-palette'));
    await page.goto(parent.url()); await ready();
    await page.goto(new URL('?custom-shortcuts', parent.url()).href); await ready();
    const address = page.url();

    // Playwright's mouse has no Back or Forward button. The browser protocol does, and its events are trusted.
    const protocol = await context.newCDPSession(page);
    const sideButton = async (button, x, y, buttons = 0) => {
      const bit = button === 'back' ? 8 : 16;
      await protocol.send('Input.dispatchMouseEvent', { type: 'mousePressed', button, buttons: buttons | bit, x, y, clickCount: 1 });
      await protocol.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button, buttons, x, y, clickCount: 1 });
    };
    const dialog = page.locator('#dialog'), row = index => dialog.locator('.shortcut-row').nth(index);
    const key = index => row(index).locator('.shortcut-key'), target = index => row(index).locator('select');
    const submit = async () => { await dialog.locator('button[type=submit]').click(); await dialog.waitFor({ state: 'hidden' }); };
    const cancel = async () => { await page.locator('#dialog-cancel').click(); await dialog.waitFor({ state: 'hidden' }); };
    const open = async () => {
      await page.locator('[data-menu="sj"]').click();
      await page.locator('#menu [data-command="custom-shortcuts"]').click();
      await dialog.locator('.shortcut-rows').waitFor();
    };
    const listed = () => dialog.locator('.shortcut-row').evaluateAll(rows => rows.map(item =>
      item.querySelector('select').value + ' ' + item.querySelector('.shortcut-key').textContent));
    const assign = async (index, press) => { await key(index).click(); await page.keyboard.press(press); };
    const add = async (value, press) => {
      const index = await dialog.locator('.shortcut-row').count();
      await dialog.locator('#shortcut-add').click();
      await target(index).selectOption(value);
      if (press) await assign(index, press);
      return index;
    };
    const stored = () => page.evaluate(name => localStorage.getItem(name), STORAGE_KEY);
    const tool = () => page.evaluate(() => paintApp.state.tool + (paintApp.state.tool === 'sj-brush' ? ':' + paintApp.state.sjBrush : ''));
    const useTool = async id => { await page.locator(`.toolbar [data-tool="${id}"]`).click(); await page.locator('#overlay').focus(); };
    const press = async keys => { await page.locator('#overlay').focus(); await page.keyboard.press(keys); return tool(); };
    const drawing = () => page.evaluate(() => {
      const doc = paintApp.doc;
      return { pixels: doc.composite().toDataURL(), undo: doc._undo.length, revision: doc.revision };
    });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    await open();
    check('SJ Paint tools opens Custom shortcuts with the SJ badge', await dialog.locator('h2').innerText().then(text => /Custom shortcuts$/.test(text)) &&
      await dialog.locator('h2 .sj-badge').count() === 1);
    check('Custom shortcuts starts with the seven tool keys', (await listed()).join() === DEFAULTS.join(), await listed());

    // Capturing a shortcut.
    await key(2).click();
    check('a clicked shortcut asks for a key or mouse button', await key(2).textContent() === 'Press a key or mouse button');
    await page.keyboard.press('Escape');
    check('Escape while a shortcut waits cancels only the capture', await dialog.isVisible() && await key(2).textContent() === 'I');
    await key(2).click(); await page.keyboard.press('Enter');
    check('Enter while a shortcut waits does not submit and is refused', await dialog.isVisible() &&
      await key(2).textContent() === 'Press a key or mouse button' && /Enter/.test(await page.locator('#shortcut-note').textContent()));
    await page.keyboard.press('Space');
    check('Space is captured once and its release does not arm the shortcut again', await key(2).textContent() === 'Space', await key(2).textContent());
    await assign(2, 'b');
    check('a taken shortcut moves to the new row', await key(2).textContent() === 'B' && await key(0).textContent() === 'Not set' &&
      /moved here from Fill with color/.test(await page.locator('#shortcut-note').textContent()));
    await cancel();
    check('Cancel stores nothing and keeps the tool keys', await stored() === null && await press('b') === 'fill' && await press('i') === 'picker');

    // A key for the Color picker and the mouse Back button for an SJ brush.
    await open(); await assign(2, 'q');
    const brushRow = await add('sjbrush:soft-round');
    await key(brushRow).click();
    const box = await key(brushRow).boundingBox();
    await sideButton('back', box.x + 10, box.y + 10);
    check('the mouse Back button can be captured', await key(brushRow).textContent() === 'Mouse Back', await key(brushRow).textContent());
    const ctrlRow = await add('tool:line', 'Control');
    check('Ctrl pressed by itself can be captured', await key(ctrlRow).textContent() === 'Ctrl', await key(ctrlRow).textContent());
    await add('tool:polygon', 'Shift');
    await add('tool:rectangle', 'Alt+r'); await add('tool:oval', 'Control+g');
    await submit();
    await page.reload(); await ready();
    await useTool('pencil');
    check('an assigned key switches to the Color picker after a restart', await press('q') === 'picker', await tool());
    await useTool('pencil');
    check('a key that was replaced no longer switches tools', await press('i') === 'pencil', await tool());
    check('an Alt key combination can be a shortcut', await press('Alt+r') === 'rectangle', await tool());
    const grid = await page.evaluate(() => paintApp.state.grid);
    check('a custom shortcut wins over the built-in command with the same keys', await press('Control+g') === 'oval' &&
      await page.evaluate(() => paintApp.state.grid) === grid, await tool());

    await useTool('pencil');
    check('Ctrl and Shift pressed by themselves switch tools', await press('Control') === 'line' && await press('Shift') === 'polygon', await tool());
    await useTool('pencil');
    check('Ctrl and Shift used with another key do not', await press('Control+z') === 'pencil' && await press('Shift+F6') === 'pencil', await tool());
    const spot = await page.locator('#overlay').boundingBox();
    await page.keyboard.down('Control'); await page.mouse.move(spot.x + 50, spot.y + 50); await page.mouse.wheel(0, 10); await page.keyboard.up('Control');
    check('Ctrl held to zoom does not switch tools', await tool() === 'pencil', await tool());
    await page.mouse.move(spot.x + 50, spot.y + 50); await page.mouse.down(); await page.keyboard.down('Shift'); await page.mouse.move(spot.x + 90, spot.y + 60); await page.keyboard.up('Shift'); await page.mouse.up();
    check('Shift held during a stroke does not switch tools', await tool() === 'pencil', await tool());
    await page.keyboard.press('Control+z');

    // The Back button over the picture.
    await page.evaluate(() => {
      window.sideEvents = [];
      for (const type of ['mousedown', 'mouseup', 'auxclick']) window.addEventListener(type, event => {
        if (event.button === 3 || event.button === 4) sideEvents.push([type, event.isTrusted, event.defaultPrevented]);
      });
    });
    const canvas = await page.locator('#overlay').boundingBox(), x = canvas.x + 60, y = canvas.y + 60;
    await useTool('pencil'); await page.mouse.move(x, y);
    const before = await drawing();
    await sideButton('back', x, y);
    await page.waitForFunction(() => paintApp.state.tool === 'sj-brush').catch(() => {});
    await page.mouse.move(x + 60, y + 40, { steps: 4 });
    check('mouse Back over the picture chooses its SJ brush and paints nothing', await tool() === 'sj-brush:soft-round' && same(await drawing(), before), await tool());
    await sideButton('forward', x, y);
    const events = await page.evaluate(() => sideEvents);
    check('mouse Back and Forward reach the app as trusted events and their default action is stopped', events.length >= 4 &&
      events.every(([, trusted, prevented]) => trusted && prevented) && page.url() === address, events);
    await useTool('pencil'); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 50, y + 10, { steps: 5 });
    await sideButton('back', x + 50, y + 10, 1);
    await page.mouse.move(x + 120, y + 60, { steps: 5 }); await page.mouse.up();
    const after = await page.evaluate(() => window.sideEvents ? paintApp.state.tool : 'the page was left').catch(() => 'the page was left');
    check('mouse Back during a stroke chooses its SJ brush and leaves the app where it was', after === 'sj-brush' && page.url() === address, after);
    if (after === 'the page was left') { await page.goto(address); await ready(); }
    check('mouse Back during a stroke cancels the stroke and leaves no paint', same(await drawing(), before));

    // Places that keep their keys.
    await useTool('pencil');
    await page.locator('#size-number').focus(); await page.keyboard.press('q'); await sideButton('back', x, y);
    check('shortcuts do not run while a number field has focus', await tool() === 'pencil', await tool());
    await page.locator('.menubar [data-action=settings]').click(); await dialog.waitFor();
    await page.keyboard.press('q'); await sideButton('back', x, y);
    check('shortcuts do not run while a dialog is open', await tool() === 'pencil' && await dialog.isVisible(), await tool());
    await cancel();
    await useTool('text'); await page.mouse.click(x, y);
    const editor = page.locator('textarea.text-editor, #stage textarea').first(); await editor.waitFor();
    await editor.focus(); await page.keyboard.type('qq'); await sideButton('back', x, y);
    check('shortcuts do not run in the Text tool', await tool() === 'text' && await editor.inputValue() === 'qq', await tool());
    await page.keyboard.press('Escape');

    // While held.
    const save = list => page.evaluate(([name, rows]) => localStorage.setItem(name, JSON.stringify(rows)), [STORAGE_KEY, list]);
    await save([{ shortcut: 'Q', target: 'tool:picker' }, { shortcut: 'Ctrl', target: 'tool:picker' }, { shortcut: 'MouseBack', target: 'sjbrush:soft-round', hold: true }, { shortcut: 'W', target: 'tool:select', hold: true }]);
    await page.reload(); await ready(); await open();
    check('While held is off unless it was chosen', (await dialog.locator('.shortcut-hold').evaluateAll(boxes => boxes.map(box => box.checked))).join() === 'false,false,true,true');
    await row(0).locator('.shortcut-hold').check(); await row(1).locator('.shortcut-hold').check(); await submit();
    await page.reload(); await ready(); await useTool('pencil');
    const at = await page.locator('#overlay').boundingBox(), hx = at.x + 200, hy = at.y + 120;
    const down = async keys => { await page.keyboard.down(keys); return tool(); }, up = async keys => { await page.keyboard.up(keys); return tool(); };
    check('a held key switches tools and letting go brings the tool back', await down('q') === 'picker' && await down('q') === 'picker' && await up('q') === 'pencil', await tool());
    await page.evaluate(() => { paintApp.state.primary = '#123456'; });
    await page.keyboard.down('Control'); await page.mouse.click(hx, hy); const picked = await page.evaluate(() => paintApp.state.primary);
    check('the Color picker works while Ctrl is held and letting go brings the tool back', picked !== '#123456' && await tool() === 'picker' && await up('Control') === 'pencil', picked);
    await useTool('select'); await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(hx + 40, hy + 30); await page.mouse.up();
    const selected = () => page.evaluate(() => Boolean(paintApp.doc.selection)), had = await selected();
    await page.keyboard.down('Control'); await page.keyboard.press('i'); await page.keyboard.up('Control');
    check('Ctrl used in a command keeps the selection and the tool', had && await selected() && await tool() === 'select', await tool());
    await page.keyboard.press('Control+z');
    await useTool('pencil'); await page.keyboard.down('w'); await page.locator('.toolbar [data-tool="eraser"]').click();
    check('a tool chosen during a hold stays', await up('w') === 'eraser', await tool());
    // The first stroke after a start is the one Chromium drops the pointer capture of.
    await page.reload(); await ready(); await useTool('pencil'); const size = await page.evaluate(() => paintApp.state.size);
    const side = (type, held) => protocol.send('Input.dispatchMouseEvent', { type, button: 'back', buttons: held, x: hx, y: hy, clickCount: 1 });
    const left = (type, held, x, y) => protocol.send('Input.dispatchMouseEvent', { type, button: type === 'mouseMoved' ? 'none' : 'left', buttons: held, x, y, clickCount: type === 'mouseMoved' ? 0 : 1 });
    const blank = await drawing();
    await page.mouse.move(hx, hy); await side('mousePressed', 8); const duringHold = await tool();
    await left('mousePressed', 9, hx, hy); await left('mouseMoved', 9, hx + 30, hy + 20); await left('mouseMoved', 9, hx + 60, hy + 25); await left('mouseReleased', 8, hx + 60, hy + 25);
    const drawn = await drawing();
    check('a brush held on mouse Back paints with the left button', duringHold === 'sj-brush:soft-round' && drawn.undo === blank.undo + 1 && drawn.pixels !== blank.pixels, duringHold);
    await side('mouseReleased', 0);
    check('letting go of mouse Back brings the tool and its size back', await tool() === 'pencil' && await page.evaluate(() => paintApp.state.size) === size, await tool());
    await side('mousePressed', 8); await left('mousePressed', 9, hx, hy + 60); await left('mouseMoved', 9, hx + 30, hy + 80);
    await side('mouseReleased', 1); const stillDrawing = await tool();
    await left('mouseMoved', 1, hx + 60, hy + 80); await left('mouseReleased', 0, hx + 60, hy + 80);
    check('letting go during a stroke finishes the stroke first', stillDrawing === 'sj-brush:soft-round' && await tool() === 'pencil' && (await drawing()).undo === drawn.undo + 1, [stillDrawing, await tool()]);
    await page.keyboard.down('q'); await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    check('leaving the window ends a hold', await tool() === 'pencil', await tool());
    await page.keyboard.up('q');

    // A brush that is gone.
    await page.evaluate(name => localStorage.setItem(name, JSON.stringify([{ shortcut: 'J', target: 'sjbrush:custom-1' }, { shortcut: 'K', target: 'tool:eraser' }])), STORAGE_KEY);
    await page.reload(); await ready(); await useTool('pencil');
    check('a shortcut whose brush is gone does nothing and the others still work', await press('j') === 'pencil' && await press('k') === 'eraser', await tool());
    await open();
    check('a missing brush is shown as missing', await target(0).locator('option:checked').textContent() === 'Missing tool or brush');

    await cancel();
    await page.locator('#menu').waitFor({ state: 'hidden' });
    await page.evaluate(() => { paintApp.state.sjBrush = 'soft-round'; });
    await page.locator('#sj-bar [data-tool="sj-brush"], #sj-bar [data-command="tool:sj-brush"]').first().click();
    await page.locator('[data-action="sj-brush-edit"]').click(); await dialog.locator('[name=label]').fill('New brush'); await submit();
    const made = await page.evaluate(() => paintApp.state.sjBrush); await useTool('pencil');
    check('a new brush does not pick up the shortcut of a deleted one', made === 'custom-2' && await press('j') === 'pencil', made);
    await open();

    // Looks: one row waiting for its shortcut, then a long list in a small window.
    await fs.mkdir(output, { recursive: true });
    await dialog.locator('#shortcut-reset').click();
    await add('sjbrush:soft-round'); await key(7).click();
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, colorScheme);
      await page.screenshot({ path: output + `custom-shortcuts-${colorScheme}.png` });
    }
    await page.keyboard.press('Escape');
    for (let count = 8; count < 20; count++) await dialog.locator('#shortcut-add').click();
    await page.setViewportSize({ width: 800, height: 560 });
    const reachable = await page.evaluate(() => ['#dialog-cancel', '#dialog button[type=submit]', '#shortcut-reset', '#shortcut-add'].every(name => {
      const box = document.querySelector(name).getBoundingClientRect();
      return box.top > 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
    }));
    check('twenty shortcuts in a small window scroll and keep every button in view', reachable && await dialog.locator('.shortcut-row').count() === 20);
    await page.screenshot({ path: output + 'custom-shortcuts-small.png' });

    await dialog.locator('#shortcut-reset').click();
    check('Reset to defaults lists the seven tool keys again', (await listed()).join() === DEFAULTS.join(), await listed());
    await submit();
    check('saving the defaults leaves nothing stored and the tool keys work', await stored() === null && await press('i') === 'picker' && await press('k') === 'picker');
    check('custom shortcuts run without page errors', errors.length === 0, errors);
  } finally { await context.close(); }
}
