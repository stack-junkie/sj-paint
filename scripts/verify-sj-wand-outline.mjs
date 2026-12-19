// Magic wand: the selected area is hatched and its edge is drawn, not only its frame.
export async function verifySjWandOutline(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    await page.evaluate(() => {
      const d = paintApp.doc; d.newDocument(120, 90); paintApp.setZoom(4);
      d.begin(); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ed1c24';
      c.beginPath(); c.arc(40, 45, 25, 0, Math.PI * 2); c.fill(); c.fillRect(60, 40, 40, 10); d.commit();
      d.selectByColor(40, 45, { tolerance: 0 });
    });
    await frame();
    const read = () => page.evaluate(() => {
      const overlay = document.querySelector('#overlay'), ctx = overlay.getContext('2d'), sx = overlay.width / paintApp.doc.width, sy = overlay.height / paintApp.doc.height;
      // Share of overlay pixels that carry the highlight in a block of the picture.
      const cover = (x, y, w, h) => { const data = ctx.getImageData(Math.round(x * sx), Math.round(y * sy), Math.round(w * sx), Math.round(h * sy)).data; let on = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 60) on++; return on / (data.length / 4); };
      // Opaque line pixels down a column that crosses the top edge of the bar.
      const column = ctx.getImageData(Math.round(90 * sx), Math.round(30 * sy), 1, Math.round(15 * sy)).data; let line = 0;
      for (let i = 3; i < column.length; i += 4) if (column[i] > 200) line++;
      const s = paintApp.doc.selection;
      return { outlined: s?.outlined, inside: cover(36, 41, 8, 8), bar: cover(75, 42, 10, 6), cornerOfFrame: cover(86, 24, 8, 8), outside: cover(106, 76, 8, 8), line };
    });
    const wand = await read();
    if (process.env.SJ_SHOT) await page.screenshot({ path: process.env.SJ_SHOT });
    check('a magic wand selection marks the selected area and leaves the rest of its frame clear', wand.outlined === true && wand.inside > .15 && wand.bar > .15 && wand.cornerOfFrame === 0 && wand.outside === 0, wand);
    check('the edge of the selected area is drawn where it is not the frame', wand.line >= 1, wand);
    await page.evaluate(() => { const d = paintApp.doc; d.selectByColor(110, 80, { tolerance: 0, mode: 'add' }); }); await frame();
    const added = await read();
    check('adding to the selection marks the added area', added.outlined === true && added.outside > .15 && added.inside > .15, added);
    await page.evaluate(() => { const d = paintApp.doc; d.deselect(); d.selectRect(10, 10, 50, 50); }); await frame();
    const rect = await read();
    check('a rectangle selection is not marked', rect.outlined === false && rect.inside === 0, rect);
    // Two colors at random: the edge has over a million pieces, which Chromium does not draw as one path.
    const noise = await page.evaluate(() => {
      const d = paintApp.doc, size = 3000; d.newDocument(size, size); d.begin('Noise');
      const c = d.activeLayer.canvas.getContext('2d'), image = c.createImageData(size, size); let seed = 3;
      for (let i = 0; i < image.data.length; i += 4) { seed = Math.imul(seed, 1664525) + 1013904223 | 0; image.data[i] = seed < 0 && i / 4 % size < size / 2 ? 255 : 0; image.data[i + 3] = 255; }
      image.data[0] = 255; c.putImageData(image, 0, 0); d.commit(); paintApp.setZoom(.25);
      d.selectByColor(0, 0, { contiguous: false }); const at = performance.now(); return { at };
    });
    await frame();
    Object.assign(noise, await page.evaluate(at => {
      const time = Math.round(performance.now() - at), overlay = document.querySelector('#overlay'), s = overlay.width / paintApp.doc.width;
      const cover = x => { const data = overlay.getContext('2d').getImageData(x * s, 500 * s, 200 * s, 200 * s).data; let on = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 60) on++; return on / (data.length / 4); };
      return { time, selected: cover(600), clear: cover(2200) };
    }, noise.at));
    check('an area picked out of noise is hatched, with the picture still showing between the lines', noise.selected > .3 && noise.selected < .7 && noise.clear === 0, noise);
    await page.evaluate(() => paintApp.doc.deselect());
  } finally {
    await page.evaluate(async ({ project, state }) => { await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.doc.markSaved(); }, initial);
  }
}
