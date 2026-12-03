// The text box being typed in can be moved, resized and rotated with the
// pointer without ending the text session.
export async function verifyTextFrame(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const paper = () => page.locator('#overlay').boundingBox();
  const observe = () => page.evaluate(() => {
    const editor = document.querySelector('.text-editor'), d = paintApp.doc;
    const ink = canvas => { const { width, height } = canvas, data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      let left = width, top = height, right = -1, bottom = -1, count = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4;
        if (data[i + 3] && data[i] < 128 && data[i + 1] < 128 && data[i + 2] < 128) { count++; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); } }
      return { left, top, right, bottom, count }; };
    const r = editor?.getBoundingClientRect(), o = document.querySelector('#overlay').getBoundingClientRect();
    return { editing: !!editor, focused: document.activeElement === editor, value: editor?.value,
      box: editor ? { left: r.left - o.left, top: r.top - o.top, width: editor.offsetWidth, height: editor.offsetHeight } : null,
      transform: editor ? editor.style.transform : null, undo: d._undo.length, dirty: d.dirty,
      preview: ink(document.querySelector('#canvas')), layer: ink(d.activeLayer.canvas) };
  });
  const part = async (name, index = 0) => {
    const box = await page.locator(`.text-frame [data-part="${name}"]`).nth(index).boundingBox();
    // The middle of an edge belongs to its resize handle.
    return [box.x + box.width / (name === 'move' ? 4 : 2), box.y + box.height / 2];
  };
  const dragPart = async (name, dx, dy, options = {}) => {
    const [x, y] = await part(name, options.index);
    await page.mouse.move(x, y); await page.mouse.down();
    if (options.shift) await page.keyboard.down('Shift');
    await page.mouse.move(x + dx / 2, y + dy / 2); await page.mouse.move(x + dx, y + dy);
    await page.mouse.up(); if (options.shift) await page.keyboard.up('Shift'); await frame();
  };
  try {
    await page.evaluate(() => { paintApp.doc.newDocument(500, 400); paintApp.setZoom(1); paintApp.state.primary = '#000000'; });
    await frame();
    await page.locator('[data-tool="text"]').click();
    const p = await paper();
    await page.mouse.click(p.x + 100, p.y + 100); await frame();
    await page.keyboard.type('Move me'); await frame();
    const start = await observe();
    check('typing starts a text box with move, resize and rotate handles', start.editing && start.focused && start.preview.count > 0 &&
      await page.locator('.text-frame [data-part="move"]').count() === 4 && await page.locator('.text-frame-handle').count() === 8 &&
      await page.locator('.text-frame-rotate').count() === 1, start);

    await dragPart('move', 60, 40);
    const moved = await observe();
    check('dragging the border moves the text box and its text while typing continues', moved.editing && moved.focused && moved.value === 'Move me' &&
      moved.box.left === start.box.left + 60 && moved.box.top === start.box.top + 40 &&
      moved.preview.left === start.preview.left + 60 && moved.preview.top === start.preview.top + 40 && moved.preview.count === start.preview.count &&
      moved.undo === start.undo && moved.layer.count === 0, { start, moved });
    await page.keyboard.type('!'); await frame();
    const typed = await observe();
    check('typing continues in the moved text box', typed.value === 'Move me!' && typed.preview.count > moved.preview.count, typed);

    await dragPart('e', 50, 0);
    const wider = await observe();
    await dragPart('w', -30, 0);
    const left = await observe();
    await dragPart('s', 0, 45);
    const taller = await observe();
    check('side handles resize the text box from that side', wider.box.width === typed.box.width + 50 && wider.box.left === typed.box.left &&
      left.box.width === wider.box.width + 30 && left.box.left === wider.box.left - 30 &&
      taller.box.height === left.box.height + 45 && taller.box.top === left.box.top && taller.focused && taller.value === 'Move me!', { typed, wider, left, taller });

    // Narrowing the box rewraps the text.
    await page.keyboard.type(' and wrap this longer line of text'); await frame();
    const before = await observe();
    await dragPart('e', -(before.box.width - 120), 0);
    const narrow = await observe();
    check('resizing rewraps the text', narrow.box.width === 120 && narrow.preview.bottom > before.preview.bottom && narrow.preview.right <= narrow.box.left + 122, { before, narrow });

    // Rotation.
    await page.keyboard.press('Control+a'); await page.keyboard.type('IIIIIIIIII'); await frame();
    const upright = await observe();
    await dragPart('rotate', 200, 200, { shift: true });
    const rotated = await observe();
    const angle = await page.evaluate(() => /rotate\(([-\d.e]+)rad\)/.exec(document.querySelector('.text-editor').style.transform)?.[1]);
    const uprightSpan = [upright.preview.right - upright.preview.left, upright.preview.bottom - upright.preview.top];
    const rotatedSpan = [rotated.preview.right - rotated.preview.left, rotated.preview.bottom - rotated.preview.top];
    check('the rotate handle turns the text box and its text, with Shift snapping to 15 degrees', rotated.editing && rotated.focused && Number(angle) > .2 &&
      Math.abs(Number(angle) / (Math.PI / 12) - Math.round(Number(angle) / (Math.PI / 12))) < 1e-3 &&
      uprightSpan[0] > uprightSpan[1] * 2 && rotatedSpan[1] > uprightSpan[1] * 2, { angle, uprightSpan, rotatedSpan });
    await page.keyboard.type('I'); await frame();
    check('typing continues in the rotated text box', (await observe()).value === 'IIIIIIIIIII');

    const shown = () => page.evaluate(() => document.querySelector('#canvas').toDataURL());
    const draft = await shown();
    await page.mouse.click(p.x + 480, p.y + 380); await frame();
    const committed = await observe();
    check('accepting rotated text commits the previewed pixels as one Undo step', !committed.editing && committed.undo === start.undo + 1 &&
      committed.layer.count > 0 && await shown() === draft, committed);
    await page.locator('#overlay').focus(); await page.keyboard.press('Control+z'); await frame();
    const undone = await observe();
    check('Undo removes the rotated text', undone.layer.count === 0 && !await page.locator('.text-frame').count(), undone);

    // Escape cancels a moved box.
    await page.mouse.click(p.x + 60, p.y + 60); await page.keyboard.type('gone'); await dragPart('move', 30, 30);
    await page.keyboard.press('Escape'); await frame();
    const canceled = await observe();
    check('Escape cancels a moved text box and removes its handles', !canceled.editing && canceled.layer.count === 0 && canceled.undo === undone.undo &&
      !await page.locator('.text-frame').count(), canceled);
  } finally {
    await page.keyboard.press('Escape');
    await page.evaluate(async initial => {
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
