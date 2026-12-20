// The reference window shows a picture from disk beside the drawing without ever touching the drawing.
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = bytes => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
/** An RGBA PNG whose pixel (x, y) is `color(x, y)`. */
export function png(width, height, color) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(color(x, y), y * (width * 4 + 1) + 1 + x * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
const small = (x, y) => [x * 30, y * 40, 100, 255];
const big = (x, y) => [x & 255, y & 255, (x >> 8) | ((y >> 8) << 4), 255];
const hexOf = ([r, g, b]) => '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('');
const files = {
  small: { name: 'small.png', mimeType: 'image/png', buffer: png(8, 6, small) },
  other: { name: 'other.png', mimeType: 'image/png', buffer: png(5, 5, () => [10, 200, 30, 255]) },
  big: { name: 'big.png', mimeType: 'image/png', buffer: png(4000, 3000, big) },
  bad: { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('this is not a picture') },
  project: { name: 'layers.sjpaint', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
    format: 'sj-paint', version: 1, width: 8, height: 6, background: null, activeLayerId: 'b',
    layers: [
      { id: 'a', name: 'Red', visible: true, opacity: 1, png: 'data:image/png;base64,' + png(8, 6, () => [255, 0, 0, 255]).toString('base64') },
      { id: 'b', name: 'Dot', visible: true, opacity: 1, png: 'data:image/png;base64,' + png(8, 6, (x, y) => x === 2 && y === 3 ? [0, 0, 255, 255] : [0, 0, 0, 0]).toString('base64') },
    ] })) },
};

export async function verifyReferenceWindow(page, check) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
  try {
    const target = await context.newPage();
    const errors = [];
    target.on('pageerror', error => errors.push(error.message));
    await target.goto(page.url());
    await target.waitForFunction(() => window.paintApp);
    await run(target, check);
    check('The reference window raises no errors', errors.length === 0, errors);
  } finally { await context.close(); }
}

async function run(page, check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const drawing = () => page.evaluate(async () => { const d = paintApp.doc; return { project: await d.projectText(), steps: d.history.labels.length, index: d.history.index, dirty: d.dirty, revision: d.revision }; });
  const shown = () => page.locator('#reference-panel').isVisible();
  // Waits until the panel shows the new file, or for the message when the file is refused.
  const open = async file => {
    await page.evaluate(() => { document.querySelector('#toast').hidden = true; });
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#reference-panel [data-action="reference-open"]').click();
    await (await chooser).setFiles(file);
    await page.waitForFunction(name => document.querySelector('#reference-panel .ref-status').textContent.startsWith(name) || !document.querySelector('#toast').hidden,
      file.name.replace(/\.sjpaint$/, ''), { timeout: 20000 });
    await frame(); await frame();
  };
  const info = () => page.evaluate(() => { const s = paintApp.reference.state(), v = document.querySelector('#reference-panel .ref-view').getBoundingClientRect();
    return { w: s.picture?.width ?? 0, h: s.picture?.height ?? 0, view: s.view, box: [v.left, v.top, v.width, v.height], status: document.querySelector('#reference-panel .ref-status').textContent }; });
  const at = async (ix, iy) => { const i = await info(); return [i.box[0] + i.view.x + (ix + .5) * i.view.zoom, i.box[1] + i.view.y + (iy + .5) * i.view.zoom]; };
  const frameBox = () => page.locator('#reference-panel .ref-view').boundingBox();

  const before = await drawing();

  // The SJ menu lists it, and it opens empty.
  await page.locator('[data-menu="sj"]').click();
  const entry = page.locator('#menu [data-command="reference"]');
  check('The SJ menu lists the reference window', await entry.count() === 1 && /Reference window/.test(await entry.innerText()), null);
  await entry.click(); await frame();
  check('Choosing it opens the panel with no picture', await shown() && !(await info()).w, await info());

  // Opening a good picture.
  await open(files.small);
  let i = await info();
  check('A picture chosen from disk shows in the panel, fitted', i.w === 8 && i.h === 6 && /small\.png 8 x 6/.test(i.status) && i.view.zoom > 1, i);
  const painted = await page.evaluate(() => { const c = paintApp.reference.state().screen, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k]) n++; return n; });
  check('The picture is drawn in the panel', painted > 100, painted);
  const after = await drawing();
  check('The reference is not part of the drawing, its project, its undo steps or its saved state', JSON.stringify(after) === JSON.stringify(before), { before: before.steps, after: after.steps });

  // A bad file leaves the panel as it was.
  const kept = await page.evaluate(() => { window.__held = paintApp.reference.state().picture; return paintApp.reference.state().picture.width; });
  await open(files.bad);
  i = await info();
  check('A file that is not a picture shows a message and leaves the picture as it was',
    i.w === 8 && /small\.png/.test(i.status) && await page.evaluate(() => paintApp.reference.state().picture === window.__held && window.__held.width === 8 && !document.querySelector('#toast').hidden), { i, kept });

  // Picking: true pixel, left for Color 1 and right for Color 2, no undo step.
  await page.locator('[data-tool="picker"]').click();
  const pickAt = async (ix, iy, button) => { const [x, y] = await at(ix, iy); await page.mouse.click(x, y, { button }); await frame(); };
  const colors = () => page.evaluate(() => [paintApp.state.primary, paintApp.state.secondary]);
  await pickAt(3, 2);
  check('The color picker takes the pixel under it from the reference for Color 1', (await colors())[0] === hexOf(small(3, 2)), await colors());
  await pickAt(6, 5, 'right');
  const both = await colors();
  check('A right click takes it for Color 2 and leaves Color 1', both[1] === hexOf(small(6, 5)) && both[0] === hexOf(small(3, 2)), both);
  // Near a pixel's edge the picture is scaled up. The color must still be that pixel's own, not a blend.
  const [ex, ey] = await at(4, 4); const z = (await info()).view.zoom;
  await page.mouse.click(ex + z * .49, ey + z * .49); await frame();
  check('A pick near the edge of a pixel is not blended with its neighbor', (await colors())[0] === hexOf(small(4, 4)), await colors());
  const picked = await drawing();
  check('Picking adds no undo step and leaves the drawing alone', JSON.stringify(picked) === JSON.stringify(before), null);

  // Wheel zoom around the pointer, drag to move, fit and 100%.
  await page.locator('[data-tool="pencil"]').click();
  const [wx, wy] = await at(5, 3);
  await page.mouse.move(wx, wy); await page.mouse.wheel(0, -400); await frame(); await frame();
  const zoomed = await info();
  const stillUnder = await page.evaluate(([x, y]) => { const s = paintApp.reference.state().view, v = document.querySelector('#reference-panel .ref-view').getBoundingClientRect();
    return [Math.floor((x - v.left - s.x) / s.zoom), Math.floor((y - v.top - s.y) / s.zoom)]; }, [wx, wy]);
  check('The wheel zooms around the pointer', zoomed.view.zoom > i.view.zoom && stillUnder[0] === 5 && stillUnder[1] === 3, { zoomed: zoomed.view, stillUnder });
  const start = (await info()).view;
  await page.mouse.move(wx, wy); await page.mouse.down(); await page.mouse.move(wx + 20, wy + 10, { steps: 4 }); await page.mouse.up(); await frame();
  const dragged = (await info()).view;
  check('Dragging moves the picture', Math.abs(dragged.x - start.x - 20) < 1.5 && Math.abs(dragged.y - start.y - 10) < 1.5 && dragged.zoom === start.zoom, { start, dragged });
  await page.locator('#reference-panel [data-action="reference-100"]').click(); await frame();
  check('100% shows one screen pixel for each picture pixel', (await info()).view.zoom === 1, (await info()).view);
  await page.locator('#reference-panel [data-action="reference-fit"]').click(); await frame();
  const fitted = await info();
  check('Fit shows the whole picture', Math.abs(fitted.view.zoom - Math.min((fitted.box[2] - 2) / 8, (fitted.box[3] - 2) / 6)) < 1e-6 && fitted.view.x >= -1e-6 && fitted.view.y >= -1e-6, fitted.view);
  await page.locator('#reference-panel .ref-view').focus();
  await page.keyboard.press('+'); await frame();
  const keyed = (await info()).view;
  await page.keyboard.press('ArrowRight'); await frame();
  check('The keyboard zooms and moves the picture', keyed.zoom > fitted.view.zoom && (await info()).view.x < keyed.x, keyed);

  // A large picture: only one decoded copy, the true pixel when it is far smaller than the screen, and freed when replaced.
  await open(files.big);
  i = await info();
  check('A large picture opens and fits', i.w === 4000 && i.h === 3000 && i.view.zoom < .2, i);
  await page.locator('[data-tool="picker"]').click();
  const [bx, by] = await at(3999, 2999);
  await page.mouse.click(bx - 1, by - 1); await frame();
  const view = (await info()).view, box = (await info()).box;
  const px = Math.floor((bx - 1 - box[0] - view.x) / view.zoom), py = Math.floor((by - 1 - box[1] - view.y) / view.zoom);
  check('A pick from a shrunken picture is the true pixel under the pointer', (await colors())[0] === hexOf(big(px, py)), { px, py, got: (await colors())[0], want: hexOf(big(px, py)) });
  const copies = await page.evaluate(() => { const s = paintApp.reference.state(); return { picture: s.picture.width * s.picture.height, screen: s.screen.width * s.screen.height }; });
  check('The panel holds the picture once and draws only the part that shows', copies.picture === 12000000 && copies.screen < 400000, copies);
  await page.evaluate(() => { window.__old = paintApp.reference.state().picture; });
  await open(files.other);
  check('Replacing the picture frees the one it held', await page.evaluate(() => window.__old.width === 0 && window.__old.height === 0 && paintApp.reference.state().picture.width === 5), null);
  await page.evaluate(() => { window.__old = paintApp.reference.state().picture; });
  await page.locator('#reference-panel [data-action="reference-clear"]').click(); await frame();
  check('Clearing frees the picture and empties the panel', await page.evaluate(() => window.__old.width === 0 && !paintApp.reference.has()) && !(await info()).status, null);

  // A layered project is flattened and the drawing is not replaced.
  await open(files.project);
  i = await info();
  const flat = await page.evaluate(() => { const c = paintApp.reference.state().picture, d = c.getContext('2d'); return [[0, 0], [2, 3]].map(([x, y]) => [...d.getImageData(x, y, 1, 1).data]); });
  check('A layered project shows flattened and leaves the drawing as it was', i.w === 8 && flat[0][0] === 255 && flat[1][2] === 255 && flat[1][0] === 0 && JSON.stringify(await drawing()) === JSON.stringify(before), { flat, i });

  // Place and size are remembered. The picture is not.
  await page.evaluate(() => { const p = document.querySelector('#reference-panel'); if (!p.classList.contains('floating-pane')) p.querySelector('.pane-toggle').click(); });
  await frame();
  const handle = await page.locator('#reference-panel .panel-title').boundingBox();
  await page.mouse.move(handle.x + 40, handle.y + 8); await page.mouse.down(); await page.mouse.move(handle.x - 150, handle.y + 90, { steps: 6 }); await page.mouse.up(); await frame();
  await page.evaluate(() => { const p = document.querySelector('#reference-panel'); p.style.width = '340px'; p.style.height = '300px'; });
  await frame(); await frame(); await frame();
  const place = await page.locator('#reference-panel').boundingBox();
  await page.reload(); await page.waitForFunction(() => window.paintApp); await frame(); await frame();
  const again = await page.locator('#reference-panel').boundingBox().catch(() => null);
  check('Place and size come back after a restart', again && Math.abs(again.x - place.x) < 2 && Math.abs(again.y - place.y) < 2 && Math.abs(again.width - place.width) < 2 && Math.abs(again.height - place.height) < 2, { place, again });
  const reloaded = await drawing();
  check('The picture does not come back', !(await info()).w && !(await page.evaluate(() => paintApp.reference.has())), await info());

  // Hidden panels hide it and bring it back as it was.
  await open(files.small);
  const [hx, hy] = await at(2, 2);
  await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(hx + 6, hy + 3, { steps: 2 });
  await page.evaluate(() => paintApp.actions['hide-panels']()); await frame();
  const held = await shown();
  await page.mouse.up(); await frame();
  check('Hide panels does nothing while the reference picture is being dragged', held, null);
  const view1 = (await info()).view;
  await page.evaluate(() => paintApp.actions['hide-panels']()); await frame();
  const gone = !(await shown());
  await page.evaluate(() => paintApp.actions['hide-panels']()); await frame(); await frame();
  const back = await info();
  check('Hide panels hides the reference window and returns it with its picture and view', gone && await shown() && back.w === 8 && JSON.stringify(back.view) === JSON.stringify(view1), { gone, back });

  // Docking follows the rules of the other panels, including filling the dock.
  const filled = () => page.evaluate(() => { const dock = document.querySelector('[data-dock="right"]'), box = dock.getBoundingClientRect();
    const parts = [...dock.children].filter(el => !el.hidden && !el.classList.contains('pane-depth'));
    return parts.length ? (Math.max(...parts.map(el => el.getBoundingClientRect().bottom)) - box.top) / box.height : 0; });
  const whole = share => Math.abs(share - 1) < .005;
  await page.evaluate(() => { for (const id of ['layers-panel', 'history-panel', 'sj-palette']) { const p = document.getElementById(id); if (p && !p.hidden) document.querySelector(`#${id} .panel-title [data-action]`)?.click(); } });
  await frame();
  if (await page.locator('#reference-panel.floating-pane').count()) await page.locator('#reference-panel .pane-toggle').click();
  await frame(); await frame();
  const docked = await page.evaluate(() => document.querySelector('#reference-panel').parentElement.dataset.dock);
  check('The pane docks with its toggle', docked === 'right', docked);
  check('The reference window fills the dock when it is alone in it', whole(await filled()), await filled());
  const dockedView = await info();
  check('The picture follows the size of the docked panel', Math.abs(dockedView.box[2] - (await frameBox()).width) < 1 && dockedView.box[3] > 100, dockedView.box);
  await page.evaluate(() => paintApp.actions.layers()); await frame(); await frame();
  if (await page.locator('#layers-panel.floating-pane').count()) await page.locator('#layers-panel .pane-toggle').click();
  await frame(); await frame();
  check('Layers and the reference window fill the dock together', whole(await filled()), await filled());
  const bar = await page.locator('[data-dock="right"] .pane-split:not(.pane-depth)').first().boundingBox();
  const bx0 = bar.x + bar.width / 2, by0 = bar.y + bar.height / 2;
  await page.mouse.move(bx0, by0); await page.mouse.down(); await page.mouse.move(bx0, by0 - 100, { steps: 4 }); await page.mouse.up(); await frame();
  check('Dragging the divider leaves no gap', whole(await filled()), await filled());
  await page.evaluate(() => paintApp.actions.layers()); await frame(); await frame();
  check('The reference window takes the whole dock again when Layers closes', whole(await filled()), await filled());
  await page.screenshot({ path: 'output/reference-window-docked.png' });
  // The desktop lists a file in Recent only when it was opened as the drawing.
  const asked = await page.evaluate(async () => {
    const requests = [];
    Object.defineProperty(window, 'paintDesktop', { configurable: true, value: { setTitle() {}, openImage: async request => { requests.push(request); return null; } } });
    try { await paintApp.reference.choose(); await paintApp.actions.open(); } finally { delete window.paintDesktop; }
    return requests;
  });
  check('A reference picture is not asked to be remembered in Recent, and an opened drawing is', asked.length === 2 && asked[0].remember === false && asked[1].remember === true, asked);
  const final = await drawing();
  check('Nothing the reference window did touched the drawing', JSON.stringify(final) === JSON.stringify(reloaded), null);
}
