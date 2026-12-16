// Full-size filter smoke test. Run separately so slower machines can opt into all 77 worker jobs.
export async function verifySjWorker(page, check) {
  const effects = await page.evaluate(async () => {
    const { EFFECTS } = await import('/src/sj-effects.js');
    const d = paintApp.doc;
    d.newDocument(1152,648);
    d.begin('Filter test pattern');
    const ctx = d.activeLayer.canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0,0,1152,648);
    gradient.addColorStop(0,'white');
    gradient.addColorStop(.25,'red');
    gradient.addColorStop(.65,'#215184');
    gradient.addColorStop(1,'black');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,1152,648);
    ctx.clearRect(130,70,280,160);
    ctx.fillStyle = 'rgba(210,100,70,.55)';
    ctx.fillRect(280,140,500,370);
    ctx.fillStyle = 'black';
    ctx.fillRect(40, 40, 1, 1);
    d.commit();
    d.markSaved();
    return EFFECTS.map(fx => fx.id);
  });
  for (const id of effects) {
    const result = await page.evaluate(async id => {
      const d = paintApp.doc;
      const pixels = () => d.activeLayer.canvas.getContext('2d').getImageData(0,0,d.width,d.height).data;
      const original = pixels(), history = d._undo.length;
      const pending = paintApp.actions['fx-' + id]();
      const form = document.querySelector('#dialog[open] form');
      // Neutral controls need a deliberate change to exercise the full undo path.
      const adjustment = {
        brightness: 'brightness', exposure: 'ev', levels: 'black', curves: 'midtones',
        'shadows-highlights': 'shadows', hue: 'hue', temperature: 'temperature',
        vibrance: 'strength', 'color-balance': 'red', 'channel-mixer': 'green', 'selective-color': 'red',
      }[id];
      if (adjustment) {
        const control = form.elements.namedItem(adjustment);
        control.valueAsNumber += 10;
        control.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const start = performance.now();
      form.requestSubmit();
      const worker = form.getAttribute('aria-busy') === 'true';
      while (form.closest('dialog[open]') && form.getAttribute('aria-busy') === 'true' && performance.now()-start < 30000)
        await new Promise(resolve => setTimeout(resolve, 20));
      const error = form.closest('dialog[open]') && (form.querySelector('.fx-status').textContent || 'Apply did not finish');
      if (error) form.querySelector('#dialog-cancel').click();
      await pending;
      const elapsed = Math.round(performance.now() - start);
      const steps = d._undo.length - history;
      const changed = d.dirty;
      if (steps === 1) d.undo();
      const restored = pixels();
      return {worker, error, elapsed, steps, changed, restored: !d.dirty && original.every((v,i) => v === restored[i])};
    }, id);
    check(id + ' applies at full size and returns to the saved pixels', result.worker && !result.error &&
      result.changed && result.steps === 1 && result.restored, result);
  }
}
