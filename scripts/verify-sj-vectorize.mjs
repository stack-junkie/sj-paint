// Vectorize to SVG: the tracer, the dialog and the exported file.
import { readFile } from 'node:fs/promises';
export async function verifySjVectorize(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  // Draw the SVG back to pixels and sample it.
  const render = (svg, points) => page.evaluate(async ([text, samples]) => {
    const img = new Image(); img.src = `data:image/svg+xml,${encodeURIComponent(text)}`; await img.decode();
    const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const c = canvas.getContext('2d'); c.drawImage(img, 0, 0);
    return { size: [canvas.width, canvas.height], pixels: samples.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data]) };
  }, [svg, points]);
  try {
    const unit = await page.evaluate(async () => {
      const { traceSvg } = await import('/src/sj-vectorize.js');
      const width = 60, height = 40, data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const inside = x >= 10 && x < 30 && y >= 10 && y < 30, speck = x === 45 && y === 20;
        data.set(inside ? [255, 0, 0, 255] : speck ? [0, 0, 255, 255] : x >= 40 ? [0, 0, 0, 0] : [255, 255, 255, 255], (y * width + x) * 4);
      }
      const image = { width, height, data };
      return { svg: traceSvg(image, { colors: 4, specks: 8, smoothing: 1 }), again: traceSvg(image, { colors: 4, specks: 8, smoothing: 1 }), kept: traceSvg(image, { colors: 4, specks: 0, smoothing: 1 }), untouched: data[3] === 255 && data[(20 * width + 50) * 4 + 3] === 0 };
    });
    const drawn = await render(unit.svg, [[20, 20], [5, 5], [50, 20], [45, 20]]), kept = await render(unit.kept, [[45, 20]]);
    check('tracing gives a valid SVG at the picture size with no scripts or links', /^<svg width="60" height="40" viewBox="0 0 60 40" version="1.1" xmlns="http:\/\/www.w3.org\/2000\/svg" ?>/.test(unit.svg) && unit.svg.endsWith('</svg>') &&
      !/<script|href=|desc=/.test(unit.svg) && drawn.size.join() === '60,40', unit.svg.slice(0, 160));
    check('traced shapes keep their colors and transparent areas stay empty', drawn.pixels[0].join() === '255,0,0,255' && drawn.pixels[1].join() === '255,255,255,255' && drawn.pixels[2][3] === 0 && !/opacity="0"/.test(unit.svg), drawn.pixels);
    check('tracing is repeatable and does not change the source pixels', unit.svg === unit.again && unit.untouched);
    check('the speck setting drops small shapes and zero keeps them', drawn.pixels[3][3] === 0 && kept.pixels[0][2] > 200 && kept.pixels[0][3] > 200, { dropped: drawn.pixels[3], kept: kept.pixels[0] });

    await page.evaluate(() => { const d = paintApp.doc; d.newDocument(80, 60); paintApp.setZoom(1); d.begin('Test art'); const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, 80, 60); c.fillStyle = '#0000ff'; c.fillRect(20, 10, 30, 30); d.commit(); });
    await frame();
    await page.locator('[data-menu="sj"]').click(); const button = await page.evaluate(() => { const b = document.querySelector('#menu [data-command="vectorize"]'); return b && [b.textContent.trim(), b.querySelector('.menu-glyph svg').getBoundingClientRect().width]; }); await page.keyboard.press('Escape');
    check('Vectorize to SVG has a labeled icon in the SJ menu', button?.[0] === 'Vectorize to SVG' && button[1] === 16, button);
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"vectorize\"]').click(); await frame();
    const opened = await page.evaluate(async () => { const img = document.querySelector('#vector-after'); await img.decode();
      return { title: document.querySelector('#dialog-title').textContent, target: document.querySelector('.fx-target').textContent, submit: document.querySelector('#dialog button[type="submit"]').textContent,
        size: [img.width, img.height], natural: [img.naturalWidth, img.naturalHeight], count: document.querySelector('#vector-count').textContent }; });
    check('the dialog opens with a traced preview and a shape count', opened.title === 'Vectorize to SVG' && /whole picture/.test(opened.target) && opened.submit === 'Save SVG' && opened.size.join() === '80,60' &&
      opened.natural.join() === '80,60' && /^After, [1-9]\d* shapes$/.test(opened.count), opened);
    await page.locator('#dialog-cancel').click(); await frame();
    const history = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"vectorize\"]').click(); await frame();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#dialog button[type="submit"]').click()]);
    const saved = await readFile(await download.path(), 'utf8'), file = await render(saved, [[30, 20], [5, 5]]);
    check('Save SVG exports the traced picture as an .svg file and leaves the drawing and history alone', download.suggestedFilename() === 'Untitled.svg' && file.size.join() === '80,60' &&
      file.pixels[0].join() === '0,0,255,255' && file.pixels[1].join() === '255,255,255,255' && await page.evaluate(count => paintApp.doc._undo.length === count, history),
      { name: download.suggestedFilename(), pixels: file.pixels });

    await page.evaluate(() => paintApp.doc.selectRect(20, 10, 30, 30)); await frame();
    await page.locator('[data-menu=\"sj\"]').click(); await page.locator('#menu [data-command=\"vectorize\"]').click(); await frame();
    const selected = await page.evaluate(async () => { const img = document.querySelector('#vector-after'); await img.decode();
      return { target: document.querySelector('.fx-target').textContent, natural: [img.naturalWidth, img.naturalHeight], stillSelected: !!paintApp.doc.selection }; });
    check('with a selection the dialog traces only the selection and keeps it selected', /selection/.test(selected.target) && selected.natural.join() === '30,30' && selected.stillSelected, selected);
    await page.locator('#dialog-cancel').click(); await frame();
  } finally {
    if (await page.locator('#dialog[open]').count()) await page.locator('#dialog-cancel').click();
    await page.evaluate(async initial => { await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
