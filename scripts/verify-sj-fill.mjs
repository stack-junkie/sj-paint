// Line art fill: gap closing and expansion in the region finder, and the tool on the SJ bar.
export async function verifySjFill(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  // A 60 by 40 picture: a black box outline from (10,8) to (40,30) with a 3 pixel opening in its right wall.
  const art = `(c) => { c.fillStyle = '#000000'; c.fillRect(10, 8, 31, 2); c.fillRect(10, 29, 31, 2); c.fillRect(10, 8, 2, 23); c.fillRect(39, 8, 2, 9); c.fillRect(39, 20, 2, 11); }`;
  try {
    const unit = await page.evaluate(async source => {
      const { lineArtRegion } = await import('/src/sj-fill.js');
      const canvas = document.createElement('canvas'); canvas.width = 60; canvas.height = 40; const c = canvas.getContext('2d'); c.fillStyle = '#ffffff'; c.fillRect(0, 0, 60, 40); (0, eval)(source)(c);
      const data = c.getImageData(0, 0, 60, 40).data, run = options => lineArtRegion(data, 60, 40, 25, 18, options), at = (mask, x, y) => mask[y * 60 + x];
      const count = mask => mask.reduce((sum, v) => sum + v, 0);
      const plain = run({}), closed = run({ gap: 5 }), narrow = run({ gap: 2 }), grown = run({ gap: 5, expand: 2 });
      return { leaks: at(plain, 55, 5), plainInside: at(plain, 25, 18), held: at(closed, 55, 5), inside: at(closed, 25, 18), corner: at(closed, 13, 11), edge: at(closed, 38, 12), line: at(closed, 10, 18),
        narrowLeaks: at(narrow, 55, 5), grownLine: at(grown, 11, 18), grownFar: at(grown, 5, 18), sizes: [count(plain), count(closed), count(grown)] };
    }, art);
    check('a plain fill leaks through an opening and closing gaps holds it in, right up to the lines', unit.leaks === 1 && unit.plainInside === 1 && unit.held === 0 && unit.inside === 1 && unit.corner === 1 && unit.edge === 1 && unit.line === 0 &&
      unit.sizes[1] < unit.sizes[0], unit);
    check('a gap setting smaller than the opening still leaks, and expand grows the fill under the lines', unit.narrowLeaks === 1 && unit.grownLine === 1 && unit.grownFar === 0 && unit.sizes[2] > unit.sizes[1], unit);

    await page.evaluate(source => { const d = paintApp.doc; d.newDocument(60, 40); paintApp.setZoom(4); d.begin('lines'); (0, eval)(source)(d.activeLayer.canvas.getContext('2d')); d.commit(); d.addLayer();
      Object.assign(paintApp.state, { primary: '#ff0000', opacity: 1, tolerance: 0 }); }, art);
    await frame();
    const history = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('#sj-bar [data-tool="line-fill"]').click(); await frame();
    const chosen = await page.evaluate(() => ({ tool: paintApp.state.tool, options: !document.querySelector('#line-fill-options').hidden, tolerance: !document.querySelector('#tolerance-control').hidden,
      gap: document.querySelector('#fill-gap').value, all: document.querySelector('#fill-all-layers').checked, icon: document.querySelector('#sj-bar [data-tool="line-fill"] svg').getBoundingClientRect().width }));
    check('Line art fill is a tool on the SJ bar with gap, expand and all layers options', chosen.tool === 'line-fill' && chosen.options && chosen.tolerance && chosen.gap === '4' && chosen.all && chosen.icon === 16, chosen);
    await page.locator('#fill-gap').fill('5'); await page.locator('#fill-gap').dispatchEvent('change');
    await page.locator('#overlay').click({ position: { x: 25 * 4 + 2, y: 18 * 4 + 2 } }); await frame();
    const filled = await page.evaluate(() => { const d = paintApp.doc, top = d.activeLayer.canvas.getContext('2d'), px = (c, x, y) => [...c.getImageData(x, y, 1, 1).data].join();
      return { inside: px(top, 25, 18), outside: px(top, 55, 5), underLine: px(top, 10, 18), lines: px(d.layers[0].canvas.getContext('2d'), 10, 18), undo: d._undo.length }; });
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    check('clicking inside line art on another layer fills the active layer up to the lines as one undo step', filled.inside === '255,0,0,255' && filled.outside === '0,0,0,0' && filled.underLine === '0,0,0,0' && filled.lines === '0,0,0,255' &&
      filled.undo === history + 1 && await page.evaluate(() => paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(25, 18, 1, 1).data[3] === 0), filled);
    await page.locator('#fill-all-layers').uncheck(); await page.locator('#overlay').click({ position: { x: 25 * 4 + 2, y: 18 * 4 + 2 } }); await frame();
    const own = await page.evaluate(() => { const top = paintApp.doc.activeLayer.canvas.getContext('2d'); return [top.getImageData(25, 18, 1, 1).data[3], top.getImageData(55, 5, 1, 1).data[3]]; });
    await page.evaluate(() => paintApp.doc.undo());
    check('with All layers off the fill reads only the active layer', own.join() === '255,255', own);
  } finally {
    await page.evaluate(async initial => { await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
