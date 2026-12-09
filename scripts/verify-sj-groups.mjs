// Layer groups: flat folders of neighbouring layers with their own visibility and opacity.
export async function verifySjGroups(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const engine = await page.evaluate(async () => {
      const d = paintApp.doc, shown = (x, y) => [...d.composite().getContext('2d').getImageData(x, y, 1, 1).data].join(), out = {};
      const order = () => d.layers.map(layer => `${layer.name}${layer.group ? '*' : ''}`).join(' ');
      d.newDocument(40, 10); d.setBackground(null);
      const strip = (name, color, x) => { if (name !== 'A') d.addLayer(); d.setLayer(d.activeLayerId, { name }); d.begin(name); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, 0, 10, 10); d.commit(); return d.activeLayerId; };
      const a = strip('A', '#ff0000', 0), b = strip('B', '#00ff00', 10), c = strip('C', '#0000ff', 20), e = strip('D', '#000000', 30);
      const group = d.groupLayer(b); out.made = [group.name, d.history.labels.at(-1), d.groupLayer(b), order()];
      // C sits just above the group, so moving it down takes it into the group instead of past it.
      d.moveLayer(c, -1); out.joined = order(); d.moveLayer(c, -1); out.swapped = order(); d.moveLayer(c, -1); out.left = order(); d.undo(); d.undo();
      d.setGroup(group.id, { visible: false }); out.hidden = [shown(15, 5), shown(25, 5), shown(5, 5), shown(35, 5)];
      d.setGroup(group.id, { visible: true, opacity: .5, name: 'Pair' }); out.faded = [shown(15, 5), shown(25, 5), shown(5, 5), d.layers.find(layer => layer.id === b).opacity];
      d.selectLayer(b); const added = d.addLayer(); out.inherits = added.group === group.id; d.undo();
      d.selectLayer(c); const copy = d.duplicateLayer(); out.copied = [copy.group === group.id, order()]; d.undo();
      const saved = d.serialize(); out.saved = [saved.groups?.length, saved.layers.filter(layer => layer.group).length];
      d.deleteLayer(b); d.deleteLayer(c); out.pruned = d.groups.length; d.undo(); d.undo(); out.restored = [d.groups.length, d.groups[0].name];
      d.ungroup(group.id); out.ungrouped = [d.groups.length, order(), shown(15, 5)]; d.undo();
      await d.load(saved); out.loaded = [d.groups.length, d.groups[0].name, d.groups[0].opacity, order(), shown(15, 5), d.dirty];
      const broken = []; for (const change of [data => { data.layers[0].group = data.groups[0].id; delete data.layers[1].group; }, data => { data.layers[1].group = 'missing'; }, data => { data.groups.push({ id: 'empty', name: 'Empty', visible: true, opacity: 1 }); }]) {
        const data = JSON.parse(JSON.stringify(saved)); change(data); try { await d.load(data); broken.push(''); } catch (error) { broken.push(error.message); } }
      out.broken = broken;
      return out;
    });
    check('a layer goes into a new group, and moving a layer across a group edge moves it in or out', engine.made[0] === 'Group 1' && engine.made[1] === 'Group layer' && engine.made[2] === null && engine.made[3] === 'A B* C D' &&
      engine.joined === 'A B* C* D' && engine.swapped === 'A C* B* D' && engine.left === 'A C B* D', engine);
    check('a group hides or fades its layers without changing their own settings', engine.hidden.join(' ') === '0,0,0,0 0,0,0,0 255,0,0,255 0,0,0,255' && engine.faded[0] === '0,255,0,128' && engine.faded[1] === '0,0,255,128' &&
      engine.faded[2] === '255,0,0,255' && engine.faded[3] === 1, engine);
    check('new and duplicated layers stay in the group, empty groups are removed, and undo brings them back', engine.inherits && engine.copied[0] && engine.copied[1] === 'A B* C* C copy* D' && engine.pruned === 0 &&
      engine.restored.join() === '1,Pair' && engine.ungrouped.join(' ') === '0 A B C D 0,255,0,255', engine);
    check('projects keep groups and refuse groups that are split, missing or empty', engine.saved.join() === '1,2' && engine.loaded.join(' ') === '1 Pair 0.5 A B* C* D 0,255,0,128 false' && engine.broken.every(Boolean), engine);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(40, 30); d.setLayer(d.activeLayerId, { name: 'Lower' }); d.addLayer(); d.setLayer(d.activeLayerId, { name: 'Upper' }); if (!paintApp.state.layers) paintApp.actions.layers(); });
    await frame();
    await page.locator('[data-action="group-layer"]').click(); await frame();
    const made = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#layer-list > *')].map(row => row.className.split(' ')[0] + ':' + (row.querySelector('.group-name, .layer-select span')?.textContent ?? '')),
      badge: document.querySelectorAll('#layer-list .layer-group .sj-badge').length, grouped: document.querySelectorAll('#layer-list .layer.grouped').length }));
    const order = () => page.evaluate(() => paintApp.doc.layers.map(layer => `${layer.name}${layer.group ? '*' : ''}`).join(' '));
    await page.locator('#layer-list [data-layer-select]').nth(1).click(); await page.locator('[data-action="layer-up"]').click(); await frame();
    const joined = await order();
    await page.locator('[data-action="layer-up"]').click(); await page.locator('[data-action="layer-up"]').click(); await frame();
    const out = await order();
    await page.evaluate(() => { paintApp.doc.undo(); paintApp.doc.undo(); }); await frame();
    check('Group in the Layers panel makes an SJ labeled group row, and the move buttons carry layers in and out', made.rows.join(' ') === 'layer-group:Group 1 layer:Upper layer:Lower' && made.badge === 1 && made.grouped === 1 && joined === 'Lower* Upper*' && out === 'Upper* Lower', { made, joined, out });
    await page.locator('#layer-list .group-fold').click(); await frame();
    const folded = await page.evaluate(() => ({ hidden: [...document.querySelectorAll('#layer-list .layer')].map(row => row.hidden), expanded: document.querySelector('#layer-list .group-fold').getAttribute('aria-expanded'), steps: paintApp.doc.history.index }));
    await page.locator('#layer-list .group-fold').click();
    await page.locator('#layer-list .layer-group .layer-eye').click(); await frame();
    const eye = await page.evaluate(() => ({ visible: paintApp.doc.groups[0].visible, pressed: document.querySelector('#layer-list .layer-group .layer-eye').getAttribute('aria-pressed') }));
    await page.locator('#layer-list .group-opacity').fill('40'); await page.locator('#layer-list .group-opacity').dispatchEvent('change'); await frame();
    await page.locator('#layer-list .group-name').click(); await page.locator('#dialog input[name="name"]').fill('Sky'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const edited = await page.evaluate(() => ({ ...paintApp.doc.groups[0], id: '', shown: document.querySelector('#layer-list .group-name').textContent }));
    await page.locator('#layer-list .group-remove').click(); await frame();
    const removed = await page.evaluate(() => ({ groups: paintApp.doc.groups.length, rows: document.querySelectorAll('#layer-list .layer-group').length, layers: paintApp.doc.layers.length }));
    check('a group row folds its layers away and sets the group\'s visibility, opacity and name, and Ungroup keeps the layers', folded.hidden.join() === 'true,true' && folded.expanded === 'false' && eye.visible === false && eye.pressed === 'false' &&
      edited.opacity === .4 && edited.name === 'Sky' && edited.shown === 'Sky' && removed.groups === 0 && removed.rows === 0 && removed.layers === 2, { folded, eye, edited, removed });
  } finally {
    await page.evaluate(async saved => { if (paintApp.state.layers && !saved.state.layers) paintApp.actions.layers(); await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    await frame();
  }
}
