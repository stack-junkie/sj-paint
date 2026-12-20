// The mirrored view shows the picture turned over left to right and changes nothing in it. Each tool is used along the same path in
// the picture in both views and has to leave the same pixels. The places on screen are worked out here from the two sides of the
// picture as the browser shows them: what is n screen pixels from the left side in one view is n from the right side in the other.

// A picture with more pixels than this is held in part, see stroke-surfaces.js.
const LARGE = 32 * 1024 * 1024;
const PATH = [[30, 30], [70, 42], [120, 96], [160, 60], [215, 131], [140, 150], [90, 120]];

/** Helpers in the page. */
function installMirror(largePixels) {
  const $ = selector => document.querySelector(selector), stage = $('#stage'), viewport = $('#viewport'), { doc, state } = paintApp, dpr = devicePixelRatio;
  const whole = at => Math.round(at * dpr + .01);
  const hash = data => { let h = 2166136261; const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >> 2); for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i], 16777619); return h >>> 0; };
  const read = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  const { random } = Math, stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp');
  const canvases = [HTMLCanvasElement, OffscreenCanvas], contexts = canvases.map(kind => kind.prototype.getContext);
  window.mirror = {
    /** The sides of the picture on screen, in screen pixels. A large picture that is shown smaller ends at a whole pixel of its own. */
    sides() {
      const r = stage.getBoundingClientRect(), left = whole(r.left), scale = state.zoom * dpr;
      return { left, right: scale < 1 && doc.width * doc.height > largePixels ? left + Math.round(doc.width * scale) : whole(r.left + doc.width * state.zoom), top: whole(r.top), bottom: whole(r.bottom) };
    },
    /** The part of the picture that is in sight, in screen pixels. */
    sight() {
      const v = viewport.getBoundingClientRect(), s = this.sides();
      return { left: Math.max(Math.ceil(v.left * dpr), s.left), right: Math.min(Math.floor((v.left + viewport.clientWidth) * dpr), s.right), top: Math.max(Math.ceil(v.top * dpr), s.top), bottom: Math.min(Math.floor((v.top + viewport.clientHeight) * dpr), s.bottom) };
    },
    /** Where a mouse is that points at a place in the picture. It gives the left side of a screen pixel. */
    at(x, y) {
      const r = stage.getBoundingClientRect(), { left, right } = this.sides(), column = Math.round((r.left + x * state.zoom) * dpr - left);
      return [(this.on() ? right - 1 - column : left + column) / dpr, Math.round((r.top + y * state.zoom) * dpr) / dpr];
    },
    on: () => $('#view-label').textContent !== '',
    set(on) { if (this.on() !== on) paintApp.actions['mirror-view'](); },
    scroll(x, y) {
      const r = stage.getBoundingClientRect(), v = viewport.getBoundingClientRect(), z = state.zoom;
      viewport.scrollLeft += (this.on() ? r.right - x * z : r.left + x * z) - v.left - viewport.clientWidth / 2; viewport.scrollTop += r.top + y * z - v.top - viewport.clientHeight / 2;
    },
    hash, read,
    /** A picture of small blocks, each with a color of its own. */
    scene(width, height, block = 1, zoom = 1) {
      doc.newDocument(width, height);
      Object.assign(state, { tool: 'pencil', grid: false, rulers: false, sjSymmetry: 'off', sjStabilizer: 0, primary: '#2a7d3a', secondary: '#f0a000', size: 5, opacity: 1, eraserOpacity: 1, tolerance: 0, fillStyle: 'none', outline: 'solid', align: 'left', fontSize: 24, textBackground: false, transparentSelection: false });
      const tile = new ImageData(Math.ceil(width / block), Math.ceil(height / block)), words = new Uint32Array(tile.data.buffer);
      for (let i = 0; i < words.length; i++) words[i] = 0xff000000 | Math.imul(i + 1, 2654435761) >>> 8;
      const small = Object.assign(document.createElement('canvas'), { width: tile.width, height: tile.height }); small.getContext('2d').putImageData(tile, 0, 0);
      doc.begin(); const c = doc.activeLayer.canvas.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0, tile.width * block, tile.height * block); doc.commit();
      paintApp.setZoom(zoom);
    },
    /** An empty picture with a filled box and a frame. */
    plain(width, height, zoom = 1) {
      this.scene(width, height, width, zoom); doc.begin(); const c = doc.activeLayer.canvas.getContext('2d'); c.clearRect(0, 0, width, height);
      c.fillStyle = '#5080c0'; c.fillRect(60, 40, 120, 70); c.strokeStyle = '#000'; c.lineWidth = 3; c.strokeRect(210, 50, 80, 60); doc.commit();
    },
    /** What the document holds: the open selection, the history and the two colors, and for `result` its pixels. */
    result() { return JSON.stringify([this.facts(), hash(read(doc.activeLayer.canvas)), hash(read(doc.composite()))]); },
    facts() {
      const s = doc.selection, g = s && doc.getSelectionGeometry();
      return JSON.stringify({ size: [doc.width, doc.height], history: doc.history, colors: [state.primary, state.secondary],
        selection: s && [hash(read(doc.selectionCanvas())), ...s.transform.map(value => +value.toFixed(3)), g.frameWidth, g.frameHeight] });
    },
    /** Keep the pixels of the layer, and count the values that differ between what was kept under two names. Each color counts by how solid it is. */
    kept: {}, keep(name) { this.kept[name] = read(doc.activeLayer.canvas); },
    apart(one, two) {
      const a = this.kept[one], b = this.kept[two]; let off = 0, most = 0; if (a.length !== b.length) return { off: Infinity, most: 255 };
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { const alpha = i | 3, d = alpha === i ? Math.abs(a[i] - b[i]) : Math.abs(a[i] * a[alpha] - b[i] * b[alpha]) / 255; if (d > 2) off++; most = Math.max(most, d); } return { off, most };
    },
    change() { doc.dispatchEvent(new Event('change')); },
    /**
     * Make two strokes along one path alike: brushes pick random numbers and follow the speed of the pointer, and the browser draws
     * soft edges a little differently on the graphics card than in memory, between which it picks by itself.
     */
    steady() {
      let now = 0; Math.random = () => .375; Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => now += 16 });
      canvases.forEach((kind, i) => { kind.prototype.getContext = function (type, options) { return contexts[i].call(this, type, type === '2d' ? { ...options, willReadFrequently: true } : options); }; });
    },
    loose() { Math.random = random; Object.defineProperty(Event.prototype, 'timeStamp', stamp); canvases.forEach((kind, i) => { kind.prototype.getContext = contexts[i]; }); },
    async shot(png, { left, top, width, height }) {
      const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode();
      const c = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true }); c.drawImage(image, -left, -top); return c.getImageData(0, 0, width, height);
    },
  };
}

function tools(page) {
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const at = (x, y) => page.evaluate(([x, y]) => mirror.at(x, y), [x, y]);
  const go = async (x, y) => page.mouse.move(...await at(x, y));
  // The browser hands a tool the moves of one frame together. With one move in each frame a stroke comes out the same every time.
  const step = async (x, y) => { await go(x, y); await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve))); };
  /** Bring a place in the picture to the middle of the window, once the page has the size that goes with the zoom. */
  const scroll = async (x, y) => { await frames(); await page.evaluate(([x, y]) => mirror.scroll(x, y), [x, y]); await frames(); };
  const set = async on => { await page.evaluate(on => mirror.set(on), on); await frames(); };
  const toggle = async () => { await page.evaluate(() => paintApp.actions['mirror-view']()); await frames(); };
  const drag = async (points, options) => {
    await step(...points[0]); await page.mouse.down(options);
    for (const point of points.slice(1)) await step(...point);
    await page.mouse.up(options); await frames();
  };
  const click = async (x, y, options) => { await page.mouse.click(...await at(x, y), options); await frames(); };
  const use = async (tool, more = {}) => {
    await page.evaluate(([tool, more]) => {
      const { state } = paintApp; document.querySelector(`[data-tool="${tool}"]`)?.click(); state.tool = tool; Object.assign(state, more);
      document.querySelector('#overlay').focus({ preventScroll: true }); mirror.change();
    }, [tool, more]); await frames();
  };
  const result = () => page.evaluate(() => mirror.result());
  const apply = async () => { await page.evaluate(() => paintApp.actions['commit-text']()); await frames(); };
  return { frames, at, go, step, scroll, set, toggle, drag, click, use, result, apply };
}
const suffix = dpr => dpr === 1 ? '' : ` on a ${dpr}x display`;

export async function verifyMirrorView(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  try {
    await page.evaluate(installMirror, LARGE); await page.evaluate(() => mirror.set(false));
    await everyTool(page, check, [1], { all: true }); await everyTool(page, check, [.5, 2.5], { all: false });
    await largePicture(page, check);
    await underThePointer(page, check, [[300, 200, 1], [301, 200, 3], [6000, 5800, 8]]);
    await zooming(page, check);
    await onScreen(page, check, [[301, 200, 1], [403, 300, 1.1], [300, 200, .5], [300, 200, 8], [8001, 4800, .3], [8000, 4800, 2.5]]);
    await nothingChanges(page, check);
    await whileBusy(page, check);
    await cursors(page, check);
    await aroundTheCanvas(page, check);
    await typing(page, check);
    await theCommand(page, check);
    const browser = await page.context().browser().browserType().launch({ headless: true, args: ['--force-device-scale-factor=1.5', '--window-size=1100,860'],
      ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: process.env.PAINT_CHROME_CHANNEL || 'chrome' }) });
    try {
      const other = await (await browser.newContext({ viewport: null })).newPage(); await other.goto(page.url()); await other.waitForFunction(() => window.paintApp); await other.waitForTimeout(100);
      await other.evaluate(installMirror, LARGE);
      await everyTool(other, check, [1], { all: false });
      await underThePointer(other, check, [[300, 200, 2], [6000, 5800, 8]]);
      await onScreen(other, check, [[300, 200, 2], [403, 300, 1.1], [8000, 4800, .25], [8000, 4800, 2]]);
    } finally { await browser.close(); }
  } finally {
    await page.mouse.up();
    await page.evaluate(async ({ project, state }) => { mirror.set(false); mirror.loose(); delete window.mirror; paintApp.setZoom(state.zoom); await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.doc.markSaved(); }, initial);
  }
}

/** Use each tool along the same path in both views. The document has to come out the same. */
async function everyTool(page, check, zooms, { all }) {
  const { frames, go, at, scroll, set, drag, click, use, apply } = tools(page), dpr = await page.evaluate(() => devicePixelRatio);
  const key = async (on, name, other = name) => { await page.keyboard.press(on ? other : name); await frames(); };
  const brush = (id, more) => async () => { await use('sj-brush', { sjBrush: id, size: 24, ...more }); await drag(PATH); };
  const shape = async (tool, more) => { await use(tool, { size: 4, ...more }); await drag([[60, 50], [100, 70], [170, 130]]); };
  const type = async text => { await page.keyboard.type(text); await frames(); };
  // A handle of the text box lies on the other side of it in the other view, and is dragged the other way.
  const pull = async (on, part, other, dx, dy) => {
    const box = await page.locator(`.text-frame [data-part="${on ? other : part}"]`).first().boundingBox(), [x, y] = [box.x + box.width / 2, box.y + box.height / 2].map(Math.round), side = on ? -1 : 1;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + side * dx / 2, y + dy / 2); await page.mouse.move(x + side * dx, y + dy); await page.mouse.up(); await frames();
  };
  const facts = () => page.evaluate(() => mirror.facts());
  const few = ['the right button', 'ribbon', 'particles', 'smudge', 'oils', 'wet watercolor', 'warp', 'fill', 'magic wand', 'selection', 'polygon', 'centered text'];
  const paint = ['brush', 'calligraphy', 'calligraphy-pen', 'airbrush', 'oil', 'crayon', 'marker', 'natural-pencil', 'watercolor'];
  const uses = {
    pencil: async () => { await use('pencil', { size: 1 }); await drag(PATH); },
    ...Object.fromEntries(paint.map(id => [id, async () => { await use(id, { size: 14 }); await drag(PATH); }])),
    'the right button': async () => { await use('brush', { size: 9 }); await drag(PATH, { button: 'right' }); },
    eraser: async () => { await use('eraser', { size: 11 }); await drag(PATH); },
    'pixel pen': async () => { await use('pixel-pen', { size: 1 }); await drag(PATH); },
    'a brush that follows the path': brush('dry-brush'), 'a sprig brush': brush('sprig-fern'), ribbon: brush('rainbow-ribbon'), oils: brush('oil-round'), 'wet watercolor': brush('water-round'),
    warp: brush('warp-push'), smudge: brush('smudge'), particles: brush('particle-silk'), symmetry: brush('dry-brush', { sjSymmetry: 'radial-6' }), stabilizer: brush('sketch-pencil', { sjStabilizer: 8 }),
    fill: async () => { await use('fill'); await click(250, 80); await click(100, 60); },
    'line art fill': async () => { await use('line-fill'); await click(250, 80); },
    'color picker': async () => { await use('picker'); await click(100, 60); await click(210, 80, { button: 'right' }); },
    'magic wand': async () => { await use('wand'); await click(100, 60); },
    selection: async () => { await use('select'); await drag([[50, 30], [80, 50], [132, 92]]); },
    'moving a selection': async () => { await use('select'); await drag([[50, 30], [132, 92]]); await drag([[90, 60], [100, 66], [134, 86]]); },
    'the arrow keys': async on => { await use('select'); await drag([[50, 30], [132, 92]]); await key(on, 'ArrowRight', 'ArrowLeft'); await key(on, 'ArrowRight', 'ArrowLeft'); await key(on, 'Shift+ArrowLeft', 'Shift+ArrowRight'); await key(on, 'ArrowDown'); },
    'resizing a selection': async () => { await use('select'); await drag([[50, 30], [130, 90]]); await drag([[130, 90], [140, 96], [172, 112]]); await drag([[50, 70], [38, 70]]); },
    'turning a selection': async () => { await use('select'); await drag([[60, 60], [140, 120]]); const [x, y] = await page.evaluate(() => paintApp.doc.getSelectionGeometry({ zoom: paintApp.state.zoom }).rotationHandle); await drag([[x, y], [x + 20, y + 4], [x + 44, y + 20]]); },
    'free-form selection': async () => { await use('lasso'); await drag([[50, 30], [140, 46], [150, 110], [80, 120], [56, 80]]); },
    line: async () => { await shape('line'); await click(280, 180); },
    'a shape and its handles': async () => { await shape('right-triangle', { fillStyle: 'solid', outline: 'crayon' }); await drag([[170, 130], [180, 136], [190, 142]]); await drag([[60, 96], [46, 96]]); await drag([[100, 110], [110, 118]]); await click(290, 190); },
    'turning a shape': async () => { await shape('right-arrow'); const z = await page.evaluate(() => paintApp.state.zoom); await drag([[115, 50 - 24 / z], [136, 50 - 20 / z], [150, 46]]); await click(290, 190); },
    polygon: async () => { await use('polygon', { size: 3 }); for (const [x, y] of [[60, 50], [150, 70], [110, 140]]) await click(x, y); await page.mouse.dblclick(...await at(60, 130)); await frames(); },
    curve: async () => { await use('curve', { size: 3 }); await drag([[60, 50], [180, 120]]); await click(150, 40); await go(100, 100); await click(90, 140); },
    gradient: async () => { await use('gradient'); await drag([[60, 50], [180, 120]]); },
    text: async () => { await use('text', { fontSize: 18 }); await click(60, 50); await type('Left side, and a line'); await page.keyboard.press('Enter'); await type('gj 2'); await apply(); },
    'centered text': async () => { await use('text', { fontSize: 18, align: 'center' }); await click(60, 50); await type('In the middle'); await apply(); },
    'a text box moved, resized and turned': async on => { await use('text', { fontSize: 18 }); await click(80, 60); await type('Words in a box that wrap'); const z = await page.evaluate(() => paintApp.state.zoom); await pull(on, 'e', 'w', -80 * z, 0); await pull(on, 'w', 'e', -8 * z, 0); await pull(on, 'move', 'move', 16, 8); await pull(on, 'rotate', 'rotate', 24, 12); await apply(); },
  };
  for (const zoom of zooms) {
    const wrong = [], idle = [], fresh = async on => { await page.evaluate(([zoom, on]) => { mirror.steady(); mirror.set(false); mirror.plain(300, 200, zoom); mirror.set(on); }, [zoom, on]); await scroll(115, 85); };
    for (const [name, run] of Object.entries(uses)) {
      if (!all && (paint.includes(name) || few.includes(name))) continue;
      const results = [];
      for (const on of [false, true]) {
        await fresh(on); const start = await facts(); await page.evaluate(() => mirror.keep('start')); await run(on); results.push(await facts()); await page.evaluate(on => mirror.keep(on ? 'mirrored' : 'plain'), on);
        if (start === results.at(-1) && !await page.evaluate(on => mirror.apart('start', on ? 'mirrored' : 'plain').off, on)) idle.push(name);
        await page.evaluate(() => { if (paintApp.doc.hasSelectionSession) paintApp.doc.cancelSelection(); });
      }
      const apart = await page.evaluate(() => mirror.apart('plain', 'mirrored'));
      // On a display of 1.5x the browser rounds the place of the pointer, which moves soft edges by a shade. One pixel aside changes hundreds of places a lot.
      if (results[0] !== results[1] || apart.off > (Number.isInteger(dpr) ? 0 : 200) || apart.off && apart.most > 64) wrong.push({ name, apart, plain: results[0], mirrored: results[1] });
    }
    check(`${all ? 'Every tool leaves' : 'Tools leave'} the same document in the mirrored view at ${zoom * 100}%${suffix(dpr)}`, !wrong.length && !idle.length, { wrong, idle });
  }
  await set(false); await page.evaluate(() => mirror.loose());
}

/** A picture over the large-picture limit, of which only a part is held. */
async function largePicture(page, check) {
  const { scroll, set, drag, use } = tools(page), area = { x: 5900, y: 2900, width: 400, height: 300 };
  for (const zoom of [.5, 1]) {
    const wrong = [];
    for (const [tool, more] of [['brush', { size: 12 }], ['select', {}]]) {
      const results = [];
      for (const on of [false, true]) {
        await page.evaluate(([zoom, on]) => { mirror.steady(); mirror.set(false); if (paintApp.doc.width !== 8000) mirror.scene(8000, 6000, 40, zoom); else paintApp.setZoom(zoom); mirror.set(on); }, [zoom, on]); await scroll(6100, 3050);
        await use(tool, more); await drag(tool === 'select' ? [[5950, 2950], [6050, 3050]] : PATH.map(([x, y]) => [x + 5950, y + 2950])); if (tool === 'select') await drag([[6000, 3000], [6060, 3040]]);
        results.push(await page.evaluate(({ x, y, width, height }) => { const { doc } = paintApp; if (doc.selection) doc.commitSelection(); const sum = mirror.hash(doc.activeLayer.canvas.getContext('2d').getImageData(x, y, width, height).data); const { labels } = doc.history; while (doc.history.index > 1) doc.undo(); return `${sum} ${labels.join()}`; }, area));
      }
      if (results[0] !== results[1]) wrong.push({ tool, results });
    }
    check(`Tools leave the same pixels in a mirrored large picture at ${zoom * 100}%`, !wrong.length, wrong);
  }
  await set(false); await page.evaluate(() => mirror.loose());
}

/** The color picker takes the color that the screen shows under the pointer, up to both sides of the picture. */
async function underThePointer(page, check, sizes) {
  const { frames, scroll, set, use } = tools(page), dpr = await page.evaluate(() => devicePixelRatio);
  for (const [width, height, zoom] of sizes) {
    const wrong = [], edge = Math.ceil(zoom * dpr);
    for (const along of [0, .5, 1]) {
      await page.evaluate(([width, height, zoom]) => { mirror.set(false); mirror.scene(width, height, 1, zoom); mirror.row = null; }, [width, height, zoom]); await set(true); await use('picker');
      await page.mouse.move(5, 5); await scroll(width * along, 60);
      const sight = await page.evaluate(() => mirror.sight()), png = (await page.screenshot()).toString('base64');
      for (const column of [sight.left, sight.left + 1, sight.left + edge, Math.round((sight.left + sight.right) / 2), sight.right - 1 - edge, sight.right - 2, sight.right - 1]) {
        const row = sight.top + Math.floor(21.5 * zoom * dpr);
        await page.mouse.click(column / dpr, row / dpr); await frames();
        // At 1.5x the browser blends the pixels at the sides of a block in either view. Most of the color is then that of the block.
        const [seen, picked, right] = await page.evaluate(async ([png, left, top]) => {
          const [...seen] = (await mirror.shot(png, { left, top, width: 1, height: 1 })).data, { doc, state } = paintApp, data = mirror.row ??= mirror.read(doc.activeLayer.canvas).slice(21 * doc.width * 4, 22 * doc.width * 4);
          const picked = [1, 3, 5].map(i => parseInt(state.primary.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), color = x => data.subarray(x * 4, x * 4 + 3);
          let x = 0; while (x < doc.width && far(color(x), picked)) x++;
          return [seen.slice(0, 3), picked, !far(seen, picked) || !Number.isInteger(devicePixelRatio) && x < doc.width && far(seen, picked) <= Math.min(...[x - 1, x + 1].filter(x => x >= 0 && x < doc.width).map(x => far(seen, color(x))))];
        }, [png, column, row]);
        if (!right) wrong.push({ along, column: column - sight.left, fromRight: sight.right - column, seen, picked });
      }
    }
    check(`The pointer is on the pixel it shows in a mirrored ${width} x ${height} picture at ${zoom * 100}%${suffix(dpr)}`, !wrong.length, wrong);
  }
  await set(false);
}

/** The wheel and the Magnifier at a place in a mirrored view. The picture has to stay turned over with the pointer on the right pixel. */
async function zooming(page, check) {
  const { frames, at, go, scroll, set, click, use } = tools(page), found = [];
  await page.evaluate(() => { mirror.set(false); mirror.scene(800, 600, 20, 1); }); await set(true); await scroll(400, 300);
  for (const step of [async () => { await page.keyboard.down('Control'); await page.mouse.wheel(0, -100); await page.mouse.wheel(0, -100); await page.keyboard.up('Control'); }, async () => { await use('zoom'); await page.mouse.down(); await page.mouse.up(); }]) {
    await go(410, 310); await step(); await frames(); await use('picker');
    const place = await page.evaluate(() => { const s = mirror.sight(), sides = mirror.sides(), scale = paintApp.state.zoom * devicePixelRatio; return [((s.left + s.right) / 2 - sides.left) / scale, ((s.top + s.bottom) / 2 - sides.top) / scale].map((value, i) => Math.floor((i ? value : 800 - value) / 20) * 20 + 10); });
    const png = (await page.screenshot()).toString('base64'), [x, y] = await at(...place); await click(...place);
    found.push(await page.evaluate(async ([png, left, top, place]) => { const { doc, state } = paintApp, hex = data => '#' + [...data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''); return [state.zoom, state.primary, hex((await mirror.shot(png, { left, top, width: 1, height: 1 })).data), hex(doc.activeLayer.canvas.getContext('2d').getImageData(...place, 1, 1).data)]; }, [png, x, y, place]));
  }
  check('After zooming with the wheel and the Magnifier the pointer is on the pixel it shows', found[0][0] > 1.2 && found[1][0] > 2.4 && found.every(([, picked, seen, held]) => picked === seen && seen === held), found);
  await set(false);
}

/** The mirrored view is the other one turned over: the picture to the pixel, and the marks over it to one pixel, which is as close as a thin line gets. */
async function onScreen(page, check, sizes) {
  const { frames, scroll, set } = tools(page), dpr = await page.evaluate(() => devicePixelRatio);
  for (const [width, height, zoom] of sizes) for (const x of width * zoom > 1200 ? [30, Math.round(width / 2)] : [Math.round(width / 2)]) {
    const found = {};
    for (const marks of [false, true]) {
      await page.evaluate(([width, height, zoom, x, marks]) => {
        mirror.set(false); const { doc, state } = paintApp;
        if (marks) { doc.newDocument(width, height); paintApp.setZoom(zoom); doc.selectPolygon([[x - 20, 40], [x + 25, 30], [x + 20, 90], [x - 12, 70]]); Object.assign(state, { tool: 'sj-brush', sjSymmetry: 'vertical', grid: true }); }
        else mirror.scene(width, height, width > 1000 ? 5 : 1, zoom);
        mirror.change();
      }, [width, height, zoom, x, marks]);
      await page.addStyleTag({ content: '.resize-handle{visibility:hidden}' }).then(style => style.evaluate(node => { node.id = 'no-handles'; }));
      await page.mouse.move(5, 5); await scroll(x, 80); const shots = [];
      for (const on of [false, true]) { await set(on); await frames(); shots.push([(await page.screenshot()).toString('base64'), await page.evaluate(() => { const sight = mirror.sight(), sides = mirror.sides(); return { ...sight, from: sight.left - sides.left, to: sides.right - sight.right }; })]); }
      await page.evaluate(() => document.querySelector('#no-handles').remove());
      found[marks ? 'marks' : 'picture'] = await page.evaluate(async ([[one, a], [two, b], marks, rounding]) => {
        // The columns that both views show, counted from the side of the picture that is on the left without the mirror.
        const from = Math.max(a.from, b.to), width = Math.min(a.from + a.right - a.left, b.to + b.right - b.left) - from, height = Math.min(a.bottom - a.top, b.bottom - b.top);
        const plain = (await mirror.shot(one, { left: a.left + from - a.from, top: a.top, width, height })).data, turned = (await mirror.shot(two, { left: b.right - (from - b.to) - width, top: b.top, width, height })).data;
        const at = (data, x, y) => (y * width + (data === turned ? width - 1 - x : x)) * 4, alike = (i, j, most) => [0, 1, 2].every(c => Math.abs(plain[i + c] - turned[j + c]) <= most);
        const near = (data, other, x, y) => [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => { const i = at(data, x, y), u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= width || v >= height) return false; const j = at(other, u, v); return data === plain ? alike(i, j, 70) : alike(j, i, 70); }));
        let off = 0, ink = 0; const columns = new Set();
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { if (plain[at(plain, x, y)] < 200) ink++; if (alike(at(plain, x, y), at(turned, x, y), rounding) || marks && near(plain, turned, x, y) && near(turned, plain, x, y)) continue; off++; columns.add(x); }
        return { width, height, off, ink, columns: [...columns].slice(0, 12) };
      }, [...shots, marks, Number.isInteger(zoom * dpr) ? 3 : 24]);
    }
    const { picture, marks } = found;
    // At an uneven zoom the browser may give a row of the screen to either of two rows of the picture. Without a graphics card it also
    // rounds the colors it mixes, by up to 24. A view that is one pixel beside its place differs in a fifth of the pixels or more.
    check(`The screen shows a mirror image of a ${width} x ${height} picture at ${Math.round(zoom * 100)}%, around ${x}${suffix(dpr)}`, picture.width > 50 && picture.off <= picture.width * picture.height * (Number.isInteger(zoom * dpr) ? 0 : .005) && marks.ink > 50 && marks.off <= marks.ink * .04, found);
  }
  await set(false); await page.evaluate(() => { Object.assign(paintApp.state, { sjSymmetry: 'off', grid: false, tool: 'select' }); paintApp.doc.deselect(); });
}

/** The command leaves the document, its history and what is saved, copied and printed alone. */
async function nothingChanges(page, check) {
  const { frames, set, use, drag } = tools(page);
  await page.evaluate(() => {
    mirror.set(false); mirror.plain(300, 200, 1); paintApp.doc.markSaved();
    window.changes = 0; paintApp.doc.addEventListener('change', window.countChange = () => window.changes++);
  }); await frames();
  const look = () => page.evaluate(async () => {
    const { doc, actions } = paintApp, { revision, dirty, canUndo, canRedo } = doc, copies = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async ([item]) => { copies.push(await (await item.getType('image/png')).arrayBuffer()); } } });
    try { await actions['copy-all'](); } finally { delete navigator.clipboard; }
    const bytes = copies.map(buffer => new Uint8Array(buffer)).map(all => [all.length, mirror.hash(all.slice(0, all.length & ~3))]);
    return { revision, dirty, canUndo, canRedo, document: mirror.result(), project: JSON.stringify(doc.serialize()), copied: bytes };
  });
  const before = await look(); await set(true); const during = await look(); await set(false); const after = await look();
  const changes = await page.evaluate(() => { paintApp.doc.removeEventListener('change', window.countChange); const { changes } = window; delete window.changes; delete window.countChange; return changes; });
  check('Mirroring the view changes no pixel, no history and no saved state', [during, after].every(one => JSON.stringify({ ...one, copied: 0 }) === JSON.stringify({ ...before, copied: 0 })) && !before.dirty && changes === 0, { changes, before: before.document, during: during.document });
  check('The copied picture is the picture as it is', before.copied[0]?.[0] > 100 && JSON.stringify(before.copied) === JSON.stringify(during.copied), [before.copied, during.copied]);
  await set(true); const files = [];
  for (const on of [false, true]) {
    await set(on); await page.evaluate(() => { Object.assign(paintApp.state, { name: 'mirror', format: 'png', project: false }); });
    const coming = page.waitForEvent('download'); await page.evaluate(() => { void paintApp.actions.save(); }); const stream = await (await coming).createReadStream(), parts = []; for await (const part of stream) parts.push(part); files.push(Buffer.concat(parts).toString('base64')); await frames();
  }
  check('A saved file is the same in both views', files[0] === files[1] && files[0].length > 200, files.map(file => file.length));
  await use('select'); await drag([[60, 40], [140, 100]]);
  const part = await page.evaluate(() => { const s = paintApp.doc.selectionCanvas(), p = paintApp.doc.composite().getContext('2d').getImageData(60, 40, s.width, s.height).data; return [s.width, s.height, mirror.hash(mirror.read(s)) === mirror.hash(p)]; });
  check('A selection made in the mirrored view holds the picture as it is', part.join() === '80,60,true', part);
  await page.evaluate(() => paintApp.doc.deselect()); await set(false);
}

/** The command during a gesture, with a floating selection, with an open shape and with an unfinished curve. */
async function whileBusy(page, check) {
  const { frames, go, step, scroll, set, toggle, drag, click, use, result } = tools(page), on = () => page.evaluate(() => mirror.on());
  const fresh = async () => { await page.evaluate(() => { mirror.steady(); mirror.set(false); mirror.plain(300, 200, 2); }); await scroll(120, 85); };
  const strokes = [];
  for (const press of [false, true]) {
    await fresh(); await use('brush', { size: 8 }); await step(...PATH[0]); await page.mouse.down(); await step(...PATH[1]); if (press) await toggle(); const held = await on();
    for (const point of PATH.slice(2)) await step(...point); await page.mouse.up(); await frames(); strokes.push([held, await on(), await result()]);
  }
  check('The command does nothing during a stroke, and the stroke goes on', strokes.every(([held, after]) => !held && !after) && strokes[0][2] === strokes[1][2], strokes);
  await fresh(); await go(100, 80); await page.mouse.down({ button: 'middle' }); await toggle(); const panning = await on(); await page.mouse.up({ button: 'middle' });
  const box = await page.locator('.resize-handle[data-handle="se"]').boundingBox(); await scroll(290, 190);
  const corner = await page.locator('.resize-handle[data-handle="se"]').boundingBox(); await page.mouse.move(corner.x + 4, corner.y + 4); await page.mouse.down(); await page.mouse.move(corner.x + 20, corner.y + 20); await toggle(); const sizing = await on(); await page.keyboard.press('Escape'); await page.mouse.up();
  check('The command does nothing while the view or a canvas handle is being dragged', box && !panning && !sizing, { panning, sizing });

  const moved = [], shapes = [], curves = [];
  for (const turn of [false, true]) {
    await fresh(); await use('select'); await drag([[60, 40], [140, 100]]); await drag([[100, 70], [110, 80]]); if (turn) await toggle();
    const open = await page.evaluate(() => Boolean(paintApp.doc.selection)); await drag([[110, 80], [140, 96]]); await drag([[180, 126], [196, 136]]); if (turn) await toggle();
    await drag([[120, 80], [124, 84]]); moved.push([open, await result()]);
    await page.evaluate(() => { if (paintApp.doc.hasSelectionSession) paintApp.doc.cancelSelection(); });
    await fresh(); await use('right-triangle', { size: 4 }); await drag([[60, 50], [160, 130]]); if (turn) await toggle();
    const before = await page.evaluate(() => paintApp.doc.history.index); await drag([[160, 130], [172, 142]]); await drag([[100, 110], [108, 116]]); const still = await page.evaluate(() => paintApp.doc.history.index); await click(290, 190); shapes.push([still - before, await result()]);
    await fresh(); await use('curve', { size: 4 }); await drag([[60, 50], [180, 120]]); await click(150, 40); if (turn) await toggle(); await go(100, 100); await click(90, 140); curves.push(await result());
  }
  check('A floating selection stays open through the command and moves on under the pointer', moved[0][0] && moved[1][0] && moved[0][1] === moved[1][1], moved);
  check('An open shape stays open through the command, with its handles under the pointer', shapes.every(([steps]) => steps === 0) && shapes[0][1] === shapes[1][1], shapes);
  check('An unfinished curve goes on after the command', curves[0] === curves[1], curves);
  await set(false); await page.evaluate(() => mirror.loose());
}

/** What follows the pointer lies where the tool paints and is turned over like the picture. */
async function cursors(page, check) {
  const { frames, at, go, scroll, set, toggle, drag, use } = tools(page);
  const fresh = async on => { await page.evaluate(on => { mirror.set(false); mirror.plain(300, 200, 2); mirror.set(on); }, on); await scroll(120, 85); };
  const shapes = [];
  for (const turn of [false, true]) {
    await fresh(false); await use('select'); await drag([[60, 40], [140, 100]]); if (turn) await toggle(); const found = [];
    for (const [x, y] of [[60, 40], [140, 40], [140, 70], [100, 100]]) { await go(x, y); await frames(); found.push(await page.evaluate(() => document.querySelector('#overlay').style.cursor)); } shapes.push(found.join(' '));
    await page.evaluate(() => paintApp.doc.deselect());
  }
  check('The resize cursors point the way the handles lie on screen', shapes[0] === 'nwse-resize nesw-resize ew-resize ns-resize' && shapes[1] === 'nesw-resize nwse-resize ew-resize ns-resize', shapes);

  // What a tool paints on screen, by color, and the box of its cursor.
  await fresh(true); await page.evaluate(() => { const { doc } = paintApp, c = (doc.begin(), doc.activeLayer.canvas.getContext('2d')); c.fillStyle = '#000000'; c.fillRect(0, 0, doc.width, doc.height); doc.commit(); });
  // The right button of the eraser paints the second color over the first one.
  await use('eraser', { size: 10, primary: '#000000', secondary: '#ff0000' }); await go(100, 70); await frames();
  const square = await page.locator('#eraser-cursor').boundingBox(); await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
  const marked = async () => { await page.mouse.move(5, 5); await frames(); const png = (await page.screenshot()).toString('base64'); return page.evaluate(async png => { const s = mirror.sight(), width = s.right - s.left, height = s.bottom - s.top, { data } = await mirror.shot(png, { left: s.left, top: s.top, width, height }), xs = [], ys = []; for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 1] < 90 && data[i + 2] < 90) { xs.push(i / 4 % width); ys.push(Math.floor(i / 4 / width)); } return [s.left + Math.min(...xs), s.top + Math.min(...ys), s.left + Math.max(...xs) + 1, s.top + Math.max(...ys) + 1]; }, png); };
  const painted = await marked();
  check('The eraser square covers what it paints', [square.x, square.y, square.x + square.width, square.y + square.height].every((value, i) => Math.abs(value - painted[i]) <= 1.5), { square, painted });
  await fresh(true); await page.evaluate(() => paintApp.doc.clear()); await use('brush', { size: 21, primary: '#ff0000' }); await go(100, 70); await frames();
  const ring = await page.locator('#brush-cursor').boundingBox(); await page.mouse.down(); await page.mouse.up(); const dab = await marked();
  check('The brush ring lies around what it paints', [ring.x, ring.y, ring.x + ring.width, ring.y + ring.height].every((value, i) => Math.abs(value - dab[i]) <= 1.5), { ring, dab, pointer: await at(100, 70) });
  const outline = async on => { await fresh(on); await use('sj-brush', { sjBrush: 'sprig-fern', size: 40 }); for (const x of [60, 80, 100, 120, 150]) { await go(x, 60 + x / 5); await frames(); } return page.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('#brush-cursor canvas')).transform); return [m.a, m.b, m.c, m.d]; }); };
  const plain = await outline(false), turned = await outline(true);
  check('The outline of a sprig is turned over with the picture', [plain[0] + turned[0], plain[1] - turned[1], plain[2] + turned[2], plain[3] - turned[3]].every(off => Math.abs(off) < .01) && plain.some(Boolean), { plain, turned });
  await set(false);
}

/** The handles at the sides of the picture, pasting, scrolling and the rulers. */
async function aroundTheCanvas(page, check) {
  const { frames, go, at, scroll, set, use } = tools(page), sized = [];
  for (const [on, edge, dx, dy] of [[false, 'e', 30, 0], [true, 'w', -30, 0], [false, 'nw', -20, -10], [true, 'ne', 20, -10]]) {
    await page.evaluate(on => { mirror.set(false); mirror.plain(300, 200, 1); mirror.set(on); }, on); await frames(); const box = await page.locator(`.resize-handle[data-handle="${edge}"]`).boundingBox(), x = Math.round(box.x + 4), y = Math.round(box.y + 4);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 3 }); const preview = await page.locator('#canvas-resize-preview').boundingBox(), stage = await page.locator('#stage').boundingBox();
    await page.mouse.up(); await frames(); sized.push([await page.evaluate(() => mirror.result()), preview.x - stage.x, preview.x + preview.width - stage.x - stage.width]);
  }
  check('A canvas handle moves the side of the picture that it is on', sized[0][0] === sized[1][0] && sized[2][0] === sized[3][0] && sized[0][0] !== sized[2][0] && sized.map(([, left, right]) => [left, right].join()).join(' ') === '0,30 -30,0 -20,0 0,20', sized);
  await page.evaluate(() => { mirror.set(false); mirror.plain(300, 200, 1); mirror.set(true); }); await frames();
  await page.locator('.resize-handle[data-handle="e"]').focus(); for (const key of ['Shift+ArrowRight', 'ArrowRight', 'ArrowLeft', 'Enter']) await page.keyboard.press(key); await frames();
  const grown = await page.evaluate(() => { const { doc } = paintApp, c = doc.activeLayer.canvas.getContext('2d'), p = x => [...c.getImageData(x, 60, 1, 1).data].join(); return [doc.width, p(69), p(70)]; });
  check('The arrow keys on a canvas handle go the way the key points', grown.join(' ') === '310 0,0,0,0 80,128,192,255', grown);

  await page.evaluate(async () => {
    mirror.set(false); mirror.plain(800, 600, 4); mirror.set(true); const c = Object.assign(document.createElement('canvas'), { width: 40, height: 30 }), x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 40, 30);
    const blob = await new Promise(resolve => c.toBlob(resolve)); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: ['image/png'], getType: async () => blob }] } });
  }); await scroll(400, 300); await page.locator('#overlay').focus(); await page.keyboard.press('Control+v'); await page.waitForFunction(() => paintApp.doc.selection); await frames();
  const pasted = await page.evaluate(() => { delete navigator.clipboard; const { x, y } = paintApp.doc.selection, v = document.querySelector('#viewport').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(), z = paintApp.state.zoom; return [s.right - (x + 40) * z - v.left, s.top + y * z - v.top, x]; });
  check('A pasted image lands in the top left corner of the screen', pasted[0] >= 0 && pasted[0] < 4 && pasted[1] >= 0 && pasted[1] < 4 && pasted[2] > 100, pasted);
  await page.keyboard.press('Escape'); await page.evaluate(() => paintApp.doc.deselect());

  const kept = await page.evaluate(() => {
    const v = document.querySelector('#viewport'), s = document.querySelector('#stage'), middle = () => { const r = s.getBoundingClientRect(), m = v.getBoundingClientRect().left + v.clientWidth / 2; return (mirror.on() ? r.right - m : m - r.left) / paintApp.state.zoom; };
    mirror.set(false); v.scrollLeft = 700; const places = [middle(), v.scrollLeft]; mirror.set(true); places.push(middle()); mirror.set(false); places.push(v.scrollLeft); return places;
  });
  check('What is in the middle of the window stays there', Math.abs(kept[0] - kept[2]) < .3 && kept[1] === kept[3] && Math.abs(kept[0] - 400) > 20, kept);
  await set(true); await use('brush'); await scroll(400, 300); const scrolled = () => page.evaluate(() => { const v = document.querySelector('#viewport'); return [v.scrollLeft, v.scrollTop]; }), before = await scrolled(), start = await at(400, 300);
  await go(400, 300); await page.mouse.down({ button: 'middle' }); await page.mouse.move(start[0] - 60, start[1] + 25); await page.mouse.up({ button: 'middle' }); const after = await scrolled();
  check('Dragging the view moves it with the pointer', after[0] - before[0] === 60 && after[1] - before[1] === -25, { before, after });

  const rulers = [];
  for (const on of [false, true]) {
    await page.evaluate(on => { mirror.set(false); mirror.plain(400, 300, 1); paintApp.state.rulers = true; mirror.set(on); mirror.change(); }, on); await frames();
    // The number of the mark at 200: right of the mark, and left of it in a mirrored view.
    rulers.push(await page.evaluate(on => {
      const c = Object.assign(document.createElement('canvas'), { width: 30, height: 9 }).getContext('2d'); c.drawImage(document.querySelector('#overlay'), on ? 30 - 199 : -201, -5); const { data } = c.getImageData(0, 0, 30, 9);
      const columns = Array.from({ length: 30 }, (_, x) => Array.from({ length: 9 }, (_, y) => data[(y * 30 + x) * 4 + 3] > 110 ? '1' : '0').join('')), inked = columns.map((column, x) => column.includes('1') ? x : -1).filter(x => x >= 0);
      return { shape: columns.slice(inked[0], inked.at(-1) + 1).join('/'), gap: on ? 29 - inked.at(-1) : inked[0] };
    }, on));
  }
  await page.evaluate(() => { paintApp.state.rulers = false; mirror.change(); });
  const [normal, mirrored] = rulers, backwards = normal.shape.split('/').reverse().join('/');
  check('Ruler numbers read normally in the mirrored view', normal.shape.length > 100 && mirrored.shape === normal.shape && mirrored.shape !== backwards && Math.abs(mirrored.gap - normal.gap) <= 1, rulers);
  await set(false);
}

/** Text reads normally while it is typed, on the place it takes in the picture. */
async function typing(page, check) {
  const { frames, scroll, set, toggle, click, use, apply } = tools(page);
  // The dark pixels of the window inside the text box, or inside `box`.
  const shown = async (box = null) => {
    box ??= await page.locator('.text-editor').boundingBox(); await page.mouse.move(5, 5); await page.addStyleTag({ content: '.text-editor{caret-color:transparent!important}.text-frame{visibility:hidden}' }); await frames(); const png = (await page.screenshot()).toString('base64');
    return page.evaluate(async ([png, box]) => {
      const image = await mirror.shot(png, { left: Math.round(box.x) + 3, top: Math.round(box.y) + 3, width: Math.round(box.width) - 6, height: 60 }), { width, height, data } = image, dark = (x, y) => data[(y * width + x) * 4] < 110, xs = [];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dark(x, y)) xs.push(x);
      const left = Math.min(...xs), right = Math.max(...xs); return { width, left, right, rows: Array.from({ length: height }, (_, y) => Array.from({ length: right - left + 1 }, (_, i) => dark(left + i, y) ? '1' : '0').join('')), box };
    }, [png, box]);
  };
  const apart = (a, b) => { let off = 0, ink = 0; a.forEach((row, y) => { for (let x = 0; x < Math.max(row.length, b[y].length); x++) { if (row[x] === '1') ink++; if ((row[x] ?? '0') !== (b[y][x] ?? '0')) off++; } }); return off / ink; }, backwards = rows => rows.map(row => [...row].reverse().join(''));
  const seen = [];
  for (const on of [false, true]) {
    await page.evaluate(on => { mirror.set(false); mirror.plain(500, 300, 2); paintApp.doc.clear(); mirror.set(on); }, on); await scroll(250, 80);
    await use('text', { fontSize: 24, primary: '#000000', align: 'left' }); await click(80, 60); await page.keyboard.type('FRL'); seen.push(await shown());
    if (!on) { await page.keyboard.press('Escape'); await frames(); }
  }
  const [plain, turned] = seen;
  check('Text being typed reads normally in the mirrored view', apart(plain.rows, turned.rows) < .25 && apart(plain.rows, backwards(turned.rows)) > .4, { off: apart(plain.rows, turned.rows), backwards: apart(plain.rows, backwards(turned.rows)), rows: seen.map(({ rows }) => rows.filter(row => row.includes('1')).slice(0, 12)) });
  check('It is typed beside the pointer', plain.left < 12 && turned.width - turned.right < 12, seen.map(({ left, right, width }) => ({ left, right, width })));
  const typed = await page.evaluate(() => { const t = document.querySelector('.text-editor'); return [getComputedStyle(t).textAlign, document.activeElement === t, t.value]; });
  check('The caret is with the typed text', typed.join() === 'right,true,FRL', typed);
  await toggle(); const back = await shown();
  check('Text stays open through the command and stays readable', Math.abs(back.left - plain.left) <= 1 && apart(plain.rows, back.rows) < .02, { left: back.left, off: apart(plain.rows, back.rows) });
  await toggle(); const again = await shown();
  const refusal = await page.evaluate(() => { const { doc, actions } = paintApp; doc.commit = () => { throw new Error('refused'); }; try { actions['commit-text'](); return 'applied'; } catch (error) { return error.message; } finally { delete doc.commit; } });
  await page.evaluate(() => { document.querySelector('.text-editor')?.focus(); paintApp.actions.grid(); paintApp.actions.grid(); }); const kept = await shown();
  check('Text that could not be applied stays open and reads normally', refusal !== 'applied' && kept.left === again.left && apart(again.rows, kept.rows) < .02, { refusal, off: apart(again.rows, kept.rows) });
  await apply(); const applied = await shown(again.box);
  check('Applied text takes the place it was typed on, turned over like the rest of the picture', Math.abs(applied.left - again.left) <= 3 && Math.abs(applied.right - again.right) <= 3 && apart(plain.rows, backwards(applied.rows)) < .25, { typed: [again.left, again.right], applied: [applied.left, applied.right], off: apart(plain.rows, backwards(applied.rows)) });
  await set(false);
}

/** The View menu, the label, a custom shortcut and a new start. */
async function theCommand(page, check) {
  const { frames } = tools(page), item = page.locator('#menu [data-command="mirror-view"]'), label = (at = page) => at.locator('#view-label').innerText(), openView = () => page.locator('[data-menu="view"]').click();
  await openView(); const first = [await item.getAttribute('role'), await item.getAttribute('aria-checked'), await label()]; await item.click(); await frames();
  const shown = await label(); await openView(); const second = await item.getAttribute('aria-checked'); await item.click(); await frames();
  check('View > Mirror view turns the mirror on and off, with a check and a label', first.join() === 'menuitemcheckbox,false,' && /Mirrored view/.test(shown) && second === 'true' && await label() === '', { first, shown, second });
  await page.evaluate(() => { paintApp.actions['hide-panels'](); paintApp.actions['mirror-view'](); }); await frames(); const visible = /Mirrored view/.test(await label()) && await page.locator('#view-label').isVisible(); await page.evaluate(() => { paintApp.actions['hide-panels'](); paintApp.actions['mirror-view'](); });
  check('The label shows while the panels are hidden', visible, visible);
  const other = await page.context().newPage();
  try {
    await other.goto(page.url()); await other.waitForFunction(() => window.paintApp);
    await other.evaluate(() => localStorage.setItem('sj-custom-shortcuts', JSON.stringify([{ shortcut: 'F8', target: 'command:mirror-view' }]))); await other.reload(); await other.waitForFunction(() => window.paintApp);
    await other.keyboard.press('F8'); const on = await label(other); await other.reload(); await other.waitForFunction(() => window.paintApp); const fresh = await label(other);
    check('A custom shortcut runs the command', /Mirrored view/.test(on), on); check('The app starts unmirrored', fresh === '', fresh);
    await other.evaluate(() => { void paintApp.actions['custom-shortcuts'](); }); const offered = await other.locator('#dialog option[value="command:mirror-view"]').count(); check('Custom shortcuts offers the command', offered > 0, offered);
  } finally { await other.evaluate(() => localStorage.removeItem('sj-custom-shortcuts')); await other.close(); }
}
