// A picture past the size the screen canvases hold whole: what is on screen must match the document after every change.
const SIZE = [17000, 1400];

export async function verifyLargeView(page, check) {
  const viewport = page.viewportSize();
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const area = () => page.evaluate(() => {
    const v = document.querySelector('#viewport'), s = document.querySelector('#stage').getBoundingClientRect(), b = v.getBoundingClientRect();
    const x = Math.ceil(Math.max(s.left, b.left + v.clientLeft)) + 1, y = Math.ceil(Math.max(s.top, b.top + v.clientTop)) + 1;
    return { x, y, width: Math.floor(Math.min(s.right, b.left + v.clientLeft + v.clientWidth)) - 1 - x, height: Math.floor(Math.min(s.bottom, b.top + v.clientTop + v.clientHeight)) - 1 - y };
  });
  /** Compare a screenshot of the picture area with the document. Returns the share of pixels that differ and the largest difference. */
  async function compare(shot, clip, { blend = 0 } = {}) {
    return page.evaluate(async ({ png, clip, blend }) => {
      const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode();
      const { doc, state } = paintApp, stage = document.querySelector('#stage').getBoundingClientRect();
      const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
      const seen = make(clip.width, clip.height), wanted = make(clip.width, clip.height), whole = doc.composite();
      seen.drawImage(image, 0, 0);
      wanted.imageSmoothingEnabled = state.zoom < 1;
      // Without this the browser leaves out pixels when it reduces a canvas this wide.
      if (state.zoom < 1) wanted.globalCompositeOperation = 'darken';
      wanted.setTransform(state.zoom, 0, 0, state.zoom, Math.round(stage.left) - clip.x, Math.round(stage.top) - clip.y); wanted.drawImage(whole, 0, 0);
      whole.width = whole.height = 0;
      const a = seen.getImageData(0, 0, clip.width, clip.height).data, b = wanted.getImageData(0, 0, clip.width, clip.height).data;
      let off = 0, most = 0;
      for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); most = Math.max(most, d); if (d > blend) off++; }
      return { share: off / (a.length / 4), most, zoom: state.zoom, clip };
    }, { png: shot.toString('base64'), clip, blend });
  }
  const shoot = async () => { await frames(); const clip = await area(); return { clip, shot: await page.screenshot({ clip }) }; };
  // A reduced pixel is mixed in another order than the reference when two layers overlap, which moves a value by a few steps.
  const same = (result, allowed = .002) => result.zoom < 1 ? result.share < allowed : result.share === 0;
  async function matches(name, blend = 0) {
    const { clip, shot } = await shoot(), result = await compare(shot, clip, { blend: (await page.evaluate(() => paintApp.state.zoom)) < 1 ? 6 : blend });
    check(`Large picture: ${name}`, same(result) && clip.width > 200 && clip.height > 100, result);
  }
  const screen = () => page.evaluate(() => { const c = document.querySelector('#canvas'), o = document.querySelector('#overlay'); return { canvas: [c.width, c.height], overlay: [o.width, o.height] }; });
  const zoomTo = async label => { if (label === 'fit') { await page.locator('#overlay').focus(); await page.keyboard.press('Control+1'); } else await page.locator('#zoom-presets').selectOption({ label }); await frames(); };
  const scroll = (left, top) => page.evaluate(([left, top]) => { const v = document.querySelector('#viewport'); v.scrollLeft = left; v.scrollTop = top; }, [left, top]);
  const at = async (dx, dy) => { const clip = await area(); return [clip.x + Math.round(clip.width * dx), clip.y + Math.round(clip.height * dy)]; };
  const tool = (name, size = 40) => page.evaluate(([name, size]) => { paintApp.state.tool = name; paintApp.state.size = size; paintApp.state.primary = '#d01010'; }, [name, size]);
  const styles = await page.addStyleTag({ content: '.cursor-layer,.resize-handle,#selection-rotation{visibility:hidden!important}' });
  try {
    await page.evaluate(() => paintApp.doc.newDocument(1152, 648)); await frames();
    const ordinary = await screen();
    check('A picture of ordinary size has full size screen canvases', JSON.stringify(ordinary) === '{"canvas":[1152,648],"overlay":[1152,648]}', ordinary);

    await page.evaluate(() => { paintApp.doc.newDocument(4000, 3000); paintApp.actions.fit(); });
    await frames();
    const twelve = await screen();
    check('A fitted 12 MP picture uses the windowed display', twelve.canvas[0] * twelve.canvas[1] < 4e6, twelve);

    await page.evaluate(() => { paintApp.doc.newDocument(5000, 4000); paintApp.actions.fit(); });
    await frames();
    const fitted = await screen();
    check('A fitted 20 MP picture keeps the display near screen resolution', fitted.canvas[0] * fitted.canvas[1] < 4e6, fitted);

    await page.evaluate(([width, height]) => {
      const { doc } = paintApp; doc.newDocument(width, height);
      const c = doc.activeLayer.canvas.getContext('2d'), tile = document.createElement('canvas'), t = tile.getContext('2d', { willReadFrequently: true }), image = t.createImageData(300, 150);
      let seed = 7; for (let i = 0; i < image.data.length; i++) { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; image.data[i] = i % 4 === 3 ? 255 : 90 + (seed >>> 25); }
      t.putImageData(image, 0, 0);
      for (let x = 0; x < width; x += 250) for (let y = 0; y < height; y += 130) { c.drawImage(tile, x, y); c.fillStyle = `hsl(${(x * 7 + y * 3) % 360} 80% 50% / .6)`; c.fillRect(x, y, 170, 90); }
    }, SIZE);
    for (const zoom of ['fit', '100%', '400%']) {
      await page.evaluate(() => { paintApp.doc.cancelSelection(); paintApp.state.tool = 'select'; });
      await zoomTo(zoom); await scroll(0, 0);
      const held = await screen();
      check(`Large picture: only the part near the screen is held at ${zoom}`, held.canvas[0] * held.canvas[1] < 4e6 && held.overlay[0] * held.overlay[1] < 4e6, held);
      await matches(`screen matches at ${zoom}`);
      for (const [left, top] of [[120, 60], [900, 300], [1e6, 1e6], [700, 10]]) { await scroll(left, top); await matches(`screen matches after a scroll to ${left}, ${top} at ${zoom}`); }

      await page.evaluate(() => { const { doc } = paintApp, v = document.querySelector('#viewport').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(), z = paintApp.state.zoom;
        doc.selectRect((v.left - s.left) / z + 100 / z, (Math.max(v.top, s.top) - s.top) / z + 20 / z, (v.left - s.left) / z + 500 / z, (Math.max(v.top, s.top) - s.top) / z + 150 / z); });
      await frames();
      const inside = await page.evaluate(() => { const { x, y, width, height } = paintApp.doc.selection, s = document.querySelector('#stage').getBoundingClientRect(), z = paintApp.state.zoom; return [s.left + (x + width / 2) * z, s.top + (y + height / 2) * z]; });
      await page.mouse.move(...inside); await page.mouse.down(); await page.mouse.move(inside[0] + 61, inside[1] + 33, { steps: 4 });
      await matches(`screen matches while a selection is dragged at ${zoom}`);
      await page.mouse.wheel(90, 0); await matches(`screen matches after a scroll during that drag at ${zoom}`);
      await page.mouse.up(); await page.evaluate(() => paintApp.doc.commitSelection()); await matches(`screen matches after the selection is dropped at ${zoom}`);

      for (const name of ['pencil', 'watercolor', 'eraser']) {
        await tool(name); const [x, y] = await at(.3, .3);
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 130, y + 40, { steps: 6 });
        await matches(`screen matches during a ${name} stroke at ${zoom}`);
        await page.mouse.wheel(60, 0); await page.mouse.move(x + 180, y + 20, { steps: 3 });
        await matches(`screen matches after a scroll during a ${name} stroke at ${zoom}`); await page.mouse.up();
      }
      await page.keyboard.press('Control+z'); await matches(`screen matches after undo at ${zoom}`);
      await page.keyboard.press('Control+y'); await matches(`screen matches after redo at ${zoom}`);

      // The grain of some SJ brushes follows canvas positions, so this takes one without grain.
      for (const outline of ['solid', 'crayon', 'sj-round-oval']) {
        await tool('oval', 9); await page.evaluate(outline => { paintApp.state.outline = outline; }, outline);
        const from = await at(.4, .2), to = await at(.6, .8);
        await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 3 });
        const draft = await shoot(); await page.mouse.up(); await page.evaluate(() => document.querySelector('[data-tool="select"]').click()); await frames();
        const settled = await compare(draft.shot, draft.clip, { blend: zoom === 'fit' ? 24 : 8 });
        // The edge of a shape drawn at a reduced size is not smoothed exactly like the same edge reduced afterwards.
        check(`Large picture: a shape draft with a ${outline} outline shows what it will draw at ${zoom}`, same(settled, .01), settled);
      }

      await tool('select'); await page.evaluate(() => { document.querySelector('#layers-panel').hidden || document.querySelector('[data-action="layers"]').click(); });
      await page.getByRole('button', { name: 'Layers', exact: true }).click(); await matches(`screen matches with the Layers panel open at ${zoom}`);
      await page.getByRole('button', { name: 'Layers', exact: true }).click(); await matches(`screen matches with the Layers panel closed at ${zoom}`);
      await page.setViewportSize({ width: 900, height: 600 }); await matches(`screen matches in a smaller window at ${zoom}`);
      await page.setViewportSize({ width: 1700, height: 1000 }); await matches(`screen matches in a larger window at ${zoom}`);
      await page.setViewportSize(viewport); await frames();
    }

    // The same window on a screen of another scale. Only the scale changes, so nothing scrolls and no size in CSS pixels changes.
    const session = await page.context().newCDPSession(page);
    // A scale of 0 keeps the window size and takes the scale from the screen itself. An emulated scale does not reach media queries.
    await session.send('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 0, mobile: false });
    const { screenInfos: [{ id: screenId }] } = await session.send('Emulation.getScreenInfos');
    const density = async value => { await session.send('Emulation.updateScreen', { screenId, devicePixelRatio: value }); await page.waitForFunction(value => devicePixelRatio === value, value); await frames(); };
    const part = () => page.evaluate(() => { const { width, height, style } = document.querySelector('#canvas'); return [width, height, parseFloat(style.left) || 0, parseFloat(style.top) || 0]; });
    try {
      await zoomTo('fit'); const coarse = await part();
      await density(2); const fine = await part();
      check('Large picture: a finer screen gets a finer picture without a scroll', fine[1] === coarse[1] * 2, { coarse, fine });
      await density(1); const back = await part(); check('Large picture: the first screen gets its own picture back', back[1] === coarse[1], { coarse, back });
      await zoomTo('100%'); await scroll(903, 0); await frames();
      await density(1.25); const aligned = await part();
      check('Large picture: the canvas starts on a whole pixel of the new screen', aligned[2] > 0 && Math.abs(aligned[2] * 1.25 - Math.round(aligned[2] * 1.25)) < .01, aligned);
    } finally { await density(1); await session.send('Emulation.clearDeviceMetricsOverride'); await session.detach(); await page.setViewportSize(viewport); await frames(); }

    // Position: a click paints the pixel under the pointer, and the picker reads it, after scrolling.
    await zoomTo('400%'); await scroll(40000, 3000); await frames(); await tool('pencil', 1);
    const [cx, cy] = await at(.5, .5);
    const spot = await page.evaluate(([x, y]) => { const s = document.querySelector('#stage').getBoundingClientRect(); return [Math.floor((x - s.left) / 4), Math.floor((y - s.top) / 4)]; }, [cx, cy]);
    const pixel = () => page.evaluate(([x, y]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), spot);
    const before = await pixel(); await page.mouse.click(cx, cy); await frames(); const after = await pixel();
    check('Large picture: a click after scrolling paints the pixel under the pointer', before !== after && spot[0] > 9000, { spot, before, after });
    await tool('picker'); await page.mouse.click(cx, cy);
    const picked = await page.evaluate(([x, y]) => { const d = paintApp.doc.composite().getContext('2d').getImageData(x, y, 1, 1).data; return [paintApp.state.primary, '#' + [...d].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('')]; }, spot);
    check('Large picture: the color picker reads the document pixel under the pointer', picked[0] === picked[1], picked);

    // Rotated and resized content has the same place and edges on screen as in the saved picture. Positions far into a large
    // picture are rounded, which moves a few values by a step or two.
    await zoomTo('100%'); await scroll(3000, 200); await frames();
    for (const [kind, to] of [['rotate', [3700, 330]], ['resize', [3931, 777]]]) {
      await page.evaluate(([kind, to]) => { const { doc } = paintApp; doc.selectRect(3200, 300, 700, 400); doc.beginSelectionTransform({ kind, index: 4 }, kind === 'rotate' ? [3550, 280] : [3900, 700]); doc.updateSelectionTransform(to); }, [kind, to]);
      await page.evaluate(() => { document.querySelector('#overlay').style.visibility = 'hidden'; });
      await matches(`a selection looks the same on screen as in the picture during a ${kind}`, 6);
      await page.evaluate(() => { paintApp.doc.commit(); paintApp.doc.commitSelection(); }); await matches(`and after the ${kind} is dropped`);
      await page.evaluate(() => { document.querySelector('#overlay').style.visibility = ''; });
    }

    // Layers with masks, clipping, blending and opacity go through the same part of the picture.
    await page.evaluate(() => {
      const { doc } = paintApp, put = (color, x, y, w, h) => { const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, y, w, h); };
      doc.addLayer(); put('#2060ff', 3100, 250, 500, 420); doc.setLayer(doc.activeLayerId, { blend: 'multiply', opacity: .7 });
      doc.selectRect(3150, 300, 200, 200); doc.addLayerMask(doc.activeLayerId, { fromSelection: true });
      doc.addLayer(); put('#ffcc00', 3050, 350, 900, 90); doc.setLayer(doc.activeLayerId, { clip: true });
    });
    await matches('screen matches with masked, clipped and blended layers');
    const bytes = await page.evaluate(() => { const c = paintApp.doc._compositeScratch; paintApp.doc.composite().width = 0; return [c?.width ?? 0, paintApp.doc._compositeScratch?.width ?? 0, paintApp.doc._compositeScratch === c]; });
    check('Large picture: no scratch surface of the size of the document stays in memory', bytes[0] < 3000 && bytes[2], bytes);

    // A filter dialog leaves the picture on screen alone and shows document pixels in its preview.
    await page.evaluate(() => { document.querySelector('.cursor-layer').style.display = 'none'; void paintApp.actions['fx-blur'](); });
    const dialog = page.locator('#dialog[open]');
    if (await dialog.count()) {
      const preview = await page.evaluate(() => { const c = document.querySelector('#fx-before'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return d.some((v, i) => i % 4 === 3 && v); });
      check('Large picture: a filter preview shows document pixels', preview, preview);
      await page.keyboard.press('Escape');
    } else check('Large picture: a filter dialog opens', false, null);
    await page.evaluate(() => { document.querySelector('.cursor-layer').style.display = ''; }); await matches('screen matches after a filter preview is canceled');
  } finally {
    await styles.evaluate(node => node.remove());
    await page.setViewportSize(viewport);
    await page.evaluate(async initial => {
      const { doc, state } = paintApp; doc.cancel(); await doc.load(initial.project); Object.assign(state, initial.state);
      document.querySelector('#layers-panel').hidden = !initial.state.layers; paintApp.setZoom(initial.state.zoom);
    }, initial);
    await frames();
  }
}
