// Brushes that remember their path, fill the shape they draw or paint on a grid: what each ability does under the hand.
/** Give the page `pathBrushTools`, for painting a stroke and measuring what it left. */
export const giveBrushTools = page => page.evaluate(() => {
  window.pathBrushTools = {
    surface(width = 300, height = 200) { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas.getContext('2d', { willReadFrequently: true }); },
    /** Points along straight legs, `gap` pixels apart, at `speed` pixels per millisecond. */
    along(corners, { gap = 5, speed = 1, pressure = .5 } = {}) {
      const points = []; let time = 0;
      corners.forEach(([x, y], leg) => {
        const [fromX, fromY] = corners[leg - 1] ?? [x, y], length = Math.hypot(x - fromX, y - fromY), steps = Math.max(1, Math.round(length / gap));
        for (let n = leg ? 1 : steps; n <= steps; n++) { points.push([fromX + (x - fromX) * n / steps, fromY + (y - fromY) * n / steps, pressure, time + length * n / steps / speed]); }
        time += length / speed;
      });
      return points;
    },
    async stroke(c, brush, points, options) {
      const { createSjStroke } = await import('/src/sj-brushes.js'), made = createSjStroke(c, { pressure: 0, ...brush }, { color: '#000000', size: 20, seed: 5, ...options });
      for (const point of points) made.move(...point);
      made.end(); return c;
    },
    /** How much paint a box holds, as the average cover from 0 to 1. */
    cover(c, left, top, right, bottom) { const { data } = c.getImageData(left, top, right - left, bottom - top); let sum = 0; for (let i = 3; i < data.length; i += 4) sum += data[i]; return sum / 255 / (data.length / 4); },
  };
});

export async function verifyPathBrushes(page, check) {
  await giveBrushTools(page);
  for (const part of [pathMemory, filledShapes, boxes, onGrid, cutouts, everyBrush]) await part(page, check);
}

async function pathMemory(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, cover } = window.pathBrushTools, web = { effect: 'path', joins: 'web', reach: 200, spacing: 15, chance: 25, flow: 15, tipSize: 6 };
    const there = [[20, 100], [280, 100]], between = c => cover(c, 100, 105, 200, 115);
    // One stroke that comes back 20 pixels below itself, the same two lines as two strokes, and a way back out of reach.
    const back = await stroke(surface(), web, along([...there, [280, 120], [20, 120]]));
    const apart = surface(); await stroke(apart, web, along(there)); await stroke(apart, web, along([[280, 120], [20, 120]]));
    const far = await stroke(surface(), web, along([...there, [280, 160], [20, 160]]));
    const closer = await stroke(surface(), web, along([...there, [280, 120], [20, 120], [20, 110], [280, 110]]));
    return { back: between(back), apart: between(apart), far: cover(far, 100, 110, 200, 150), closer: between(closer) };
  });
  check('a stroke joins its own earlier passes within reach, and no other stroke', found.back > .1 && found.apart < .001 && found.far < .001, found);
  check('each pass over the same place adds to the web', found.closer > found.back * 1.5, found);

  const lines = await page.evaluate(async () => {
    const { surface, along, stroke, cover } = window.pathBrushTools, base = { effect: 'path', reach: 300, spacing: 12, flow: 30, tipSize: 5 }, size = { size: 20 };
    // A bend to the right and back: its inside is below the top of the arch.
    const arch = Array.from({ length: 61 }, (_, i) => { const a = Math.PI * (1 + i / 60); return [150 + Math.cos(a) * 60, 130 + Math.sin(a) * 60, .5, i * 4]; });
    const curve = await stroke(surface(), { ...base, joins: 'curve', reach: 700 }, arch, size), straight = await stroke(surface(), { ...base, joins: 'curve', reach: 700 }, along([[20, 100], [280, 100]]), size);
    const sides = c => ({ inside: cover(c, 130, 74, 170, 86), outside: cover(c, 130, 50, 170, 67) });
    const hairs = {}; for (const joins of ['web', 'fur', 'longfur']) hairs[joins] = sides(await stroke(surface(), { ...base, joins, chance: 40 }, arch, size));
    // Two passes 40 pixels apart, joined by lines that stop short of both.
    const passes = along([[20, 80], [280, 80], [280, 120], [20, 120]]), gapped = await stroke(surface(), { ...base, chance: 30, reach: 250, gap: 40 }, passes, size);
    const even = await stroke(surface(), { ...base, chance: 60, reach: 250, flow: 40, overlap: 'even' }, passes, size); let most = 0; { const { data } = even.getImageData(60, 60, 180, 80); for (let i = 3; i < data.length; i += 4) most = Math.max(most, data[i]); }
    const faint = {}; for (const fade of ['none', 'chance', 'strength']) faint[fade] = cover(await stroke(surface(), { ...base, chance: 50, flow: 10, reach: 250, fade }, passes, size), 100, 95, 200, 105);
    return { curve: sides(curve), straight: [cover(straight, 60, 60, 240, 97), cover(straight, 60, 103, 240, 140), cover(straight, 60, 99, 240, 101)], hairs, gap: [cover(gapped, 100, 97, 200, 103), cover(gapped, 100, 85, 200, 92)], most, faint };
  });
  check('curves through the last points fan out on the inside of a bend and lie on a straight line', lines.curve.inside > .1 && lines.curve.outside < .01 && lines.straight[0] < .001 && lines.straight[1] < .001 && lines.straight[2] > .4, lines);
  check('hairs stick out past the stroke, where joining lines stay inside the bend', lines.hairs.web.outside < .01 && lines.hairs.fur.outside > .03 && lines.hairs.longfur.outside > .03, lines.hairs);
  check('a gap keeps the lines in the middle between two passes', lines.gap[0] > .1 && lines.gap[1] < lines.gap[0] * .2, lines.gap);
  check('lines that stay even never get stronger than one line', lines.most > 95 && lines.most <= 103, lines.most);
  check('far points join less often or more faintly', lines.faint.chance < lines.faint.none * .8 && lines.faint.strength < lines.faint.none * .8, lines.faint);

  const bound = await page.evaluate(async () => {
    const { normalizeBrush } = await import('/src/sj-brushes.js'), { createPathMemory, mostJoins } = await import('/src/media-path.js'), { randomSource } = await import('/src/brushes.js');
    // Every remembered point near the pointer takes one chance, so chances count the work. The pointer scribbles in one place for a long time.
    let chances = 0; const seeded = randomSource('work'), brush = normalizeBrush({ effect: 'path', reach: 300, spacing: 10, chance: 1, pressure: 0 });
    const medium = createPathMemory({ brush, size: 20, opacity: 1, erase: false, ink: () => [0, 0, 0], random: () => () => { chances++; return seeded(); } });
    const painter = medium.begin({ width: 400, height: 400, touch() {}, tileOf: () => ({ data: new Float32Array(128 * 128 * 4) }) }, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, grow: 1, flip: 1 }), worst = [];
    for (let part = 0; part < 4; part++) { let most = 0; for (let i = 0; i < 5000; i++) { const before = chances, n = part * 5000 + i; painter.step({ x: 200 + 60 * Math.sin(n / 17), y: 200 + 60 * Math.sin(n / 11.3), scale: 1, travel: n * 2, moved: 2 }); most = Math.max(most, chances - before); } worst.push(most); }
    return { worst, limit: mostJoins() };
  });
  check('the lines of one step stay within a limit, however long a stroke goes on in one place', bound.worst.every(most => most > 50 && most <= bound.limit * 2) && bound.worst[3] < bound.worst[1] * 1.2, bound);
}

async function filledShapes(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, cover } = window.pathBrushTools, { createSjStroke, symmetryMatrices } = await import('/src/sj-brushes.js');
    const fill = { effect: 'shape', tipSize: 5, pathLine: 100 }, at = (c, x, y) => cover(c, x - 2, y - 2, x + 2, y + 2);
    // A star drawn in one line goes around its middle twice.
    const star = along(Array.from({ length: 6 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI * 4 / 5; return [150 + Math.cos(a) * 80, 100 + Math.sin(a) * 80]; }));
    const stars = {}; for (const shape of ['holes', 'solid']) { const c = await stroke(surface(), { ...fill, shape }, star); stars[shape] = { middle: at(c, 150, 100), arm: at(c, 150, 45), outside: at(c, 100, 50) }; }
    // What lies between the newest point and the first one changes as the hand moves, without a trace of the older shape.
    const c = surface(), live = createSjStroke(c, { ...fill, shape: 'solid', pressure: 0 }, { color: '#000000', size: 20, seed: 1, batch: true }), states = [];
    for (const corners of [[[50, 40], [250, 40], [250, 160]], [[250, 160], [250, 60]], [[250, 60], [150, 180]]]) { for (const point of along(corners)) live.move(...point); live.flush(); states.push([at(c, 220, 100), at(c, 170, 90)]); }
    live.end();
    const fresh = await stroke(surface(), { ...fill, shape: 'solid' }, along([[50, 40], [250, 40], [250, 160], [250, 60], [150, 180]]), { seed: 1 }), a = c.getImageData(0, 0, 300, 200).data, b = fresh.getImageData(0, 0, 300, 200).data; let apart = 0; for (let i = 3; i < a.length; i += 4) apart = Math.max(apart, Math.abs(a[i] - b[i]));
    // One even film, also under the line around it.
    const film = await stroke(surface(), { ...fill, shape: 'solid', flow: 30, pathLine: 30 }, star); let most = 0; { const { data } = film.getImageData(0, 0, 300, 200); for (let i = 3; i < data.length; i += 4) most = Math.max(most, data[i]); }
    const square = along([[60, 40], [160, 40], [160, 140], [60, 140]]), corner = {}; for (const smoothing of [0, 100]) { const c = await stroke(surface(), { ...fill, shape: 'solid', smoothing }, square); corner[smoothing] = [cover(c, 155, 41, 159, 45), at(c, 110, 90), cover(c, 100, 41, 120, 44)]; }
    const paper = surface(); paper.fillStyle = '#c04060'; paper.fillRect(0, 0, 300, 200); await stroke(paper, { ...fill, shape: 'cut' }, square, { color: '#20a040' }); const left = [...paper.getImageData(58, 90, 1, 1).data, ...paper.getImageData(30, 90, 1, 1).data];
    const twins = {}; for (const shape of ['holes', 'solid']) twins[shape] = at(await stroke(surface(), { ...fill, shape }, along([[100, 40], [200, 60], [190, 150], [110, 160]]), { mirrors: symmetryMatrices('vertical', 300, 200) }), 150, 100);
    const line = await stroke(surface(), { ...fill, shape: 'holes' }, along([[40, 100], [260, 100]])), dot = await stroke(surface(), { ...fill, shape: 'holes' }, [[150, 100, .5, 0]]);
    return { stars, states, apart, most, corner, cut: { inside: at(paper, 110, 90), outside: left }, twins, line: cover(line, 60, 99, 240, 101), dot: cover(dot, 148, 98, 152, 102) };
  });
  check('a filled shape leaves parts crossed twice empty, or fills everything inside', found.stars.holes.middle === 0 && found.stars.solid.middle === 1 && Object.values(found.stars).every(star => star.arm === 1 && star.outside === 0), found.stars);
  check('the shape follows the newest point while it is drawn and leaves no trace of older ones', found.states[0][0] === 1 && found.states[0][1] === 1 && found.states[1][0] < .01 && found.states[1][1] < .01 && found.states[2][1] === 1 && found.apart <= 1, found);
  check('a see-through shape is one even film', found.most >= 75 && found.most <= 78, found.most);
  check('smoothing rounds the corners and keeps the straight sides', found.corner[0][0] === 1 && found.corner[100][0] < .4 && found.corner[100][1] === 1 && found.corner[100][2] > .95, found.corner);
  check('a cut out shape takes paint away whatever the color', found.cut.inside === 0 && found.cut.outside.slice(4).join() === '192,64,96,255', found.cut);
  check('mirrored shapes that overlap leave no hole', found.twins.holes === 1 && found.twins.solid === 1, found.twins);
  check('a straight line and a touch still leave a mark', found.line > .2 && found.dot > .02, found);
}

async function boxes(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke } = window.pathBrushTools, chain = { effect: 'shape', shape: 'boxes', tipSize: 6 }, drawn = {};
    for (const [name, speed] of Object.entries({ slow: .2, fast: 2 })) {
      const c = await stroke(surface(600, 200), chain, along([[60, 100], [540, 100]], { speed }), { color: '#c02020', secondaryColor: '#f0e040' }), { data } = c.getImageData(0, 0, 600, 200), column = [], row = [];
      const red = i => data[i] > 150 && data[i + 1] < 90 && data[i + 3] > 200, yellow = i => data[i] > 220 && data[i + 1] > 200 && data[i + 3] > 250;
      for (let y = 0; y < 200; y++) if (data[(y * 600 + 300) * 4 + 3] > 128) column.push(y);
      // Along the middle of the path, the outline of every box is crossed once.
      for (let x = 200, inside = false; x < 400; x++) { const on = red((100 * 600 + x) * 4); if (on && !inside) row.push(x); inside = on; }
      let fill = 0; for (let x = 200; x < 400; x++) if (yellow((100 * 600 + x) * 4)) fill++;
      drawn[name] = { tall: column.length, gap: (row.at(-1) - row[0]) / (row.length - 1), fill: fill / 200 };
    }
    return drawn;
  });
  check('a chain of boxes grows with the speed, each twice as wide as long, filled with the second color', found.fast.gap > found.slow.gap * 2 && Math.abs(found.fast.tall / found.fast.gap - 2) < .3 && Math.abs(found.slow.tall / found.slow.gap - 2) < .5 && found.fast.fill > .6, found);
}

async function onGrid(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke, cover } = window.pathBrushTools, grid = { effect: 'grid', gridSize: 400, tipSize: 6, flow: 20, spacing: 20 }, size = { size: 20 };
    // Cells are 80 pixels wide, so the stroke stays in the cell around (120, 120).
    const inside = [[90, 100], [150, 110], [100, 150], [150, 150]], rings = speed => stroke(surface(400, 260), { ...grid, gridMark: 'rings' }, along(inside, { speed, gap: 4 }), size);
    const slow = await rings(.3), fast = await rings(1.5), paint = c => c.getImageData(0, 0, 400, 260).data;
    const far = c => { const data = paint(c); let most = 0; for (let y = 0; y < 260; y++) for (let x = 0; x < 400; x++) if (data[(y * 400 + x) * 4 + 3] > 8) most = Math.max(most, Math.hypot(x + .5 - 120, y + .5 - 120)); return most; };
    const even = c => { const data = paint(c); let off = 0; for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) { const [a, b, d] = [[120 + x, 120 + y], [119 - x, 120 + y], [120 + y, 119 - x]].map(([px, py]) => data[(py * 400 + px) * 4 + 3]); off = Math.max(off, Math.abs(a - b), Math.abs(a - d)); } return off; };
    // Crossings lie at multiples of 80. The nearest one to the stroke is (160, 80).
    const fan = await stroke(surface(400, 260), { ...grid, gridMark: 'fans', flow: 2 }, along([[130, 100], [145, 110], [135, 95], [185, 105]]), size);
    return { slow: far(slow), fast: far(fast), even: [even(slow), even(fast)], fan: [cover(fan, 156, 76, 164, 84), cover(fan, 176, 46, 184, 54), cover(fan, 76, 156, 84, 164)] };
  });
  check('rings lie around the middle of the grid cell under the pointer and grow with the speed', found.slow > 5 && found.fast > found.slow * 1.5 && found.even.every(off => off <= 2), found);
  check('fans leave the nearest grid crossing and are darkest there', found.fan[0] > .3 && found.fan[0] > found.fan[1] * 2 && found.fan[1] > .02 && found.fan[2] < .02, found.fan);
}

async function cutouts(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, stroke } = window.pathBrushTools, { cutout } = await import('/src/brush-cutouts.js'), sets = {}, marks = new Set();
    for (const tip of ['machine', 'rounded', 'spiked']) {
      // Every silhouette fits its tip, has some paint and differs from the rest of the set.
      const looks = new Set(); let least = 1, out = 0;
      for (let n = 0; n < 8; n++) {
        const c = surface(80, 80); c.translate(40, 40); c.scale(30, 30); c.fill(cutout(tip, (n + .5) / 8), 'evenodd'); const { data } = c.getImageData(0, 0, 80, 80); let painted = 0;
        for (let i = 3; i < data.length; i += 4) { if (data[i]) { painted++; const x = (i >> 2) % 80 + .5 - 40, y = (i >> 2) / 80 - 40; if (Math.hypot(x, y) > 45) out++; } }
        looks.add(data.join('')); least = Math.min(least, painted / 3600);
      }
      sets[tip] = { looks: looks.size, least, out };
    }
    for (let seed = 0; seed < 12; seed++) marks.add((await stroke(surface(60, 60), { tip: 'spiked' }, [[30, 30, .5, 0]], { seed, size: 40 })).getImageData(0, 0, 60, 60).data.join(''));
    return { sets, marks: marks.size };
  });
  check('each cutout tip is a set of eight silhouettes that fit the tip', Object.values(found.sets).every(set => set.looks === 8 && set.least > .08 && !set.out), found.sets);
  check('stamps of a cutout tip pick their silhouette by chance', found.marks >= 4, found.marks);
}

/** The brushes of the library that use the new abilities, painted in the ways every brush has to support. */
async function everyBrush(page, check) {
  const found = await page.evaluate(async () => {
    const { surface, along, stroke } = window.pathBrushTools, { SJ_BRUSHES, normalizeBrush, symmetryMatrices } = await import('/src/sj-brushes.js');
    const brushes = SJ_BRUSHES.filter(({ effect, tip, pixel }) => ['path', 'grid', 'shape'].includes(effect) && !pixel || ['machine', 'rounded', 'spiked'].includes(tip));
    const corners = [[40, 50], [250, 90], [90, 150], [60, 60], [200, 160], [230, 40]], wrong = { events: [], batch: [], round: [], erase: [], kept: [], mirror: [], tap: [], far: [] };
    const paper = () => { const c = surface(); c.fillStyle = '#3070b0'; c.fillRect(20, 10, 260, 180); return c; }, bytes = c => c.getImageData(0, 0, 300, 200).data, apart = (a, b) => {
      // A nearly empty pixel can only hold a coarse color, so colors count by how much paint there is.
      let most = 0; for (let i = 0; i < a.length; i += 4) for (let n = 0; n < 4; n++) most = Math.max(most, n < 3 ? Math.abs(a[i + n] * a[i + 3] - b[i + n] * b[i + 3]) / 255 : Math.abs(a[i + 3] - b[i + 3]));
      return most;
    };
    for (const { id, label, ...brush } of brushes) {
      const options = { color: '#a02040', secondaryColor: '#f0e040' }, few = bytes(await stroke(paper(), brush, along(corners, { gap: 500 }), options)), many = bytes(await stroke(paper(), brush, along(corners, { gap: 2.3 }), options));
      // The canvas rounds the edge of a turned stamp, which no other brush here has.
      const stamp = ['machine', 'rounded', 'spiked'].includes(brush.tip), close = stamp ? 48 : 2;
      if (apart(few, many) > close) wrong.events.push([id, apart(few, many)]);
      if (apart(many, bytes(await stroke(paper(), brush, along(corners, { gap: 2.3 }), { ...options, batch: true }))) > close) wrong.batch.push(id);
      if (JSON.stringify(normalizeBrush(normalizeBrush({ label, ...brush }))) !== JSON.stringify(normalizeBrush({ label, ...brush }))) wrong.round.push(id);
      // Erasing only takes away, and takes something.
      const blank = bytes(paper()), gone = bytes(await stroke(paper(), brush, along(corners), { color: 'transparent', secondaryColor: '#f0e040' })); let less = 0, more = 0;
      for (let i = 3; i < gone.length; i += 4) { if (gone[i] < blank[i]) less++; if (gone[i] > blank[i]) more++; }
      if (less < 50 || more) wrong.erase.push([id, less, more]);
      const twins = bytes(await stroke(surface(), brush, along([[40, 50], [120, 90], [50, 150]]), { ...options, color: brush.shape === 'cut' ? 'transparent' : '#a02040', mirrors: symmetryMatrices('vertical', 300, 200) })); let uneven = 0;
      for (let y = 0; y < 200; y++) for (let x = 0; x < 150; x++) if (Math.abs(twins[(y * 300 + x) * 4 + 3] - twins[(y * 300 + 299 - x) * 4 + 3]) > (stamp ? 100 : 40)) uneven++;
      if (uneven > 60) wrong.mirror.push([id, uneven]);
      if (!apart(blank, bytes(await stroke(paper(), brush, [[150, 100, .5, 0]], options)))) wrong.tap.push(id);
      // A stroke that leaves the picture and comes back, and one that stays outside.
      await stroke(paper(), brush, along([[150, 100], [-4000, 90], [5000, 400], [150, 120]], { gap: 400 }), options); if (apart(blank, bytes(await stroke(paper(), brush, along([[-900, -900], [-700, -800]]), options)))) wrong.far.push(id);
    }
    return { count: brushes.length, wrong };
  });
  check('the library has the brushes of every new ability', found.count === 32, found.count);
  for (const [name, text] of Object.entries({ events: 'look the same for 5 pointer moves or hundreds', batch: 'paint the same pixels with one picture update per frame', round: 'keep their settings when saved', erase: 'erase with a transparent color', mirror: 'paint matching mirrored copies', tap: 'leave a mark from a single touch', far: 'leave the picture alone when they pass outside it' })) check(`path, shape and grid brushes ${text}`, !found.wrong[name].length, found.wrong[name]);
}
