// Marks drawn over the picture (selection frame and handles, hatch, lasso line, rulers, symmetry lines, pending shapes, pixel grid)
// are drawn in screen pixels when the picture is zoomed in, on every display scale, and only for the part near the screen.
const SIZE = [800, 600];
// What the view keeps ready beyond the edge of the screen on each side, with room to line up with whole pixels.
const MARGIN = 256 + 20;
import { launchTestBrowser } from './test-browser.mjs';

/** Helpers in the page. `row` and `column` read a line of overlay pixels that starts some screen pixels from a place in the picture. */
function installMarks() {
  const overlay = document.querySelector('#overlay'), stage = document.querySelector('#stage'), viewport = document.querySelector('#viewport');
  const held = () => { const c = Object.assign(document.createElement('canvas'), { width: overlay.width, height: overlay.height }), ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(overlay, 0, 0); return ctx; };
  let pixels = null;
  window.marks = {
    /** Where the overlay's own pixels lie: the corner in the picture, in screen pixels from the corner of the stage, and their size. */
    place() {
      const box = overlay.getBoundingClientRect(), css = getComputedStyle(overlay), s = stage.getBoundingClientRect(), px = name => parseFloat(css[name]);
      const width = box.width - px('paddingLeft') - px('paddingRight');
      return { left: box.left + px('paddingLeft') - s.left, top: box.top + px('paddingTop') - s.top, unit: width / overlay.width, width: overlay.width, height: overlay.height };
    },
    take() { pixels = held(); return this.place(); },
    /** `count` RGBA pixels from `back` overlay pixels before the picture position, along a row or a column that lies `aside` pixels further. */
    line(x, y, across, back, count, aside = 0) {
      const { left, top, unit } = this.place(), z = paintApp.state.zoom, at = [Math.round((x * z - left) / unit), Math.round((y * z - top) / unit)];
      at[across ? 0 : 1] -= back; at[across ? 1 : 0] += aside;
      const { data } = pixels.getImageData(at[0], at[1], across ? count : 1, across ? 1 : count);
      return Array.from({ length: count }, (_, i) => [...data.subarray(i * 4, i * 4 + 4)]);
    },
    window: () => ({ width: viewport.clientWidth, height: viewport.clientHeight, dpr: devicePixelRatio }),
    scroll(x, y) { const z = paintApp.state.zoom; viewport.scrollLeft = x * z - viewport.clientWidth / 2; viewport.scrollTop = y * z - viewport.clientHeight / 2; },
    at(x, y) { const r = stage.getBoundingClientRect(), z = paintApp.state.zoom; return [r.left + x * z, r.top + y * z]; },
  };
}
const alpha = line => line.map(pixel => pixel[3]);
/** The lengths of the runs of pixels that are marked, and whether each pixel is either clear or as strong as `full`. */
function runs(line, full = 255) {
  const strength = alpha(line), out = [];
  strength.forEach((value, i) => { if (value > 12) { if (strength[i - 1] > 12) out[out.length - 1]++; else out.push(1); } });
  return { runs: out, crisp: strength.every(value => value <= 12 || Math.abs(value - full) <= 12) };
}

export async function verifySharpMarks(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state } }));
  try {
    await sharpAt(page, check, [1.37, 2, 4, 8]);
    await unchangedAt(page, check);
    await overlaySize(page, check);
    await followsTheScreen(page, check);
    for (const scale of [1.25, 1.5, 2]) {
      // A scale that Playwright sets on a page lays it out in CSS pixels. Started with the scale, the browser does it as on such a display.
      const browser = await launchTestBrowser([`--force-device-scale-factor=${scale}`, '--window-size=1100,860']);
      try {
        const other = await (await browser.newContext({ viewport: null })).newPage(); await other.goto(page.url()); await other.waitForFunction(() => window.paintApp); await other.waitForTimeout(100);
        await sharpAt(other, check, [1, 2, 8]); await onScreen(other, check);
      } finally { await browser.close(); }
    }
    await onScreen(page, check);
  } finally {
    await page.mouse.up();
    await page.evaluate(async ({ project, state }) => { delete window.marks; paintApp.setZoom(state.zoom); await paintApp.doc.load(project); Object.assign(paintApp.state, state); paintApp.doc.markSaved(); }, initial);
  }
}

function tools(page) {
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const fresh = async (tool, zoom, [x, y] = [300, 200], size = SIZE) => {
    await page.evaluate(([tool, zoom, size]) => {
      const { doc, state } = paintApp; if (!window.marks) throw new Error('no helpers');
      doc.newDocument(...size); Object.assign(state, { tool, grid: false, rulers: false, sjSymmetry: 'off', primary: '#2a7d3a', size: 1, fillStyle: 'none', outline: 'solid' });
      doc.begin(); const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, ...size); c.fillStyle = '#ed1c24'; c.fillRect(280, 180, 40, 40); doc.commit(); paintApp.setZoom(zoom);
    }, [tool, zoom, size]);
    await frames(); await page.evaluate(([x, y]) => marks.scroll(x, y), [x, y]); await frames();
  };
  const move = async (x, y) => page.mouse.move(...await page.evaluate(([x, y]) => marks.at(x, y), [x, y]));
  const take = async () => { await frames(); await page.evaluate(() => { marks.take(); }); };
  const line = (...where) => page.evaluate(where => marks.line(...where), where);
  return { frames, fresh, move, take, line };
}

/** Each mark is crisp: its lines are whole screen pixels wide and have no half covered pixels beside them. */
async function sharpAt(page, check, zooms) {
  await page.evaluate(installMarks);
  const { fresh, move, take, line } = tools(page), dpr = await page.evaluate(() => devicePixelRatio), wide = Math.max(1, Math.floor(dpr)), reach = Math.round(5 * dpr);
  for (const zoom of zooms) {
    const name = `at ${Math.round(zoom * 100)}%${dpr === 1 ? '' : ` on a ${dpr}x display`}`;
    const thin = (found, full) => { const { runs: widths, crisp } = runs(found, full); return crisp && widths.length === 1 && widths[0] === wide; };

    await fresh('select', zoom); await page.evaluate(() => paintApp.doc.selectRect(270, 170, 60, 50)); await take();
    const sides = { left: await line(270, 190, true, reach, reach * 2), right: await line(330, 190, true, reach, reach * 2), top: await line(290, 170, false, reach, reach * 2), bottom: await line(290, 220, false, reach, reach * 2) };
    check(`The selection frame is one screen pixel wide ${name}`, Object.values(sides).every(side => thin(side)), Object.fromEntries(Object.entries(sides).map(([key, side]) => [key, alpha(side).join()])));
    // Without a graphics card the ends of the dashes are rounded, which is up to 3 shades off.
    const near = shade => pixel => pixel.split(',').every((value, channel) => Math.abs(value - (channel < 3 ? shade : 255)) <= 4);
    const dashes = new Set((await line(270, 177, false, 0, Math.min(60, Math.floor(11 * zoom * dpr)), alpha(sides.left).findIndex(Boolean) - reach)).map(pixel => pixel.join()));
    check(`The dashes of the selection frame are white and dark without grey between them ${name}`, [255, 51].every(shade => [...dashes].some(near(shade))) && [...dashes].every(pixel => near(255)(pixel) || near(51)(pixel)), [...dashes]);
    // Beside the frame line, the rows above its middle belong to the handle alone.
    const handle = await line(300, 170 - 2 / zoom, true, reach * 3, reach * 6), size = runs(handle);
    const border = handle.filter(pixel => pixel[3] > 12).map(pixel => pixel[0]);
    check(`A selection handle is a crisp square ${name}`, size.crisp && size.runs.length === 1 && Math.abs(size.runs[0] - (6 * dpr + wide)) <= 1 && border[0] === 85 && border.at(-1) === 85 && border[wide] === 255 && border.at(-1 - wide) === 255, alpha(handle).join());

    // The sides of a turned selection are slanted, but its handles stay whole squares with a grey border.
    await fresh('select', zoom); await page.evaluate(() => { paintApp.doc.selectRect(270, 170, 60, 50); paintApp.doc.rotate(30); }); await take();
    const corner = await page.evaluate(() => paintApp.doc.getSelectionGeometry().handles[1]), block = []; for (let i = -reach * 2; i <= reach * 2; i++) block.push(...await page.evaluate(([x, y, reach, i]) => marks.line(x, y, true, reach * 2, reach * 4 + 1, i), [...corner, reach, i]));
    const outer = 2 * Math.round(3 * dpr) + wide, ring = outer ** 2 - (outer - 2 * wide) ** 2, found = block.filter(pixel => pixel.join() === '85,85,85,255').length;
    check(`The handles of a turned selection are crisp squares ${name}`, found >= ring && found <= ring + 3, { found, ring });

    await fresh('wand', zoom);
    // A step in the area, so that this edge is not under the frame.
    await page.evaluate(() => { const { doc } = paintApp; doc.begin(); const c = doc.activeLayer.canvas.getContext('2d'); c.fillStyle = '#ed1c24'; c.fillRect(310, 210, 25, 10); doc.commit(); doc.selectByColor(300, 200, { tolerance: 0 }); }); await take();
    const edge = (await line(320, 190, true, reach, reach * 2)).reverse(), opaque = edge.filter(pixel => pixel[3] > 250), dark = opaque.filter(pixel => pixel[0] < 20 && pixel[2] > 130), outside = alpha(edge).findIndex(Boolean);
    check(`The outline of a wand selection has crisp edges ${name}`, alpha(edge)[outside] > 250 && dark.length === 2 * wide && opaque.length >= 4 * wide && opaque.every(pixel => [10, 255].some(red => Math.abs(red - pixel[0]) < 6)), edge.map(pixel => pixel.join()));
    const hatch = alpha(await line(290, 200, true, 0, Math.round(16 * dpr)));
    check(`The hatch of a wand selection has separate stripes ${name}`, Math.max(...hatch) > 150 && Math.min(...hatch) < 25, hatch.join());

    await fresh('lasso', zoom); await move(270, 170); await page.mouse.down(); await move(325, 170); await move(325, 215); await take();
    const along = await line(280, 170, true, 0, Math.round(24 * dpr)), over = [];
    for (let i = 0; i < 12; i++) over.push(runs(await line(285 + i / zoom, 170, false, reach, reach * 2)), runs(await line(325, 185 + i / zoom, true, reach, reach * 2)));
    check(`The lasso line is one screen pixel wide ${name}`, over.every(({ runs: widths, crisp }) => crisp && (!widths.length || widths.length === 1 && widths[0] === wide)) && over.some(({ runs: widths }) => widths.length), over);
    check(`The dashes of the lasso line have crisp ends ${name}`, runs(along).crisp || zoom % 1 !== 0, alpha(along).join());
    await page.mouse.up();

    await fresh('sj-brush', zoom, [400, 300]); await page.evaluate(() => { paintApp.state.sjSymmetry = 'both'; paintApp.doc.dispatchEvent(new Event('change')); }); await take();
    const guides = []; for (let i = 0; i < 12; i++) guides.push(runs(await line(400, 280 + i / zoom, true, reach, reach * 2), 178), runs(await line(380 + i / zoom, 300, false, reach, reach * 2), 178));
    check(`Symmetry lines are one screen pixel wide ${name}`, guides.every(({ runs: widths, crisp }) => crisp && (!widths.length || widths.length === 1 && widths[0] === wide)) && guides.some(({ runs: widths }) => widths.length), guides);

    await fresh('rectangle', zoom); await move(270, 170); await page.mouse.down(); await move(330, 220); await page.mouse.up(); await take();
    const shape = []; for (let i = 0; i < 9; i++) shape.push(runs(await line(270, 180 + i / zoom, true, reach, reach * 2)), runs(await line(280 + i / zoom, 220, false, reach, reach * 2)));
    check(`The frame of a pending shape is one screen pixel wide ${name}`, shape.every(({ runs: widths, crisp }) => crisp && (!widths.length || widths.length === 1 && widths[0] === wide)) && shape.some(({ runs: widths }) => widths.length), shape);
    const stem = await line(300, 170 - 12 / zoom, true, reach, reach * 2), knob = runs(await line(330, 220 + 2 / zoom, true, reach * 2, reach * 4));
    check(`The handles of a pending shape are crisp ${name}`, thin(stem) && knob.crisp && knob.runs.length === 1 && Math.abs(knob.runs[0] - (6 * dpr + wide)) <= 1, { stem: alpha(stem).join(), knob });
    await page.keyboard.press('Escape');

    await fresh('select', zoom, [300, 0]); await page.evaluate(() => { paintApp.state.rulers = true; paintApp.doc.dispatchEvent(new Event('change')); }); await take();
    const tick = await line(300, 2 / zoom, true, reach, reach * 2 - Math.round(2 * dpr)), digits = []; for (let y = 4; y < 14 * dpr; y++) digits.push(await line(300, y / zoom / dpr, true, -Math.round(2 * dpr), Math.round(22 * dpr)));
    const ink = digits.flat().map(pixel => pixel[3]);
    check(`Ruler marks and numbers are crisp ${name}`, thin(tick) && Math.max(...ink) > 200 && ink.filter(value => value > 12).length < 110 * dpr * dpr && ink.filter(value => value > 12).length > 30, { tick: alpha(tick).join(), most: Math.max(...ink), inked: ink.filter(value => value > 12).length });

    if (zoom >= 4 && zoom % 1 === 0) {
      await fresh('select', zoom); await page.evaluate(() => { paintApp.state.grid = true; paintApp.doc.dispatchEvent(new Event('change')); }); await take();
      const cell = zoom * dpr, across = alpha(await line(300.5, 200.5, true, 0, cell * 4)), lit = across.filter(value => value > 12);
      check(`Pixel grid lines are one screen pixel wide ${name}`, lit.length === 4 * wide && lit.every(value => Math.abs(value - 89) <= 3), across.join());
    }
  }
}

/** At 100% and below the overlay has the pixels it always had. The painter here draws the marks the way they were drawn before. */
async function unchangedAt(page, check) {
  await page.evaluate(installMarks);
  const { fresh, move, take } = tools(page);
  const differs = (kind, zoom) => page.evaluate(([kind, zoom]) => {
    const { doc } = paintApp, overlay = document.querySelector('#overlay'), unit = 1 / zoom;
    const make = options => Object.assign(document.createElement('canvas'), { width: doc.width, height: doc.height }).getContext('2d', options);
    const read = canvas => { const copy = make({ willReadFrequently: true }); copy.drawImage(canvas, 0, 0); return copy.getImageData(0, 0, doc.width, doc.height).data; };
    // Drawn on the same kind of canvas as the overlay, because a graphics card rounds differently.
    const wanted = make(); wanted.lineWidth = unit;
    const path = points => { wanted.beginPath(); points.forEach((p, i) => i ? wanted.lineTo(...p) : wanted.moveTo(...p)); };
    if (kind === 'select' || kind === 'wand') {
      const { x, y, width, height } = doc.getSelectionGeometry().bounds;
      if (kind === 'wand') {
        const tile = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }), t = tile.getContext('2d'); t.lineWidth = 1.2;
        for (const [color, shift] of [['rgba(255,255,255,.8)', 0], ['rgba(0,60,140,.8)', 1.5]]) { t.strokeStyle = color; t.beginPath(); for (const offset of [-8, 0, 8]) { t.moveTo(offset + shift, 8); t.lineTo(offset + shift + 8, 0); } t.stroke(); }
        const pattern = wanted.createPattern(tile, 'repeat'); pattern.setTransform(new DOMMatrix().translate(x, y).scale(unit)); wanted.fillStyle = pattern; wanted.fillRect(x, y, width, height); wanted.lineCap = 'square';
        for (const [size, color] of [[3.5, '#fff'], [1.5, '#0a3d91']]) { wanted.lineWidth = size * unit; wanted.strokeStyle = color; wanted.beginPath(); for (const [x1, y1, x2, y2] of [[x, y, x + width, y], [x, y, x, y + height], [x + width, y, x + width, y + height], [x, y + height, x + width, y + height]]) { wanted.moveTo(x1, y1); wanted.lineTo(x2, y2); } wanted.stroke(); }
        wanted.lineWidth = unit; wanted.lineCap = 'butt';
      }
      path([[x, y], [x + width, y], [x + width, y + height], [x, y + height]]); wanted.closePath(); wanted.strokeStyle = '#fff'; wanted.stroke(); wanted.strokeStyle = '#333'; wanted.setLineDash([4 * unit, 4 * unit]); wanted.stroke(); wanted.setLineDash([]);
      const k = 6 * unit; wanted.fillStyle = '#fff'; wanted.strokeStyle = '#555';
      for (const [hx, hy] of [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]]) for (const draw of ['fillRect', 'strokeRect']) wanted[draw](x + hx * width - k / 2, y + hy * height - k / 2, k, k);
    } else if (kind === 'lasso') { wanted.strokeStyle = '#444'; wanted.setLineDash([4 * unit, 4 * unit]); path([[270, 170], [324, 170], [324, 214]]); wanted.stroke(); }
    else if (kind === 'sj-brush') {
      const reach = Math.hypot(doc.width, doc.height); wanted.translate(doc.width / 2, doc.height / 2); wanted.strokeStyle = 'rgba(0,120,212,.7)'; wanted.setLineDash([6 * unit, 4 * unit]);
      wanted.beginPath(); for (const a of [Math.PI / 2, Math.PI]) { wanted.moveTo(-Math.cos(a) * reach, -Math.sin(a) * reach); wanted.lineTo(Math.cos(a) * reach, Math.sin(a) * reach); } wanted.stroke(); wanted.resetTransform();
    } else {
      wanted.font = `${10 * unit}px sans-serif`; wanted.fillStyle = '#777';
      for (let i = 0; i < doc.width; i += 100) { wanted.fillText(String(i), i + 2 * unit, 12 * unit); wanted.fillRect(i, 0, unit, 5 * unit); }
      for (let i = 100; i < doc.height; i += 100) wanted.fillText(String(i), 2 * unit, i);
    }
    const a = read(overlay), b = read(wanted.canvas); let off = 0, drawn = 0, most = 0;
    for (let i = 3; i < a.length; i += 4) { if (b[i]) drawn++; const d = Math.abs(a[i] - b[i]); most = Math.max(most, d); if (d > 8) off++; }
    return { off, drawn, most, size: [overlay.width, overlay.height] };
  }, [kind, zoom]);
  for (const zoom of [1, .5]) for (const kind of ['select', 'wand', 'lasso', 'sj-brush', 'rulers']) {
    await fresh(kind === 'rulers' ? 'select' : kind, zoom);
    if (kind === 'select') await page.evaluate(() => paintApp.doc.selectRect(270, 170, 60, 50));
    if (kind === 'wand') await page.evaluate(() => paintApp.doc.selectByColor(300, 200, { tolerance: 0 }));
    if (kind === 'lasso') { await move(270, 170); await page.mouse.down(); await move(324, 170); await move(324, 214); }
    if (kind === 'sj-brush') await page.evaluate(() => { paintApp.state.sjSymmetry = 'both'; paintApp.doc.dispatchEvent(new Event('change')); });
    if (kind === 'rulers') await page.evaluate(() => { paintApp.state.rulers = true; paintApp.doc.dispatchEvent(new Event('change')); });
    await take(); const result = await differs(kind, zoom); await page.mouse.up();
    check(`The ${kind} marks are unchanged at ${zoom * 100}%`, result.off === 0 && result.drawn >= 80 && result.size.join() === SIZE.join(), result);
  }
}

/** The overlay holds no more than the part near the screen, however large the picture is. */
async function overlaySize(page, check) {
  await page.evaluate(installMarks);
  const { fresh, move, frames } = tools(page);
  for (const [size, zoom] of [[[5000, 4000], 8], [[5000, 4000], 2], [[12000, 2400], 8]]) {
    await fresh('select', zoom, [size[0] / 2, size[1] / 2], size);
    const part = await page.evaluate(() => ({ ...marks.place(), ...{ window: marks.window() } })), room = [part.window.width, part.window.height].map(length => length + MARGIN * 2);
    check(`The overlay of a ${size.join(' x ')} picture at ${zoom * 100}% is no larger than the visible area needs`, part.width <= room[0] && part.height <= room[1] && Math.abs(part.unit - 1) < 1e-3, { part, room });
  }
  // A selection drag asks the overlay for no more than that either, and hides the marks.
  await fresh('select', 8, [2500, 2000], [5000, 4000]); await page.evaluate(() => paintApp.doc.selectRect(2450, 1980, 80, 40)); await frames();
  const cleared = await page.evaluateHandle(() => { const { prototype } = CanvasRenderingContext2D, { clearRect } = prototype, overlay = document.querySelector('#overlay'), sizes = [];
    prototype.clearRect = function (x, y, w, h) { if (this.canvas === overlay) sizes.push(w * h); return clearRect.call(this, x, y, w, h); }; return () => { prototype.clearRect = clearRect; return sizes; }; });
  await move(2490, 2000); await page.mouse.down(); for (let i = 1; i <= 6; i++) { await move(2490 + i * 2, 2000 + i); await frames(); }
  const held = await page.evaluate(() => { const o = document.querySelector('#overlay'), w = marks.window(); return { pixels: o.width * o.height, window: w }; });
  await page.mouse.up(); const sizes = await cleared.evaluate(stop => stop());
  check('Moving a selection at 800% on a 5000 x 4000 picture redraws no more overlay than the visible area needs', sizes.length >= 6 && Math.max(...sizes) <= (held.window.width + MARGIN * 2) * (held.window.height + MARGIN * 2), { sizes, held });
}

/** Scrolling, zooming and a new window size keep the marks on their place in the picture, and the pointer on the pixel under it. */
async function followsTheScreen(page, check) {
  await page.evaluate(installMarks);
  const { fresh, move, take, line, frames } = tools(page), viewport = page.viewportSize();
  await fresh('select', 8, [60, 50]); await page.evaluate(() => paintApp.doc.selectRect(40, 40, 700, 500)); await take();
  const corner = async (x, y) => { await take(); return runs(await line(x, y - 2 / 8, true, 12, 24)); };
  const places = {};
  for (const [x, y] of [[40, 40], [740, 40], [740, 540], [40, 540]]) { await page.evaluate(([x, y]) => marks.scroll(x, y), [x, y]); places[`${x},${y}`] = await corner(x, y); }
  check('After scrolling at 800% every corner handle is drawn crisply at its place', Object.values(places).every(({ runs: found, crisp }) => crisp && found.length === 1 && found[0] === 7), places);
  await page.evaluate(() => marks.scroll(740, 540)); await frames(); await page.setViewportSize({ width: 1800, height: 1100 }); await page.evaluate(() => marks.scroll(740, 540)); const grown = await corner(740, 540);
  const filled = await page.evaluate(() => { const p = marks.place(), s = document.querySelector('#stage').getBoundingClientRect(), v = document.querySelector('#viewport').getBoundingClientRect(); return p.left + s.left <= Math.max(v.left, s.left) + 1 && p.top + s.top <= Math.max(v.top, s.top) + 1 && p.left + p.width * p.unit + s.left >= Math.min(v.right, s.right) - 20 && p.top + p.height * p.unit + s.top >= Math.min(v.bottom, s.bottom) - 20; });
  check('A larger window is filled with marks at 800%', filled && grown.crisp && grown.runs[0] === 7, { grown, filled });
  await page.setViewportSize(viewport); await frames();
  // The window on a display with another scale. Its size changes too, because the browser reports nothing for an emulated scale alone.
  await fresh('select', 1); await page.evaluate(() => paintApp.doc.selectRect(270, 170, 60, 50)); const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setDeviceMetricsOverride', { ...viewport, width: viewport.width + 20, deviceScaleFactor: 2, mobile: false });
  await page.waitForFunction(() => Math.abs(marks.place().unit - .5) < 1e-3, null, { timeout: 5000 }).catch(() => {}); await take();
  const finer = { dpr: await page.evaluate(() => devicePixelRatio), unit: await page.evaluate(() => marks.place().unit), side: runs(await line(270, 190, true, 8, 16)) };
  check('Marks stay sharp when the window moves to a display with another scale', Math.abs(finer.unit - .5) < 1e-3 && finer.side.crisp && finer.side.runs.join() === '2', finer);
  await session.detach(); await page.setViewportSize({ ...viewport, width: viewport.width + 1 }); await page.setViewportSize(viewport); await frames();

  for (const zoom of [1, 1.37, 2, 8]) {
    await fresh('pixel-pen', zoom); const wrong = [];
    for (const [x, y] of [[300, 200], [331, 188], [20, 30], [770, 590]]) {
      await page.evaluate(([x, y]) => marks.scroll(x, y), [x, y]); await frames();
      const at = await page.evaluate(([x, y]) => marks.at(x + .5, y + .5), [x, y]); await page.mouse.click(...at); await frames();
      const color = await page.evaluate(([x, y]) => [...paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join(), [x, y]);
      if (color !== '42,125,58,255') wrong.push({ x, y, color });
    }
    check(`A click at ${Math.round(zoom * 100)}% paints the pixel under the pointer`, !wrong.length, wrong);
  }
  await fresh('select', 8); await page.evaluate(() => paintApp.doc.selectRect(270, 170, 60, 50)); await frames();
  const read = await page.evaluate(() => { const at = [[270, 170], [300, 170], [285, 190]], all = paintApp.doc.composite().getContext('2d'); return at.map(([x, y]) => [...all.getImageData(x, y, 1, 1).data].join()); });
  check('Marks are not part of the picture that is saved and read for color', read.join(' ') === '128,128,128,255 128,128,128,255 237,28,36,255', read);
  await move(305, 190);
}

/** What the window shows is what the overlay holds: a frame over grey is the same few pixels wide in a screenshot. */
async function onScreen(page, check) {
  await page.evaluate(installMarks);
  const { fresh, frames } = tools(page), dpr = await page.evaluate(() => devicePixelRatio), wide = Math.max(1, Math.floor(dpr));
  const wrong = [];
  for (const zoom of [1.25, 2, 3.3, 8]) for (const [x, y] of [[300, 200], [303.3, 201.7], [431.9, 377.1], [500, 420]]) {
    await fresh('select', zoom, [x, y]); await page.evaluate(([x, y]) => { paintApp.doc.fill(300, 200, '#808080'); paintApp.doc.selectRect(Math.round(x) - 20, Math.round(y) - 15, 40, 30); }, [x, y]); await frames();
    const [left, top] = await page.evaluate(([x, y]) => marks.at(Math.round(x) - 20, Math.round(y) - 8), [x, y]), [across, above] = await page.evaluate(([x, y]) => marks.at(Math.round(x) - 10, Math.round(y) - 15), [x, y]);
    for (const clip of [{ x: Math.floor(left) - 8, y: Math.floor(top), width: 16, height: 2 }, { x: Math.floor(across), y: Math.floor(above) - 8, width: 2, height: 16 }]) {
      const shot = (await page.screenshot({ clip })).toString('base64');
      const found = await page.evaluate(async png => { const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode(); const { width, height } = image, c = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d'); c.drawImage(image, 0, 0); return [...c.getImageData(0, 0, width > height ? width : 1, width > height ? 1 : height).data].filter((_, i) => i % 4 === 0); }, shot);
      // Without a graphics card the line and the pixels beside it are rounded by up to 6 shades.
      const near = shade => value => Math.abs(value - shade) <= 8, marked = found.filter(value => !near(128)(value));
      if (marked.length !== wide || !marked.every(value => near(255)(value) || near(51)(value))) wrong.push({ zoom, x, y, found: found.join() });
    }
  }
  check(`The frame on screen is as sharp as the overlay on a ${dpr}x display`, !wrong.length, wrong);
}
