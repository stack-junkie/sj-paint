// SJ brushes: the stamp engine, presets, textures, picker menu, stabilizer and brush editor.
import { verifyBrushTextures } from './verify-brush-textures.mjs';
import { verifyNaturalMedia } from './verify-natural-media.mjs';
import { verifyBrushSprigs } from './verify-brush-sprigs.mjs';

export async function verifySjBrushes(page, check) {
  const initial = await page.evaluate(() => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, stored: localStorage.getItem('sj-brushes') }));
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    const unit = await page.evaluate(async () => {
      const { SJ_BRUSHES, BRUSH_FIELDS, createSjStroke, stabilized, normalizeBrush, loadCustomBrushes } = await import('/src/sj-brushes.js');
      const brush = id => SJ_BRUSHES.find(b => b.id === id);
      const paint = (settings, options, path = [[20, 40], [180, 40]], prepare) => { const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 80;
        const c = canvas.getContext('2d', { willReadFrequently: true }); prepare?.(c);
        const stroke = createSjStroke(c, settings, { color: '#ff0000', size: 16, opacity: 1, seed: 'test', ...options });
        for (const [x, y] of path) stroke.move(x, y, .5); stroke.end(); return c.getImageData(0, 0, 200, 80); };
      const at = (image, x, y) => [...image.data.slice((y * 200 + x) * 4, (y * 200 + x) * 4 + 4)];
      const row = (image, y) => Array.from({ length: 200 }, (_, x) => image.data[(y * 200 + x) * 4 + 3]);
      const runs = alphas => alphas.reduce((count, a, i) => count + (a > 128 && !(alphas[i - 1] > 128) ? 1 : 0), 0);
      const plain = { spacing: 5, pressure: 0 };
      const solid = paint(plain), again = paint(plain), half = paint(plain, { opacity: .5 }, [[20, 40], [180, 40], [20, 40]]);
      const pixel = paint(brush('pixel'), {}, [[20.3, 30.7], [150.2, 52.4]]), alphas = new Set(); for (let i = 3; i < pixel.data.length; i += 4) alphas.add(pixel.data[i]);
      const rainbow = paint(brush('rainbow'), { color: '#000000' }), hues = new Set(); for (let x = 30; x < 170; x += 10) hues.add(at(rainbow, x, 40).slice(0, 3).join());
      const grain = paint(brush('chalk')), grainRow = row(grain, 40).slice(30, 170);
      const kept = paint(plain, {}, [[100, 40], [140, 40]], c => { c.fillStyle = '#0000ff'; c.fillRect(0, 0, 200, 80); });
      const moves = []; const recorder = { move: (x, y) => moves.push([x, y]), end: () => moves.push('end') }, steady = stabilized(recorder, 10);
      for (let x = 0; x <= 100; x += 5) steady.move(x, x / 5 % 2 ? 10 : -10, .5); steady.end();
      const smooth = moves.slice(1, -2).map(([, y]) => Math.abs(y));
      const { symmetryMatrices, SYMMETRY_MODES } = await import('/src/sj-brushes.js');
      const mirrored = mode => paint(SJ_BRUSHES.find(b => b.id === 'splatter'), { mirrors: symmetryMatrices(mode, 200, 80), size: 14 }, [[20, 15], [70, 30]]);
      // Counts pixels whose mirror image differs by more than antialiasing can explain.
      const same = (image, map) => { let off = 0; for (let y = 0; y < 80; y++) for (let x = 0; x < 200; x++) { const [mx, my] = map(x, y); if (Math.abs(image.data[(y * 200 + x) * 4 + 3] - image.data[(my * 200 + mx) * 4 + 3]) > 48) off++; } return off; };
      const leftRight = mirrored('vertical'), four = mirrored('both'), ink = image => image.data.reduce((sum, v, i) => sum + (i % 4 === 3 && v > 0 ? 1 : 0), 0);
      const symmetry = { modes: SYMMETRY_MODES.map(([id]) => [id, symmetryMatrices(id, 200, 80)?.length ?? 0]), leftRight: same(leftRight, (x, y) => [199 - x, y]), notTopBottom: same(leftRight, (x, y) => [x, 79 - y]),
        four: same(four, (x, y) => [199 - x, y]) + same(four, (x, y) => [x, 79 - y]), rightSide: ink(leftRight) > ink(paint(SJ_BRUSHES.find(b => b.id === 'splatter'), { size: 14 }, [[20, 15], [70, 30]])) * 1.8 };
      const storage = { value: JSON.stringify([{ id: 'custom-1', label: 'Mine', tip: 'star', spacing: 9999 }, { id: 'ink-pen', label: 'Fake' }, null]), getItem() { return this.value; } };
      // The new brush kinds.
      const { searchBrushes, loadBrushFavorites, SJ_BRUSH_GROUPS, BRUSH_TIPS } = await import('/src/sj-brushes.js');
      const stat = paint(brush('tv-static'), { size: 28 }), grays = new Set(); let colored = 0, inked = 0;
      for (let i = 0; i < stat.data.length; i += 4) if (stat.data[i + 3]) { inked++; grays.add(stat.data[i]); if (stat.data[i] !== stat.data[i + 1] || stat.data[i] !== stat.data[i + 2]) colored++; }
      const colorStat = paint(brush('color-static'), { size: 28 }); let tinted = 0; for (let i = 0; i < colorStat.data.length; i += 4) if (colorStat.data[i + 3] && colorStat.data[i] !== colorStat.data[i + 1]) tinted++;
      const grid = paint(brush('pixel'), { size: 8 }, [[13, 13], [150, 61]]); let offGrid = 0, gridInk = 0;
      for (let cy = 0; cy < 80; cy += 8) for (let cx = 0; cx < 200; cx += 8) { const first = at(grid, cx, cy)[3]; gridInk += first ? 1 : 0; for (let y = cy; y < cy + 8; y++) for (let x = cx; x < cx + 8; x++) if (at(grid, x, y)[3] !== first) offGrid++; }
      const bars = c => { c.fillStyle = '#000000'; c.fillRect(0, 0, 100, 80); c.fillStyle = '#ffffff'; c.fillRect(100, 0, 100, 80); };
      const untouched = paint(plain, { opacity: 0 }, undefined, bars), blurred = paint(brush('blur-strong'), { size: 30 }, [[60, 40], [140, 40], [60, 40], [140, 40]], bars);
      const smudged = paint(brush('smudge'), { size: 30 }, [[60, 40], [150, 40]], bars);
      const opaque = smudged.data.every((v, i) => i % 4 !== 3 || v === 255);
      const clear = paint(brush('blur-strong'), { size: 30 }, [[60, 40], [140, 40]]), edge = paint(brush('blur-strong'), { size: 30 }, [[30, 40], [30, 41], [30, 40], [30, 41]], c => { c.fillStyle = '#ff0000'; c.fillRect(0, 0, 30, 80); });
      const half2 = paint(brush('blur-strong'), { size: 30, opacity: 0 }, [[60, 40], [140, 40]], bars);
      const kinds = { opaque, staticGray: inked > 500 && grays.size > 40 && colored === 0, staticColor: tinted > 300, grid: gridInk > 10 && offGrid === 0,
        blur: [at(untouched, 97, 40)[0], at(blurred, 97, 40)[0], at(blurred, 103, 40)[0], at(blurred, 97, 5)[0], at(blurred, 20, 40)[0], at(blurred, 97, 40)[3]],
        smudge: [at(smudged, 110, 40)[0], at(smudged, 110, 5)[0], at(smudged, 110, 40)[3]], blurNothing: !clear.data.some(v => v), spread: at(edge, 33, 40)[3], faded: at(edge, 27, 40)[3], zero: at(half2, 97, 40)[0],
        tips: BRUSH_TIPS.every(([tip]) => { const image = paint({ tip, spacing: 300, pressure: 0 }, { size: 30 }, [[100, 40]]); return image.data.some(v => v); }),
        search: [searchBrushes(SJ_BRUSHES, 'air fine').map(b => b.id).join(), searchBrushes(SJ_BRUSHES, 'BLEND').length, searchBrushes(SJ_BRUSHES, '  ').length, searchBrushes(SJ_BRUSHES, 'zzz').length],
        favorites: [loadBrushFavorites({ getItem: () => '["blur","blur",5,"stars"]' }).join(), loadBrushFavorites({ getItem: () => '{bad' }).length], order: SJ_BRUSH_GROUPS.join() };
      return { kinds, count: SJ_BRUSHES.length, unique: new Set(SJ_BRUSHES.map(b => b.id)).size, groups: [...new Set(SJ_BRUSHES.map(b => b.group))], normalized: SJ_BRUSHES.every(b => JSON.stringify(normalizeBrush(b)) === JSON.stringify(b)),
        clamped: normalizeBrush({ tip: 'nope', spacing: 9999, flow: -5, hardness: 'x', extra: 1 }), fields: BRUSH_FIELDS.length,
        center: at(solid, 100, 40), outside: at(solid, 100, 10), repeat: solid.data.join() === again.data.join(), half: at(half, 100, 40),
        dashed: runs(row(paint(brush('dashed')), 40)), dotted: runs(row(paint(brush('dotted')), 40)), pixelAlphas: [...alphas].sort((a, b) => a - b), hues: hues.size,
        grainHoles: grainRow.filter(a => a === 0).length, grainInk: grainRow.filter(a => a > 200).length, keptCorner: at(kept, 5, 5), keptStroke: at(kept, 120, 40),
        untouched: (() => { const c = document.createElement('canvas').getContext('2d'); const s = createSjStroke(c, plain, { opacity: 0 }); s.move(5, 5); s.end(); return c.getImageData(5, 5, 1, 1).data[3]; })(),
        smoothMax: Math.max(...smooth), lastMove: moves.at(-2), ended: moves.at(-1), passthrough: stabilized(recorder, 0) === recorder,
        symmetry,
        custom: loadCustomBrushes(storage).map(b => [b.id, b.label, b.group, b.tip, b.spacing]) };
    });
    check('the SJ brush library has 219 brushes in 34 groups with unique ids and complete settings', unit.count === 219 && unit.unique === unit.count && unit.groups.join() === 'Sketch,Ink,Paint,Airbrush,Clouds,Texture,Effects,Pixel,Stamps,Blend,Weather,Materials,Fabric,Print,Pixel patterns,Foliage,Maps,Trim,Light,Retouch,Thick paint,Oils,Acrylics,Gouache,Watercolor,Ink wash,Pastels,Sponges,Palette knives,Particles,Blenders,Warp,Photo,Sprigs' && unit.kinds.order === unit.groups.join() && unit.normalized, { count: unit.count, groups: unit.groups });
    const colorChecks = await page.evaluate(async () => {
      const { SJ_BRUSHES, createSjStroke, selectionTip, normalizeBrush } = await import('/src/sj-brushes.js'), { needsPaint } = await import('/src/natural-media.js');
      function swatch(brush, color, palette) {
        const canvas = document.createElement('canvas'); canvas.width=144; canvas.height=70;
        const c=canvas.getContext('2d');
        if (['replace','darken','lift'].includes(brush.effect)) {c.fillStyle='#888';c.fillRect(0,0,144,70);}
        const s=createSjStroke(c,brush,{size:32,seed:47,color,palette});
        for(let x=20;x<125;x+=5)s.move(x,35);
        s.end();return canvas;
      }
      const changed = SJ_BRUSHES.slice(94).filter(b=>b.effect!=='lift' && !needsPaint(b)).every(b=>swatch(b,'#ff2222').toDataURL()!==swatch(b,'#2288ff').toDataURL());
      const mask=selectionTip(swatch({tip:'star',spacing:150},'#ff0000'));
      const tinted=swatch(normalizeBrush({mask,spacing:65}),'#00ff00').getContext('2d').getImageData(0,0,144,70).data;
      const mixed=swatch({spacing:60},'#00ff00',[[0xff0000,0x0000ff]]).getContext('2d').getImageData(0,0,144,70).data;
      return {changed, mask:tinted.some((v,i)=>v && i%4===1) && !tinted.some((v,i)=>v && i%4===0),
        palette:mixed.some((v,i)=>v && i%4===0) && mixed.some((v,i)=>v && i%4===2) && !mixed.some((v,i)=>v && i%4===1)};
    });
    check('new brushes and selection tips take paint colors, and palette sampling stays in the set', Object.values(colorChecks).every(Boolean), colorChecks);
    const k = unit.kinds;
    check('TV static paints gray cells and Color static paints colored cells', k.staticGray && k.staticColor, k);
    check('the Pixel brush paints whole hard squares on a grid', k.grid, k);
    check('every brush tip draws', k.tips);
    check('the Blur brush mixes neighbouring paint under the stroke and leaves the rest alone', k.blur[0] === 0 && k.blur[1] > 40 && k.blur[1] < 215 && k.blur[2] > 40 && k.blur[2] < 215 && k.blur[3] === 0 && k.blur[4] === 0 && k.blur[5] === 255 && k.zero === 0, k);
    check('the Blur brush adds nothing to an empty layer and softens an edge into transparent pixels', k.blurNothing && k.spread > 0 && k.spread < 255 && k.faded < 255, k);
    check('the Smudge brush drags paint along the stroke', k.smudge[0] < 200 && k.smudge[1] === 255 && k.smudge[2] === 255, k);
    check('smudging within opaque paint keeps the entire stroke opaque', k.opaque);
    check('brush search matches every word against name and group, and saved favorites load sanitized', k.search[0] === 'airbrush-fine' && k.search[1] >= 4 && k.search[2] === unit.count && k.search[3] === 0 && k.favorites[0] === 'blur,stars' && k.favorites[1] === 0, k);
    check('brush settings are clamped, defaulted and unknown ones dropped', unit.clamped.tip === 'round' && unit.clamped.spacing === 300 && unit.clamped.flow === 1 && unit.clamped.hardness === 100 && !('extra' in unit.clamped) &&
      Object.keys(unit.clamped).length === unit.fields + 3, unit.clamped);
    check('a stroke paints the chosen color along its path, is repeatable with a seed and leaves the rest alone', unit.center.join() === '255,0,0,255' && unit.outside[3] === 0 && unit.repeat && unit.untouched === 0 &&
      unit.keptCorner.join() === '0,0,255,255' && unit.keptStroke.join() === '255,0,0,255', unit);
    check('opacity applies once where a stroke overlaps itself', Math.abs(unit.half[3] - 128) <= 2 && unit.half[0] === 255, unit.half);
    check('dashed and dotted brushes leave gaps', unit.dashed >= 2 && unit.dashed <= 4 && unit.dotted >= 4, { dashed: unit.dashed, dotted: unit.dotted });
    check('the pixel brush paints only whole opaque pixels', unit.pixelAlphas.join() === '0,255', unit.pixelAlphas);
    check('the rainbow brush cycles colors even from black, and chalk shows paper grain', unit.hues >= 4 && unit.grainHoles > 20 && unit.grainInk > 20, { hues: unit.hues, holes: unit.grainHoles, ink: unit.grainInk });
    check('the stabilizer smooths a zigzag, still reaches the last point and is skipped at zero', unit.smoothMax < 6 && unit.lastMove.join() === '100,-10' && unit.ended === 'end' && unit.passthrough, unit);
    check('symmetry paints exact mirrored copies, also for brushes with random scatter', unit.symmetry.modes.map(m => m.join(':')).join() === 'off:0,vertical:2,horizontal:2,both:4,radial-6:6,radial-8:8,kaleidoscope:8' &&
      unit.symmetry.leftRight <= 4 && unit.symmetry.notTopBottom > 40 && unit.symmetry.four <= 8 && unit.symmetry.rightSide, unit.symmetry);
    check('saved custom brushes load sanitized and cannot replace a preset', unit.custom.length === 1 && unit.custom[0].join() === 'custom-1,Mine,Custom,star,300', unit.custom);
    await verifyBrushTextures(page, check);
    await verifyNaturalMedia(page, check);
    await verifyBrushSprigs(page, check);

    await page.evaluate(() => { localStorage.removeItem('sj-brushes'); const d = paintApp.doc; d.newDocument(200, 120); paintApp.setZoom(1); paintApp.state.primary = '#ff0000'; });
    await frame();
    const history = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await frame();
    const chosen = await page.evaluate(() => ({ tool: paintApp.state.tool, options: !document.querySelector('#sj-brush-options').hidden, name: document.querySelector('#sj-brush-name').textContent,
      wand: document.querySelector('#wand-options').hidden, icon: document.querySelector('#sj-bar [data-tool="sj-brush"] svg').getBoundingClientRect().width, label: document.querySelector('#tool-label').textContent }));
    check('SJ brushes is a tool on the SJ bar that shows its own options', chosen.tool === 'sj-brush' && chosen.options && chosen.name === 'Ink pen' && chosen.wand && chosen.icon === 20 && chosen.label === 'SJ brushes', chosen);
    await page.locator('#sj-brush-pick').click(); await frame();
    // The menu opens before the preview worker has painted every sample.
    await page.waitForFunction(() => !document.querySelector('#brush-lib-list canvas:not([data-ready])'));
    const menu = await page.evaluate(() => { const items = [...document.querySelectorAll('#menu [data-command^="sjbrush:"]')];
      return { items: items.length, radios: items.every(b => b.getAttribute('role') === 'menuitemradio'), checked: items.filter(b => b.getAttribute('aria-checked') === 'true').map(b => b.dataset.command),
        headings: [...document.querySelectorAll('#menu .menu-heading')].map(h => h.textContent), drawn: items.every(b => { const c = b.querySelector('canvas'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v); }),
        fits: document.querySelector('#menu').getBoundingClientRect().bottom <= innerHeight }; });
    check('the brush menu lists every brush by group with a drawn sample and marks the current one', menu.items === unit.count && menu.radios && menu.checked.join() === 'sjbrush:ink-pen' && menu.headings.join() === unit.groups.join() && menu.drawn && menu.fits, menu);
    // Search, groups, favorites and the Pixel pen entry.
    await page.locator('#brush-search').fill('static'); await frame();
    await page.keyboard.press('Home');
    check('Home edits the search query without leaving it', await page.evaluate(() => document.activeElement.id === 'brush-search' && document.activeElement.selectionStart === 0));
    await page.keyboard.press('ArrowDown');
    check('Down goes to the first matching brush', await page.evaluate(() => document.activeElement.dataset.command === 'sjbrush:tv-static'));
    const searched = await page.evaluate(() => [...document.querySelectorAll('#menu [data-command^="sjbrush:"]')].map(b => b.dataset.command.slice(8)).join());
    await page.locator('#brush-search').fill(''); await page.locator('#brush-category').selectOption('Pixel'); await frame();
    const pixelGroup = await page.evaluate(() => ({ items: [...document.querySelectorAll('#menu [data-command]')].map(b => b.dataset.command).join(), category: document.querySelector('#brush-category').value, open: !document.querySelector('#menu').hidden }));
    check('searching and choosing a group narrow the brush library, and Pixel pen is listed under Pixel', searched === 'tv-static,color-static' && pixelGroup.items === 'sjbrush:pixel,sjbrush:pixel-spray,sjbrush:pixel-rainbow,sjbrush:pixel-dashes,tool:pixel-pen' && pixelGroup.category === 'Pixel' && pixelGroup.open, { searched, pixelGroup });
    await page.locator('[data-brush-fav="pixel-spray"]').click(); await frame();
    await page.locator('[data-brush-group="Favorites"]').click(); await frame();
    check('Favorites clears the category and keeps the three shortcuts visible', await page.locator('#brush-category').inputValue() === 'All' && await page.locator('[data-brush-group]').count() === 3);
    const starred = await page.evaluate(() => ({ items: [...document.querySelectorAll('#menu [data-command]')].map(b => b.dataset.command).join(), heading: document.querySelector('#menu .menu-heading').textContent, stored: localStorage.getItem('sj-brush-favorites'),
      pressed: document.querySelector('[data-brush-fav="pixel-spray"]').getAttribute('aria-pressed') }));
    await page.locator('[data-brush-fav="pixel-spray"]').click(); await frame();
    check('removing the final favorite keeps keyboard focus in the picker', await page.evaluate(() => document.activeElement.dataset.brushGroup === 'Favorites'));
    const unstarred = await page.evaluate(() => ({ note: document.querySelector('#menu .brush-lib-note')?.textContent, stored: localStorage.getItem('sj-brush-favorites') }));
    check('a starred brush is kept under Favorites and can be unstarred', starred.items === 'sjbrush:pixel-spray' && starred.heading === 'Favorites' && starred.stored === '["pixel-spray"]' && starred.pressed === 'true' && /star/i.test(unstarred.note || '') && unstarred.stored === '[]', { starred, unstarred });
    await page.locator('#brush-category').selectOption('Pixel'); await page.locator('#menu [data-command="tool:pixel-pen"]').click(); await frame();
    const pen = await page.evaluate(() => ({ tool: paintApp.state.tool, closed: document.querySelector('#menu').hidden }));
    check('choosing Pixel pen in the brush library switches to the Pixel pen tool', pen.tool === 'pixel-pen' && pen.closed, pen);
    await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await page.locator('#sj-brush-pick').click(); await frame();
    await page.locator('#menu [data-command="sjbrush:fineliner"]').click(); await frame();
    const box = await page.locator('#overlay').boundingBox();
    await page.mouse.move(box.x + 30, box.y + 60); await page.mouse.down(); await page.mouse.move(box.x + 100, box.y + 60, { steps: 8 }); await page.mouse.move(box.x + 170, box.y + 60, { steps: 8 }); await page.mouse.up(); await frame();
    const drawn = await page.evaluate(() => { const c = paintApp.doc.activeLayer.canvas.getContext('2d'); return { name: document.querySelector('#sj-brush-name').textContent, on: [...c.getImageData(100, 60, 1, 1).data], off: [...c.getImageData(100, 20, 1, 1).data], undo: paintApp.doc._undo.length }; });
    await page.evaluate(() => paintApp.doc.undo()); await frame();
    const undone = await page.evaluate(() => paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(100, 60, 1, 1).data.join());
    check('choosing a brush and dragging paints a stroke in the primary color as one undo step', drawn.name === 'Fineliner' && drawn.on.join() === '255,0,0,255' && drawn.off.join() !== '255,0,0,255' && drawn.undo === history + 1 && undone !== '255,0,0,255', { drawn, undone });
    await page.locator('#sj-stabilizer').fill('12'); await frame();
    check('the stabilizer slider sets the stabilizer', await page.evaluate(() => paintApp.state.sjStabilizer === 12));

    await page.locator('#sj-symmetry').selectOption('vertical'); await frame();
    const guide = await page.evaluate(() => { const o = document.querySelector('#overlay'), c = o.getContext('2d'), sx = o.width / o.getBoundingClientRect().width; let lit = 0;
      for (let y = 0; y < o.height; y++) if (c.getImageData(Math.round(100 * sx), y, 1, 1).data[3]) lit++; return { lit, height: o.height }; });
    await page.mouse.move(box.x + 30, box.y + 30); await page.mouse.down(); await page.mouse.move(box.x + 60, box.y + 30, { steps: 6 }); await page.mouse.up(); await frame();
    const twin = await page.evaluate(() => { const c = paintApp.doc.activeLayer.canvas.getContext('2d'); return { left: c.getImageData(45, 30, 1, 1).data[3], right: c.getImageData(154, 30, 1, 1).data[3], middle: c.getImageData(100, 30, 1, 1).data[3] }; });
    await page.evaluate(() => paintApp.doc.undo()); await page.locator('#sj-symmetry').selectOption('off'); await frame();
    check('choosing a symmetry shows a guide and a stroke on one side also paints the other', guide.lit > guide.height / 4 && twin.left === 255 && twin.right === 255 && twin.middle === 0 &&
      await page.evaluate(() => paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(154, 30, 1, 1).data[3] === 0), { guide, twin });

    await page.locator('[data-action="sj-brush-edit"]').click(); await frame();
    const editor = await page.evaluate(() => ({ title: document.querySelector('#dialog-title').textContent, name: document.querySelector('#dialog input[name="label"]').value, spacing: document.querySelector('#dialog input[name="spacing"]').value,
      fields: document.querySelectorAll('#dialog .fx-controls > label').length, sample: document.querySelector('#brush-sample').toDataURL(), remove: Boolean(document.querySelector('#dialog-alternate')), taper: document.querySelector('#dialog [name="taper"]').closest('label').firstChild.textContent }));
    await page.locator('#dialog select[name="tip"]').selectOption('star'); await page.locator('#dialog input[data-for="spacing"]').fill('120'); await frame();
    const changed = await page.evaluate(() => document.querySelector('#brush-sample').toDataURL());
    check('the brush editor opens on the current brush with every setting and redraws its sample', editor.title === 'Edit brush' && editor.name === 'Fineliner copy' && editor.spacing === '4' && editor.fields === unit.fields && !editor.remove && changed !== editor.sample, { ...editor, sample: undefined });
    // Sprig brushes taper both ends and the others only the start, so the label names neither end.
    check('the taper setting has a label that fits every brush', editor.taper === 'Taper', editor.taper);
    const shown = async effect => { await page.locator('#dialog select[name="effect"]').selectOption(effect); return page.evaluate(() => [...document.querySelectorAll('#dialog .fx-controls > label')].filter(l => l.getClientRects().length).map(l => l.querySelector('[name]').name)); };
    const settings = { watercolor: await shown('watercolor'), warp: await shown('warp'), paint: await shown('paint') };
    check('the brush editor shows only the settings that change the chosen effect', settings.watercolor.includes('bleed') && !settings.watercolor.includes('spacing') && settings.warp.includes('warp') && !settings.warp.includes('bleed') && settings.paint.includes('spacing') && !settings.paint.some(name => ['bleed', 'warp', 'bristles', 'tones', 'motion'].includes(name)), settings);
    const position = async (name, value) => { await page.locator(`#dialog select[name="${name}"]`).selectOption(value); return page.evaluate(() => { const lock = document.querySelector('#dialog select[name="textureLock"]'); return [lock.value, ...[...lock.options].filter(o => !o.disabled).map(o => o.value)].join(' '); }); };
    const positions = [await position('texture', 'cloud'), await position('texture', 'brick'), await position('texture', 'stone'), await position('textureLock', 'picture'), await position('texture', 'crackle'), await position('textureLock', 'tip'), await position('texture', 'brick'), await position('effect', 'watercolor'), await position('texture', 'dots'), await position('effect', 'paint')];
    check('the brush editor offers the texture positions that fit the texture and the effect', JSON.stringify(positions) === JSON.stringify(['pass pass picture tip stroke', 'pass pass picture tip stroke', 'pass pass picture tip stroke', 'picture pass picture tip stroke', 'picture pass picture tip stroke', 'tip pass picture tip stroke', 'tip pass picture tip stroke', 'pass pass picture', 'pass pass picture', 'pass pass picture tip stroke']), positions);
    const pinned = await page.evaluate(() => { const content = document.querySelector('#dialog .dialog-content'), sample = document.querySelector('#brush-sample'); content.scrollTop = content.scrollHeight;
      const box = content.getBoundingClientRect(), at = sample.getBoundingClientRect(), under = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2), result = { scrolled: content.scrollTop, top: at.top - box.top, bottom: box.bottom - at.bottom, shown: under === sample };
      content.scrollTop = 0; return result; });
    check('the brush sample stays in view while the brush editor scrolls', pinned.scrolled > 50 && pinned.top >= 0 && pinned.top < 20 && pinned.bottom > 0 && pinned.shown, pinned);
    await page.locator('#dialog select[name="secondTip"]').selectOption('diamond');
    await page.locator('#dialog input[name="label"]').fill('My stars'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const saved = await page.evaluate(() => ({ current: paintApp.state.sjBrush, name: document.querySelector('#sj-brush-name').textContent, stored: JSON.parse(localStorage.getItem('sj-brushes')) }));
    check('saving adds a custom brush, selects it and stores it', saved.current === 'custom-1' && saved.name === 'My stars' && saved.stored.length === 1 && saved.stored[0].tip === 'star' && saved.stored[0].secondTip === 'diamond' && saved.stored[0].spacing === 120 && saved.stored[0].group === 'Custom', saved);
    await page.locator('#sj-brush-pick').click(); await frame();
    const listed = await page.evaluate(() => ({ items: document.querySelectorAll('#menu [data-command^="sjbrush:"]').length, last: [...document.querySelectorAll('#menu .menu-heading')].at(-1).textContent }));
    await page.keyboard.press('Escape'); await frame();
    await page.locator('[data-action="sj-brush-edit"]').click(); await frame();
    const reopened = await page.evaluate(() => ({ second: document.querySelector('#dialog select[name="secondTip"]').value, name: document.querySelector('#dialog input[name="label"]').value, remove: document.querySelector('#dialog-alternate')?.textContent }));
    await page.locator('#dialog-alternate').click(); await frame();
    const removed = await page.evaluate(() => ({ current: paintApp.state.sjBrush, stored: localStorage.getItem('sj-brushes') }));
    check('a custom brush appears in the menu and can be deleted from the editor', listed.items === unit.count + 1 && listed.last === 'Custom' && reopened.name === 'My stars' && reopened.second === 'diamond' && reopened.remove === 'Delete brush' && removed.current === 'ink-pen' && removed.stored === '[]', { listed, reopened, removed });
    const surfaces = await page.evaluate(async () => {
      const { SJ_BRUSHES, BRUSH_TEXTURES, createSjStroke } = await import('/src/sj-brushes.js');
      const paint = settings => {
        const c = document.createElement('canvas'); c.width = 220; c.height = 90; const g = c.getContext('2d');
        const stroke = createSjStroke(g, settings, { color: '#204080', size: 50, seed: 3 });
        for (let t = 0; t <= 20; t++) stroke.move(30 + t * 8, 45, .5); stroke.end();
        const data = g.getImageData(0, 0, 220, 90).data; let covered = 0, partial = 0;
        for (let i = 3; i < data.length; i += 4) { if (data[i]) covered++; if (data[i] > 20 && data[i] < 235) partial++; }
        return { url: c.toDataURL(), covered, partial };
      };
      const plain = paint({ spacing: 5, pressure: 0 });
      const textures = BRUSH_TEXTURES.map(([id]) => paint({ spacing: 5, pressure: 0, grain: 50, texture: id }));
      const clouds = SJ_BRUSHES.filter(brush => brush.group === 'Clouds'), puff = paint(clouds.find(brush => brush.id === 'soft-cloud'));
      return { kinds: BRUSH_TEXTURES.length, distinct: new Set(textures.map(t => t.url)).size, thinner: textures.every(t => t.covered < plain.covered && t.covered > plain.covered * .15),
        clouds: clouds.length, cloudsPaint: clouds.every(brush => paint(brush).covered > 200), soft: puff.partial > puff.covered * .5 };
    });
    check('every texture removes part of a stroke in its own pattern', surfaces.kinds >= 30 && surfaces.distinct === surfaces.kinds && surfaces.thinner, surfaces);
    check('the Clouds group has at least ten brushes that paint, and a cloud puff is soft', surfaces.clouds >= 10 && surfaces.cloudsPaint && surfaces.soft, surfaces);
  } finally {
    if (await page.locator('#dialog[open]').count()) await page.locator('#dialog-cancel').click();
    await page.evaluate(async initial => { localStorage.removeItem('sj-brush-favorites'); if (initial.stored === null) localStorage.removeItem('sj-brushes'); else localStorage.setItem('sj-brushes', initial.stored);
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}
