// Setting where a clone brush copies from, with a real mouse in the editor, and when that spot is kept or forgotten. Runs on a page
// of its own, so the drawing and the settings of the other checks are left alone.
export async function verifyCloneSource(parent, check) {
  const context = await parent.context().browser().newContext({ viewport: parent.viewportSize(), deviceScaleFactor: 1 }), errors = [];
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(5000); page.on('pageerror', error => errors.push(error.message));
    await page.goto(parent.url()); await page.locator('#overlay').waitFor();
    const hand = tools(page);
    for (const part of [firstUse, nextStrokes, anotherSpot, keeping, snapping, layers, choosing]) await part(hand, check, page);
  } finally { await context.close(); }
  check('the clone step raises no errors', errors.length === 0, errors);
}

const RED = '208,32,32,255', BLUE = '32,64,208,255';

function tools(page) {
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const to = async ([x, y], steps = 1) => { const box = await page.locator('#overlay').boundingBox(); await page.mouse.move(box.x + x + .5, box.y + y + .5, { steps }); };
  const press = async (...points) => { await to(points[0]); await page.mouse.down(); for (const point of points.slice(1)) await to(point, 6); await frames(); };
  const lift = async () => { await page.mouse.up(); await frames(); };
  return {
    frames, press, lift,
    drag: async (...points) => { await press(...points); await lift(); },
    /** What the step shows, how many edits there are, and the middle of the mark in picture pixels. */
    look: () => page.evaluate(() => {
      const button = document.querySelector('#clone-source'), mark = document.querySelector('#clone-mark'), m = mark.getBoundingClientRect(), o = document.querySelector('#overlay').getBoundingClientRect();
      return { shown: button.getClientRects().length > 0, hint: document.querySelector('#clone-hint').textContent, pressed: button.getAttribute('aria-pressed') === 'true', mark: mark.hidden ? null : [m.left + m.width / 2 - o.left, m.top + m.height / 2 - o.top].map(value => Math.round(value * 10) / 10), steps: paintApp.doc.history.index };
    }),
    at: (x, y) => page.evaluate(([x, y]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), [x, y]),
    /** A red and a blue square on an empty layer, and a clone brush without a source. */
    async fresh(sjBrush) {
      await page.evaluate(sjBrush => {
        const { doc, state } = paintApp; doc.newDocument(500, 300); paintApp.setZoom(1); doc.addLayer('Squares');
        const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#d02020'; c.fillRect(40, 40, 60, 60); c.fillStyle = '#2040d0'; c.fillRect(120, 40, 60, 60);
        Object.assign(state, { tool: 'sj-brush', sjBrush, size: 24, opacity: 1, sjStabilizer: 0, sjSymmetry: 'off', sjSnap: false }); doc.dispatchEvent(new Event('change'));
      }, sjBrush);
      await frames();
    },
  };
}

async function firstUse({ fresh, drag, press, lift, look, at }, check) {
  await fresh('clone-soft'); const start = await look();
  await drag([70, 70]); const set = await look();
  await press([270, 170], [300, 170]); const during = await look(); await lift(); const copied = await at(285, 170), after = await look();
  check('a clone brush without a source says what to do, and the first click sets it and paints nothing', start.shown && start.pressed && start.hint.startsWith('Click the picture') && !start.mark && set.steps === start.steps && !set.pressed && set.hint.startsWith('Now paint') && set.mark?.join() === '70.5,70.5', { start, set });
  check('the next stroke copies from there, and the mark moves along with the pointer', copied === RED && Math.abs(during.mark?.[0] - 100.5) <= 1 && Math.abs(during.mark?.[1] - 70.5) <= 1 && after.steps === set.steps + 1 && after.hint === '', { copied, during, after });
}

async function nextStrokes({ fresh, drag, at }, check) {
  await fresh('clone-soft'); await drag([70, 70]); await drag([270, 170], [300, 170]); await drag([340, 170], [370, 170]); const follow = await at(350, 170);
  await fresh('clone-stamp'); await drag([70, 70]); for (const y of [170, 230]) await drag([270, y], [280, y]); const again = [await at(275, 170), await at(275, 230)];
  check('one clone brush keeps its distance from stroke to stroke, the other starts at the source each time', follow === BLUE && again.every(color => color === RED), { follow, again });
}

async function anotherSpot({ fresh, drag, look, at, frames }, check, page) {
  await fresh('clone-stamp'); await drag([70, 70]);
  await page.locator('#clone-source').click(); await frames(); const asked = await look(); await page.keyboard.press('Escape'); await frames(); const kept = await look();
  await page.locator('#clone-source').focus(); await page.keyboard.press('Enter'); await frames(); await drag([150, 70]); const set = await look(); await drag([270, 120], [280, 120]); const copied = await at(275, 120);
  check('Set source asks for another spot, works with the keyboard, and Escape keeps the old one', asked.pressed && asked.hint.includes('Escape') && !kept.pressed && Boolean(kept.mark) && set.steps === asked.steps && copied === BLUE, { asked, kept, set, copied });
}

async function keeping({ fresh, drag, look, frames }, check, page) {
  await fresh('clone-stamp'); await drag([70, 70]); const kept = {};
  const after = async (name, work) => { await page.evaluate(work); await frames(); kept[name] = !(await look()).pressed; };
  await after('another layer', () => { paintApp.doc.addLayer(); });
  await after('flip', () => { paintApp.doc.flip(true); });
  await after('undo of the flip', () => { paintApp.doc.undo(); });
  await after('turn', () => { paintApp.doc.rotate(90); });
  await after('undo of the turn', () => { paintApp.doc.undo(); });
  await after('crop', () => { paintApp.doc.selectRect(10, 10, 300, 200); paintApp.doc.crop(); });
  await after('undo of the crop', () => { paintApp.doc.undo(); paintApp.doc.deselect(); });
  await after('new picture', () => { paintApp.doc.newDocument(500, 300); });
  check('the source stays when the layer changes and is forgotten when the picture is flipped, turned, cropped or replaced, until that is undone',
    JSON.stringify(kept) === JSON.stringify({ 'another layer': true, flip: false, 'undo of the flip': true, turn: false, 'undo of the turn': true, crop: false, 'undo of the crop': true, 'new picture': false }), kept);
  await page.evaluate(() => { paintApp.doc.addLayer(); }); await drag([250, 150]); const toast = await page.locator('#toast').innerText();
  check('setting the source on an empty spot says so', toast.includes('empty there'), toast);
}

async function snapping({ fresh, drag, press, lift, at }, check, page) {
  // Snap shapes paints a held line again from its start.
  await fresh('clone-stamp'); await drag([50, 70]); await page.evaluate(() => { paintApp.state.sjSnap = true; });
  await press([240, 200], [300, 206], [380, 200]); const rough = await at(380, 200); await page.waitForTimeout(1100); const red = await at(260, 200), blue = await at(340, 200); await lift();
  await page.evaluate(() => { paintApp.state.sjSnap = false; });
  check('a clone stroke held into a line still copies from its source', red === RED && blue === BLUE, { rough, red, blue });
}

async function layers({ fresh, drag, at, look, frames }, check, page) {
  await fresh('clone-stamp'); await drag([70, 70]); await page.evaluate(() => { const { doc } = paintApp; doc.setLayer(doc.activeLayerId, { lockAlpha: true }); }); await frames();
  await drag([108, 80], [130, 80]); const locked = [await at(110, 80), await at(128, 80)];
  // On a mask the brush copies from the mask, where black hides the layer.
  const mask = await (async () => {
    await fresh('clone-stamp');
    await page.evaluate(() => { const { doc } = paintApp; doc.addLayerMask(doc.activeLayerId); doc.maskEditing = true; const c = doc.activeLayer.mask.getContext('2d'); c.fillStyle = '#000000'; c.fillRect(40, 40, 40, 40); doc.dispatchEvent(new Event('change')); }); await frames();
    const before = await page.evaluate(() => paintApp.doc.activeLayer.canvas.toDataURL());
    await drag([60, 60]); await drag([155, 70], [160, 70]);
    return page.evaluate(before => ({ editing: paintApp.doc.paintCanvas === paintApp.doc.activeLayer.mask, layer: paintApp.doc.activeLayer.canvas.toDataURL() === before, copied: [...paintApp.doc.activeLayer.mask.getContext('2d').getImageData(157, 70, 1, 1).data].join() }), before);
  })();
  check('a clone stroke respects Lock alpha, and on a mask copies the mask', locked[0].endsWith(',0') && locked[1] === RED && mask.editing && mask.layer && mask.copied === '0,0,0,255', { locked, mask, look: await look() });
}

async function choosing({ look, frames }, check, page) {
  await page.evaluate(() => { paintApp.doc.newDocument(500, 300); document.querySelector('[data-tool="pencil"]').click(); }); await frames(); const other = await look();
  await page.evaluate(() => { localStorage.setItem('sj-custom-shortcuts', JSON.stringify([{ shortcut: 'K', target: 'command:clone-source' }])); }); await page.reload(); await page.locator('#overlay').waitFor(); await page.keyboard.press('k'); await frames();
  const chosen = await page.evaluate(() => [paintApp.state.tool, paintApp.state.sjBrush]), opened = await look();
  check('the step shows only with a clone brush, and its shortcut also chooses one', !other.shown && !other.mark && chosen[0] === 'sj-brush' && chosen[1].startsWith('clone') && opened.shown && opened.pressed, { other, chosen, opened });
}
