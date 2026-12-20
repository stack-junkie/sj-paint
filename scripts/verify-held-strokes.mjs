// Strokes on a picture larger than a tile of their surfaces: what they allocate, and what their edit gives back.
export async function verifyHeldStrokes(page, check) {
  const cost = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), { createStroke } = await import('/src/brushes.js'), { createEraserStroke } = await import('/src/eraser.js'), { createPixelStroke } = await import('/src/sj-pixel.js'), { createSjStroke, SJ_BRUSHES } = await import('/src/sj-brushes.js');
    const WIDTH = 2400, HEIGHT = 1800, sj = id => (c, options) => createSjStroke(c, SJ_BRUSHES.find(brush => brush.id === id), options);
    const makers = {
      pencil: (c, options) => createStroke(c, 'pencil', options), watercolor: (c, options) => createStroke(c, 'watercolor', options),
      ...Object.fromEntries(['ink-pen', 'charcoal', 'mark-wet', 'sponge-sea', 'replace', 'smudge', 'oil-round', 'photo-burn'].map(id => [id, sj(id)])),
      eraser: (c, options) => createEraserStroke(c, options), 'half eraser': (c, options) => createEraserStroke(c, { ...options, opacity: .5 }), 'color eraser': (c, options) => createEraserStroke(c, { ...options, mode: 'replace', primary: '#30a040' }), 'pixel pen': (c, options) => createPixelStroke(c, options),
    };
    const found = {}, { createElement } = document, Plain = globalThis.OffscreenCanvas;
    for (const [name, make] of Object.entries(makers)) for (const maskEditing of [false, true]) {
      const d = new PaintDocument(WIDTH, HEIGHT), c = d.activeLayer.canvas.getContext('2d'); d.begin('Ink'); c.fillStyle = '#30a040'; c.fillRect(0, 0, WIDTH, HEIGHT); c.fillStyle = '#2050c0'; for (let x = 1020; x < 1200; x += 40) c.fillRect(x, 700, 20, 300); d.commit();
      if (maskEditing) { d.addLayerMask(); d.maskEditing = true; }
      const made = new Set();
      document.createElement = function (tag, ...args) { const element = createElement.call(this, tag, ...args); if (String(tag).toLowerCase() === 'canvas') made.add(element); return element; };
      globalThis.OffscreenCanvas = class extends Plain { constructor(...args) { super(...args); made.add(this); } };
      let held = 0, changed = false;
      try {
        const kept = d.beginStroke('Stroke'), stroke = make(d.paintCanvas.getContext('2d'), { kept, batch: true, size: 30, color: '#c03070', seed: 'cost' });
        for (let x = 0; x <= 200; x += 8) { stroke.move(1000 + x, 800 + x / 3, .5, x * 4); stroke.flush?.(); }
        for (const canvas of made) held += canvas.width * canvas.height;
        stroke.end(); const steps = d._undo.length; d.commit(); changed = d._undo.length === steps + 1;
      } finally { document.createElement = createElement; globalThis.OffscreenCanvas = Plain; }
      found[`${name}${maskEditing ? ', mask' : ''}`] = { share: Math.round(held / (WIDTH * HEIGHT) * 100) / 100, whole: [...made].some(canvas => canvas.width * canvas.height >= WIDTH * HEIGHT), changed };
    }
    return found;
  });
  // The strokes cover an area of about 240 by 110 pixels, which lies in at most four tiles. A whole copy of the layer would be a share of 1.
  check('a stroke allocates no surface of the size of the picture, on a layer or a mask', Object.values(cost).every(item => !item.whole && item.share < .9), cost);

  const ready = await page.evaluate(async () => {
    const { createKeptPixels } = await import('/src/stroke-surfaces.js'), Plain = globalThis.OffscreenCanvas, picture = document.createElement('canvas'), made = [];
    picture.width = 6000; picture.height = 1000; picture.getContext('2d').fillRect(0, 0, 6000, 1000);
    globalThis.OffscreenCanvas = class extends Plain { constructor(...args) { super(...args); if (args[0] > 500) made.push(this); } };
    const turn = () => new Promise(resolve => setTimeout(resolve, 60)), during = [];
    try {
      const kept = createKeptPixels(picture), tile = index => kept.keep({ left: index * 512 + 10, top: 10, right: index * 512 + 20, bottom: 20 });
      for (let index = 0; index < 11; index++) { const before = made.length; tile(index); during.push(made.length - before); await turn(); }
      const held = made.filter(canvas => canvas.width).length; tile(11); kept.release();
      const left = made.filter(canvas => canvas.width).length, count = made.length; await turn();
      return { during, held, left, late: made.length - count };
    } finally { globalThis.OffscreenCanvas = Plain; picture.width = picture.height = 0; }
  });
  check('a long stroke makes its tiles between the frames, and none are left or made after it', ready.during[0] > 0 && ready.during.slice(5).every(count => count === 0) && ready.held <= 24 && ready.left === 0 && ready.late === 0, ready);
  check('every way of painting leaves one undo step', Object.entries(cost).every(([name, item]) => item.changed || name.endsWith(', mask')), cost);

  const exact = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), WIDTH = 1200, HEIGHT = 700, wrong = [];
    const pixels = canvas => new Uint32Array(canvas.getContext('2d').getImageData(0, 0, WIDTH, HEIGHT).data.buffer), same = (a, b) => a.every((value, at) => value === b[at]);
    const shot = d => d.layers.flatMap(layer => [layer.canvas, layer.mask]).filter(Boolean).map(pixels), equal = (a, b) => a.length === b.length && a.every((data, at) => same(data, b[at]));
    // Boxes inside one tile, across tiles, on the edge of the picture and outside it.
    const boxes = [[100, 80, 50, 40], [480, 500, 90, 30], [1010, 490, 60, 60], [1180, 680, 90, 90], [-20, 300, 40, 30], [-90, -90, 20, 20], [505, 100, 10, 500]];
    for (const kind of ['plain', 'alpha lock', 'mask']) for (const ending of ['undo', 'cancel', 'joined', 'changed layer', 'selection']) {
      const name = `${kind}, ${ending}`, d = new PaintDocument(WIDTH, HEIGHT); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = 'rgba(200, 40, 90, .6)'; for (let n = 0; n < 40; n++) c.fillRect(n * 97 % WIDTH, n * 61 % HEIGHT, 70, 50); d.commit(); d.addLayer(); d.selectLayer(d.layers[0].id);
      if (kind === 'alpha lock') d.setLayer(d.activeLayerId, { lockAlpha: true });
      if (kind === 'mask') { d.addLayerMask(); d.maskEditing = true; }
      if (ending === 'selection') d.selectRect(40, 40, 60, 50);
      // The reference copies the layers itself and compares with an edit that says nothing about where it paints.
      const start = shot(d), steps = d._undo.length, kept = d.beginStroke('Stroke'), ink = d.paintCanvas.getContext('2d'), old = pixels(d.paintCanvas);
      for (const [n, [x, y, width, height]] of boxes.entries()) {
        const left = Math.max(0, x), top = Math.max(0, y);
        kept.keep({ left: x, top: y, right: x + width, bottom: y + height });
        if (n % 3 === 2) ink.clearRect(x, y, width, height); else { ink.fillStyle = `hsl(${n * 50} 80% 50% / .7)`; ink.fillRect(x, y, width, height); }
        if (left < x + width && top < y + height) { const read = kept.read(left, top, Math.min(WIDTH, x + width) - left, Math.min(HEIGHT, y + height) - top), words = new Uint32Array(read.data.buffer); if (words.some((value, at) => value !== old[(top + Math.floor(at / read.width)) * WIDTH + left + at % read.width])) wrong.push(`${name}: old pixels ${n}`); }
      }
      if (ending === 'joined') { d.begin('Other', { paint: true }); ink.fillRect(700, 20, 30, 30); }
      if (ending === 'changed layer') { d.setLayer(d.layers[1].id, { opacity: .5 }); ink.fillRect(700, 20, 30, 30); d.layers[1].canvas.getContext('2d').fillRect(5, 5, 9, 9); }
      if (ending === 'cancel') d.cancel();
      else {
        d.commit(); const done = shot(d); if (equal(done, start)) wrong.push(`${name}: nothing painted`);
        if (kind === 'alpha lock' && done[0].some((value, at) => value >>> 24 !== start[0][at] >>> 24)) wrong.push(`${name}: transparency changed`);
        if (d._undo.length !== steps + 1 && ending !== 'selection') wrong.push(`${name}: undo steps`);
        if (ending === 'selection') { d.cancelSelection(); continue; }
        d.undo(); const undone = shot(d); d.redo(); if (!equal(shot(d), done)) wrong.push(`${name}: redo`); if (!equal(undone, start)) wrong.push(`${name}: undo`); d.undo();
      }
      if (!equal(shot(d), start) || d._transaction || d._undo.length !== steps) wrong.push(`${name}: not taken back`);
    }
    return wrong;
  });
  check('a stroke across tiles undoes, redoes and cancels exactly, whatever joins its edit', exact.length === 0, exact);

  // A stroke is cancelled when there is no memory left, so that must not need any.
  const spared = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), { OffscreenCanvas: Offscreen } = window, create = document.createElement, wrong = [];
    for (const kind of ['plain', 'alpha lock', 'over a selection', 'on a mask']) {
      const d = new PaintDocument(1200, 700); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d'); c.fillStyle = '#c03070b0'; c.fillRect(5, 5, 900, 600); d.commit();
      if (kind === 'alpha lock') d.setLayer(d.activeLayerId, { lockAlpha: true });
      if (kind === 'on a mask') { d.addLayerMask(); d.maskEditing = true; }
      if (kind === 'over a selection') { d.selectRect(300, 200, 500, 300); d.translateSelection(40, 30); }
      const look = () => [d.activeLayer.canvas, d.paintCanvas, d.selection?.canvas].map(canvas => canvas?.toDataURL()).join(), start = look(), kept = d.beginStroke('Stroke'), ink = d.paintCanvas.getContext('2d');
      for (const left of [0, 450, 900]) { kept.keep({ left, top: 0, right: left + 300, bottom: 700 }); ink.clearRect(left, 0, 300, 700); }
      let made = 0; window.OffscreenCanvas = class { constructor() { made++; throw new RangeError('No memory'); } }; document.createElement = function (name) { if (name === 'canvas') { made++; throw new RangeError('No memory'); } return create.apply(this, arguments); };
      try { d.cancel(); } catch { wrong.push(`${kind}: threw`); } finally { window.OffscreenCanvas = Offscreen; delete document.createElement; }
      if (made || d._transaction || look() !== start) wrong.push(`${kind}: ${made} surfaces`);
    }
    return wrong;
  });
  check('cancel gives the old pixels back without a new surface', spared.length === 0, spared);

  // A locked layer shows a held stroke through its old pixels, which are put together from the kept ones.
  const locked = await page.evaluate(async () => {
    const { PaintDocument } = await import('/src/engine.js'), wrong = [];
    for (const scale of [1, .5, .37]) {
      const [says, plain] = [true, false].map(says => {
        // Only a large picture is shown at less than full size, and all of its surfaces stay in main memory.
        const d = scale === 1 ? new PaintDocument(1300, 900) : new PaintDocument(8200, 4100); d.begin('Ink'); const c = d.activeLayer.canvas.getContext('2d'); for (let n = 0; n < 90; n++) { c.fillStyle = `hsl(${n * 40} 70% 50% / ${n % 2 ? 1 : .5})`; c.fillRect(n * 131 % 1300, n * 83 % 900, 60, 45); } d.commit();
        d.setLayer(d.activeLayerId, { lockAlpha: true });
        const part = { x: 10, y: 7, width: Math.floor(1250 * scale), height: Math.floor(850 * scale), scale }, screen = document.createElement('canvas'); screen.width = part.width; screen.height = part.height; const shown = screen.getContext('2d', { willReadFrequently: true });
        const kept = says ? d.beginStroke('Stroke') : void d.begin('Stroke', { paint: true }), ink = d.paintCanvas.getContext('2d'); d.renderTo(shown, { part });
        for (const [x, y] of [[200, 200], [470, 480], [900, 300], [990, 520]]) { const region = { left: x, top: y, right: x + 80, bottom: y + 60 }; kept?.keep(region); ink.fillStyle = '#2040c0'; ink.fillRect(x, y, 80, 60); d.renderTo(shown, { part, region }); }
        return shown.getImageData(0, 0, part.width, part.height).data;
      });
      let most = 0; for (let i = 0; i < says.length; i++) most = Math.max(most, Math.abs(says[i] - plain[i]));
      if (most > (scale === 1 ? 0 : 1)) wrong.push({ scale, most });
    }
    return wrong;
  });
  check('a held stroke on a locked layer shows the same at every size as with a whole copy', locked.length === 0, locked);
}
