// Crunch recorder: the sound crushing, the recorder dialog, the stamp and saving audio.
export async function verifySjCrunch(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const unit = await page.evaluate(async () => {
      const { crunch, waveformPeaks, drawPeaks, encodeWav, CRUNCH_SHAPES } = await import('/src/sj-crunch.js');
      const rate = 8000, tone = Float32Array.from({ length: rate }, (_, i) => .3 * Math.sin(i * 2 * Math.PI * 220 / rate));
      const clean = crunch(tone, rate, 0), full = crunch(tone, rate, 100), mid = crunch(tone, rate, 50), levels = values => new Set(Array.from(values, v => v.toFixed(4))).size;
      let held = 0; for (let i = 1; i < full.length; i++) if (full[i] === full[i - 1]) held++;
      const peaks = waveformPeaks(Float32Array.from([0, .5, -.9, .1, 0, 0, 2, 0]), 4), wav = encodeWav(Float32Array.from([0, 1, -1, 2]), 8000), view = new DataView(wav.buffer);
      const shapes = CRUNCH_SHAPES.map(([shape]) => { const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 60; const c = canvas.getContext('2d'); drawPeaks(c, waveformPeaks(full, 40), { shape, color: '#ff0000', width: 200, height: 60 });
        const data = c.getImageData(0, 0, 200, 60).data; let ink = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) ink++; return [shape, ink, [...data.slice((30 * 200 + 100) * 4, (30 * 200 + 100) * 4 + 3)].join()]; });
      return { same: clean.every((v, i) => v === tone[i]) && clean !== tone, peak: Math.max(...full), floor: Math.min(...full), fullLevels: levels(full), midLevels: levels(mid), toneLevels: levels(tone), held: held / full.length, untouched: tone[100] === .3 * Math.sin(100 * 2 * Math.PI * 220 / rate) || Math.abs(tone[100]) < 1,
        peaks: Array.from(peaks, v => +v.toFixed(2)).join(), header: String.fromCharCode(...wav.slice(0, 4), ...wav.slice(8, 12)), bytes: wav.length, rate: view.getUint32(24, true), data: [0, 1, 2, 3].map(i => view.getInt16(44 + i * 2, true)).join(), shapes };
    });
    check('crunch leaves a sound alone at 0 and at 100 clips it into a few held loudness steps', unit.same && Math.abs(unit.peak - .8) < 1e-6 && Math.abs(unit.floor + .8) < 1e-6 && unit.fullLevels <= 9 && unit.midLevels > unit.fullLevels && unit.toneLevels > 100 && unit.held > .9, unit);
    check('peaks, the WAV encoder and every stamp shape work', unit.peaks === '0.5,0.9,0,1' && unit.header === 'RIFFWAVE' && unit.bytes === 52 && unit.rate === 8000 && unit.data === '0,32767,-32767,32767' && unit.shapes.every(([, ink]) => ink > 200), unit);

    // The test runner has no microphone, so the browser's microphone call is replaced with a tone.
    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(400, 300); paintApp.setZoom(1); paintApp.state.primary = '#ff0000';
      window.__realGetUserMedia = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async constraints => { window.__asked = constraints;
        const audio = new AudioContext(), tone = audio.createOscillator(), out = audio.createMediaStreamDestination(); tone.frequency.value = 220; tone.connect(out); tone.start(); return out.stream; }; });
    const bar = await page.evaluate(() => { const b = document.querySelector('#sj-bar-items [data-action="crunch-recorder"]'); return b && b.getAttribute('aria-label'); });
    await page.locator('[data-menu="sj"]').click(); await frame();
    const listed = await page.evaluate(() => { const b = document.querySelector('#menu [data-command="crunch-recorder"]'); let h = b?.previousElementSibling; while (h && !h.classList.contains('menu-heading')) h = h.previousElementSibling; return h?.textContent; });
    await page.locator('#menu [data-command="crunch-recorder"]').click(); await frame();
    const opened = await page.evaluate(() => ({ title: document.querySelector('#dialog-title').textContent, stamp: document.querySelector('#dialog button[type=submit]').disabled, play: document.querySelector('#crunch-play').disabled, save: document.querySelector('#crunch-save').disabled,
      status: document.querySelector('#crunch-status').textContent, submit: document.querySelector('#dialog button[type=submit]').textContent }));
    check('Crunch recorder is in the SJ menu under Audio and on the default SJ bar, and opens with nothing to play or stamp', bar === 'Crunch recorder' && listed === 'Audio' && opened.title === 'Crunch recorder' && opened.stamp && opened.play && opened.save && /nothing/i.test(opened.status) && opened.submit === 'Stamp on picture', { bar, listed, opened });
    await page.locator('#crunch-record').click();
    await page.waitForFunction(() => document.querySelector('#crunch-record span').textContent === 'Stop', null, { timeout: 10000 });
    const recording = await page.evaluate(() => ({ status: document.querySelector('#crunch-status').textContent, audioOnly: JSON.stringify(window.__asked) }));
    await page.waitForTimeout(700);
    const live = await page.evaluate(() => { const c = document.querySelector('#crunch-view'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v); });
    await page.locator('#crunch-record').click();
    await page.waitForFunction(() => /Recorded/.test(document.querySelector('#crunch-status').textContent), null, { timeout: 10000 });
    const shape = () => page.evaluate(() => document.querySelector('#crunch-view').toDataURL());
    const recorded = await page.evaluate(() => ({ status: document.querySelector('#crunch-status').textContent, stamp: !document.querySelector('#dialog button[type=submit]').disabled, play: !document.querySelector('#crunch-play').disabled, save: !document.querySelector('#crunch-save').disabled,
      record: document.querySelector('#crunch-record span').textContent }));
    const loud = await shape();
    await page.locator('#crunch-amount').fill('0'); await frame();
    const soft = await shape();
    await page.locator('#crunch-shape').selectOption('blocks'); await frame();
    const blocks = await shape();
    check('recording asks for audio only, shows a live view, and a finished recording can be played, saved and stamped', recording.audioOnly === '{"audio":true}' && /Recording/.test(recording.status) && live && /Recorded \d+\.\d seconds/.test(recorded.status) && recorded.stamp && recorded.play && recorded.save && recorded.record === 'Record', { recording, live, recorded });
    check('the crunch slider and the shape choice redraw the sound shape', loud !== soft && soft !== blocks && await page.evaluate(() => document.querySelector('#crunch-amount-value').textContent) === '0');
    await page.locator('#crunch-amount').fill('80');
    await page.locator('#crunch-play').click(); await frame();
    const playing = await page.evaluate(() => document.querySelector('#crunch-play').textContent);
    await page.locator('#crunch-play').click(); await frame();
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#crunch-save').click()]);
    const { readFile } = await import('node:fs/promises'); const wav = await readFile(await file.path());
    check('Play turns into Stop while the sound plays, and Save audio saves a WAV file', playing === 'Stop' && await page.evaluate(() => document.querySelector('#crunch-play').textContent) === 'Play' && file.suggestedFilename() === 'Crunch recording.wav' &&
      wav.subarray(0, 4).toString() === 'RIFF' && wav.length > 2000, { playing, name: file.suggestedFilename(), bytes: wav.length });
    const undo = await page.evaluate(() => paintApp.doc.history.index);
    await page.locator('#dialog button[type=submit]').click(); await frame();
    const stamped = await page.evaluate(() => { const d = paintApp.doc, b = d.selection && d.getSelectionGeometry().bounds, c = d.composite().getContext('2d').getImageData(0, 0, d.width, d.height).data; let red = 0, other = 0;
      for (let i = 0; i < c.length; i += 4) if (c[i + 3]) { if (c[i] === 255 && c[i + 1] === 0 && c[i + 2] === 0) red++; else if (!(c[i] === 255 && c[i + 1] === 255 && c[i + 2] === 255)) other++; }
      return { closed: !document.querySelector('#dialog').open, bounds: b && [b.width, b.height], red, other, tool: paintApp.state.tool, undo: d.history.index }; });
    await page.evaluate(() => { paintApp.doc.deselect?.(); });
    check('Stamp on picture pastes the sound shape in Color 1 as a selection that can be moved', stamped.closed && stamped.bounds?.[0] === 320 && stamped.bounds[1] === 91 && stamped.red > 500 && stamped.other === 0 && stamped.tool === 'select', stamped);
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no device', 'NotFoundError'); }; });
    await page.evaluate(() => { void paintApp.actions['crunch-recorder'](); }); await page.locator('#crunch-record').click();
    await page.waitForFunction(() => /microphone/i.test(document.querySelector('#crunch-status').textContent), null, { timeout: 5000 });
    const missing = await page.evaluate(() => ({ status: document.querySelector('#crunch-status').textContent, stamp: document.querySelector('#dialog button[type=submit]').disabled }));
    await page.locator('#dialog-cancel').click(); await frame();
    check('without a microphone the recorder says so and stays usable', /No microphone was found/.test(missing.status) && missing.stamp, missing);
  } finally {
    if (await page.locator('#dialog[open]').count()) await page.locator('#dialog-cancel').click();
    await page.evaluate(async saved => { if (window.__realGetUserMedia) navigator.mediaDevices.getUserMedia = window.__realGetUserMedia; delete window.__realGetUserMedia; delete window.__asked;
      await paintApp.doc.load(saved.project); Object.assign(paintApp.state, saved.state); paintApp.setZoom(saved.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
