// Color tags on layer and group rows: one of seven colors or none, saved in the project, no pixels touched.
export async function verifySjLayerTags(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const engine = await page.evaluate(async () => {
      const { LAYER_TAGS } = await import('/src/engine.js'), d = paintApp.doc, out = {};
      d.newDocument(20, 20); d.begin('base'); let c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, 20, 20); d.commit();
      const base = d.activeLayerId; d.addLayer(); const top = d.activeLayerId; d.begin('top'); c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ff8000'; c.fillRect(0, 0, 10, 20); d.commit();
      const layer = id => d.layers.find(item => item.id === id), pixels = () => [...d.composite().getContext('2d').getImageData(0, 0, 20, 20).data].join();
      out.ids = LAYER_TAGS.map(([id]) => id).join(); out.fresh = [layer(base).tag, layer(top).tag];
      const before = { picture: pixels(), canvas: layer(top).canvas, version: d._surfaceVersions.get(layer(top).canvas), steps: d._undo.length };
      d.setLayer(top, { tag: 'red' });
      out.set = [layer(top).tag, d._undo.length - before.steps, d.history.labels.at(-1), pixels() === before.picture, layer(top).canvas === before.canvas, d._surfaceVersions.get(layer(top).canvas) === before.version];
      d.setLayer(top, { tag: 'teal' }); d.setLayer(top, { tag: 5 }); out.ignored = [layer(top).tag, d._undo.length - before.steps];
      d.undo(); out.undone = [layer(top).tag, layer(top).canvas === before.canvas, pixels() === before.picture]; d.redo(); out.redone = [layer(top).tag, layer(top).canvas === before.canvas];
      d.setLayer(top, { tag: 'blue' }); d.setLayer(top, { tag: 'blue' }); out.same = d._undo.length - before.steps;
      d.setLayer(top, { tag: 'red' }); d.setLayer(base, { tag: 'green' });
      const copy = d.duplicateLayer(top); out.copied = [copy.tag, layer(top).tag]; d.undo();
      const saved = d.serialize(); out.stored = saved.layers.map(item => item.tag ?? null).join();
      const text = JSON.parse(await d.recoveryText()); out.recovery = text.layers.map(item => item.tag ?? null).join();
      // Merging keeps the tag of the layer that stays, the lower one.
      d.mergeDown(top); out.merged = [d.layers.length, d.layers[0].tag]; d.undo(); out.unmerged = [d.layers.length, layer(top).tag, layer(base).tag];
      // A layer moved into a group keeps its own tag, and the group has a tag of its own.
      const group = d.groupLayer(top); out.groupNew = group.tag;
      d.setGroup(group.id, { tag: 'purple' }); d.setGroup(group.id, { tag: 'nope' }); out.group = [d.group(group.id).tag, d.history.labels.at(-1)];
      d.moveLayer(base, 1); out.moved = [d.layers.map(item => item.group ? '*' : '-').join(''), layer(base).tag, layer(top).tag];
      d.undo(); d.setGroup(group.id, { tag: 'purple' });
      const withGroup = d.serialize(); out.groupStored = withGroup.groups[0].tag;
      d.setGroup(group.id, { tag: null }); out.groupCleared = [d.group(group.id).tag, 'tag' in d.serialize().groups[0]];
      const groupText = JSON.parse(await d.recoveryText()); out.groupRecovery = groupText.groups[0].tag ?? null;
      await d.load(withGroup); out.loaded = [d.layers.map(item => item.tag).join(), d.groups[0].tag, d.dirty];
      d.setLayer(top, { tag: null }); out.cleared = [layer(top).tag, 'tag' in d.serialize().layers[1]];
      const old = JSON.parse(JSON.stringify(withGroup)); for (const item of old.layers) delete item.tag; delete old.groups[0].tag;
      await d.load(old); out.old = [d.layers.map(item => item.tag).join(), d.groups[0].tag];
      const odd = JSON.parse(JSON.stringify(withGroup)); odd.layers[0].tag = 'teal'; odd.layers[1].tag = 7; odd.groups[0].tag = {};
      await d.load(odd); out.odd = [d.layers.map(item => item.tag).join(), d.groups[0].tag];
      await d.load(withGroup); d.setLayer(top, { tag: 'orange' }); const saved2 = d.serialize(); await d.load(saved2); out.again = d.layers.find(item => item.id === top).tag;
      d.newDocument(20, 20); out.fresh2 = d.layers.map(item => item.tag).join();
      return out;
    });
    check('seven tag colors, and a new layer has none', engine.ids === 'red,orange,yellow,green,blue,purple,gray' && engine.fresh.join() === ',', engine);
    check('setting a tag is one undo step that changes no pixels and copies no surface', engine.set.join() === 'red,1,Layer properties,true,true,true' && engine.ignored.join() === 'red,1' &&
      engine.undone.join() === ',true,true' && engine.redone.join() === 'red,true' && engine.same === 2, engine);
    check('duplicating a layer keeps its tag, and merging down keeps the lower layer tag', engine.copied.join() === 'red,red' && engine.merged.join() === '1,green' && engine.unmerged.join() === '2,red,green', engine);
    check('a layer keeps its tag when moved into a group, and a group has its own tag', engine.groupNew === null && engine.group.join() === 'purple,Group properties' && engine.moved.join() === '**,green,red', engine);
    check('projects and recovery copies store tags only where set, and load them back', engine.stored === 'green,red' && engine.recovery === 'green,red' && engine.groupStored === 'purple' && engine.groupCleared.join() === ',false' &&
      engine.groupRecovery === null && engine.loaded[0] === 'green,red' && engine.loaded[1] === 'purple' && engine.loaded[2] === false && engine.cleared.join() === ',false' && engine.again === 'orange' && engine.fresh2 === '', engine);
    check('older projects open without tags and an unknown tag value is ignored', engine.old.join('|') === ',|' && engine.odd.join('|') === ',|' , engine);

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(40, 30); d.setLayer(d.activeLayerId, { name: 'Lower' }); d.addLayer(); d.setLayer(d.activeLayerId, { name: 'Upper' }); d.groupLayer(); if (!paintApp.state.layers) paintApp.actions.layers(); });
    await frame();
    const rows = () => page.evaluate(() => [...document.querySelectorAll('#layer-list > *')].map(row => ({ tag: row.dataset.tag, label: row.querySelector('.layer-select, .group-name').getAttribute('aria-label'), bar: getComputedStyle(row, '::before').content })));
    const lower = page.locator('#layer-list .layer', { hasText: 'Lower' });
    await lower.click({ button: 'right' }); await frame();
    const menu = await page.evaluate(() => ({ visible: !document.querySelector('#menu').hidden, role: document.querySelector('#menu').getAttribute('role'),
      items: [...document.querySelectorAll('#menu [data-layer-tag]')].map(item => [item.dataset.layerTag, item.getAttribute('role'), item.getAttribute('aria-checked')].join(':')), focus: document.activeElement?.dataset.layerTag }));
    check('the row menu lists none and seven colors as a radio group and names the current one', menu.visible && menu.role === 'menu' && menu.items.length === 8 && menu.items[0] === ':menuitemradio:true' && menu.items[1] === 'red:menuitemradio:false', menu);
    const steps = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('#menu [data-layer-tag="green"]').click(); await frame();
    const tagged = await rows(), after = await page.evaluate(() => [paintApp.doc._undo.length, document.querySelector('#menu').hidden]);
    check('choosing a color tags the row, names it for screen readers and is one undo step', tagged.some(row => row.tag === 'green' && row.label === 'Select layer Lower, tag Green' && row.bar !== 'none') && after[0] - steps === 1 && after[1], { tagged, after });
    await page.locator('#layer-list .layer-group').click({ button: 'right' }); await frame();
    await page.locator('#menu [data-layer-tag="purple"]').click(); await frame();
    const groupRow = (await rows()).find(row => row.label?.startsWith('Group'));
    check('a group row can be tagged from its menu', groupRow?.tag === 'purple' && groupRow.label === 'Group 1, tag Purple', groupRow);
    await lower.locator('.layer-select').focus(); await page.keyboard.press('ContextMenu'); await frame();
    const keyboard = await page.evaluate(() => ({ visible: !document.querySelector('#menu').hidden, focus: document.activeElement?.dataset.layerTag }));
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await frame();
    const none = await page.evaluate(() => ({ closed: document.querySelector('#menu').hidden, tags: [...document.querySelectorAll('#layer-list > *')].map(row => row.dataset.tag).join() }));
    check('the row menu works from the keyboard', keyboard.visible && keyboard.focus === 'green' && none.closed && none.tags.split(',').includes('green') === false, { keyboard, none });
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    const shots = process.env.SJ_TAG_SHOTS;
    if (shots) {
      await page.evaluate(() => { const d = paintApp.doc; d.newDocument(60, 40); d.setLayer(d.activeLayerId, { name: 'Sketch', tag: 'gray' }); for (const [name, tag] of [['Flat colors', 'orange'], ['Lighting', 'yellow'], ['Shadows', 'blue']]) { d.addLayer(); d.setLayer(d.activeLayerId, { name, tag }); } d.addLayer(); d.setLayer(d.activeLayerId, { name: 'Untagged' }); d.setGroup(d.groupLayer().id, { tag: 'red' }); });
      const scale = Number(process.env.SJ_TAG_SCALE || 1); await page.setViewportSize({ width: 1364, height: 1000 }); await page.evaluate(() => { const d = paintApp.doc; d.selectLayer(d.layers.find(l => l.name === 'Untagged').id); d.setLayer(d.activeLayerId, { tag: 'yellow' }); }); await frame();
      for (const theme of ['dark', 'light']) {
        await page.evaluate(theme => { if (theme === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme; }, theme);
        await page.locator('#layer-list .layer', { hasText: 'Shadows' }).click({ button: 'right' }); await frame();
        await page.screenshot({ path: `${shots}/layer-tags-${theme}-${scale * 100}.png` });
        await page.keyboard.press('Escape');
      }
      await page.setViewportSize({ width: 1364, height: 820 });
    }
  } finally {
    await page.evaluate(() => { const menu = document.querySelector('#menu'); if (!menu.hidden) menu.hidden = true; });
    if (!initial.state.layers && await page.locator('#layers-panel').isVisible()) await page.locator('[data-action="layers"]').first().click();
    await page.evaluate(async initial => { await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    await frame();
  }
}
