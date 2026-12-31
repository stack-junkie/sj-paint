// SJ brushes: the stamp engine, presets, textures, picker menu, stabilizer and brush editor.

export async function verifySjBrushes(page, check) {
  // What the Brush library keeps: favorites, recent brushes, the entry last looked at and the preview size.
  const KEPT = ['sj-brush-favorites', 'sj-recent-brushes', 'sj-brush-library-view', 'sj-brush-preview-size'];
  const initial = await page.evaluate(kept => ({ project: paintApp.doc.serialize(), state: { ...paintApp.state }, stored: localStorage.getItem('sj-brushes'), kept: kept.map(key => [key, localStorage.getItem(key)]) }), KEPT);
  let sibling;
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
      const air=brush('airbrush-normal');
      const shade=paint(air,{size:60}), layered=paint(air,{size:60},[[20,40],[180,40],[20,40]]);
      const falloff=[40,50,60,73].map(y=>at(shade,100,y)[3]);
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
      const { searchBrushes, loadBrushFavorites, SJ_BRUSH_GROUPS, BRUSH_TIPS } = await import('/src/sj-brushes.js'), { brushKind, LEGACY_SET } = await import('/src/brush-types.js'), { BRUSH_SETS } = await import('/src/brush-sets/index.js');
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
      const legacy = SJ_BRUSHES.filter(b => brushKind(b).set === LEGACY_SET);
      return { kinds, count: SJ_BRUSHES.length, legacy: legacy.length, added: Object.values(BRUSH_SETS).flat().length, unique: new Set(SJ_BRUSHES.map(b => b.id)).size, groups: [...new Set(legacy.map(b => b.group))], normalized: SJ_BRUSHES.every(b => JSON.stringify(normalizeBrush(b)) === JSON.stringify(b)),
        clamped: normalizeBrush({ tip: 'nope', spacing: 9999, flow: -5, hardness: 'x', extra: 1 }), fields: BRUSH_FIELDS.length,
        falloff, layered:at(layered,100,40)[3],
        center: at(solid, 100, 40), outside: at(solid, 100, 10), repeat: solid.data.join() === again.data.join(), half: at(half, 100, 40),
        dashed: runs(row(paint(brush('dashed')), 40)), dotted: runs(row(paint(brush('dotted')), 40)), pixelAlphas: [...alphas].sort((a, b) => a - b), hues: hues.size,
        grainHoles: grainRow.filter(a => a === 0).length, grainInk: grainRow.filter(a => a > 200).length, keptCorner: at(kept, 5, 5), keptStroke: at(kept, 120, 40),
        untouched: (() => { const c = document.createElement('canvas').getContext('2d'); const s = createSjStroke(c, plain, { opacity: 0 }); s.move(5, 5); s.end(); return c.getImageData(5, 5, 1, 1).data[3]; })(),
        smoothMax: Math.max(...smooth), lastMove: moves.at(-2), ended: moves.at(-1), passthrough: stabilized(recorder, 0) === recorder,
        symmetry,
        custom: loadCustomBrushes(storage).map(b => [b.id, b.label, b.group, b.tip, b.spacing]),
        scattered: loadCustomBrushes({ getItem: () => JSON.stringify([{ effect: 'smudge' }, { effect: 'blur' }, { effect: 'watercolor' }, { effect: 'smudge', added: 0 }, { effect: 'paint' }].map((b, i) => ({ id: `custom-${i}`, scatter: 100, sizeVary: 50, aspect: 40, ...b }))) }).map(b => [b.scatter, b.sizeVary, b.aspect].join('/')).join(' ') };
    });
    check('the SJ brush library has the 219 Legacy SJ brushes in 34 groups, the brushes of the set files, unique ids and complete settings', unit.legacy === 219 && unit.count === 219 + unit.added && unit.unique === unit.count && unit.groups.join() === 'Sketch,Ink,Paint,Airbrush,Clouds,Texture,Effects,Pixel,Stamps,Blend,Weather,Materials,Fabric,Print,Pixel patterns,Foliage,Maps,Trim,Light,Retouch,Thick paint,Oils,Acrylics,Gouache,Watercolor,Ink wash,Pastels,Sponges,Palette knives,Particles,Blenders,Warp,Photo,Sprigs' && unit.kinds.order === unit.groups.join() && unit.normalized, { count: unit.count, groups: unit.groups });
    check('a brush saved with settings that did nothing for its effect then still paints without them', unit.scattered === '0/0/100 0/0/100 100/50/100 100/50/40 100/50/40', unit.scattered);
    const colorChecks = await page.evaluate(async () => {
      const { SJ_BRUSHES, createSjStroke, selectionTip, normalizeBrush } = await import('/src/sj-brushes.js'), { needsPaint } = await import('/src/natural-media.js'), { brushSample } = await import('/scripts/brush-sample.mjs');
      function swatch(brush, color, palette) {
        const canvas = document.createElement('canvas'); canvas.width=144; canvas.height=70;
        const c=canvas.getContext('2d');
        if (['replace','darken','lift'].includes(brush.effect)) {c.fillStyle='#888';c.fillRect(0,0,144,70);}
        const s=createSjStroke(c,brush,{size:32,seed:47,color,palette});
        for(let x=20;x<125;x+=5)s.move(x,35);
        s.end();return canvas;
      }
      const changed = brushSample(SJ_BRUSHES.slice(94)).filter(b=>b.effect!=='lift' && !['blur','smudge','dodge','burn','normal'].includes(b.effect) && b.tip!=='pepper' && !needsPaint(b)).every(b=>swatch(b,'#ff2222').toDataURL()!==swatch(b,'#2288ff').toDataURL());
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
    const [core,inner,outer,beyond]=unit.falloff;
    check('Normal airbrush feathers outward and builds up on a second pass',unit.layered>core && core>inner && inner>outer && outer>0 && beyond===0,[unit.layered,...unit.falloff]);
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

    await page.evaluate(() => { localStorage.removeItem('sj-brushes'); const d = paintApp.doc; d.newDocument(200, 120); paintApp.setZoom(1); paintApp.state.primary = '#ff0000'; });
    await frame();
    const history = await page.evaluate(() => paintApp.doc._undo.length);
    await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await frame();
    const chosen = await page.evaluate(() => ({ tool: paintApp.state.tool, options: !document.querySelector('#sj-brush-options').hidden, name: document.querySelector('#sj-brush-name').textContent,
      wand: document.querySelector('#wand-options').hidden, icon: document.querySelector('#sj-bar [data-tool="sj-brush"] svg').getBoundingClientRect().width, label: document.querySelector('#tool-label').textContent }));
    check('SJ brushes is a tool on the SJ bar that shows its own options', chosen.tool === 'sj-brush' && chosen.options && chosen.name === 'Ink pen' && chosen.wand && chosen.icon === 20 && chosen.label === 'SJ brushes', chosen);
    const library = await page.evaluate(async () => { const { BRUSH_FAMILIES, BRUSH_TYPES, LEGACY_SET, brushKind, brushType } = await import('/src/brush-types.js'), { SJ_BRUSHES } = await import('/src/sj-brushes.js');
      return { families: BRUSH_FAMILIES, types: BRUSH_TYPES.map(({ name, family, alias, guide }) => ({ name, family, alias, guide })), legacy: LEGACY_SET, ids: SJ_BRUSHES.map(b => b.id), names: Object.fromEntries(SJ_BRUSHES.map(b => [b.id, b.label])), legacyIds: SJ_BRUSHES.filter(b => brushKind(b).set === LEGACY_SET).map(b => b.id), kinds: Object.fromEntries(SJ_BRUSHES.map(b => [b.id, brushKind(b)])), chalk: brushType('Chalk').guide }; });
    const sorted = list => [...list].sort().join();
    // What the open library shows. Brushes are listed by id and Pixel pen as tool:pixel-pen.
    const seen = (target = page) => target.evaluate(() => { const all = selector => [...document.querySelectorAll(selector)], active = document.activeElement, data = active.dataset;
      return { entry: document.querySelector('[data-brush-entry][aria-selected="true"]')?.dataset.brushEntry, type: document.querySelector('[data-brush-type][aria-checked="true"]')?.dataset.brushType || null,
        labels: all('[data-brush-entry] .brush-lib-label').map(label => label.textContent.replace('★', '')), counts: Object.fromEntries(all('[data-brush-entry]').map(b => [b.dataset.brushEntry, Number(b.querySelector('.brush-lib-count').textContent)])),
        chips: all('[data-brush-type]').map(chip => `${chip.firstChild.textContent}:${chip.querySelector('span').textContent}`), items: all('#brush-lib-list [data-command]').map(b => b.dataset.command.replace(/^sjbrush:/, '')),
        headings: all('#brush-lib-list .menu-heading').map(h => h.textContent), note: document.querySelector('#brush-lib-list .brush-lib-note')?.textContent ?? '', info: all('#brush-lib-info > *').map(part => part.textContent), search: document.querySelector('#brush-search').value,
        focus: active.id || data.command || (data.brushFav && `star:${data.brushFav}`) || (data.brushEntry && `entry:${data.brushEntry}`) || ('brushType' in data ? `type:${data.brushType}` : active.tagName), open: !document.querySelector('#menu').hidden }; });
    const entry = async (id, target = page) => { await target.locator(`[data-brush-entry="${id}"]`).click(); await frame(); };
    const kept = key => page.evaluate(key => localStorage.getItem(key), key);
    // What Browse types shows. Tiles off screen are not laid out, so every tile is rendered while the names are measured.
    const tiles = (target = page) => target.evaluate(() => { const list = document.querySelector('#brush-lib-list'), view = list.getBoundingClientRect(), all = [...list.querySelectorAll('.brush-type-tile')], active = document.activeElement, at = active.getBoundingClientRect();
      const sizes = () => [...new Set(all.map(tile => { const box = tile.getBoundingClientRect(); return `${Math.round(box.width)}x${Math.round(box.height)}`; }))].join(), waiting = sizes();
      const style = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.brush-type-tile{content-visibility:visible}' }));
      const named = all.every(tile => { const name = tile.querySelector('.brush-type-name'); return name.clientWidth > 0 && name.scrollWidth <= name.clientWidth + 1; }), drawn = sizes(); style.remove();
      return { sections: [...list.querySelectorAll('.menu-heading')].map(h => ({ heading: h.firstChild.textContent, note: h.querySelector('span')?.textContent, names: [...h.nextElementSibling.querySelectorAll('.brush-type-tile')].map(tile => tile.dataset.brushTile) })),
        tiles: all.map(tile => ({ name: tile.dataset.brushTile, count: tile.querySelector('.brush-type-count').textContent, off: tile.getAttribute('aria-disabled') === 'true', grey: tile.classList.contains('empty'), canvas: Boolean(tile.querySelector('canvas')), role: tile.getAttribute('role') })),
        waiting, drawn, named, columns: new Set(all.map(tile => Math.round(tile.getBoundingClientRect().left))).size, canvases: list.querySelectorAll('canvas').length, ready: list.querySelectorAll('canvas[data-ready]').length, stops: all.filter(tile => tile.tabIndex === 0).length,
        slider: document.querySelector('#brush-preview-size').disabled, chips: document.querySelector('#brush-lib-chips').hidden, label: list.getAttribute('aria-label'), wide: list.scrollWidth <= list.clientWidth, top: Math.round(list.scrollTop),
        focus: active.dataset.brushTile ?? null, inView: at.top >= view.top && at.bottom <= view.bottom, back: Boolean(document.querySelector('#brush-lib-back')) }; });
    // The heading of a type picked under Browse types.
    const typeHead = (target = page) => target.evaluate(() => { const box = document.querySelector('#brush-lib-type'), menu = document.querySelector('#menu').getBoundingClientRect(), at = box.getBoundingClientRect();
      return { hidden: box.hidden, text: [...box.querySelectorAll('.brush-lib-type-text > *')].map(part => part.textContent), back: box.querySelector('#brush-lib-back')?.textContent ?? null, slider: document.querySelector('#brush-preview-size').disabled,
        stacked: document.querySelector('#brush-lib-list').classList.contains('stacked'), stars: document.querySelectorAll('#brush-lib-list .brush-fav').length, fits: at.left >= menu.left && at.right <= menu.right && at.height > 0, list: Math.round(document.querySelector('#brush-lib-list').getBoundingClientRect().height) }; });
    await page.locator('#sj-brush-pick').click(); await frame();
    // Previews are drawn for the brushes on screen, each at the pixel size of its box. This waits for them.
    const sharp = (target = page) => target.waitForFunction(() => { const list = document.querySelector('#brush-lib-list'), view = list.getBoundingClientRect();
      return [...list.querySelectorAll('canvas')].every(canvas => { const box = canvas.getBoundingClientRect(); return box.bottom <= view.top || box.top >= view.bottom || (canvas.dataset.ready && canvas.width === Math.round(canvas.clientWidth * devicePixelRatio) && canvas.height === Math.round(canvas.clientHeight * devicePixelRatio)); }); });
    await sharp();
    // Cards off screen are not laid out, so every card is rendered while the names are measured.
    const namesFit = (target = page) => target.evaluate(() => { const all = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.brush-item{content-visibility:visible}' }));
      const fit = [...document.querySelectorAll('#brush-lib-list .brush-name')].every(name => name.clientWidth > 0 && name.scrollWidth <= name.clientWidth + 1 && name.scrollHeight <= name.clientHeight + 1); all.remove(); return fit; });
    const menu = await page.evaluate(() => { const m = document.querySelector('#menu'), items = [...m.querySelectorAll('[data-command^="sjbrush:"]')], box = m.getBoundingClientRect(), list = document.querySelector('#brush-lib-list').getBoundingClientRect(), current = m.querySelector('[aria-checked="true"]').getBoundingClientRect();
      return { role: m.getAttribute('role'), label: m.getAttribute('aria-label'), popup: document.querySelector('#sj-brush-pick').getAttribute('aria-haspopup'), ids: items.map(b => b.dataset.command.slice(8)), radios: items.every(b => b.getAttribute('role') === 'menuitemradio'), checked: items.filter(b => b.getAttribute('aria-checked') === 'true').map(b => b.dataset.command),
        drawn: items.filter(b => { const at = b.getBoundingClientRect(); return at.bottom > list.top && at.top < list.bottom; }).every(b => { const c = b.querySelector('canvas'); return c.width > 0 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v); }),
        waiting: items.filter(b => !b.querySelector('canvas').dataset.ready).length, stars: items.every(b => b.parentElement.querySelector(`[data-brush-fav="${b.dataset.command.slice(8)}"]`)),
        fits: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, size: [box.width, box.height].join(), wanted: [Math.min(1000, innerWidth - 20), Math.min(700, innerHeight - 20)].join(), inView: current.top >= list.top && current.bottom <= list.bottom,
        columns: new Set([...m.querySelectorAll('.brush-item')].map(cell => Math.round(cell.getBoundingClientRect().left))).size }; });
    menu.named = await namesFit();
    const first = await seen();
    check('the Brush library opens on All brushes with every brush once under family headings, a star each, a drawn sample for the brushes on screen, and the current brush marked, focused and in view', menu.waiting > 100 && menu.role === 'dialog' && menu.label === 'Brush library' && menu.popup === 'dialog' && menu.ids.length === unit.count && sorted(menu.ids) === sorted(library.ids) && menu.radios && menu.checked.join() === 'sjbrush:ink-pen' && menu.drawn && menu.stars &&
      menu.fits && menu.size === menu.wanted && menu.inView && menu.named && menu.columns === 3 && first.entry === 'all' && first.search === '' && first.focus === 'sjbrush:ink-pen' && first.headings.join() === library.families.join() && first.chips.length === 0 && first.info[0] === 'Ink pen', { ...menu, ids: menu.ids.length, first: { ...first, items: first.items.length } });
    check('the left list is All brushes, Favorites, Recent, Custom, the eight families and the Legacy set, each with its count, then Browse types', first.labels.join() === ['All brushes', 'Favorites', 'Recent', 'Custom', ...library.families, library.legacy, 'Browse types'].join() && await page.evaluate(() => document.querySelector('[data-brush-entry="types"] .brush-lib-count').textContent === '') && first.counts.all === unit.count + 1 && first.counts.favorites === 0 && first.counts.custom === 0 &&
      first.counts.legacy === unit.legacy && library.families.reduce((sum, family) => sum + first.counts[family], 0) === unit.count + 1, { labels: first.labels, counts: first.counts });
    // Every family, then every type chip in it.
    const filed = await page.evaluate(families => { const click = selector => document.querySelector(selector).click(), ids = () => [...document.querySelectorAll('#brush-lib-list [data-command^="sjbrush:"]')].map(b => b.dataset.command.slice(8));
      return families.map(family => { click(`[data-brush-entry="${family}"]`); const whole = ids(), types = [...document.querySelectorAll('[data-brush-type]')].map(chip => chip.dataset.brushType).filter(Boolean);
        return { family, whole, chips: types.map(type => { click(`[data-brush-type="${type}"]`); return { type, ids: ids(), count: Number(document.querySelector('[data-brush-type][aria-checked="true"] span').textContent), pen: document.querySelectorAll('#brush-lib-list [data-command="tool:pixel-pen"]').length }; }) }; }); }, library.families);
    const misfiled = filed.flatMap(({ family, whole, chips }) => [...whole.filter(id => library.kinds[id].family !== family), ...chips.flatMap(chip => chip.ids.filter(id => library.kinds[id].type !== chip.type)),
      ...(sorted(chips.flatMap(chip => chip.ids)) === sorted(whole) && chips.every(chip => chip.count === chip.ids.length + chip.pen) ? [] : [`${family} chips`])]);
    check('every built-in brush is under exactly one family and one type chip, and none is missing', sorted(filed.flatMap(f => f.whole)) === sorted(library.ids) && misfiled.length === 0 && filed.reduce((sum, f) => sum + f.chips.reduce((pens, chip) => pens + chip.pen, 0), 0) === 1, { misfiled, families: filed.map(f => [f.family, f.whole.length, f.chips.length]) });
    await entry('legacy');
    const legacy = await seen();
    check('Legacy SJ brushes holds the 219 Legacy brushes under family headings', sorted(legacy.items) === sorted(library.legacyIds) && legacy.headings.join() === library.families.join() && legacy.chips.length === 0, { items: legacy.items.length, headings: legacy.headings, chips: legacy.chips });
    await entry('Surface and print'); await page.locator('[data-brush-type="Pixel brush"]').click(); await frame();
    const pixelType = await seen();
    await entry('all');
    const penInAll = (await seen()).items.filter(item => item === 'tool:pixel-pen').length;
    check('Pixel pen is listed with the pixel brushes under Surface and print and in All brushes', pixelType.items.at(-1) === 'tool:pixel-pen' && sorted(pixelType.items.slice(0, -1)) === sorted(library.ids.filter(id => library.kinds[id].type === 'Pixel brush')) && pixelType.chips.includes(`Pixel brush:${pixelType.items.length}`) && penInAll === 1, { pixelType: pixelType.items, penInAll });
    // Search, starting inside one family and one type.
    await entry('Surface and print'); await page.locator('[data-brush-type="Pixel brush"]').click(); await frame();
    await page.locator('#brush-search').fill('haze'); await frame();
    // Haze is a search word of the Smoke type, and some brushes have it in their name.
    const searched = await seen(), hazy = library.ids.filter(id => library.kinds[id].type === 'Smoke' || /haze/i.test(library.names[id]));
    await page.locator('#brush-search').fill('static'); await frame();
    await page.keyboard.press('Home');
    check('Home edits the search query without leaving it', await page.evaluate(() => document.activeElement.id === 'brush-search' && document.activeElement.selectionStart === 0));
    await page.keyboard.press('ArrowDown');
    check('Down goes to the first matching brush', await page.evaluate(() => document.activeElement.dataset.command === 'sjbrush:tv-static'));
    await page.locator('#brush-search').fill('pixel pen'); await frame();
    const penSearch = await seen();
    await page.locator('#brush-search').fill(''); await frame();
    const cleared = await seen();
    check('a search looks across all families from any entry, shows chips for the types it found, and clearing it goes back', searched.entry === 'all' && sorted(searched.items) === sorted(hazy) && searched.items.includes('smoke') && searched.items.includes('fog') && searched.chips[0] === `All types:${hazy.length}` && sorted(searched.chips.slice(1)) === sorted([...new Set(hazy.map(id => library.kinds[id].type))].map(type => `${type}:${hazy.filter(id => library.kinds[id].type === type).length}`)) && sorted(searched.headings) === sorted([...new Set(hazy.map(id => library.kinds[id].family))]) && searched.counts.all === hazy.length && library.families.every(family => searched.counts[family] === hazy.filter(id => library.kinds[id].family === family).length) && searched.counts.legacy === 2 &&
      penSearch.items.includes('tool:pixel-pen') && cleared.entry === 'Surface and print' && cleared.type === 'Pixel brush' && cleared.items.length === library.ids.filter(id => library.kinds[id].type === 'Pixel brush').length + 1, { searched: { ...searched, labels: undefined }, penSearch: penSearch.items, cleared: [cleared.entry, cleared.type] });
    await page.locator('#brush-search').fill('pastel'); await entry('Dry media');
    const narrowed = await seen(), pastels = library.ids.filter(id => /pastel$/i.test(library.kinds[id].type) || /pastel/i.test(library.names[id]));
    const pastelTypes = library.types.map(type => type.name).filter(type => pastels.some(id => library.kinds[id].type === type));
    await page.locator('#brush-search').fill(''); await frame();
    const stayed = await seen();
    check('choosing an entry during a search narrows the results to it, and clearing the search stays there', narrowed.entry === 'Dry media' && narrowed.search === 'pastel' && sorted(narrowed.items) === sorted(pastels) && pastels.length >= 4 && narrowed.chips.join() === [`All types:${pastels.length}`, ...pastelTypes.map(type => `${type}:${pastels.filter(id => library.kinds[id].type === type).length}`)].join() &&
      narrowed.counts.all === pastels.length && stayed.entry === 'Dry media' && stayed.items.length === library.ids.filter(id => library.kinds[id].family === 'Dry media').length, { narrowed: [narrowed.entry, narrowed.items, narrowed.chips], stayed: [stayed.entry, stayed.items.length] });
    await page.locator('#brush-search').fill('zzzz'); await frame();
    const nothing = await seen();
    await page.locator('#brush-search').fill(''); await frame();
    check('a search that finds nothing says so', nothing.items.length === 0 && nothing.note === 'No brush matches.' && nothing.chips.length === 0 && nothing.counts.all === 0, { ...nothing, labels: undefined });
    // The info line.
    await entry('Dry media');
    await page.locator('[data-command="sjbrush:chalk"]').hover(); await frame();
    const pointed = await page.evaluate(() => { const box = document.querySelector('#brush-lib-info'), guide = box.querySelector('.brush-lib-guide'); return { parts: [...box.children].map(part => part.textContent), title: guide.title, height: box.offsetHeight, oneLine: guide.offsetHeight < 24 }; });
    await page.locator('#brush-search').hover(); await frame();
    const unpointed = (await seen()).info;
    await page.locator('[data-command="sjbrush:charcoal"]').focus(); await frame();
    const focusedInfo = (await seen()).info;
    await page.locator('[data-brush-entry="Dry media"]').focus(); await frame();
    check('pointing at or focusing a brush shows its family, type and guide on one line, and the current brush shows otherwise', pointed.parts.join('|') === `Chalk|Dry media › Chalk|${library.chalk}` && pointed.title === library.chalk && pointed.height === 34 && pointed.oneLine && unpointed.slice(0, 2).join('|') === 'Ink pen|Line › Ink pen' &&
      focusedInfo.slice(0, 2).join('|') === 'Charcoal|Dry media › Charcoal' && (await seen()).info[0] === 'Ink pen', { pointed, unpointed, focusedInfo });
    // Keyboard: search, the left list, the chips, the grid, and back round.
    await entry('all'); await page.locator('#brush-search').focus();
    const press = async (key, times = 1) => { for (let i = 0; i < times; i++) await page.keyboard.press(key); return (await seen()).focus; };
    const cellBox = () => page.evaluate(() => { const box = document.activeElement.closest('.brush-item').getBoundingClientRect(); return [Math.round(box.left), Math.round(box.top)]; });
    const route = [await press('Tab'), await press('Tab'), await press('ArrowDown', 4)];
    const { entry: lineEntry, items: lines } = await seen();
    route.push(await press('Tab'), await press('ArrowRight'));
    const chipped = await seen();
    route.push(await press('ArrowLeft'), await press('Tab'));
    const from = await cellBox();
    route.push(await press('ArrowLeft'));
    const left = await cellBox();
    route.push(await press('ArrowUp'));
    const up = await cellBox();
    route.push(await press('ArrowDown'), await press('Tab'), await press('Tab'), await press('Shift+Tab'));
    // Left of the current brush is the one before it, and up from there is one row of three back.
    const before = lines[lines.indexOf('ink-pen') - 1], above = lines[lines.indexOf('ink-pen') - 4];
    check('Tab goes from the search to the Preview size slider, the left list, the chips, the grid and the star, then round again, and the arrow keys move inside each part', route.join() === `brush-preview-size,entry:all,entry:Line,type:,type:Mechanical pencil,type:,sjbrush:ink-pen,sjbrush:${before},sjbrush:${above},sjbrush:${before},star:${before},brush-search,star:${before}` &&
      lineEntry === 'Line' && chipped.type === 'Mechanical pencil' && sorted(chipped.items) === sorted(library.ids.filter(id => library.kinds[id].type === 'Mechanical pencil')) && left[1] === from[1] && left[0] < from[0] && up[0] === left[0] && up[1] < left[1], { route, lineEntry, chipped: [chipped.type, chipped.items], from, left, up });
    await page.keyboard.press('z'); await frame();
    const typed = await seen();
    await page.locator('#brush-search').fill(''); await frame();
    check('typing while the grid has focus goes to the search box', typed.focus === 'brush-search' && typed.search === 'z' && typed.entry === 'all' && (await seen()).entry === 'Line', { ...typed, labels: undefined, counts: undefined });
    await entry('all'); await page.locator('#brush-search').focus();
    const walked = [await press('ArrowDown')];
    for (let i = 1; i < first.items.length; i++) walked.push(await press('ArrowRight'));
    const ends = [await press('ArrowRight'), await press('Home'), await press('End')];
    const out = [await press('Home'), await press('ArrowUp')];
    const command = item => item.startsWith('tool:') ? item : `sjbrush:${item}`;
    check('the arrow keys reach every brush in the grid, Home and End its ends, and Up from the top row the search', walked.join() === first.items.map(command).join() && ends.join() === [first.items.at(-1), first.items[0], first.items.at(-1)].map(command).join() && out.join() === `${command(first.items[0])},brush-search`, { walked: walked.length, ends, out });
    // The Preview size slider.
    const sized = async (target = page) => ({ named: await namesFit(target), ...await target.evaluate(() => { const list = document.querySelector('#brush-lib-list'), view = list.getBoundingClientRect(), slider = document.querySelector('#brush-preview-size'), search = document.querySelector('#brush-search').getBoundingClientRect(), at = slider.getBoundingClientRect();
      const cells = [...list.querySelectorAll('.brush-item')], inView = cells.filter(cell => { const box = cell.getBoundingClientRect(); return box.bottom > view.top && box.top < view.bottom && cell.querySelector('canvas'); });
      const cell = inView[inView.length >> 1], card = cell.getBoundingClientRect(), name = cell.querySelector('.brush-name').getBoundingClientRect(), canvas = cell.querySelector('canvas'), stroke = canvas.getBoundingClientRect(), current = list.querySelector('[data-command^="sjbrush:"][aria-checked="true"]')?.getBoundingClientRect();
      return { value: Number(slider.value), label: slider.labels[0]?.textContent, range: [slider.min, slider.max, slider.step].join(), inHead: at.left > search.right && at.top >= search.top && at.bottom <= search.bottom, stacked: list.classList.contains('stacked'),
        columns: new Set(cells.map(c => Math.round(c.getBoundingClientRect().left))).size, box: [Math.round(stroke.width), Math.round(stroke.height)].join(), bitmap: [canvas.width, canvas.height].join(),
        beside: name.right <= stroke.left + 1 && name.bottom > stroke.top && name.top < stroke.bottom, above: name.bottom <= stroke.top + 1, across: stroke.width >= card.width - 20,
        current: Boolean(current) && current.top >= view.top && current.bottom <= view.bottom, wide: list.scrollWidth <= list.clientWidth, focus: document.activeElement.id }; }) });
    const slide = async (value, target = page) => { await target.locator('#brush-preview-size').fill(String(value)); await frame(); await sharp(target); return sized(target); };
    await page.evaluate(() => { const list = document.querySelector('#brush-lib-list'), cell = list.querySelector('[data-command="sjbrush:ink-pen"]').parentElement; list.scrollTop += cell.getBoundingClientRect().top - list.getBoundingClientRect().top - 200; });
    await frame(); await sharp();
    const usual = await sized();
    check('the Preview size slider sits beside the search and starts with the name beside a 120 by 40 stroke', usual.label === 'Preview size' && usual.range === '24,120,4' && usual.inHead && usual.value === 40 && !usual.stacked && usual.beside && usual.box === '120,40' && usual.bitmap === '120,40' && usual.columns === 3, usual);
    // One step of a drag: the layout is read in the same task, before any preview can be redrawn.
    const dragged = await page.evaluate(() => { const slider = document.querySelector('#brush-preview-size'), canvas = document.querySelector('#brush-lib-list [data-command="sjbrush:ink-pen"] canvas');
      slider.value = 120; slider.dispatchEvent(new Event('input', { bubbles: true }));
      return { box: [canvas.clientWidth, canvas.clientHeight].join(), bitmap: [canvas.width, canvas.height].join(), stacked: document.querySelector('#brush-lib-list').classList.contains('stacked'), ready: canvas.dataset.ready }; });
    await page.waitForTimeout(250); await sharp();
    const largest = await sized();
    check('moving the slider resizes the grid at once with the old previews stretched, and they are redrawn at their own size when it settles', dragged.stacked && dragged.box === largest.box && dragged.bitmap === '120,40' && dragged.ready === 'true' && largest.bitmap === largest.box && largest.box.endsWith(',120') && Number(largest.box.split(',')[0]) >= 360, { dragged, largest });
    check('large previews put the name above a stroke as wide as the card, and the current brush stays in view', largest.value === 120 && largest.stacked && largest.above && largest.across && largest.columns === 2 && largest.current && largest.wide && largest.named, largest);
    const firstStacked = await slide(48), lastBeside = await slide(44), smallest = await slide(24);
    check('the name moves above the stroke from 48 high, and smaller previews keep it beside the stroke on one line', firstStacked.stacked && firstStacked.above && firstStacked.across && firstStacked.columns === 4 && firstStacked.bitmap === firstStacked.box && !lastBeside.stacked && lastBeside.beside && lastBeside.box === '132,44' &&
      !smallest.stacked && smallest.beside && smallest.box === '72,24' && smallest.bitmap === '72,24' && smallest.columns === 3 && smallest.named && [firstStacked, lastBeside, smallest].every(s => s.current && s.wide && s.named), { firstStacked, lastBeside, smallest });
    // A real drag, the wheel and the keyboard.
    const track = await page.locator('#brush-preview-size').boundingBox();
    await page.mouse.move(track.x + 8, track.y + track.height / 2); await page.mouse.down();
    await page.mouse.move(track.x + track.width * .3, track.y + track.height / 2, { steps: 5 }); await page.mouse.move(track.x + track.width * .7, track.y + track.height / 2, { steps: 5 }); await frame();
    const held = await sized();
    await page.mouse.up(); await frame(); await sharp();
    const released = await sized();
    await page.mouse.wheel(0, -100); await frame();
    const wheeledUp = (await sized()).value;
    await page.mouse.wheel(0, 100); await page.mouse.wheel(0, 100); await frame();
    const wheeledDown = (await sized()).value;
    check('the slider follows a drag, and a notch of the wheel over it is one step', held.value > 60 && held.value < 108 && held.value % 4 === 0 && held.stacked && released.value === held.value && released.bitmap === released.box && wheeledUp === held.value + 4 && wheeledDown === held.value - 4, { held, released, wheeledUp, wheeledDown });
    await page.locator('#brush-preview-size').focus();
    const keyed = [await press('ArrowLeft'), (await sized()).value, await press('End'), (await sized()).value, await press('Home'), (await sized()).value];
    const afterKeys = await seen();
    check('the arrow keys, Home and End change the preview size while the slider has focus', keyed.join() === `brush-preview-size,${held.value - 8},brush-preview-size,120,brush-preview-size,24` && afterKeys.entry === 'all' && afterKeys.open && await kept('sj-brush-preview-size') === '24', { keyed, entry: afterKeys.entry });
    // The slider goes to the largest size and straight back while the first large preview is still being drawn.
    await slide(40);
    const raced = await page.evaluate(() => new Promise(resolve => { const post = Worker.prototype.postMessage, slider = document.querySelector('#brush-preview-size');
      const set = value => { slider.value = value; slider.dispatchEvent(new Event('input', { bubbles: true })); slider.dispatchEvent(new Event('change', { bubbles: true })); };
      Worker.prototype.postMessage = function (data, ...rest) { const sent = post.call(this, data, ...rest);
        if (data?.brush && data.height === 120 * devicePixelRatio) { Worker.prototype.postMessage = post; set(40); this.addEventListener('message', () => resolve(true), { once: true }); } return sent; };
      set(120); setTimeout(() => { Worker.prototype.postMessage = post; resolve(false); }, 5000); }));
    const racedSharp = await page.waitForFunction(() => { const list = document.querySelector('#brush-lib-list'), view = list.getBoundingClientRect();
      return [...list.querySelectorAll('canvas')].every(canvas => { const box = canvas.getBoundingClientRect(); return box.bottom <= view.top || box.top >= view.bottom || (canvas.dataset.ready && canvas.width === Math.round(canvas.clientWidth * devicePixelRatio) && canvas.height === Math.round(canvas.clientHeight * devicePixelRatio)); }); }, null, { timeout: 8000 }).then(() => true, () => false);
    check('a preview that was still being drawn for a size the slider has left is drawn again at the size it stopped on', raced && racedSharp && (await sized()).value === 40, { raced, racedSharp });
    // Left at 56 for the restart below.
    await slide(56);
    // Browse types: a tile for every type, then the brushes of a picked type.
    const typeIds = name => library.ids.filter(id => library.kinds[id].type === name);
    const typeCount = name => typeIds(name).length + (name === 'Pixel brush' ? 1 : 0);
    const countText = count => count === 0 ? 'none yet' : count === 1 ? '1 brush' : `${count} brushes`;
    const gaps = library.types.filter(type => !typeCount(type.name)).map(type => type.name);
    await entry('types'); await sharp();
    const browse = await tiles(), browseSeen = await seen();
    check('Browse types shows all 105 brush types once as tiles under their families, each with its number of brushes and a sample drawn for the tiles on screen', browseSeen.entry === 'types' && browse.label === 'Brush types' && browse.tiles.length === 105 && new Set(browse.tiles.map(tile => tile.name)).size === 105 &&
      browse.sections.map(section => section.heading).join() === library.families.join() && browse.sections.every(section => section.names.join() === library.types.filter(type => type.family === section.heading).map(type => type.name).join() && section.note === `${section.names.filter(name => typeCount(name)).length} of ${section.names.length} types`) &&
      browse.tiles.every(tile => tile.count === countText(typeCount(tile.name)) && tile.off === !typeCount(tile.name) && tile.grey === tile.off && tile.role === 'menuitem' && tile.canvas === typeCount(tile.name) > 0) && browse.canvases === 105 - gaps.length && browse.ready > 0 && browse.ready < browse.canvases && browseSeen.items.length === 0 && browse.chips && !browse.back &&
      await kept('sj-brush-library-view') === '{"entry":"types","type":null}', { ...browse, tiles: browse.tiles.length, sections: browse.sections.map(section => [section.heading, section.note]), entry: browseSeen.entry });
    check('the type tiles have one size, line up in columns and fit their names, and the Preview size slider rests while they show', browse.waiting === browse.drawn && !browse.drawn.includes(',') && browse.columns === 5 && browse.named && browse.wide && browse.slider && browse.stops === 1, { waiting: browse.waiting, drawn: browse.drawn, columns: browse.columns, named: browse.named, slider: browse.slider });
    await page.locator('#brush-search').focus();
    const stepped = [await page.keyboard.press('ArrowDown').then(tiles).then(at => at.focus)];
    for (let i = 1; i < library.types.length; i++) { await page.keyboard.press('ArrowRight'); stepped.push(await page.evaluate(() => document.activeElement.dataset.brushTile)); }
    const walkedTo = await tiles();
    check('the arrow keys reach every type tile and keep the focused tile in view', stepped.join() === library.families.flatMap(family => library.types.filter(type => type.family === family).map(type => type.name)).join() && walkedTo.inView && walkedTo.stops === 1 && walkedTo.top > 0, { stepped: stepped.length, last: stepped.at(-1), inView: walkedTo.inView });
    await page.locator('[data-brush-tile="Soft pastel"]').focus(); await frame();
    const tilesAt = (await tiles()).top;
    await page.keyboard.press('Enter'); await frame(); await sharp();
    const pastel = await seen(), pastelHead = await typeHead(), pastelType = library.types.find(type => type.name === 'Soft pastel');
    check('Enter on a tile shows exactly the brushes of that type under its name, family, alias and guide', pastel.entry === 'types' && pastel.items.join() === typeIds('Soft pastel').join() && pastel.focus === `sjbrush:${pastel.items[0]}` && pastel.headings.length === 0 && pastel.chips.length === 0 && !pastelHead.hidden &&
      pastelHead.text.join('|') === `Soft pastel|Dry media|${pastel.items.length} brushes|Also called ${pastelType.alias}|${pastelType.guide}` && pastelHead.back.endsWith('Back to types') && !pastelHead.slider && pastelHead.stacked && pastelHead.stars === pastel.items.length && pastelHead.fits && await kept('sj-brush-library-view') === '{"entry":"types","type":"Soft pastel"}', { items: pastel.items, focus: pastel.focus, pastelHead });
    const upTo = await press('ArrowUp');
    await page.keyboard.press('Enter'); await frame();
    const returned = await tiles();
    check('Back to types returns to the tiles where they were left, with focus on the tile that was opened', upTo === 'brush-lib-back' && returned.tiles.length === 105 && returned.focus === 'Soft pastel' && returned.inView && returned.top === tilesAt && returned.slider && !returned.back && await kept('sj-brush-library-view') === '{"entry":"types","type":null}', { upTo, focus: returned.focus, top: [tilesAt, returned.top] });
    await page.locator('[data-brush-tile="Pixel brush"]').focus(); await page.keyboard.press('Space'); await frame();
    const inPixelType = await seen(), pixelHead = await typeHead();
    check('Space opens a tile too, and Pixel pen is listed with the Pixel brush type', inPixelType.items.join() === [...typeIds('Pixel brush'), 'tool:pixel-pen'].join() && pixelHead.text[0] === 'Pixel brush' && pixelHead.text[2] === `${typeCount('Pixel brush')} brushes`, { items: inPixelType.items, text: pixelHead.text });
    await page.locator('#brush-lib-back').click(); await frame();
    const beforeSearch = await tiles();
    await page.keyboard.type('chalk'); await frame();
    const typeSearch = await seen(), duringSearch = await tiles();
    await page.locator('#brush-search').fill(''); await frame();
    const afterSearch = await tiles(), afterSearchSeen = await seen();
    check('typing over the tiles searches the brushes, and clearing the search returns to the tiles', beforeSearch.focus === 'Pixel brush' && typeSearch.entry === 'all' && typeSearch.search === 'chalk' && typeSearch.items.includes('chalk') && duringSearch.tiles.length === 0 && !duringSearch.slider &&
      afterSearchSeen.entry === 'types' && afterSearch.tiles.length === 105 && afterSearch.top === beforeSearch.top && afterSearch.slider && await kept('sj-brush-library-view') === '{"entry":"types","type":null}', { during: [typeSearch.entry, typeSearch.items.length], after: [afterSearchSeen.entry, afterSearch.tiles.length, afterSearch.top, beforeSearch.top] });
    await page.locator('[data-brush-tile="Soft pastel"]').click(); await frame();
    await page.locator('#menu [data-command="sjbrush:pastel-soft"]').click(); await frame();
    const pickedBrush = await page.evaluate(() => ({ brush: paintApp.state.sjBrush, closed: document.querySelector('#menu').hidden }));
    await page.locator('#sj-brush-pick').click(); await frame();
    const reopenedType = await seen(), reopenedHead = await typeHead();
    await page.keyboard.press('Escape'); await frame();
    const escaped = await page.evaluate(() => document.querySelector('#menu').hidden);
    await page.locator('#sj-brush-pick').click(); await page.locator('#brush-lib-back').click(); await frame();
    await page.keyboard.press('Escape'); await page.locator('#sj-brush-pick').click(); await frame();
    const reopenedTiles = await tiles(), reopenedTilesSeen = await seen();
    check('a brush can be picked from a picked type, the library reopens where Browse types was left, and Escape closes it', pickedBrush.brush === 'pastel-soft' && pickedBrush.closed && reopenedType.entry === 'types' && reopenedHead.text[0] === 'Soft pastel' && reopenedType.focus === 'sjbrush:pastel-soft' && escaped &&
      reopenedTilesSeen.entry === 'types' && reopenedTilesSeen.open && reopenedTiles.tiles.length === 105 && reopenedTiles.slider, { pickedBrush, reopened: [reopenedType.entry, reopenedHead.text[0], reopenedType.focus], escaped, tiles: reopenedTiles.tiles.length });
    // Back to the brush and the entry the checks below start from.
    await entry('all'); await page.locator('#menu [data-command="sjbrush:ink-pen"]').click(); await page.locator('#sj-brush-pick').click(); await frame();
    // Favorites.
    await entry('Surface and print');
    await page.locator('[data-brush-fav="pixel-spray"]').click(); await frame();
    const starredOne = await page.evaluate(() => ({ focus: document.activeElement.dataset.brushFav, pressed: document.activeElement.getAttribute('aria-pressed'), label: document.activeElement.getAttribute('aria-label'), stored: localStorage.getItem('sj-brush-favorites'), count: document.querySelector('[data-brush-entry="favorites"] .brush-lib-count').textContent }));
    await page.locator('[data-brush-fav="pixel"]').click(); await frame();
    await entry('favorites');
    const starred = await seen();
    check('starring a brush keeps focus on its star, stores it and lists it under Favorites', starredOne.focus === 'pixel-spray' && starredOne.pressed === 'true' && starredOne.label === 'Remove Pixel spray from favorites' && starredOne.stored === '["pixel-spray"]' && starredOne.count === '1' &&
      starred.items.join() === 'pixel-spray,pixel' && starred.counts.favorites === 2 && starred.chips.length === 0 && starred.headings.length === 0 && await kept('sj-brush-favorites') === '["pixel-spray","pixel"]', { starredOne, starred: starred.items });
    // Pixel pen, the place the library reopens on, and Enter in the search.
    await entry('Surface and print'); await page.locator('[data-brush-type="Pixel brush"]').click(); await frame();
    await page.locator('#menu [data-command="tool:pixel-pen"]').click(); await frame();
    const pen = await page.evaluate(() => ({ tool: paintApp.state.tool, closed: document.querySelector('#menu').hidden }));
    check('choosing Pixel pen in the brush library switches to the Pixel pen tool', pen.tool === 'pixel-pen' && pen.closed, pen);
    await page.locator('#sj-bar [data-tool="sj-brush"]').click(); await page.locator('#sj-brush-pick').click(); await frame();
    const reopenedOn = await seen();
    check('the library reopens on the entry and type last looked at, with an empty search', reopenedOn.entry === 'Surface and print' && reopenedOn.type === 'Pixel brush' && reopenedOn.search === '' && reopenedOn.focus === 'brush-search' && await kept('sj-brush-library-view') === '{"entry":"Surface and print","type":"Pixel brush"}', { ...reopenedOn, labels: undefined, counts: undefined });
    await page.locator('#brush-search').fill('fineliner'); await page.keyboard.press('Enter'); await frame();
    const entered = await page.evaluate(() => ({ brush: paintApp.state.sjBrush, closed: document.querySelector('#menu').hidden, recent: JSON.parse(localStorage.getItem('sj-recent-brushes')) }));
    check('Enter in the search picks the first result, and the brush joins Recent', entered.brush === 'fineliner' && entered.closed && entered.recent[0] === 'fineliner', entered);
    // A restart: a second copy of the app reads what the first one stored. It also checks the smallest window.
    sibling = await page.context().newPage();
    await sibling.goto(page.url());
    await sibling.waitForFunction(() => globalThis.paintApp && document.querySelector('#sj-bar [data-tool="sj-brush"]'));
    await sibling.locator('#sj-bar [data-tool="sj-brush"]').click(); await sibling.locator('#sj-brush-pick').click();
    const restarted = await seen(sibling);
    await sharp(sibling);
    const restartedSize = await sized(sibling);
    check('the preview size survives a restart', restartedSize.value === 56 && restartedSize.stacked && restartedSize.above && restartedSize.box.endsWith(',56') && restartedSize.bitmap === restartedSize.box, restartedSize);
    await slide(40, sibling);
    await entry('favorites', sibling);
    const restartedFavorites = (await seen(sibling)).items;
    await entry('recent', sibling);
    const restartedRecent = await seen(sibling);
    check('favorites, recent brushes and the place last looked at survive a restart', restarted.entry === 'Surface and print' && restarted.type === 'Pixel brush' && restarted.counts.favorites === 2 && restartedFavorites.join() === 'pixel-spray,pixel' && restartedRecent.items[0] === 'fineliner' && restartedRecent.counts.recent === restartedRecent.items.length,
      { restarted: [restarted.entry, restarted.type], restartedFavorites, restartedRecent: restartedRecent.items });
    await sibling.keyboard.press('Escape');
    const small = [];
    for (const colorScheme of ['dark', 'light']) {
      await sibling.emulateMedia({ colorScheme }); await sibling.setViewportSize({ width: 800, height: 600 });
      await sibling.locator('#sj-brush-pick').click(); await entry('Paint', sibling);
      small.push(await sibling.evaluate(() => { const box = selector => document.querySelector(selector).getBoundingClientRect(), m = box('#menu'), inside = selector => { const b = box(selector); return b.width > 0 && b.height > 0 && b.left >= m.left && b.right <= m.right && b.top >= m.top && b.bottom <= m.bottom; };
        const cells = [...document.querySelectorAll('#brush-lib-list .brush-item')].map(cell => cell.getBoundingClientRect()), names = [...document.querySelectorAll('#brush-lib-list .brush-name')], nav = document.querySelector('#brush-lib-nav');
        return { fits: m.left >= 0 && m.top >= 0 && m.right <= innerWidth && m.bottom <= innerHeight, size: [m.width, m.height].join(), parts: ['#brush-search', '#brush-lib-nav', '#brush-lib-chips', '#brush-lib-list', '#brush-lib-info'].every(inside), list: Math.round(box('#brush-lib-list').height),
          columns: new Set(cells.map(cell => Math.round(cell.left))).size, entries: nav.scrollHeight <= nav.clientHeight, background: getComputedStyle(document.querySelector('#menu')).backgroundColor }; }));
      small.at(-1).named = await namesFit(sibling);
      const big = await slide(120, sibling);
      small.at(-1).largest = big.stacked && big.columns === 1 && big.wide && big.named && big.above && big.bitmap === big.box;
      await slide(40, sibling);
      await entry('types', sibling);
      const smallTiles = await tiles(sibling);
      await sibling.locator('[data-brush-tile="Watercolor"]').click();
      const smallType = await typeHead(sibling);
      small.at(-1).types = smallTiles.tiles.length === 105 && smallTiles.columns === 3 && smallTiles.wide && smallTiles.named && smallTiles.waiting === smallTiles.drawn && !smallTiles.drawn.includes(',') && await sibling.evaluate(() => { const nav = document.querySelector('#brush-lib-nav'); return nav.scrollHeight <= nav.clientHeight; }) &&
        smallType.fits && smallType.list >= 250 && smallType.text[0] === 'Watercolor';
      await entry('Paint', sibling);
      await sibling.keyboard.press('Escape');
    }
    await sibling.close(); sibling = null;
    check('the Brush library fits an 800 by 600 window in the dark and light themes, also with the largest previews and under Browse types', small.every(s => s.fits && s.size === '780,580' && s.parts && s.list >= 250 && s.columns === 2 && s.entries && s.named && s.largest && s.types) && small[0].background !== small[1].background, small);
    // Unstarring inside Favorites. This copy of the app still has the size from before the restart.
    await page.locator('#sj-brush-pick').click(); await slide(40); await entry('favorites');
    await page.locator('[data-brush-fav="pixel-spray"]').click(); await frame();
    const neighbour = await seen();
    await page.locator('[data-brush-fav="pixel"]').click(); await frame();
    const unstarred = await seen();
    check('unstarring in Favorites moves focus to the next star, and removing the final favorite keeps keyboard focus in the picker', neighbour.focus === 'star:pixel' && neighbour.items.join() === 'pixel' && unstarred.focus === 'entry:favorites' && /star/i.test(unstarred.note) && unstarred.counts.favorites === 0 && await kept('sj-brush-favorites') === '[]', { neighbour: [neighbour.focus, neighbour.items], unstarred: [unstarred.focus, unstarred.note] });
    await entry('all'); await page.keyboard.press('Escape'); await frame();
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
    const withCustom = await seen();
    await entry('custom');
    await page.locator('[data-command="sjbrush:custom-1"]').focus(); await frame();
    const listed = await seen();
    const listedMark = await page.evaluate(() => document.querySelector('[data-command="sjbrush:custom-1"]').getAttribute('aria-checked'));
    await entry('all'); await page.locator('#menu [data-command="sjbrush:ink-pen"]').click(); await frame();
    await page.locator('#sj-brush-pick').click(); await entry('custom');
    await page.locator('#menu [data-command="sjbrush:custom-1"]').click(); await frame();
    const picked = await page.evaluate(() => ({ current: paintApp.state.sjBrush, name: document.querySelector('#sj-brush-name').textContent, closed: document.querySelector('#menu').hidden }));
    check('a custom brush is listed under Custom and at the top of All brushes, shows Custom on the info line and can be picked', withCustom.headings[0] === 'Custom' && withCustom.items[0] === 'custom-1' && withCustom.counts.custom === 1 && withCustom.counts.all === unit.count + 2 && listed.items.join() === 'custom-1' && listedMark === 'true' &&
      listed.info.slice(0, 2).join('|') === 'My stars|Custom' && /brush editor/.test(listed.info[2]) && picked.current === 'custom-1' && picked.name === 'My stars' && picked.closed, { withCustom: [withCustom.headings[0], withCustom.items[0], withCustom.counts], listed: [listed.items, listed.info], picked });
    await page.locator('[data-action="sj-brush-edit"]').click(); await frame();
    const reopened = await page.evaluate(() => ({ second: document.querySelector('#dialog select[name="secondTip"]').value, name: document.querySelector('#dialog input[name="label"]').value, remove: document.querySelector('#dialog-alternate')?.textContent }));
    await page.locator('#dialog input[name="label"]').fill('My stars 2'); await page.locator('#dialog button[type="submit"]').click(); await frame();
    const edited = await page.evaluate(() => JSON.parse(localStorage.getItem('sj-brushes')).map(b => [b.id, b.label, b.tip].join()));
    await page.locator('#sj-brush-pick').click(); await frame();
    const relisted = await page.evaluate(() => ({ entry: document.querySelector('[data-brush-entry][aria-selected="true"]').dataset.brushEntry, names: [...document.querySelectorAll('#brush-lib-list .brush-name')].map(name => name.textContent).join() }));
    await page.keyboard.press('Escape'); await frame();
    check('a custom brush can be edited from the brush editor and keeps its place under Custom', reopened.name === 'My stars' && reopened.second === 'diamond' && reopened.remove === 'Delete brush' && edited.join('|') === 'custom-1,My stars 2,star' && relisted.entry === 'custom' && relisted.names === 'My stars 2', { reopened, edited, relisted });
    await page.locator('[data-action="sj-brush-edit"]').click(); await frame();
    await page.locator('#dialog-alternate').click(); await frame();
    const removed = await page.evaluate(() => ({ current: paintApp.state.sjBrush, stored: localStorage.getItem('sj-brushes') }));
    await page.locator('#sj-brush-pick').click(); await frame();
    const emptied = await seen();
    // Later checks pick brushes from All brushes.
    await entry('all'); await page.keyboard.press('Escape'); await frame();
    check('a custom brush can be deleted from the editor, and an empty Custom says where custom brushes come from', removed.current === 'ink-pen' && removed.stored === '[]' && emptied.entry === 'custom' && emptied.counts.custom === 0 && emptied.items.length === 0 && /Edit brush/.test(emptied.note), { removed, emptied: [emptied.entry, emptied.note] });
    await verifyLibraryAtScale(page, check);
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
    await sibling?.close();
    if (await page.locator('#dialog[open]').count()) await page.locator('#dialog-cancel').click();
    await page.evaluate(async initial => { for (const [key, value] of [['sj-brushes', initial.stored], ...initial.kept]) if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
      await paintApp.doc.load(initial.project); Object.assign(paintApp.state, initial.state); paintApp.setZoom(initial.state.zoom); }, initial);
    if (initial.state.tool === 'brush') { await page.locator('[data-menu="brushes"]').click(); await page.locator('[data-command="tool:brush"]').click(); }
    await frame();
  }
}

// The Brush library with 1,100 entries: copies of the built-in brushes, filed like the brush they copy.
// The copies exist only on this page. Times are loose bounds that catch a library that draws everything at once.
async function verifyLibraryAtScale(page, check) {
  const view = await page.evaluate(() => localStorage.getItem('sj-brush-library-view'));
  const mount = (count, options = {}, without = null) => page.evaluate(async ({ count, options, without }) => {
    const { createBrushLibrary } = await import('/src/brush-picker-popup.js'), { createBrushPreviews } = await import('/src/brush-previews.js');
    const { SJ_BRUSHES } = await import('/src/sj-brushes.js'), { brushKind } = await import('/src/brush-types.js');
    if (!globalThis.sjScale) {
      // Every sample is drawn by the preview worker, so its messages count the draws.
      const post = Worker.prototype.postMessage, scale = globalThis.sjScale = { draws: 0, done: 0, post, heard: new WeakSet() };
      Worker.prototype.postMessage = function (data, ...rest) {
        if (data?.brush) { scale.draws++; if (!scale.heard.has(this)) { scale.heard.add(this); this.addEventListener('message', () => scale.done++); } }
        return post.call(this, data, ...rest); };
    }
    document.querySelector('#scale-lib')?.remove();
    const menu = document.createElement('div');
    menu.id = 'scale-lib'; menu.className = 'menu brush-lib'; menu.style.cssText = 'left:10px;top:10px;z-index:99';
    document.body.append(menu);
    const set = SJ_BRUSHES.filter(brush => brushKind(brush).type !== without);
    const copies = Array.from({ length: count ?? set.length }, (_, index) => { const brush = set[index % set.length], round = Math.floor(index / set.length); return round ? { ...brush, id: `${brush.id}~${round}`, label: `${brush.label} ${round + 1}` } : brush; });
    const library = createBrushLibrary({ menu, brushes: () => copies, currentId: () => 'ink-pen', penActive: () => false, kindOf: brush => brushKind({ id: brush.id.split('~')[0] }),
      previews: createBrushPreviews({ color: () => '#808080', ...options }) });
    sjScale.open = async () => { const start = performance.now(); library.open(); library.shown(); menu.offsetHeight; const laid = performance.now() - start;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); return { laid: Math.round(laid), frame: Math.round(performance.now() - start) }; };
    sjScale.state = () => { const list = menu.querySelector('#brush-lib-list'), at = list.getBoundingClientRect(), canvases = [...list.querySelectorAll('canvas')], ready = canvases.filter(canvas => canvas.dataset.ready);
      const within = (set, margin) => set.filter(canvas => { const box = canvas.getBoundingClientRect(); return box.height > 0 && box.bottom > at.top - margin && box.top < at.bottom + margin; });
      return { cards: menu.querySelectorAll('.brush-item').length, tiles: [...menu.querySelectorAll('.brush-type-tile')].map(tile => parseInt(tile.querySelector('.brush-type-count').textContent) || 0), ready: ready.length, shown: within(canvases, 0).length, shownReady: within(ready, 0).length, far: ready.length - within(ready, 260).length, draws: sjScale.draws, busy: sjScale.draws - sjScale.done, scroll: Math.round(list.scrollTop),
        bytes: canvases.reduce((sum, canvas) => sum + canvas.width * canvas.height * 4, 0), headings: [...list.querySelectorAll('.menu-heading')].map(h => h.textContent), all: Number(menu.querySelector('[data-brush-entry="all"] .brush-lib-count').textContent),
        chips: [...menu.querySelectorAll('[data-brush-type]')].map(chip => Number(chip.querySelector('span').textContent)), wide: list.scrollWidth <= list.clientWidth }; };
    sjScale.step = async distance => { const list = menu.querySelector('#brush-lib-list'), start = performance.now(); list.scrollTop += distance; menu.offsetHeight;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); return Math.round(performance.now() - start); };
    sjScale.size = async value => { const slider = menu.querySelector('#brush-preview-size'), start = performance.now(); slider.value = value; slider.dispatchEvent(new Event('input', { bubbles: true })); menu.offsetHeight; const laid = performance.now() - start;
      slider.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); return Math.round(laid); };
    sjScale.entry = id => menu.querySelector(`[data-brush-entry="${id}"]`).click();
    return sjScale.open();
  }, { count, options, without });
  const state = () => page.evaluate(() => sjScale.state());
  // Waits until every preview on screen is drawn and the worker has gone quiet.
  const settled = async () => { for (let last = -1, now = null; ;) { await page.waitForFunction(() => { const at = sjScale.state(); return at.shown > 0 && at.shownReady === at.shown && !at.busy; }, null, { timeout: 60000 });
    await page.waitForTimeout(300); now = await state(); if (!now.busy && now.draws === last) return now; last = now.draws; } };
  try {
    const opened = await mount(1100), first = await settled();
    check('with 1,100 entries the library opens at once, under family headings, and draws previews only for the brushes on or near the screen', first.cards === 1101 && first.all === 1101 && first.headings.length === 8 && opened.laid < 1000 && opened.frame < 1500 &&
      first.shown >= 12 && first.shownReady === first.shown && first.far === 0 && first.ready < 150 && first.draws === first.ready && first.wide, { opened, first });
    const steps = [];
    for (let i = 0; i < 3; i++) { const before = await state(), frame = await page.evaluate(() => sjScale.step(560)), after = await settled(); steps.push({ frame, drew: after.draws - before.draws, ready: after.ready - before.ready, shown: after.shown, shownReady: after.shownReady }); }
    const scrolled = await state();
    check('scrolling 1,100 entries stays quick, draws the previews that come on screen and keeps the ones already drawn', steps.every(step => step.frame < 1000 && step.drew > 0 && step.drew === step.ready && step.shownReady === step.shown) && scrolled.far > 0 && scrolled.draws === scrolled.ready && scrolled.ready < 500, { steps, scrolled });
    await page.evaluate(() => sjScale.entry('Paint'));
    const family = await settled();
    await page.evaluate(() => sjScale.entry('all')); await settled();
    const between = await state();
    await page.evaluate(() => sjScale.entry('Paint'));
    const atOnce = await state(), again = await settled();
    const reopened = await page.evaluate(() => sjScale.open()), atReopen = await state(), afterReopen = await settled();
    check('a view shown again draws no preview a second time', family.chips.length > 2 && family.chips[0] === family.cards && family.chips.slice(1).reduce((sum, n) => sum + n, 0) === family.cards && family.shownReady === family.shown && atOnce.shownReady === atOnce.shown && again.draws === between.draws &&
      reopened.laid < 1000 && atReopen.shownReady === atReopen.shown && afterReopen.draws === again.draws, { family: [family.cards, family.chips.length, family.shown], between: between.draws, again: again.draws, reopened, afterReopen: afterReopen.draws });
    await page.evaluate(() => sjScale.entry('all')); await settled();
    const resized = [await page.evaluate(() => sjScale.size(120)), await page.evaluate(() => sjScale.size(24)), await page.evaluate(() => sjScale.size(40))], afterResize = await settled();
    check('the Preview size slider resizes 1,100 cards quickly', resized.every(ms => ms < 1000) && afterResize.cards === 1101 && afterResize.wide, resized);
    await page.evaluate(() => sjScale.entry('types'));
    const typesAt = await settled();
    await page.evaluate(() => sjScale.entry('all'));
    const typesLeft = await settled();
    await page.evaluate(() => sjScale.entry('types'));
    const typesAgain = await settled();
    await page.evaluate(() => sjScale.entry('all')); await settled();
    check('with 1,100 entries Browse types counts every brush once and draws a sample only for the tiles on or near the screen, once', typesAt.tiles.length === 105 && typesAt.tiles.reduce((sum, count) => sum + count, 0) === 1101 && typesAt.shown >= 10 && typesAt.shownReady === typesAt.shown &&
      typesAt.draws - afterResize.draws >= typesAt.shown && typesAt.draws - afterResize.draws < 60 && typesAgain.shownReady === typesAgain.shown && typesAgain.draws === typesLeft.draws && typesAt.wide, { tiles: typesAt.tiles.length, shown: typesAt.shown, drew: typesAt.draws - afterResize.draws, again: typesAgain.draws - typesLeft.draws });
    // The largest previews with room for about thirty of them: the rest are let go, and the ones on screen stay.
    const budget = 6 * 2 ** 20;
    await mount(1100, { budget }); await page.evaluate(() => sjScale.size(120)); await settled();
    const start = (await state()).draws;
    for (let i = 0; i < 8; i++) { await page.evaluate(() => sjScale.step(620)); await settled(); }
    const held = await state();
    check('the previews stay inside their pixel budget, letting go of the ones seen longest ago', held.draws - start > 40 && held.bytes <= budget && held.bytes > budget / 2 && held.cards === 1101 && held.shownReady === held.shown && held.ready < held.draws - start, { drawn: held.draws - start, held });
    await page.evaluate(() => sjScale.size(40));
    // Every type has a brush, so a library without the Sharpen brushes shows what a type with none looks like.
    await mount(null, {}, 'Sharpen');
    const gap = () => page.evaluate(() => { const menu = document.querySelector('#scale-lib'), tiles = [...menu.querySelectorAll('.brush-type-tile')], off = tiles.filter(tile => tile.getAttribute('aria-disabled') === 'true');
      return { tiles: tiles.length, off: off.map(tile => `${tile.dataset.brushTile}:${tile.querySelector('.brush-type-count').textContent}:${tile.classList.contains('empty')}`).join(), canvas: off.some(tile => tile.querySelector('canvas')), focus: document.activeElement.dataset.brushTile,
        info: [...menu.querySelector('#brush-lib-info').children].slice(0, 3).map(part => part.textContent).join('|'), back: menu.querySelector('#brush-lib-type').hidden }; });
    await page.evaluate(() => sjScale.entry('types'));
    const gapTile = page.locator('#scale-lib [data-brush-tile="Sharpen"]');
    // The info line follows the mouse, so it rests away from the tiles.
    await page.mouse.move(2, 2); await gapTile.focus();
    const gapFocused = await gap();
    await page.keyboard.press('Enter'); await page.keyboard.press('Space'); await gapTile.click({ force: true });
    const gapPressed = await gap();
    check('a type with no brush is a greyed tile that says none yet and cannot be opened', gapFocused.tiles === 105 && gapFocused.off === 'Sharpen:none yet:true' && !gapFocused.canvas && gapFocused.focus === 'Sharpen' && gapFocused.info === 'Sharpen|Revise|No brushes yet' && gapFocused.back && gapPressed.tiles === 105 && gapPressed.back, { gapFocused, gapPressed });
  } finally {
    await page.evaluate(view => { if (globalThis.sjScale) { Worker.prototype.postMessage = sjScale.post; delete globalThis.sjScale; } document.querySelector('#scale-lib')?.remove();
      if (view === null) localStorage.removeItem('sj-brush-library-view'); else localStorage.setItem('sj-brush-library-view', view); }, view);
  }
}
