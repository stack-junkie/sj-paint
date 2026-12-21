// The last abilities of the Paint, Surface and print, and Motifs and place families: ends of a stroke, feathered mixing, flat and
// dropped watercolor, clear drops, lifting paint, bumps, whole pixels and tips with colors of their own. What each does under the hand.
import { giveBrushTools } from './verify-path-brushes.mjs';

export async function verifyMaterialBrushes(page, check) {
  await giveBrushTools(page);
  await page.evaluate(() => {
    const { surface } = window.pathBrushTools;
    Object.assign(window.pathBrushTools, {
      at: (c, x, y) => [...c.getImageData(x, y, 1, 1).data],
      filled(color, width = 300, height = 200) { const c = surface(width, height); c.fillStyle = color; c.fillRect(0, 0, width, height); return c; },
      /** How many pixels of a column or a row have paint. */
      tall: (c, x) => [...c.getImageData(x, 0, 1, c.canvas.height).data].filter((v, i) => i % 4 === 3 && v > 100).length,
      wide: (c, y) => [...c.getImageData(0, y, c.canvas.width, 1).data].filter((v, i) => i % 4 === 3 && v > 100).length,
      /** The pieces of paint that touch no other piece, as pixel counts. */
      pieces(c, least = 60) {
        const { width, height } = c.canvas, { data } = c.getImageData(0, 0, width, height), seen = new Uint8Array(width * height), found = [];
        for (let i = 0; i < seen.length; i++) {
          if (seen[i] || data[i * 4 + 3] < least) continue;
          const open = [i]; let count = 0; seen[i] = 1;
          while (open.length) { const n = open.pop(), x = n % width; count++; for (const m of [x ? n - 1 : -1, x < width - 1 ? n + 1 : -1, n - width, n + width]) if (m >= 0 && m < seen.length && !seen[m] && data[m * 4 + 3] >= least) { seen[m] = 1; open.push(m); } }
          if (count > 3) found.push(count);
        }
        return found;
      },
      bytes: c => c.getImageData(0, 0, c.canvas.width, c.canvas.height).data,
      /** How many pixels of two pictures are clearly different. */
      off(a, b) { let count = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i + 3] - b[i + 3]) > 24 || [0, 1, 2].some(n => Math.abs(a[i + n] * a[i + 3] - b[i + n] * b[i + 3]) / 255 > 24)) count++; return count; },
    });
  });
  for (const part of [strokeEnds, smudges, feathered, watercolor, clearDrops, lift, bumps, pixelLine, pixelShape, figures, settings, everyBrush]) await part(page, check);
}

async function strokeEnds(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, tall, bytes, off } = window.pathBrushTools, { createSjStroke } = await import('/src/sj-brushes.js');
    const sting = { spacing: 5, endTaper: 5 }, line = along([[20, 100], [280, 100]]), thin = await stroke(surface(), sting, line), plain = await stroke(surface(), { spacing: 5 }, line);
    const arrow = { tipSize: 30, spacing: 5, endTip: 'arrowhead', endSize: 200 }, right = await stroke(surface(), arrow, line), down = await stroke(surface(), arrow, along([[40, 30], [150, 30], [150, 180]]));
    const heights = c => Array.from({ length: 300 }, (_, x) => tall(c, x)), ends = {};
    for (const [name, brush] of Object.entries({ sting, arrow, rough: { ...arrow, endTaper: 3, grain: 40, scatter: 30, hueVary: 40, sizeVary: 40 }, loose: { ...sting, grain: 50, textureLock: 'tip', texture: 'stone' }, wet: { ...sting, tip: 'wet' } })) {
      // What shows while the pointer is down, and what is left when it lifts. And the same with the picture shown only once.
      const c = surface(), held = createSjStroke(c, { pressure: 0, ...brush }, { color: '#204080', size: 20, seed: 5 }); for (const point of along([[20, 60], [200, 60], [120, 150]])) held.move(...point);
      const shown = bytes(c); held.end(); const left = bytes(c), once = bytes(await stroke(surface(), brush, along([[20, 60], [200, 60], [120, 150]]), { color: '#204080', batch: true }));
      ends[name] = { jump: off(shown, left), once: off(once, left), paint: off(left, bytes(surface())) };
    }
    const dot = async brush => { const c = await stroke(surface(), brush, [[150, 100, .5, 0]]); return bytes(c).filter((v, i) => i % 4 === 3 && v).length; };
    return { thin: [60, 150, 200, 255, 272].map(x => heights(thin)[x]), plain: heights(plain)[255], right: { line: heights(right)[100], head: Math.max(...heights(right)), where: heights(right).indexOf(Math.max(...heights(right))), tip: heights(right).findLastIndex(Boolean), many: heights(right).slice(30, 235).filter(v => v > 8).length },
      down: { wide: Math.max(...Array.from({ length: 200 }, (_, y) => y > 60 ? window.pathBrushTools.wide(down, y) : 0)), low: Array.from({ length: 200 }, (_, y) => window.pathBrushTools.wide(down, y)).findLastIndex(Boolean) }, ends, dots: [await dot(sting), await dot(arrow)] };
  });
  check('a stroke with an end taper is whole in the middle and thins toward where it stops', found.thin[0] === 20 && found.thin[1] === 20 && found.thin[2] < 20 && found.thin[3] < found.thin[2] - 4 && found.thin[4] < 5 && found.plain === 20, found.thin);
  check('an end mark is drawn once, with its tip where the stroke stops', found.right.line <= 7 && found.right.head >= 26 && found.right.where > 235 && Math.abs(found.right.tip - 280) <= 3 && !found.right.many, found.right);
  check('an end mark turns with the way the stroke ends', found.down.wide >= 26 && Math.abs(found.down.low - 180) <= 3, found.down);
  check('the end looks the same under the hand as it does when the hand lifts', Object.values(found.ends).every(({ jump, paint }) => jump < paint * .02 + 6), found.ends);
  check('the end is the same however often the picture was shown before it', Object.values(found.ends).every(({ once, paint }) => once < paint * .02 + 6), found.ends);
  check('a tap with such a brush leaves a mark', found.dots.every(Boolean), found.dots);
}

async function smudges(page, check) {
  const found = await page.evaluate(async () => {
    const { along, stroke, filled, bytes } = window.pathBrushTools, brush = { effect: 'smudge', tipSize: 30, hardness: 60, spacing: 8, count: 4, scatter: 120, sizeVary: 50, flow: 95 };
    const picture = () => { const c = filled('#d04030'); c.fillStyle = '#3060b0'; c.fillRect(0, 100, 300, 100); return c; };
    const holes = async takes => bytes(await stroke(picture(), { ...brush, takes }, along([[40, 100], [40, 198], [280, 198]]), { size: 50 })).filter((v, i) => i % 4 === 3 && v < 250).length;
    /** How far blue went up into the red and how far along the edge one sliver of it reaches. */
    const runs = async aspect => { const now = bytes(await stroke(picture(), { ...brush, takes: 'beside', aspect, scatter: 60, count: 1, spacing: 40, sizeVary: 0, hardness: 90 }, along([[20, 100], [280, 100]]), { size: 60 })); let across = 0, count = 0; for (let y = 70; y < 98; y++) for (let x = 0, run = 0; x < 300; x++) { const i = (y * 300 + x) * 4; if (now[i + 2] > now[i]) { run++; count++; across = Math.max(across, run); } else run = 0; } return { across, count }; };
    return { before: await holes('before'), beside: await holes('beside'), round: await runs(100), flat: await runs(15) };
  });
  check('a smudge that takes its paint from beside each stamp pulls no emptiness in from outside the picture', found.beside === 0 && found.before > 50, found);
  check('a smudge with a thin tip moves slivers instead of dots', found.flat.count > 10 && found.flat.count < found.round.count * .5 && found.flat.across > 6, found);
}

async function feathered(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, at, filled } = window.pathBrushTools, brush = { effect: 'feathered', hardness: 0, load: 100, pickup: 0, flow: 80 }, options = { size: 60, color: '#2040c0' };
    const column = (c, x) => Array.from({ length: 80 }, (_, i) => at(c, x, 60 + i)[3]), soft = column(await stroke(surface(), brush, along([[20, 100], [280, 100]]), options), 150);
    const over = async settings => { const c = filled('#e0b020'); await stroke(c, { ...brush, hardness: 30, flow: 100, ...settings }, along([[20, 100], [280, 100]]), options); return at(c, 200, 100); };
    const carried = async load => { const c = surface(); c.fillStyle = '#d02020'; c.fillRect(0, 0, 100, 200); await stroke(c, { ...brush, pickup: 80, load, flow: 100 }, along([[20, 100], [280, 100]]), options); return at(c, 125, 100); };
    const side = async corners => { const c = await stroke(surface(), { ...brush, hardness: 90, side: 100, turn: 'follow' }, along(corners), options); return [80, 120].map(y => at(c, 150, y)[3]); };
    return { soft, pure: await over({}), mixed: await over({ pickup: 60 }), carried: await carried(100), right: await side([[20, 100], [280, 100]]), back: await side([[20, 100], [280, 100], [20, 100]]) };
  });
  const top = Math.max(...found.soft), middle = found.soft.indexOf(top);
  check('a feathered tip fades out all the way from its middle', top > 180 && found.soft.slice(1, middle).every((v, i) => v >= found.soft[i] - 1) && found.soft.filter(v => v > 10 && v < top - 10).length > 25, found.soft);
  check('feathered paint takes up the color it runs over, and only then', found.pure[0] < 40 && found.mixed[0] > 70 && found.mixed[0] < 215 && found.mixed[2] < found.pure[2], found);
  check('it carries that color along past where it found it', found.carried[0] > found.carried[2] * .6 && found.carried[3] > 150, found.carried);
  check('a tip that fades to one side is strong on one side of the stroke and faint on the other, on the way back as well', found.right[0] > found.right[1] + 80 && found.back[0] > found.back[1] + 30, found);
}

async function watercolor(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, tall, wide, pieces } = window.pathBrushTools, wash = { effect: 'watercolor', flow: 90, pooling: 40, bleed: 0, grain: 0 }, options = { size: 60 }, flat = { ...wash, aspect: 15, angle: 90 };
    const across = along([[60, 100], [240, 100]]), down = along([[150, 40], [150, 160]]), drops = { ...wash, tipSize: 25, drops: 2, scatter: 120, sizeVary: 50 };
    const grainy = await stroke(surface(), { ...flat, turn: 'follow', grain: 85, texture: 'stone' }, across, options), even = await stroke(surface(), { ...flat, turn: 'follow' }, across, options), spread = c => { const list = []; for (let x = 90; x < 210; x++) for (let y = 85; y < 115; y++) list.push(c.getImageData(x, y, 1, 1).data[3]); const mean = list.reduce((a, b) => a + b) / list.length; return Math.sqrt(list.reduce((sum, v) => sum + (v - mean) ** 2, 0) / list.length); };
    return { fixed: [tall(await stroke(surface(), flat, across, options), 150), wide(await stroke(surface(), flat, down, options), 100)], follow: [tall(even, 150), wide(await stroke(surface(), { ...flat, turn: 'follow' }, down, options), 100)], grain: [spread(even), spread(grainy)],
      line: pieces(await stroke(surface(), wash, across, options)).length, drops: pieces(await stroke(surface(), drops, across, options)), one: pieces(await stroke(surface(), drops, [[150, 100, .5, 0]], options)) };
  });
  check('a flat watercolor tip paints wide one way and thin the other, or turns with the stroke', found.fixed[0] > 50 && found.fixed[1] < 20 && found.follow.every(width => width > 50), found);
  check('paper grain shows under a flat watercolor tip', found.grain[1] > found.grain[0] * 2, found.grain);
  check('watercolor can fall in separate drops of different sizes, and a tap leaves one', found.line === 1 && found.drops.length >= 5 && Math.max(...found.drops) > Math.min(...found.drops) * 1.5 && found.one.length === 1, found);
}

async function clearDrops(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, filled, bytes, at } = window.pathBrushTools, brush = { effect: 'splash', tipSize: 60, drops: 6, scatter: 60, sizeVary: 40, force: 80, pooling: 80, flow: 100 }, line = along([[30, 100], [270, 100]]), options = { size: 60 };
    const ruled = () => { const c = filled('#ffffff'); c.fillStyle = '#202020'; for (let x = 10; x < 300; x += 20) c.fillRect(x, 0, 3, 200); return c; }, moved = bytes(await stroke(ruled(), brush, line, options)), old = bytes(ruled());
    let aside = 0, above = 0; for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) { const i = (y * 300 + x) * 4; if (old[i] > 200 && moved[i] < 120) { aside++; if (y < 35 || y > 165) above++; } }
    const light = data => { let least = 255, most = 0; for (let i = 0; i < data.length; i += 4) { least = Math.min(least, data[i]); most = Math.max(most, data[i]); } return [least, most]; };
    const white = filled('#ffffff'), washed = filled('#b0707c'), bare = filled('#b0707c'); await stroke(white, brush, line, options); await stroke(washed, brush, line, options); await stroke(bare, { ...brush, pooling: 0 }, line, options);
    return { aside, above, white: light(bytes(white)), washed: light(bytes(washed)), bare: light(bytes(bare)), own: at(filled('#b0707c'), 5, 5)[0], empty: bytes(await stroke(surface(), brush, line, options)).some(Boolean) };
  });
  check('clear drops push the paint under them aside, and only near the stroke', found.aside > 150 && !found.above, found);
  check('each drop leaves a darker fringe and a paler middle, and white paper stays white', found.washed[0] < found.own - 12 && found.washed[1] > found.own + 3 && Math.abs(found.bare[0] - found.own) <= 2 && found.white[0] >= 254, found);
  check('clear drops paint nothing by themselves', !found.empty, found.empty);
}

async function lift(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, filled, at, bytes } = window.pathBrushTools, brush = { effect: 'wetlift', hardness: 60, flow: 60 }, line = along([[30, 100], [270, 100]]), dark = async (strokes, secondaryColor) => { const c = filled('#203060'); for (let i = 0; i < strokes; i++) await stroke(c, brush, line, { size: 60, secondaryColor }); return at(c, 150, 100); };
    return { once: await dark(1, '#ffffff'), often: await dark(1, '#ffffff').then(() => dark(4, '#ffffff')), cream: await dark(4, '#f0e0a0'), clear: await dark(1, 'transparent'), empty: bytes(await stroke(surface(), brush, line, { size: 60 })).some(Boolean) };
  });
  check('lifting paint takes it toward the other color, which stands for the paper, and more with every stroke', found.once[0] > 100 && found.often[0] > found.once[0] && found.often[0] > 240 && found.once[3] === 255 && found.cream[2] < 180 && found.cream[0] > 220, found);
  check('where the other color is transparent the layer gets thinner and keeps its color', found.clear[3] < 180 && found.clear[3] > 10 && Math.abs(found.clear[0] - 32) < 6, found.clear);
  check('lifting paint adds nothing to an empty layer', !found.empty, found.empty);
}

async function bumps(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, at } = window.pathBrushTools, roller = { effect: 'thick', aspect: 25, angle: 90, turn: 'follow', relief: 80, bristles: 60, load: 100, pickup: 0, shades: 0 }, light = ([r, g, b]) => r * .3 + g * .59 + b * .11;
    /** How much the light changes from pixel to pixel along the stroke and across it. */
    const relief = async settings => { const c = await stroke(surface(), { ...roller, ...settings }, along([[20, 100], [280, 100]]), { size: 90, color: '#808080' }); let along_ = 0, across = 0; for (let y = 75; y < 125; y++) for (let x = 60; x < 240; x++) { const own = light(at(c, x, y)); along_ += Math.abs(light(at(c, x + 1, y)) - own); across += Math.abs(light(at(c, x, y + 1)) - own); } return { along: along_ / 9000, across: across / 9000 }; };
    return { hairs: await relief({}), bumps: await relief({ bumps: 100 }) };
  });
  check('bumps stand up in every direction, where hairs leave ridges along the stroke', found.bumps.along > 2 && found.bumps.along > found.bumps.across * .7 && found.bumps.across > found.bumps.along * .7 && found.hairs.along < found.hairs.across * .5, found);
}

async function pixelLine(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, tall, bytes } = window.pathBrushTools, curve = Array.from({ length: 90 }, (_, i) => [20 + i * 2.9, 100 + Math.sin(i / 14) * 60, .5, i * 8]), brush = { effect: 'pixels', pixel: 4, flow: 100 };
    const c = await stroke(surface(), brush, curve, { size: 15, color: '#c02040' }), data = bytes(c), colors = new Set(); let broken = 0;
    for (let i = 0; i < data.length; i += 4) colors.add(data[i + 3] ? [...data.slice(i, i + 4)].join() : 'none');
    for (let y = 0; y < 200; y += 4) for (let x = 0; x < 298; x += 4) { const left = x + 2, first = data[(y * 300 + left) * 4 + 3]; for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) if (left + dx < 300 && data[((y + dy) * 300 + left + dx) * 4 + 3] !== first) broken++; }
    const press = async pressure => tall(await stroke(surface(), { ...brush, pressure: 100 }, along([[20, 98], [280, 98]], { pressure }), { size: 24 }), 150);
    // A corner is a pixel that touches the ones before and after it at their sides, though they touch each other at a tip.
    const line = bytes(await stroke(surface(), { ...brush, pixel: 1 }, curve, { size: 1 })), has = (x, y) => line[(y * 300 + x) * 4 + 3] > 0; let corners = 0, count = 0;
    for (let y = 1; y < 199; y++) for (let x = 1; x < 299; x++) if (has(x, y)) { count++; if ((has(x - 1, y) || has(x + 1, y)) && (has(x, y - 1) || has(x, y + 1))) corners++; }
    return { colors: [...colors], broken, widths: [await press(.1), await press(.5), await press(1)], corners, count };
  });
  check('a pixel line only paints whole squares of one color on its grid', found.colors.length === 2 && !found.broken, found);
  check('its width follows pen pressure in whole squares', found.widths.every(width => width % 4 === 0) && found.widths[0] === 4 && found.widths[1] === 24 && found.widths[2] === 48, found.widths);
  check('a line one pixel wide has no corners in its steps', found.corners === 0 && found.count > 250, found);
}

async function pixelShape(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, bytes } = window.pathBrushTools, brush = { effect: 'shape', shape: 'solid', pixel: 5 }, look = c => { const data = bytes(c); let broken = 0, count = 0, between = 0;
      for (let y = 0; y < 200; y += 5) for (let x = 0; x < 300; x += 5) { const first = data[(y * 300 + x) * 4 + 3]; if (first) count++; if (first && first < 255) between++; for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) if (data[((y + dy) * 300 + x + dx) * 4 + 3] !== first) broken++; } return { broken, count, between, middle: data[(90 * 300 + 120) * 4 + 3] }; };
    return { triangle: look(await stroke(surface(), brush, along([[40, 40], [220, 60], [100, 170]]))), thin: look(await stroke(surface(), brush, along([[20, 100], [280, 103]]))), tap: look(await stroke(surface(), brush, [[150, 100, .5, 0]])) };
  });
  // Half of the box around the corners of the triangle, worked out by hand: 10,400 pixels, which is 416 squares and some on the path.
  check('an outline can be filled in whole squares', !found.triangle.broken && !found.triangle.between && found.triangle.middle === 255 && found.triangle.count > 400 && found.triangle.count < 500, found.triangle);
  check('a shape too thin to fill, and a tap, still leave whole squares', !found.thin.broken && found.thin.count >= 52 && found.tap.count === 1, found);
}

async function figures(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, stroke, bytes } = window.pathBrushTools, hues = async (tip, color) => { const data = bytes(await stroke(surface(), { tip }, [[150, 100, .5, 0]], { size: 120, color, secondaryColor: '#ffffff' })), count = { red: 0, green: 0, blue: 0 }; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250) { if (data[i] > data[i + 1] + 80) count.red++; else if (data[i + 1] > data[i] + 40) count.green++; else if (data[i + 2] > data[i] + 80) count.blue++; } return count; };
    const c = await stroke(surface(), { tip: 'pepper', spacing: 100, turn: 'follow' }, [[60, 100, .5, 0], [240, 100, .5, 10]], { size: 40 });
    return { pepper: await hues('pepper', '#2040c0'), goat: await hues('goat', '#2040c0'), again: window.pathBrushTools.pieces(c).length };
  });
  check('a tip can have several colors of its own, whatever color is chosen', found.pepper.red > 1000 && found.pepper.green > 300 && !found.pepper.blue, found);
  check('the goat is painted in the chosen color', found.goat.blue > 2500 && !found.goat.red && !found.goat.green, found);
}

async function settings(page, check) {
  const found = await page.evaluate(async () => {
    const { normalizeBrush, BRUSH_FIELDS } = await import('/src/sj-brushes.js'), { settingApplies } = await import('/src/natural-media.js'), plain = normalizeBrush({});
    const names = ['endTaper', 'endTip', 'endSize', 'takes', 'side', 'bumps', 'drops', 'pixel'], effects = BRUSH_FIELDS.find(({ name }) => name === 'effect').options.map(([id]) => id);
    return { plain: Object.fromEntries(names.map(name => [name, plain[name]])), shown: Object.fromEntries(names.map(name => [name, effects.filter(effect => settingApplies(name, effect))])) };
  });
  check('a brush saved before these settings keeps its look', JSON.stringify(found.plain) === JSON.stringify({ endTaper: 0, endTip: 'none', endSize: 300, takes: 'before', side: 0, bumps: 0, drops: 0, pixel: 0 }), found.plain);
  check('the brush editor shows each new setting where it does something', found.shown.takes.join() === 'smudge' && found.shown.bumps.join() === 'thick' && found.shown.side.join() === 'feathered' && found.shown.pixel.join() === 'pixels,shape' && found.shown.drops.join() === 'watercolor,splash' && ['endTaper', 'endTip', 'endSize'].every(name => found.shown[name].includes('normal') && !['smudge', 'blur', 'watercolor'].some(effect => found.shown[name].includes(effect))), found.shown);
}

/** The brushes of the library that use the new abilities, painted in the ways every brush has to support. */
async function everyBrush(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, bytes, off } = window.pathBrushTools, { SJ_BRUSHES, canErase, createSjStroke, normalizeBrush, symmetryMatrices } = await import('/src/sj-brushes.js'), { createKeptPixels } = await import('/src/stroke-surfaces.js');
    const brushes = SJ_BRUSHES.filter(b => ['feathered', 'pixels', 'wetlift', 'splash'].includes(b.effect) || b.takes === 'beside' || b.pixel || b.bumps || b.endTaper || b.endTip !== 'none' || ['goat', 'pepper'].includes(b.tip) || b.effect === 'watercolor' && (b.drops || b.aspect < 100));
    const corners = [[40, 50], [250, 90], [90, 150], [60, 60], [200, 160], [230, 40]], wrong = { events: [], batch: [], round: [], erase: [], mirror: [], tap: [], far: [], again: [], alpha: [] };
    const paper = () => {
      const c = surface(), g = c.createLinearGradient(0, 0, 300, 0); g.addColorStop(0, '#203048'); g.addColorStop(.5, '#d0b060'); g.addColorStop(1, '#203048'); c.fillStyle = g; c.fillRect(20, 10, 260, 180);
      c.fillStyle = '#a03828'; for (let y = 25; y < 180; y += 30) { c.fillRect(60, y, 40, 12); c.fillRect(200, y, 40, 12); } return c;
    };
    const apart = (a, b) => { let most = 0; for (let i = 0; i < a.length; i += 4) for (let n = 0; n < 4; n++) most = Math.max(most, n < 3 ? Math.abs(a[i + n] * a[i + 3] - b[i + n] * b[i + 3]) / 255 : Math.abs(a[i + 3] - b[i + 3])); return most; };
    const settings = { color: '#2060d0', secondaryColor: '#f0e040' }, blank = bytes(paper()), paint = async (brush, points, options) => bytes(await stroke(paper(), brush, points, { ...settings, ...options }));
    for (const { id, label, ...brush } of brushes) {
      const few = await paint(brush, along(corners, { gap: 500 })), many = await paint(brush, along(corners, { gap: 2.3 }));
      // Stamps land at slightly different fractions of a pixel, and the canvas rounds the edges of turned ones.
      const stamped = ['paint', 'smudge'].includes(brush.effect), same = (a, b) => stamped ? off(a, b) < off(a, blank) * .08 : apart(a, b) <= 2;
      if (!same(many, few)) wrong.events.push([id, apart(few, many), off(few, many), off(many, blank)]);
      if (!same(many, await paint(brush, along(corners, { gap: 2.3 }), { batch: true }))) wrong.batch.push(id);
      if (JSON.stringify(normalizeBrush(normalizeBrush({ label, ...brush }))) !== JSON.stringify(normalizeBrush({ label, ...brush }))) wrong.round.push(id);
      if (canErase(brush) === (['smudge', 'wetlift', 'splash'].includes(brush.effect))) wrong.erase.push(id);
      if (canErase(brush)) { const gone = await paint(brush, along(corners), { color: 'transparent' }); let less = 0, more = 0; for (let i = 3; i < gone.length; i += 4) { if (gone[i] < blank[i]) less++; if (gone[i] > blank[i]) more++; } if (less < 50 || more) wrong.erase.push([id, less, more]); }
      const twins = await paint(brush, along([[40, 50], [120, 90], [50, 150]]), { mirrors: symmetryMatrices('vertical', 300, 200) }); let uneven = 0;
      // Light falls on thick paint from the upper left in both copies, so only their cover is compared.
      for (let y = 0; y < 200; y++) for (let x = 0; x < 150; x++) if ((brush.bumps ? [3] : [0, 1, 2, 3]).some(n => Math.abs(twins[(y * 300 + x) * 4 + n] - twins[(y * 300 + 299 - x) * 4 + n]) > 48)) uneven++;
      // The paper under a wash is not mirrored, and separate drops are mostly edge.
      if (uneven > (brush.drops ? 250 : 70)) wrong.mirror.push([id, uneven]);
      if (!apart(blank, await paint(brush, [[80, 55, .5, 0]]))) wrong.tap.push(id);
      await paint(brush, along([[150, 100], [-4000, 90], [5000, 400], [150, 120]], { gap: 400 })); if (apart(blank, await paint(brush, along([[-900, -900], [-700, -800]])))) wrong.far.push(id);
      // Snap shapes ends a stroke, puts the picture back and paints another with the same seed. Cancel and undo put it back too.
      const c = paper(), kept = createKeptPixels(c.canvas), start = () => createSjStroke(c, { label, ...brush }, { ...settings, size: 20, seed: 9, kept }), first = start(); for (const point of along(corners)) first.move(...point); first.end();
      kept.restore(); if (apart(blank, bytes(c)) > 0) wrong.again.push([id, 'restore']);
      const clean = start(); for (const point of along([[40, 60], [220, 60]])) clean.move(...point); clean.end(); kept.release();
      const alone = paper(), whole = createSjStroke(alone, { label, ...brush }, { ...settings, size: 20, seed: 9 }); for (const point of along([[40, 60], [220, 60]])) whole.move(...point); whole.end(); if (!same(bytes(alone), bytes(c))) wrong.again.push([id, 'repaint']);
      const faint = async opacity => { const now = await paint(brush, along(corners), { opacity }); return now.reduce((sum, v, i) => sum + Math.abs(v - blank[i]), 0); }, half = await faint(.3); if (half >= await faint(1) || await faint(0)) wrong.alpha.push([id, half]);
    }
    return { ids: brushes.map(({ id }) => id), wrong };
  });
  check('the library has the brushes of every new ability', found.ids.length === 21, found.ids);
  for (const [name, text] of Object.entries({ events: 'look the same for 5 pointer moves or hundreds', batch: 'paint the same pixels with one picture update per frame', round: 'keep their settings when saved', erase: 'erase with a transparent color when they can, and say when they cannot', mirror: 'paint matching mirrored copies', tap: 'leave a mark from a single touch', far: 'leave the picture alone when they pass outside it', again: 'can be taken back and painted again from the start', alpha: 'are fainter at a lower opacity' })) check(`material brushes ${text}`, !found.wrong[name].length, found.wrong[name]);
  // The end taper redraws the last part of the stroke as one piece, and that part is long here.
  const most = await page.evaluate(async () => {
    const { createSjStroke } = await import('/src/sj-brushes.js'), Plain = window.OffscreenCanvas, made = [], canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 1000;
    window.OffscreenCanvas = class extends Plain { constructor(...size) { super(...size); made.push(this); } };
    try {
      const stroke = createSjStroke(canvas.getContext('2d'), { spacing: 5, endTaper: 20, grain: 50, texture: 'stone', textureLock: 'tip' }, { color: '#c02080', size: 100, seed: 5, batch: true }); let most = 0;
      for (let i = 0; i < 300; i++) { stroke.move(60 + i * 4.9, 60 + i * 2.9, .5, i * 10); stroke.flush(); most = Math.max(most, made.reduce((sum, { width, height }) => sum + width * height, 0)); }
      stroke.end(); return { most: Math.round(most / 1.6e6), left: made.reduce((sum, { width, height }) => sum + width * height, 0) };
    } finally { window.OffscreenCanvas = Plain; }
  });
  check('a long end taper with a texture that moves with the tip holds no pile of surfaces, and frees all but the texture', most.most <= 24 && most.left < 4e5, most);
}
