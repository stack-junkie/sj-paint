// Edits of the whole picture that a worker draws: the same pixels as on the page, one undo step, and nothing on cancel.
export async function verifyPictureEdits(page, check) {
  const result = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), { redrawInBackground } = await import('/src/redraw-job.js');
    const bytes = canvas => [...canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data].join();
    const shot = d => JSON.stringify([d.width, d.height, d.resolution, ...d.layers.flatMap(layer => [bytes(layer.canvas), layer.mask && bytes(layer.mask)])]);
    const make = () => {
      const d = new PaintDocument(61, 43); d.setResolution({ xDpi: 96, yDpi: 72 }); d.addLayer('Ink'); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = 'rgba(200,40,90,.4)'; c.beginPath(); c.arc(20, 15, 12, 0, 7); c.fill(); c.fillStyle = '#123456'; c.fillRect(40, 30, 15, 9); d.commit();
      d.selectRect(5, 6, 20, 20); d.addLayerMask(d.activeLayerId, { fromSelection: true }); d.addLayer('Empty'); d.selectLayer(d.layers[1].id); return d;
    };
    const edits = { right: (d, draw) => d.rotate(90, { draw }), left: (d, draw) => d.rotate(-90, { draw }), half: (d, draw) => d.rotate(180, { draw }), tilt: (d, draw) => d.rotate(17, { draw }),
      across: (d, draw) => d.flip(true, { draw }), down: (d, draw) => d.flip(false, { draw }), larger: (d, draw) => d.resize(83, 70, { scale: true, draw }), skewed: (d, draw) => d.resize(61, 43, { scale: true, skewX: 9, skewY: -7, draw }),
      blocks: (d, draw) => d.resize(122, 86, { scale: true, smooth: false, target: 'document', draw }), inverted: (d, draw) => d.invertColors({ draw }) };
    const wrong = [];
    for (const [name, edit] of Object.entries(edits)) {
      const here = make(), there = make(), first = shot(there), steps = there.history.labels.length;
      edit(here); const made = await edit(there, redrawInBackground);
      if (made !== true || shot(here) !== shot(there)) wrong.push(`${name}: other pixels`);
      if (there.history.labels.length !== steps + 1 || there._retainedSnapshotBytes().history !== here._retainedSnapshotBytes().history) wrong.push(`${name}: other history`);
      const after = shot(there); there.undo(); if (shot(there) !== first) wrong.push(`${name}: undo`); there.redo(); if (shot(there) !== after) wrong.push(`${name}: redo`);
    }
    // A cancel, and a drawing that changes meanwhile.
    const d = make(), before = shot(d), labels = d.history.labels.join(), stop = new AbortController(), revision = d.revision;
    const canceled = d.rotate(90, { draw: (job, surfaces) => redrawInBackground(job, surfaces, { signal: stop.signal }) }); stop.abort();
    const answer = await canceled, untouched = shot(d) === before && d.history.labels.join() === labels && d.revision === revision;
    let refused = ''; const late = d.flip(true, { draw: redrawInBackground }); d.fill(1, 1, '#00ff00'); const filled = shot(d);
    try { await late; } catch (error) { refused = error.message; }
    // An edit that changes nothing leaves the drawing as saved.
    const even = new PaintDocument(40, 40); even.markSaved(); await even.flip(true, { draw: redrawInBackground });
    // A worker that cannot start does not cost the edit.
    const { Worker } = window, alone = make(), same = make(); window.Worker = function () { return { postMessage() { setTimeout(() => this.onerror(new Event('error', { cancelable: true }))); }, terminate() {} }; };
    try { await alone.rotate(90, { draw: redrawInBackground }); } finally { window.Worker = Worker; } same.rotate(90);
    return { wrong, answer, untouched, refused, kept: shot(d) === filled, even: [even.dirty, even.history.labels.length], alone: shot(alone) === shot(same) };
  });
  check('a worker turns, flips, resizes and inverts to the same pixels and history as the page', result.wrong.length === 0, result.wrong);
  check('a canceled edit of the whole picture leaves the drawing as it was', result.answer === false && result.untouched, result);
  check('an edit of the whole picture stops when the drawing has changed by then', /changed/.test(result.refused) && result.kept, result);
  check('a flip that changes nothing on a worker adds no undo step and leaves the drawing saved', result.even[0] === false && result.even[1] === 0, result);
  check('the page draws the edit when a worker cannot', result.alone, result);

  // The command on a picture that is large enough for the worker.
  await page.evaluate(() => { const { doc } = window.paintApp; doc.newDocument(3400, 2600); doc.fill(5, 5, '#3366cc'); doc.begin('Ink'); doc.activeLayer.canvas.getContext('2d').fillRect(10, 20, 300, 200); doc.commit(); });
  const size = () => page.evaluate(() => { const { doc } = window.paintApp; return [doc.width, doc.height, doc.history.labels.length].join(); });
  const run = key => page.evaluate(async key => {
    const { doc, actions } = window.paintApp, edit = actions['rotate-right'](), panel = document.querySelector('.progress-dialog[open]');
    if (key) panel.dispatchEvent(new Event(key, { cancelable: true }));
    const shown = Boolean(panel), steps = doc.history.labels.length; await edit;
    return { shown, steps, left: document.querySelectorAll('.progress-dialog').length };
  }, key);
  const canceled = await run('cancel'), after = await size(), turned = await run(''), done = await size();
  await page.evaluate(() => window.paintApp.doc.undo()); const undone = await size();
  check('turning a large picture keeps other commands away, and Escape leaves it as it was', canceled.shown && canceled.left === 0 && after === '3400,2600,2', { canceled, after });
  check('turning a large picture is one undo step', turned.left === 0 && done === '2600,3400,3' && undone.startsWith('3400,2600'), { turned, done, undone });
  await page.evaluate(() => window.paintApp.doc.newDocument());
}
