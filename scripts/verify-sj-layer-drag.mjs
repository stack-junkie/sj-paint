// Layers: drag a layer row to reorder it, into and out of groups.
export async function verifySjLayerDrag(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const order = () => page.evaluate(() => paintApp.doc.layers.map(layer => layer.name + (layer.group ? '*' : '')).join());
  const rowBox = name => page.evaluate(name => { const d = paintApp.doc, id = d.layers.find(layer => layer.name === name).id, r = document.querySelector(`#layer-list [data-layer="${CSS.escape(id)}"] .layer-select`).getBoundingClientRect(); return { x: r.x + r.width / 2, top: r.top, bottom: r.bottom, mid: r.top + r.height / 2 }; }, name);
  const drag = async (name, toY, { drop = true } = {}) => { const from = await rowBox(name); await page.mouse.move(from.x, from.mid); await page.mouse.down(); await page.mouse.move(from.x, (from.mid + toY) / 2, { steps: 4 }); await page.mouse.move(from.x, toY, { steps: 4 }); if (drop) { await page.mouse.up(); await frame(); } };
  // The layer list scrolls. A taller window keeps the four test rows in view so a drag can reach each of them.
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: viewport.height + 120 });
  try {
    const engine = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js');
      const d = new PaintDocument(8, 8); d.setLayer(d.activeLayerId, { name: 'A' });
      for (const name of ['B', 'C', 'D']) d.addLayer(name);
      const id = name => d.layers.find(layer => layer.name === name).id, names = () => d.layers.map(layer => layer.name + (layer.group ? '*' : '')).join();
      const steps = d._undo.length;
      d.placeLayer(id('A'), id('C')); const moved = names();
      d.placeLayer(id('A'), id('C')); const same = d._undo.length === steps + 1;
      d.placeLayer(id('D'), null); const bottom = names();
      d.groupLayer(id('B')); const group = d.layers.find(layer => layer.name === 'B').group;
      d.placeLayer(id('D'), id('B'), group); const joined = names();
      d.placeLayer(id('A'), id('B')); const between = names();
      d.placeLayer(id('A'), id('C'), group); const refused = names();
      d.undo(); const undone = names();
      return { moved, same, bottom, joined, between, refused, undone };
    });
    check('placeLayer moves a layer above a named layer or to the bottom, as one undo step, and ignores a move to the same place', engine.moved === 'B,C,A,D' && engine.same && engine.bottom === 'D,B,C,A', engine);
    check('placeLayer keeps groups together: a layer joins a group beside or inside it, and a group is refused away from its layers', engine.joined === 'B*,D*,C,A' && engine.between === 'B*,A*,D*,C' && engine.refused === 'B*,D*,C,A' && engine.undone === 'B*,A*,D*,C', engine);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(40, 30); d.setLayer(d.activeLayerId, { name: 'A' }); for (const name of ['B', 'C', 'D']) d.addLayer(name); if (!paintApp.state.layers) paintApp.actions.layers(); });
    await frame();
    const top = await rowBox('D'), low = await rowBox('A');
    await drag('A', top.top - 3, { drop: false });
    const marked = await page.evaluate(() => ({ before: document.querySelector('#layer-list .drop-before')?.textContent ?? null, dragging: document.querySelectorAll('#layer-list .dragging').length }));
    await page.mouse.up(); await frame();
    const toTop = await order(), marks = await page.locator('#layer-list .drop-before,#layer-list .drop-after,#layer-list .dragging').count();
    check('dragging a layer row shows where it will land and drops it there', marked.before === 'D' && marked.dragging === 1 && toTop === 'B,C,D,A' && marks === 0, { marked, toTop, marks });
    await drag('D', low.bottom + 20);
    const toBottom = await order();
    await page.keyboard.press('Control+z'); await frame();
    const undone = await order();
    check('a layer dragged past the last row goes to the bottom, and the move is one undo step', toBottom === 'D,B,C,A' && undone === 'B,C,D,A', { toBottom, undone });
    const b = await rowBox('B');
    await drag('A', b.mid - 2, { drop: false }); await page.keyboard.press('Escape'); await page.mouse.up(); await frame();
    const escaped = await order();
    await page.evaluate(() => { const d = paintApp.doc; d.groupLayer(d.layers.find(layer => layer.name === 'C').id); }); await frame();
    await page.evaluate(() => document.querySelector('#layer-list').lastElementChild.scrollIntoView({ block: 'nearest' })); await frame();
    const header = await page.evaluate(() => { const r = document.querySelector('#layer-list .layer-group').getBoundingClientRect(); return r.bottom; });
    await drag('B', header + 4, { drop: false });
    await page.mouse.up(); await frame();
    const grouped = await order();
    const tag = await page.evaluate(() => getComputedStyle(document.querySelector('#layer-list .layer.active .layer-select span'), '::after').content);
    check('Escape cancels a drag, and dropping right under a group header puts the layer in that group', escaped === 'B,C,D,A' && grouped === 'C*,B*,D,A', { escaped, grouped });
    check('the active layer row carries a visible tag', /Painting here/.test(tag), tag);
    const row = page.locator('#layer-list .layer.active'), eye = row.locator('.layer-eye');
    const rename = page.getByRole('dialog', { name: 'Rename layer', exact: true });
    await eye.dblclick(); await frame();
    check('Double-clicking visibility toggles twice without renaming', await eye.getAttribute('aria-pressed') === 'true' && !await rename.isVisible());
    await row.locator('canvas').dblclick(); await frame();
    check('Double-clicking a layer thumbnail does not rename it', !await rename.isVisible());
    const label = row.locator('.layer-select span');
    const bounds = await label.boundingBox();
    await page.mouse.dblclick(bounds.x + 8, bounds.y + bounds.height - 6); await frame();
    check('Double-clicking Painting here does not rename the layer', !await rename.isVisible());
    const name = page.locator('#layer-list .layer:not(.active) .layer-name').first();
    const text = await name.textContent(), at = await name.boundingBox();
    await page.mouse.click(at.x + 3, at.y + at.height / 2); await frame();
    check('A single click on a layer name selects it without renaming', !await rename.isVisible() && await row.locator('.layer-name').textContent() === text);
    await page.mouse.dblclick(at.x + 3, at.y + at.height / 2); await frame();
    check('Double-clicking the name opens Rename for that layer', await rename.isVisible() && await rename.locator('[name="name"]').inputValue() === text);
    await page.keyboard.press('Escape'); await frame();
  } finally {
    await page.mouse.up();
    await page.setViewportSize(viewport);
    await page.evaluate(async ({ project, state }) => { await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.doc.markSaved(); }, initial);
  }
}
