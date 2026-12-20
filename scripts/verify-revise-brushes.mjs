// Brushes that rework the paint already there: sharpen, blend modes, posterize, whole pixels, water, clone, normal maps and the
// scattered or colored smudge. What each ability does under the hand. verify-clone-source.mjs has the step that sets the source.
import { giveBrushTools } from './verify-path-brushes.mjs';

export async function verifyReviseBrushes(page, check) {
  await giveBrushTools(page);
  await page.evaluate(() => {
    const { surface } = window.pathBrushTools;
    Object.assign(window.pathBrushTools, {
      at: (c, x, y) => [...c.getImageData(x, y, 1, 1).data],
      light: ([r, g, b]) => r * .3 + g * .59 + b * .11,
      /** A picture of upright stripes, [color, width] each. */
      stripes(list, height = 200) {
        const c = surface(list.reduce((sum, [, width]) => sum + width, 0), height); let x = 0;
        for (const [color, width] of list) { if (color) { c.fillStyle = color; c.fillRect(x, 0, width, height); } x += width; }
        return c;
      },
      /** A picture in which pixels near each other have different colors. */
      speckled(width = 300, height = 200) {
        const c = surface(width, height), image = c.createImageData(width, height), { data } = image;
        for (let i = 0, n = 0; i < data.length; i += 4, n++) { data[i] = n * 73 % 256; data[i + 1] = n * 151 % 256; data[i + 2] = n * 31 % 256; data[i + 3] = 255; }
        c.putImageData(image, 0, 0); return c;
      },
    });
  });
  for (const part of [tones, focus, water, wholePixels, cells, clone, cloneCopies, normals, smudge, everyBrush]) await part(page, check);
}

async function tones(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, stripes, at, light } = window.pathBrushTools, whole = { hardness: 100, flow: 100 }, options = { color: '#2060d0', size: 60 };
    const colors = ['#202020', '#808080', '#e0e0e0', '#c04040', '#e0c020', null], line = along([[0, 100], [360, 100]]), picture = () => stripes(colors.map(color => [color, 60])), read = c => colors.map((_, i) => at(c, i * 60 + 30, 100));
    const blended = async mix => read(await stroke(picture(), { effect: 'tint', mix, overlap: 'even', ...whole }, line, options)), old = read(picture()), color = await blended('color'), over = await blended('overlay');
    // Crossing itself makes a brush that builds up stronger, and an even one not.
    const cross = along([[20, 100], [180, 100], [180, 20], [100, 20], [100, 190]]), twice = {};
    for (const overlap of ['build', 'even']) {
      const c = surface(200, 200); c.fillStyle = '#808080'; c.fillRect(0, 0, 200, 200);
      await stroke(c, { effect: 'tint', mix: 'color', overlap, hardness: 100, flow: 25 }, cross, { color: '#2060d0', size: 30 }); twice[overlap] = [at(c, 60, 100)[2], at(c, 100, 100)[2]];
    }
    const ramp = surface(), g = ramp.createLinearGradient(0, 0, 300, 0); g.addColorStop(0, '#000000'); g.addColorStop(1, '#ffc080'); ramp.fillStyle = g; ramp.fillRect(0, 0, 300, 200);
    const poster = { effect: 'posterize', levels: 4, ...whole }, row = c => [...c.getImageData(5, 100, 290, 1).data].filter((_, i) => i % 4 < 3), far = along([[0, 100], [300, 100]]);
    const before = row(ramp), once = row(await stroke(ramp, poster, far, { size: 40 })), again = row(await stroke(ramp, poster, far, { size: 40 }));
    return { old, color, over, shift: color.map((c, i) => Math.abs(light(c) - light(old[i]))), twice, levels: [...new Set(once)].sort((a, b) => a - b), off: Math.max(...once.map((v, i) => Math.abs(v - before[i]))), stays: again.join() === once.join() };
  });
  check('the Color blend mode takes the hue of the chosen color and keeps every lightness', found.shift.every(shift => shift <= 2) && found.color.slice(0, 5).every(([r, g, b]) => b > g && g > r), found);
  // Worked out by hand from the overlay rule, for #2060d0 over mid gray and light gray.
  check('the Overlay blend mode colors the middle tones and leaves light ones light', [[1, [33, 97, 208]], [2, [201, 216, 244]]].every(([i, want]) => want.every((value, n) => Math.abs(found.over[i][n] - value) <= 3)), found.over);
  check('blend modes add nothing to an empty layer', found.color[5][3] === 0 && found.over[5][3] === 0, found);
  check('a tint builds up where the stroke crosses itself, or stays even', found.twice.build[1] > found.twice.build[0] + 5 && Math.abs(found.twice.even[1] - found.twice.even[0]) <= 1, found.twice);
  check('posterize leaves only its levels, each color at the nearest one, and a second stroke changes nothing', found.levels.every(level => [0, 85, 170, 255].includes(level)) && found.levels.length >= 3 && found.off <= 43 && found.stays, found);
}

async function focus(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, at, speckled } = window.pathBrushTools, brush = { effect: 'sharpen', detail: 3, hardness: 60, flow: 80 }, line = along([[0, 100], [300, 100]]), options = { size: 80 };
    const soft = () => { const c = surface(); c.fillStyle = '#404040'; c.fillRect(0, 0, 300, 200); c.filter = 'blur(2px)'; c.fillStyle = '#c0c0c0'; c.fillRect(150, -50, 300, 300); c.filter = 'none'; return c; };
    const edge = c => { const row = Array.from({ length: 60 }, (_, i) => at(c, 120 + i, 100)[0]); return { steep: Math.max(...row.slice(1).map((v, i) => v - row[i])), low: Math.min(...row), high: Math.max(...row) }; };
    const third = soft(); for (let i = 0; i < 3; i++) await stroke(third, brush, line, options);
    const flat = surface(); flat.fillStyle = '#b06030'; flat.fillRect(0, 0, 150, 200); await stroke(flat, brush, along([[0, 100], [120, 100]]), options);
    const rim = surface(), g = rim.createRadialGradient(150, 100, 10, 150, 100, 60); g.addColorStop(0, 'rgb(200 60 40 / 1)'); g.addColorStop(1, 'rgb(200 60 40 / 0)'); rim.fillStyle = g; rim.fillRect(0, 0, 300, 200);
    const alphas = c => [...c.getImageData(0, 0, 300, 200).data].filter((_, i) => i % 4 === 3).join(), kept = alphas(rim); await stroke(rim, brush, line, options);
    // A tile is 128 pixels wide. Detail across its edge must look like detail anywhere else.
    const seams = speckled(), middle = speckled(), old = speckled(); await stroke(seams, brush, along([[128, 0], [128, 200]]), options); await stroke(middle, brush, along([[90, 0], [90, 200]]), options);
    const change = (c, x) => { let sum = 0; for (let y = 20; y < 180; y++) sum += Math.abs(at(c, x, y)[0] - at(old, x, y)[0]); return sum / 160; };
    // Fine grain is left alone, also along the end of the layer, where the cover changes but the color does not.
    const grain = () => { const c = surface(); c.fillStyle = '#7c7c7c'; c.fillRect(0, 0, 300, 110); c.fillStyle = '#828282'; for (let y = 0; y < 110; y++) for (let x = y * 7 % 3; x < 300; x += 3) c.fillRect(x, y, 1, 1); return c; };
    const ends = await stroke(grain(), brush, line, options), fresh = grain(), end = [92, 108].map(y => { let sum = 0; for (let x = 60; x < 240; x++) sum += Math.abs(at(ends, x, y)[0] - at(fresh, x, y)[0]); return sum / 180; });
    return { end, before: edge(soft()), after: edge(await stroke(soft(), brush, line, options)), third: edge(third), flat: [at(flat, 60, 100), at(flat, 260, 100)], alpha: alphas(rim) === kept, seam: [change(seams, 127), change(seams, 128), change(middle, 90)] };
  });
  check('sharpening makes a soft edge steeper and leaves flat color alone', found.after.steep > found.before.steep * 1.4 && found.flat[0].join() === '176,96,48,255', found);
  check('sharpening again and again does not burn the edge out', found.third.low > 0 && found.third.high < 255, found.third);
  check('sharpening keeps see-through edges and adds nothing to an empty layer', found.alpha && found.flat[1][3] === 0, found);
  check('sharpening does not bring out grain along the end of the paint', found.end[1] < found.end[0] * 1.3 && found.end[0] < 4, found.end);
  check('sharpening looks the same across the tiles it works in', Math.abs(found.seam[0] - found.seam[2]) < 6 && Math.abs(found.seam[1] - found.seam[2]) < 6, found.seam);
}

async function water(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, stripes, at, light } = window.pathBrushTools, brush = { effect: 'water', pooling: 80, bleed: 0, flow: 100 }, options = { size: 60 }, line = along([[20, 100], [280, 100]]);
    const wash = async (settings, more) => { const c = surface(); c.fillStyle = '#b0707c'; c.fillRect(0, 0, 300, 200); await stroke(c, { ...brush, ...settings }, line, { ...options, ...more }); return Array.from({ length: 41 }, (_, i) => light(at(c, 150, 65 + i))); };
    const full = await wash(), none = await wash({ pooling: 0 }), faint = await wash({}, { opacity: .4 });
    const edge = await stroke(stripes([['#202020', 150], ['#f0f0f0', 150]]), brush, line, options), empty = await stroke(surface(), brush, line, options);
    return { old: light([176, 112, 124]), dark: Math.min(...full), middle: full[35], none: Math.min(...none), faint: Math.min(...faint), mixed: light(at(edge, 146, 100)), empty: empty.getImageData(0, 0, 300, 200).data.some(Boolean) };
  });
  check('a water stroke leaves a darker fringe and clears the paint inside it', found.dark < found.old - 12 && found.middle >= found.old - 1 && found.none > found.dark + 8, found);
  check('opacity makes the whole water stroke fainter', found.faint > found.dark + 4 && found.faint < found.old - 3, found);
  check('water lets edges inside the stroke run into each other and paints nothing by itself', found.mixed > 45 && !found.empty, found);
}

async function wholePixels(page, check) {
  const found = await page.evaluate(async () => {
    const { along, stroke, stripes } = window.pathBrushTools, warp = { effect: 'warp', warp: 'push', hardness: 40, flow: 100 }, list = [['#d04030', 80], ['#f0c030', 70], ['#3060b0', 70], ['#208050', 80]], counts = {};
    const words = c => new Uint32Array(c.getImageData(0, 0, 300, 200).data.buffer), old = words(stripes(list));
    for (const moves of ['smooth', 'whole']) { const now = words(await stroke(stripes(list), { ...warp, moves }, along([[60, 100], [240, 80], [100, 130]]), { size: 70 })); counts[moves] = { colors: new Set(now).size, moved: now.filter((word, i) => word !== old[i]).length }; }
    return counts;
  });
  check('a warp that moves whole pixels adds no new color', found.whole.colors === 4 && found.whole.moved > 1000 && found.smooth.colors > 50, found);
}

async function cells(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, speckled } = window.pathBrushTools, brush = { effect: 'pixelize', cell: 25, hardness: 100, flow: 100 }, options = { size: 80 };
    // Cells are 20 pixels wide and start from the middle of the picture, (150, 100).
    const c = await stroke(speckled(), brush, along([[40, 100], [260, 100]]), options), wrong = [], old = speckled();
    for (let y = 80; y < 120; y += 20) for (let x = 70; x < 230; x += 20) {
      const now = c.getImageData(x, y, 20, 20).data, was = old.getImageData(x, y, 20, 20).data, sums = [0, 0, 0]; for (let i = 0; i < was.length; i++) if (i % 4 < 3) sums[i % 4] += was[i] / 400;
      if (now.some((value, i) => value !== now[i % 4]) || sums.some((sum, n) => Math.abs(sum - now[n]) > 1.5)) wrong.push([x, y, [...now.slice(0, 4)], sums]);
    }
    // A stroke that begins somewhere else uses the same cells.
    const other = await stroke(speckled(), brush, along([[47, 107], [253, 107]]), options), same = c.getImageData(70, 80, 160, 40).data.join() === other.getImageData(70, 80, 160, 40).data.join();
    // Half a cell of paint gives a half see-through cell of the same color.
    const half = surface(); half.fillStyle = '#e02040'; half.fillRect(150, 0, 10, 200); await stroke(half, brush, along([[60, 110], [240, 110]]), options);
    return { wrong, same, half: [...half.getImageData(165, 105, 1, 1).data], beside: half.getImageData(145, 105, 1, 1).data[3] };
  });
  check('pixelize gives every cell of a still grid the average of its pixels', !found.wrong.length && found.same, found);
  check('pixelize mixes empty pixels in without changing the color', Math.abs(found.half[3] - 128) <= 2 && Math.abs(found.half[0] - 224) <= 2 && Math.abs(found.half[1] - 32) <= 2 && found.beside === 0, found);
}

async function clone(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, speckled, at } = window.pathBrushTools, { createSjStroke } = await import('/src/sj-brushes.js'), brush = { effect: 'clone', hardness: 100, flow: 100, pressure: 0 }, options = { size: 30 }, line = [[40, 60], [260, 60]], near = { ...options, cloneFrom: { dx: -12, dy: 5 } };
    const wrong = c => { const a = c.getImageData(40, 50, 220, 20).data, b = speckled().getImageData(28, 55, 220, 20).data; let off = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) off++; return off; };
    // The stroke runs over what it copies from, so it would copy its own copies if the source were not that of its start.
    const once = await stroke(speckled(), brush, along(line), near), batched = speckled(), live = createSjStroke(batched, brush, { ...near, batch: true });
    for (const point of along(line, { gap: 1 })) { live.move(...point); live.flush(); } live.end();
    // From x = 120 the source is empty up to x = 220, half see-through up to 260, then empty, then outside the picture.
    const faint = surface(); faint.fillStyle = '#3070b0'; faint.fillRect(0, 0, 150, 200); faint.fillStyle = 'rgb(200 40 40 / .5)'; faint.fillRect(220, 0, 40, 200);
    await stroke(faint, brush, along([[20, 100], [280, 100]]), { ...options, cloneFrom: { dx: 160, dy: 0 } });
    const still = speckled(), all = c => c.getImageData(0, 0, 300, 200).data.join(), before = all(still); await stroke(still, brush, along(line), options); const without = all(still) === before;
    await stroke(still, brush, along(line), { ...options, cloneFrom: { dx: 900, dy: 0 } });
    return { once: wrong(once), batched: wrong(batched), empty: at(faint, 20, 100), over: at(faint, 80, 100), away: at(faint, 170, 100), outside: at(faint, 250, 100), without, beyond: all(still) === before };
  });
  check('a clone stroke copies every pixel exactly, as the picture was when the stroke began', found.once === 0 && found.batched === 0, found);
  check('empty and see-through spots of the source let the old paint show', found.empty.join() === '48,112,176,255' && [124, 76, 108, 255].every((value, i) => Math.abs(value - found.over[i]) <= 2) && found.away[3] === 0 && [200, 40, 40, 128].every((value, i) => Math.abs(value - found.outside[i]) <= 2), found);
  check('a clone stroke without a source, or with one outside the picture, changes nothing', found.without && found.beyond, found);

  const work = await page.evaluate(async () => {
    const { along, stroke } = window.pathBrushTools, canvas = document.createElement('canvas'); canvas.width = 4000; canvas.height = 3000; const c = canvas.getContext('2d', { willReadFrequently: true }), own = CanvasRenderingContext2D.prototype, { getImageData, drawImage } = own;
    let read = 0, copies = 0;
    own.getImageData = function (x, y, width, height) { read += width * height; return getImageData.call(this, x, y, width, height); };
    own.drawImage = function (image, ...rest) { if (image.width * image.height > 1e6) copies++; return drawImage.call(this, image, ...rest); };
    try { await stroke(c, { effect: 'clone', hardness: 100 }, along([[300, 300], [800, 300]]), { size: 40, cloneFrom: { dx: 2500, dy: 2000 } }); } finally { Object.assign(own, { getImageData, drawImage }); }
    return { share: read / canvas.width / canvas.height, copies };
  });
  check('a clone stroke reads only near the pointer and near its source', work.share > 0 && work.share < .05 && !work.copies, work);
}

async function cloneCopies(page, check) {
  const found = await page.evaluate(async () => {
    const { along, stroke, speckled } = window.pathBrushTools, { symmetryMatrices } = await import('/src/sj-brushes.js'), brush = { effect: 'clone', hardness: 100, flow: 100 };
    const c = await stroke(speckled(), brush, along([[40, 60], [110, 60]]), { size: 30, cloneFrom: { dx: 20, dy: 90 }, mirrors: symmetryMatrices('vertical', 300, 200) }), { data } = c.getImageData(0, 0, 300, 200), old = speckled().getImageData(0, 0, 300, 200).data;
    let twin = 0, main = 0;
    for (let y = 50; y < 70; y++) for (let x = 40; x < 110; x++) {
      if ([0, 1, 2, 3].some(n => data[(y * 300 + x) * 4 + n] !== data[(y * 300 + 299 - x) * 4 + n])) twin++;
      if (data[(y * 300 + x) * 4] !== old[((y + 90) * 300 + x + 20) * 4]) main++;
    }
    return { twin, main };
  });
  check('mirrored copies of a clone stroke are mirrored pictures of it', found.twin === 0 && found.main === 0, found);
}

async function normals(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, at } = window.pathBrushTools, { symmetryMatrices } = await import('/src/sj-brushes.js'), brush = { effect: 'normal', hardness: 100, spacing: 5, slope: 45 }, size = { size: 40 };
    const middle = async (corners, settings, options) => at(await stroke(surface(), { ...brush, ...settings }, along(corners), { ...size, ...options }), 150, 100);
    const ways = { right: [[60, 100], [240, 100]], left: [[240, 100], [60, 100]], up: [[150, 180], [150, 20]], down: [[150, 20], [150, 180]] }, seen = {};
    for (const [way, corners] of Object.entries(ways)) seen[way] = await middle(corners);
    const flipped = await middle(ways.up, { green: 'down' }), steep = await middle(ways.right, { slope: 90 }), tap = at(await stroke(surface(), brush, [[150, 100, .5, 0]], size), 150, 100), colored = await middle(ways.right, {}, { color: '#ff0000', palette: [[0x00ff00]] });
    const start = at(await stroke(surface(), brush, along(ways.right), size), 45, 100), twin = at(await stroke(surface(), brush, along([[40, 60], [120, 60]]), { ...size, mirrors: symmetryMatrices('vertical', 300, 200) }), 220, 60);
    // Where the soft edges of two directions meet, the result still points somewhere with full length.
    const soft = { ...brush, hardness: 0 }, crossed = await stroke(surface(), soft, along([[20, 90], [280, 90]]), { size: 80 }); await stroke(crossed, soft, along([[150, 190], [150, 10]]), { size: 60 });
    let short = 1, long = 1, mixed = 0;
    for (let y = 80; y < 100; y++) for (let x = 122; x < 178; x++) {
      const [r, g, b, a] = at(crossed, x, y), length = Math.hypot(r / 127.5 - 1, g / 127.5 - 1, b / 127.5 - 1);
      if (a === 255) { short = Math.min(short, length); long = Math.max(long, length); if (g > 135 && r > 135) mixed++; }
    }
    return { seen, flipped, steep, tap, colored, start, twin, short, long, mixed };
  });
  // A slope of 45 degrees: 127.5 + 127.5 * sin 45 = 218, and 127.5 - 90 = 37.
  const near = (got, want) => want.every((value, i) => Math.abs(got[i] - value) <= 3);
  check('a normal map brush paints the direction of the stroke as a color', near(found.seen.right, [218, 128, 218, 255]) && near(found.seen.left, [37, 128, 218, 255]) && near(found.seen.up, [128, 218, 218, 255]) && near(found.seen.down, [128, 37, 218, 255]), found.seen);
  check('its green channel can run the other way, and the slope sets how far the surface leans', near(found.flipped, [128, 37, 218, 255]) && near(found.steep, [255, 128, 128, 255]), found);
  check('a tap faces the viewer, and the start of a stroke already has its direction', near(found.tap, [128, 128, 255, 255]) && near(found.start, [218, 128, 218, 255]), found);
  check('normal maps ignore the chosen colors, and mirrored copies lean the mirrored way', near(found.colored, found.seen.right) && near(found.twin, [37, 128, 218, 255]), found);
  // Mixed without care the two would leave a length of 0.87. Many soft dabs are a few color levels off from rounding.
  check('directions that meet in a soft edge keep full length', found.short > .92 && found.long < 1.08 && found.mixed > 50, found);
}

async function smudge(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, stripes, at } = window.pathBrushTools, brush = { effect: 'smudge', hardness: 40, spacing: 8, flow: 90 }, line = along([[40, 100], [260, 100]]), options = { size: 30, color: '#2060d0' }, bytes = c => c.getImageData(0, 0, 300, 200).data;
    const picture = () => stripes(Array.from({ length: 15 }, (_, i) => [i % 2 ? '#e0e0e0' : '#303030', 20])), smudged = async settings => bytes(await stroke(picture(), { ...brush, ...settings }, line, options)), old = bytes(picture());
    /** How far from the path the stroke changed anything, in pixels. */
    const reach = async settings => { const now = await smudged(settings), at = now.findIndex((value, i) => Math.abs(value - old[i]) > 3); return 100 - Math.floor(at / 1200); };
    const reaches = { plain: await reach({}), scattered: await reach({ scatter: 200 }), small: await reach({ sizeVary: 80 }) }, both = async () => (await smudged({ scatter: 100, sizeVary: 50 })).join();
    const painted = async (pressure, settings = {}, color = '#2060d0') => { const c = surface(); c.fillStyle = '#c0a030'; c.fillRect(0, 0, 300, 200); await stroke(c, { ...brush, added: 30, pressure: 50, ...settings }, along([[40, 100], [260, 100]], { pressure }), { ...options, color }); return at(c, 200, 100); };
    const empty = await stroke(surface(), { ...brush, added: 60 }, line, options);
    return { reaches, repeats: await both() === await both(), light: await painted(.1), middle: await painted(.5), firm: await painted(1), none: await painted(1, { added: 0 }), clear: await painted(1, {}, 'transparent'), dense: await painted(.5, { spacing: 3 }), wide: await painted(.5, { spacing: 12 }), empty: at(empty, 200, 100) };
  });
  check('a scattered smudge reaches past the width of the brush, one that varies in size stays inside it, and both repeat with a seed', found.reaches.scattered > found.reaches.plain + 10 && found.reaches.small <= found.reaches.plain && found.repeats, found.reaches);
  check('a smudge with color takes on more of it the harder the pen is pressed', found.light[2] < found.middle[2] && found.middle[2] < found.firm[2] - 10 && found.light[2] < 110, found);
  check('the color does not depend on how close the dabs are', Math.abs(found.dense[2] - found.wide[2]) < 20, found);
  check('a smudge without color, or with a transparent one, adds none, and one with color also paints on an empty layer', found.none.join() === '192,160,48,255' && found.clear.join() === '192,160,48,255' && found.empty[3] > 200 && found.empty[2] > 190, found);
}

/** The brushes of the library that use the new abilities, painted in the ways every brush has to support. */
async function everyBrush(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke } = window.pathBrushTools, { SJ_BRUSHES, canErase, normalizeBrush, symmetryMatrices } = await import('/src/sj-brushes.js');
    const brushes = SJ_BRUSHES.filter(b => ['tint', 'posterize', 'sharpen', 'water', 'clone', 'pixelize', 'normal'].includes(b.effect) || b.moves === 'whole' || b.effect === 'smudge' && b.takes === 'before' && (b.added || b.scatter || b.sizeVary));
    const corners = [[40, 50], [250, 90], [90, 150], [60, 60], [200, 160], [230, 40]], wrong = { events: [], batch: [], round: [], erase: [], mirror: [], tap: [], far: [] };
    // The same on both sides of the middle, so mirrored strokes have mirrored paint under them.
    const paper = () => {
      const c = surface(), g = c.createLinearGradient(0, 0, 300, 0); g.addColorStop(0, '#203048'); g.addColorStop(.5, '#d0b060'); g.addColorStop(1, '#203048'); c.fillStyle = g; c.fillRect(20, 10, 260, 180);
      c.fillStyle = '#a03828'; for (let y = 25; y < 180; y += 30) { c.fillRect(60, y, 40, 12); c.fillRect(200, y, 40, 12); } return c;
    };
    const bytes = c => c.getImageData(0, 0, 300, 200).data, apart = (a, b) => { let most = 0; for (let i = 0; i < a.length; i += 4) for (let n = 0; n < 4; n++) most = Math.max(most, n < 3 ? Math.abs(a[i + n] * a[i + 3] - b[i + n] * b[i + 3]) / 255 : Math.abs(a[i + 3] - b[i + 3])); return most; };
    /** How many pixels are clearly different. */
    const off = (a, b) => { let count = 0; for (let i = 0; i < a.length; i += 4) if ([0, 1, 2, 3].some(n => Math.abs(a[i + n] - b[i + n]) > 24)) count++; return count; };
    const paint = async (brush, points, options) => bytes(await stroke(paper(), brush, points, { color: '#2060d0', secondaryColor: '#f0e040', cloneFrom: { dx: 30, dy: 20 }, ...options })), blank = bytes(paper());
    for (const { id, label, ...brush } of brushes) {
      const few = await paint(brush, along(corners, { gap: 500 })), many = await paint(brush, along(corners, { gap: 2.3 }));
      // Stamps land at slightly different fractions of a pixel, and the canvas rounds the edges of turned ones.
      const stamped = ['normal', 'smudge'].includes(brush.effect), same = (a, b) => stamped ? off(a, b) < off(a, blank) * .08 : apart(a, b) <= 2;
      if (!same(many, few)) wrong.events.push([id, apart(few, many), off(few, many), off(many, blank)]);
      if (!same(many, await paint(brush, along(corners, { gap: 2.3 }), { batch: true }))) wrong.batch.push(id);
      if (JSON.stringify(normalizeBrush(normalizeBrush({ label, ...brush }))) !== JSON.stringify(normalizeBrush({ label, ...brush }))) wrong.round.push(id);
      if (canErase(brush) !== (brush.effect === 'normal')) wrong.erase.push(id);
      if (canErase(brush)) { const gone = await paint(brush, along(corners), { color: 'transparent' }); let less = 0, more = 0; for (let i = 3; i < gone.length; i += 4) { if (gone[i] < blank[i]) less++; if (gone[i] > blank[i]) more++; } if (less < 50 || more) wrong.erase.push([id, less, more]); }
      // Colors of a normal map lean the other way in the mirror, so only their cover is compared.
      const twins = await paint(brush, along([[40, 50], [120, 90], [50, 150]]), { mirrors: symmetryMatrices('vertical', 300, 200) }); let uneven = 0;
      for (let y = 0; y < 200; y++) for (let x = 0; x < 150; x++) if ((brush.effect === 'normal' ? [3] : [0, 1, 2, 3]).some(n => Math.abs(twins[(y * 300 + x) * 4 + n] - twins[(y * 300 + 299 - x) * 4 + n]) > 40)) uneven++;
      if (uneven > 60) wrong.mirror.push([id, uneven]);
      // A smudge or a push needs somewhere to go.
      if (!['smudge', 'warp'].includes(brush.effect) && !apart(blank, await paint(brush, [[80, 55, .5, 0]]))) wrong.tap.push(id);
      await paint(brush, along([[150, 100], [-4000, 90], [5000, 400], [150, 120]], { gap: 400 })); if (apart(blank, await paint(brush, along([[-900, -900], [-700, -800]])))) wrong.far.push(id);
    }
    return { ids: brushes.map(({ id }) => id), wrong };
  });
  check('the library has the brushes of every new ability', found.ids.length === 19, found.ids);
  for (const [name, text] of Object.entries({ events: 'look the same for 5 pointer moves or hundreds', batch: 'paint the same pixels with one picture update per frame', round: 'keep their settings when saved', erase: 'erase with a transparent color when they can, and say when they cannot', mirror: 'paint matching mirrored copies', tap: 'leave a mark from a single touch', far: 'leave the picture alone when they pass outside it' })) check(`revise brushes ${text}`, !found.wrong[name].length, found.wrong[name]);
}
