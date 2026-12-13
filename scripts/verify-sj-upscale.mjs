// Simulated backend coverage for AI upscale. It does not run the model.
export async function verifySjUpscale(page, check) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
  try {
    await context.addInitScript(() => {
      const mock = window.__upscaleMock = { requests: [], cancels: [], mode: 'success', hold: null };
      const scaled = async request => {
        const bitmap = await createImageBitmap(new Blob([request.png], { type: 'image/png' }));
        const width = mock.mode === 'wrong-size' ? request.width : request.width * request.factor, height = request.height * request.factor;
        const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false; ctx.drawImage(bitmap, 0, 0, width, height);
        return { ok: true, value: { png: new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()), width: request.width * request.factor, height, factor: request.factor } };
      };
      window.paintDesktop = {
        setTitle: () => {},
        localAiSetup: async () => { throw new Error('The configured fixture must not install a runtime.'); },
        localAiStatus: async () => ({ ok: true, value: { features: { 'swin2sr-x2': { configured: true } },
          upscale: { bounds: { factors: [2, 4], maxSide: 4096, maxPixels: { 2: 1024 * 1024, 4: 512 * 512 }, maxPngBytes: 32 * 1024 * 1024 } } } }),
        localAiUpscale: request => {
          mock.requests.push({ id: request.id, width: request.width, height: request.height, factor: request.factor, bytes: request.png.length });
          if (mock.mode === 'failure') return Promise.resolve({ ok: false, error: { code: 'BACKEND_FAILED', message: 'Simulated upscale failed.' } });
          if (mock.mode === 'hold') return new Promise(resolve => { mock.hold = () => resolve({ ok: false, error: { code: 'ABORTED', message: 'Cancelled.' } }); });
          return scaled(request);
        },
        localAiCancel: async ({ id }) => { mock.cancels.push(id); mock.hold?.(); return { ok: true, value: { id, cancelled: true } }; },
      };
    });
    const editor = await context.newPage();
    await editor.goto(page.url()); await editor.waitForFunction(() => window.paintApp);
    const open = () => editor.evaluate(() => { window.paintApp.actions['ai-upscale']().catch(() => {}); });
    const setup = (width, height) => editor.evaluate(([w, h]) => {
      const { doc } = window.paintApp; doc.resize(w, h, { target: 'document' }); doc.addLayer();
      const ctx = doc.activeLayer.canvas.getContext('2d'); ctx.fillStyle = '#ff0000'; ctx.fillRect(2, 2, 4, 4); doc.commit?.();
      doc.addLayer();
      window.__upscaleMock.requests.length = 0;
      return { layers: doc.layers.length, index: doc.historyIndex ?? null };
    }, [width, height]);
    const state = () => editor.evaluate(() => {
      const { doc } = window.paintApp, pixel = (layer, x, y) => [...layer.canvas.getContext('2d').getImageData(x, y, 1, 1).data];
      return { width: doc.width, height: doc.height, layers: doc.layers.length, red: pixel(doc.layers[1], 8, 8), clear: pixel(doc.layers[1], 2, 2), top: pixel(doc.layers[2], 8, 8),
        requests: window.__upscaleMock.requests, cancels: window.__upscaleMock.cancels.length, dialog: !!document.querySelector('.sj-upscale-dialog'), toast: document.querySelector('.toast')?.textContent || '' };
    });

    const listed = await editor.evaluate(() => { document.querySelector('[data-menu="sj"]').click(); const item = [...document.querySelectorAll('.menu button')].find(button => button.textContent.includes('AI upscale')); const found = !!item; document.body.click(); return found; });
    check('The SJ menu lists AI upscale', listed, listed);

    await setup(40, 30); await open();
    await editor.waitForSelector('.sj-upscale-dialog');
    const options = await editor.$$eval('.sj-upscale-dialog option', items => items.map(item => [item.value, item.disabled, item.textContent]));
    check('The dialog offers 2x and 4x with the resulting size', options.length === 2 && options[0][2].includes('80 x 60') && options[1][2].includes('160 x 120') && !options[0][1] && !options[1][1], options);
    await editor.click('.sj-upscale-dialog [type="submit"]');
    await editor.waitForFunction(() => !document.querySelector('.sj-upscale-dialog'));
    let after = await state();
    check('2x upscale resizes every layer and keeps transparency', after.width === 80 && after.height === 60 && after.layers === 3 && after.red[0] === 255 && after.red[3] === 255 && after.clear[3] === 0 && after.top[3] === 0, after);
    check('Blank layers are not sent to the model', after.requests.length === 1 && after.requests.every(request => request.width === 40 && request.height === 30 && request.factor === 2), after.requests);
    await editor.evaluate(() => window.paintApp.doc.undo()); after = await state();
    check('One undo restores the original size and pixels', after.width === 40 && after.height === 30 && after.red[3] === 0 && after.clear[3] === 255, after);

    await editor.evaluate(() => { window.__upscaleMock.mode = 'wrong-size'; }); await open();
    await editor.waitForSelector('.sj-upscale-dialog'); await editor.selectOption('.sj-upscale-dialog select', '4'); await editor.click('.sj-upscale-dialog [type="submit"]');
    await editor.waitForFunction(() => !document.querySelector('.sj-upscale-dialog')); after = await state();
    check('A result of the wrong size leaves the picture unchanged', after.width === 40 && after.height === 30, after);

    await editor.evaluate(() => { window.__upscaleMock.mode = 'hold'; window.__upscaleMock.requests.length = 0; }); await open();
    await editor.waitForSelector('.sj-upscale-dialog'); await editor.click('.sj-upscale-dialog [type="submit"]');
    await editor.waitForFunction(() => window.__upscaleMock.requests.length === 1);
    await editor.click('.sj-upscale-dialog [data-cancel]');
    await editor.waitForFunction(() => !document.querySelector('.sj-upscale-dialog')); after = await state();
    check('Cancel stops the running request and leaves the picture unchanged', after.cancels === 1 && after.width === 40 && after.height === 30, after);

    await editor.evaluate(() => { window.__upscaleMock.mode = 'success'; window.paintApp.doc.resize(600, 600, { target: 'document' }); }); await open();
    await editor.waitForSelector('.sj-upscale-dialog');
    const large = await editor.$$eval('.sj-upscale-dialog option', items => items.map(item => item.disabled));
    check('4x is unavailable above its input limit', large[0] === false && large[1] === true, large);
    await editor.click('.sj-upscale-dialog [data-cancel]'); await editor.waitForFunction(() => !document.querySelector('.sj-upscale-dialog'));
    await editor.evaluate(() => { window.paintApp.doc.resize(1200, 1200, { target: 'document' }); window.__upscaleMock.requests.length = 0; });
    const refusal = await editor.evaluate(() => window.paintApp.actions['ai-upscale']().then(() => '', error => error.message));
    after = await state();
    check('A picture above every limit is refused with the limit and no request', /up to 1,048,576 pixels/.test(refusal) && after.requests.length === 0 && !after.dialog, { refusal, after });
  } finally { await context.close(); }
}
