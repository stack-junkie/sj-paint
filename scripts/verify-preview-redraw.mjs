// Shapes, curves, polygons, text, gradients and strokes redraw only what changed on screen. Every frame must still be what a
// full redraw gives, and what is accepted must be what was shown.
const SIZES = { ordinary: [900, 600], large: [17000, 420] }, ZOOMS = [.5, 1, 2];

export async function verifyPreviewRedraw(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve)))));
  await page.evaluate(() => {
    const screen = document.querySelector('#canvas'), { drawImage } = CanvasRenderingContext2D.prototype;
    const pixels = canvas => {
      // Reading the screen canvas itself would move it off the graphics card.
      const held = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }), ctx = held.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, held.width, held.height).data;
    };
    const differences = (a, b) => {
      let far = 0, most = 0;
      for (let i = 0; i < b.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3])); if (d > 4) far++; most = Math.max(most, d); }
      return { far, most, share: far / (b.length / 4) };
    };
    const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve))));
    let shown = null, sent = 0;
    window.previewCheck = {
      build([width, height]) {
        const { doc } = paintApp; doc.newDocument(width, height); let seed = 7;
        const next = n => (seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (seed >>> 8) % n);
        const fill = (canvas, alpha) => { const c = canvas.getContext('2d'); for (let i = 0; i < 160; i++) { c.fillStyle = `hsl(${next(360)} 70% 50% / ${alpha})`; c.fillRect(next(Math.min(width, 1800)), next(height), 20 + next(90), 10 + next(70)); } };
        fill(doc.activeLayer.canvas, 1);
        for (const settings of [{ opacity: .8 }, { blend: 'multiply' }, { lockAlpha: true }, { clip: true }, { blend: 'screen', opacity: .6 }]) { doc.addLayer(); fill(doc.activeLayer.canvas, .7); doc.setLayer(doc.activeLayerId, settings); }
        for (const index of [1, 3]) { doc.selectLayer(doc.layers[index].id); doc.selectRect(90 + index * 60, 80, 200, 180); doc.addLayerMask(doc.activeLayerId, { fromSelection: true }); doc.commitSelection(); }
      },
      /** Compare the frame on screen with the one that a change of the whole document brings. */
      async redraw() {
        await frame(); shown = pixels(screen); paintApp.doc.dispatchEvent(new Event('change')); await frame();
        return differences(shown, pixels(screen));
      },
      /** Compare the frame that redraw() saw last with the screen now, or the screen with a copy of the picture. */
      async accepted() { await frame(); return differences(shown, pixels(screen)); },
      async saved() {
        await frame(); const full = paintApp.doc.composite(), s = document.querySelector('#stage').getBoundingClientRect(), c = screen.getBoundingClientRect(), k = c.width / screen.width;
        const wanted = Object.assign(document.createElement('canvas'), { width: screen.width, height: screen.height }); wanted.getContext('2d').drawImage(full, Math.round((s.left - c.left) / k), Math.round((s.top - c.top) / k));
        return differences(pixels(screen), pixels(wanted));
      },
      /** Count the pixels that are sent from main memory to the screen canvas, in surfaces that were drawn on since they were last sent. */
      watch() {
        sent = 0; const written = new WeakSet();
        CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) {
          if (this.canvas === screen && written.has(source)) { written.delete(source); if (source.getContext('2d').getContextAttributes().willReadFrequently) sent += source.width * source.height; }
          written.add(this.canvas); return drawImage.call(this, source, ...rest);
        };
      },
      stop() { CanvasRenderingContext2D.prototype.drawImage = drawImage; return sent; },
    };
  });
  const at = (x, y) => page.evaluate(([x, y]) => { const s = document.querySelector('#stage').getBoundingClientRect(), z = paintApp.state.zoom; return [s.left + x * z, s.top + y * z]; }, [x, y]);
  const move = async (x, y, options) => page.mouse.move(...await at(x, y), options);
  const tool = (name, settings = {}) => page.evaluate(([name, settings]) => {
    const { state } = paintApp; const button = document.querySelector(`[data-tool="${name}"]`);
    // Brushes and SJ Paint tools are chosen in a menu.
    if (button) button.click(); else { document.querySelector('[data-tool="select"]').click(); state.tool = name; }
    Object.assign(state, { size: 14, opacity: 1, eraserOpacity: 1, outline: 'solid', fillStyle: 'none', primary: '#1040c0', secondary: '#e8a020' }, settings);
  }, [name, settings]);
  const layer = index => page.evaluate(index => paintApp.doc.selectLayer(paintApp.doc.layers[index].id), index);
  let during = [], allowed = 0;
  const step = async what => { during.push({ what, ...await page.evaluate(() => previewCheck.redraw()) }); };
  /** One gesture: what it shows in every frame, and then what it leaves. */
  async function finish(name, close) {
    await step('last'); await close(); await frames();
    const accepted = await page.evaluate(() => previewCheck.accepted()), shown = during; during = [];
    check(`Preview: every frame is a full redraw, ${name}`, shown.every(item => item.far === 0), shown.filter(item => item.most));
    check(`Preview: what is accepted is what was shown, ${name}`, accepted.share <= allowed, accepted);
  }
  const settle = () => page.evaluate(() => document.querySelector('[data-tool="select"]').click());

  try {
    for (const [size, dimensions] of Object.entries(SIZES)) for (const zoom of ZOOMS) {
      await page.evaluate(([dimensions, zoom]) => { previewCheck.build(dimensions); paintApp.setZoom(zoom); const v = document.querySelector('#viewport'); v.scrollLeft = v.scrollTop = 0; }, [dimensions, zoom]); await frames();
      // A large picture is drawn on a smaller surface, at the size of the screen, which smooths a few edges in another way.
      allowed = size === 'ordinary' ? 0 : zoom < 1 ? .02 : .002;
      for (const index of zoom === 1 ? [0, 2, 3, 4] : [3]) {
        await layer(index); const where = `${size} picture at ${zoom * 100}%, layer ${index + 1} of 6`;

        await tool('oval', { fillStyle: 'solid', size: 23 }); await move(120, 90); await page.mouse.down(); await step('down');
        for (const [x, y] of [[300, 240], [190, 130], [60, 30]]) { await move(x, y); await step(`drag to ${x}, ${y}`); }
        await page.keyboard.down('Shift'); await step('Shift down'); await page.keyboard.up('Shift'); await step('Shift up');
        await move(280, 200); await page.mouse.up(); await step('held for adjustment');
        for (const [from, to] of [[[200, 145], [230, 160]], [[310, 215], [345, 190]], [[247, 105 - 24 / zoom], [320, 130]]]) {
          await move(...from); await page.mouse.down(); await move(...to); await step(`adjust from ${from}`); await page.mouse.up(); await step('let go');
        }
        await page.evaluate(() => { const size = document.querySelector('#size'); size.value = 40; size.dispatchEvent(new Event('input', { bubbles: true })); }); await step('a wider outline');
        await finish(`oval, ${where}`, settle);
        await page.evaluate(() => paintApp.doc.undo()); await step('undo');

        await tool('text'); await page.mouse.click(...await at(130, 70)); await page.keyboard.type('Wavy fjord'); await step('typed');
        for (const key of ['Backspace', 'Enter', 'x', 'Backspace']) { await page.keyboard.press(key); await step(key); }
        await page.evaluate(() => document.querySelector('[data-action="underline"]').click()); await step('underlined');
        const edge = await page.locator('.text-frame-edge.top').boundingBox(); await page.mouse.move(edge.x + edge.width / 3, edge.y + edge.height / 2); await page.mouse.down(); await page.mouse.move(edge.x + edge.width / 3 + 40, edge.y + 30); await step('moved'); await page.mouse.up();
        const turn = await page.locator('.text-frame-rotate').boundingBox(); await page.mouse.move(turn.x + turn.width / 2, turn.y + turn.height / 2); await page.mouse.down(); await page.mouse.move(turn.x + 60, turn.y + 30); await step('turned'); await page.mouse.up();
        await finish(`text, ${where}`, settle);
      }
      await layer(zoom === 1 ? 2 : 3); const where = `${size} picture at ${zoom * 100}%`;
      for (const [shape, settings] of [['line', { size: 30 }], ['heart', { outline: 'crayon' }], ['cloud-callout', { fillStyle: 'watercolor', outline: 'oil' }], ['lightning', { opacity: .5, fillStyle: 'marker', outline: 'none' }], ['rectangle', { outline: 'sj-round-oval' }]]) {
        await tool(shape, settings); await move(110, 60); await page.mouse.down();
        for (const [x, y] of [[330, 260], [200, 170], [40, 190]]) { await move(x, y); await step(`drag to ${x}, ${y}`); }
        await page.mouse.up(); await finish(`${shape}, ${where}`, settle);
      }
      await tool('star5', { size: 20 }); await move(110, 60); await page.mouse.down(); await move(330, 260); await step('drag'); await page.keyboard.press('Escape'); await step('Escape'); await page.mouse.up();
      await move(110, 60); await page.mouse.down(); await move(330, 260); await page.mouse.up(); await step('held'); await page.keyboard.press('Escape'); await step('Escape while held');
      await finish(`a canceled star, ${where}`, settle);

      await tool('curve', { size: 12 }); await move(80, 200); await page.mouse.down(); await move(320, 180); await step('line'); await page.mouse.up(); await step('let go');
      await move(150, 20); await step('first bend'); await page.mouse.click(...await at(120, 30)); await step('first click'); await move(300, 320); await step('second bend'); await move(260, 60); await step('second bend moved');
      await finish(`curve, ${where}`, async () => { await page.mouse.down(); await page.mouse.up(); });

      await tool('polygon', { size: 12, fillStyle: 'solid' });
      for (const [x, y] of [[100, 60], [320, 80], [260, 240], [60, 220]]) { await move(x - 20, y + 25); await step(`hover near ${x}, ${y}`); await page.mouse.click(...await at(x, y)); await step(`corner ${x}, ${y}`); }
      await move(60, 220); await finish(`polygon, ${where}`, () => page.evaluate(() => document.querySelector('#overlay').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))));

      for (const [name, settings] of [['gradient', { opacity: .7 }], ['eraser', { size: 40 }], ['eraser', { size: 30, eraserOpacity: .4 }], ['pixel-pen', { size: 9, opacity: .6 }], ['brush', { size: 25, opacity: .6 }]]) for (const index of [2, 3]) {
        await layer(index); await tool(name, settings); await move(70, 90); await page.mouse.down(); await step('down');
        for (const [x, y] of [[160, 120], [240, 90], [320, 210]]) { await move(x, y, { steps: 3 }); await step(`to ${x}, ${y}`); }
        await finish(`${name}, ${where}, layer ${index + 1} of 6`, () => page.mouse.up());
      }
      await layer(3); await page.evaluate(() => { paintApp.doc.maskEditing = true; }); await tool('brush', { size: 40 }); await move(100, 120); await page.mouse.down(); await step('down'); await move(300, 160, { steps: 4 }); await step('stroke');
      await finish(`mask painting, ${where}`, () => page.mouse.up()); await page.evaluate(() => { paintApp.doc.maskEditing = false; });

      for (const index of [2, 4]) {
        await layer(index); await tool('select'); await page.evaluate(() => paintApp.doc.selectRect(150, 90, 160, 130)); await step('lifted'); await page.evaluate(() => document.querySelector('#overlay').focus());
        for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'Shift+ArrowLeft']) { await page.keyboard.press(key); await step(key); }
        await finish(`selection moved with the arrow keys, ${where}, layer ${index + 1} of 6`, () => page.evaluate(() => paintApp.doc.commitSelection()));
      }
      if (zoom === 1) { const saved = await page.evaluate(() => previewCheck.saved()); check(`Preview: the screen is the saved picture at the end, ${size}`, saved.far === 0, saved); }
    }

    // How much is sent to the screen follows the size of the change.
    await page.evaluate(() => { previewCheck.build([2000, 1500]); paintApp.setZoom(.5); }); await frames();
    const all = 2000 * 1500, small = async (name, work) => { await frames(); await page.evaluate(() => previewCheck.watch()); await work(); await frames(); const sent = await page.evaluate(() => previewCheck.stop()); check(`Preview: a small change sends little to the screen, ${name}`, sent < all * .3, sent / all); };
    for (const index of [0, 3]) {
      await layer(index); await tool('oval'); await small(`shape, layer ${index + 1} of 6`, async () => { await move(120, 90); await page.mouse.down(); await move(300, 240); await frames(); await page.mouse.up(); }); await settle();
      await tool('text'); await small(`text, layer ${index + 1} of 6`, async () => { await page.mouse.click(...await at(130, 70)); await page.keyboard.type('Wavy'); await frames(); }); await settle();
      for (const name of ['eraser', 'pixel-pen']) { await tool(name); await move(120, 90); await page.mouse.down(); await small(`${name}, layer ${index + 1} of 6`, () => move(220, 140, { steps: 2 })); await page.mouse.up(); }
      await tool('select'); await page.evaluate(() => paintApp.doc.selectRect(150, 90, 160, 130)); await page.evaluate(() => document.querySelector('#overlay').focus());
      await small(`arrow key, layer ${index + 1} of 6`, () => page.keyboard.press('ArrowRight')); await page.evaluate(() => paintApp.doc.commitSelection());
    }
  } finally {
    await page.mouse.up();
    await page.evaluate(async initial => {
      const { doc, state } = paintApp; previewCheck.stop(); delete window.previewCheck; doc.maskEditing = false; doc.cancel(); await doc.load(initial.project); Object.assign(state, initial.state); paintApp.setZoom(initial.state.zoom);
    }, initial);
    await frames();
  }
}
