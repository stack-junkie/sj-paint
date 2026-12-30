// Exercise the registry through its public commands, including worker-backed edits.
export async function verifySjDiscovery(page, check) {
  const original = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const menu = page.locator('[data-menu=sj]'), search = page.locator('#menu .sj-search input');
  const cancel = page.locator('#dialog-cancel'), apply = page.locator('#dialog [type=submit]');
  const open = async query => {
    await menu.click();
    await search.fill(query);
    await search.press('Enter');
    await page.locator('#dialog[open]').waitFor({ timeout: 3000 });
  };
  const seed = (size = 64) => page.evaluate(n => {
    const d = paintApp.doc;
    d.newDocument(n, n);
    d.begin('Fixture');
    const ctx = d.activeLayer.canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, n, n);
    ctx.fillStyle = '#336699'; ctx.fillRect(0, 0, n/2, n);
    d.commit();
  }, size);
  try {
    await seed();
    await menu.click();
    check('SJ tool search gets focus on open', await search.evaluate(el => el === document.activeElement));
    await search.fill('absent tool zzz');
    await search.press('Enter');
    check('an empty search cannot activate a hidden command', await page.locator('#menu button[data-command^=fx-]:visible').count() === 0 &&
      await page.locator('#menu [role=status]').textContent() === 'No matches' && await search.isVisible());
    await search.fill('greyscale');
    await search.press('ArrowDown');
    await page.keyboard.press('End');
    check('arrow navigation stays within visible matches', await page.evaluate(() => document.activeElement.dataset.command === 'fx-black-white'));
    await page.keyboard.press('Escape');
    check('Escape returns focus to SJ Paint tools', await menu.evaluate(el => el === document.activeElement));
    await menu.click();
    await page.locator('#menu select').selectOption({label:'Texture'});
    await search.fill('paper');
    check('category and text combine', await page.locator('#menu [data-command=fx-paper]').isVisible() &&
      !await page.locator('#menu [data-command=fx-invert]').isVisible());
    await page.locator('#menu [data-command=sj-customize]').click();
    const pins = page.locator('#dialog .sj-search input'), pin = page.locator('#dialog [name="bar.paper"]');
    await pins.fill('paper'); await pin.check();
    await pins.fill('color'); await pins.press('Enter');
    check('customization keeps hidden checkboxes while searching and Enter does not save', await pin.isChecked() && !await pin.isVisible() && await cancel.isVisible());
    await pins.focus(); await pins.press('Escape');
    check('canceling pin search leaves the bar intact', await page.locator('#sj-bar-items [data-action=fx-paper]').count() === 0 && !await cancel.isVisible());

    const previews = await page.evaluate(async () => {
      const { EFFECTS } = await import('/src/sj-effects.js');
      const before = paintApp.doc.serialize(), failures = [];
      for (const effect of EFFECTS) {
        const done = paintApp.actions['fx-' + effect.id]();
        const form = document.querySelector('#dialog[open] form');
        if (!form || !form.checkValidity() || !form.querySelector('#fx-after') ||
          !effect.params.every(p => {
            const el = form.elements.namedItem(p.name);
            return el && (p.type === 'check' ? el.checked === p.value : el.value === String(p.value));
          })) failures.push(effect.id);
        form.querySelector('#dialog-cancel').click();
        await done;
      }
      return { count: EFFECTS.length, failures, intact: JSON.stringify(before) === JSON.stringify(paintApp.doc.serialize()) };
    });
    check('all filter dialogs render valid controls and Cancel preserves the drawing', previews.count >= 77 && !previews.failures.length && previews.intact, previews);
    await open('replace color');
    await page.locator('#fx-before').click({position:{x:10,y:10}});
    check('Before samples the original source color', await page.locator('#dialog [name=from]').inputValue() === '#336699');
    await cancel.click();
    await open('twirl');
    const twirl = await page.locator('#fx-before').boundingBox();
    await page.mouse.click(twirl.x + twirl.width / 4, twirl.y + twirl.height * .75);
    const coords = await page.evaluate(() => ['cx','cy'].map(name => Number(document.querySelector('#dialog [name='+name+']').value)));
    check('Before places a distortion center', coords.join() === '25,75', coords);
    await cancel.click();

    await page.evaluate(() => paintApp.doc.setBackground(null));
    await open('color to alpha');
    await page.locator('#dialog [name=copyLayer]').check();
    await apply.click();
    const copy = await page.evaluate(() => {
      const d = paintApp.doc;
      const alpha = () => d.composite().getContext('2d').getImageData(45,10,1,1).data[3];
      const result = [d.layers.length,d.layers[0].visible,alpha()];
      d.undo();
      return [...result,d.layers.length,d.activeLayer.visible,alpha()];
    });
    check('filter copy shows transparent pixels and one Undo restores the original', copy.join() === '2,false,0,1,true,255', copy);
    await page.evaluate(() => {
      const d = paintApp.doc;
      d.setLayer(d.activeLayerId, {lockAlpha:true});
      const mask = new Uint8Array(d.width*d.height).fill(1);
      mask[10*d.width+10] = 0;
      d.selectMask(d.captureEditTarget(), mask);
    });
    await open('color to alpha');
    await apply.click();
    check('a masked selection respects the layer alpha lock', await page.evaluate(() =>
      paintApp.doc.selection.canvas.getContext('2d').getImageData(45,10,1,1).data[3] === 255));
    await page.evaluate(() => paintApp.doc.cancelSelection());
    await seed(512);
    await open('blur');
    await page.locator('#fx-zoom').click();
    const detail = await page.evaluate(() => {
      const before = document.querySelector('#fx-before'), shown = before.getBoundingClientRect();
      return { button: document.querySelector('#fx-zoom').textContent, width: before.width, height: before.height,
        shownWidth: shown.width, shownHeight: shown.height, changed: document.querySelector('#fx-after').toDataURL() !== before.toDataURL() };
    });
    check('actual pixel mode crops the original at native resolution', detail.button === 'Fit image' && detail.changed &&
      Math.abs(detail.width - detail.shownWidth) < .1 && Math.abs(detail.height - detail.shownHeight) < .1, detail);
    await cancel.click();
    await open('invert colors');
    await page.locator('#dialog input[data-for=amount]').fill('50');
    await apply.click();
    await page.locator('#dialog[open]').waitFor({state:'hidden',timeout:10000});
    const inverted = await page.evaluate(() => {
      const d = paintApp.doc;
      const pixel = () => d.activeLayer.canvas.getContext('2d').getImageData(1,1,1,1).data[0];
      const result = pixel();
      d.undo();
      return [result,pixel()];
    });
    check('the background worker commits one undoable edit', Math.abs(inverted[0]-127.5) < 1 && inverted[1] === 51, inverted);
    await open('invert colors');
    await page.locator('#fx-last').click();
    check('Use last settings restores the last applied strength', await page.locator('#dialog [name=amount]').inputValue() === '50');
    await page.locator('#fx-reset').click();
    const canceled = await page.evaluate(() => {
      const d = paintApp.doc, before = d.captureEditTarget();
      document.querySelector('#dialog form').requestSubmit();
      const busy = document.querySelector('#dialog form').getAttribute('aria-busy');
      document.querySelector('#dialog-cancel').click();
      return busy === 'true' && d.matchesEditTarget(before);
    });
    check('a worker-backed filter remains cancelable', canceled);
    await open('invert colors');
    await page.evaluate(() => {
      document.querySelector('#dialog form').requestSubmit();
      paintApp.doc.newDocument(512,512);
    });
    await page.waitForFunction(() => document.querySelector('.fx-status')?.textContent.includes('drawing changed'), null, {timeout:10000});
    check('a stale worker result cannot alter a replacement document', await page.evaluate(() => !paintApp.doc.dirty && paintApp.doc._undo.length === 0));
    await cancel.click();
  } finally {
    if (await cancel.isVisible()) await cancel.click();
    await page.evaluate(async initial => {
      await paintApp.doc.load(initial.project);
      Object.assign(paintApp.state, initial.state);
      paintApp.setZoom(initial.state.zoom);
    }, original);
  }
}
