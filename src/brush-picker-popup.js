// The Brush library popup: draws what brush-picker.js says to show and handles its clicks and keys.
// Choosing a brush stays with the menu's own command handling.
import { LIBRARY_ENTRIES, RECENT_BRUSHES, PREVIEW_SIZE, libraryView, quickBrushes, brushInfo, loadLibraryView, saveLibraryView, nextCell, previewLayout, loadPreviewSize, savePreviewSize } from './brush-picker.js';
import { loadBrushFavorites, saveBrushFavorites } from './sj-brushes.js';
import { loadRecent, withRecent, saveRecent } from './recent-list.js';
import { icon } from './icons.js';

const RECENT_KEY = 'sj-recent-brushes';
const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hasText = text => /\S/.test(text);

/**
 * `menu` is the popup element. `brushes()` lists every SJ brush, `currentId()` is the chosen brush,
 * `penActive()` says whether Pixel pen is the tool, and `previews` draws the samples (see brush-previews.js).
 * `kindOf(brush)` files a brush under a family and type when the built-in filing does not know it.
 * Returns `open()` to fill the popup, `shown()` for the element to focus once it is visible,
 * `keydown(event)` which is true when it used the key, `remember(id)` for a brush that was picked,
 * and `quick(max)` for the favorite or recent brushes of the quick menu.
 */
export function createBrushLibrary({ menu, brushes, currentId, penActive, previews, kindOf, onFavorites }) {
  let favorites = loadBrushFavorites(), recent = loadRecent(RECENT_KEY, RECENT_BRUSHES);
  let { entry, type } = loadLibraryView(), text = '', view;
  let size = loadPreviewSize(), settle = 0, anchor = null;
  // A brush keeps its card, so a preview that was drawn is shown again as it is.
  const cards = new WeakMap(), holder = document.createElement('div');
  // A type tile is kept with the brush it shows, for the same reason. `tilesTop` is how far the tiles were scrolled.
  const tiles = new WeakMap();
  let tilesTop = 0;
  // The entry and type from before a search. Clearing the search goes back to them.
  let back = null;
  const $ = selector => menu.querySelector(selector);
  const isOpen = () => menu.classList.contains('brush-lib') && !menu.hidden;
  // The grid holds brush cards or, under Browse types, type tiles.
  const CELL = '.brush-item, .brush-type-tile';
  const cells = () => [...menu.querySelectorAll('#brush-lib-list :is(.brush-item, .brush-type-tile)')];
  const mainOf = cell => cell.matches('button') ? cell : cell.querySelector('[data-command]');
  const selectedEntry = () => $('#brush-lib-nav [aria-selected="true"]');

  function remember(id) {
    recent = withRecent(recent, id, RECENT_BRUSHES);
    saveRecent(RECENT_KEY, recent);
  }

  function card(item) {
    if (item.tool) return `<div class="brush-item" role="none" data-brush="${item.id}"><button type="button" role="menuitemradio" tabindex="-1" data-command="tool:${item.tool}" aria-checked="${penActive()}"><span class="brush-name">${esc(item.label)}</span><span class="brush-tool-note">${icon(item.tool, 16)}Its own tool</span></button></div>`;
    const fav = favorites.includes(item.id);
    return `<div class="brush-item" role="none" data-brush="${esc(item.id)}"><button type="button" role="menuitemradio" tabindex="-1" data-command="sjbrush:${esc(item.id)}" aria-checked="${currentId() === item.id}"><span class="brush-name">${esc(item.label)}</span><canvas class="brush-preview" width="0" height="0" aria-hidden="true"></canvas></button>${star(item, fav)}</div>`;
  }
  function cardFor(item) {
    let cell = cards.get(item);
    if (!cell) { holder.innerHTML = card(item); cell = holder.firstChild; cards.set(item, cell); }
    const pick = cell.querySelector('[data-command]'), fav = cell.querySelector('.brush-fav');
    pick.setAttribute('aria-checked', String(item.tool ? penActive() : currentId() === item.id));
    pick.tabIndex = -1;
    if (fav) { holder.innerHTML = star(item, favorites.includes(item.id)); fav.replaceWith(holder.firstChild); }
    return cell;
  }
  const star = (item, fav) => `<button type="button" class="brush-fav" tabindex="-1" data-brush-fav="${esc(item.id)}" aria-pressed="${fav}" title="${fav ? 'Remove from favorites' : 'Add to favorites'}" aria-label="${fav ? 'Remove' : 'Add'} ${esc(item.label)} ${fav ? 'from' : 'to'} favorites">${fav ? '★' : '☆'}</button>`;

  function tileFor(tile) {
    let cell = tiles.get(tile.sample);
    if (!cell) {
      // A type with no brush keeps its place as a quiet tile that cannot be opened.
      holder.innerHTML = `<button type="button" class="brush-type-tile${tile.count ? '' : ' empty'}" role="menuitem" tabindex="-1" data-brush-tile="${esc(tile.name)}"${tile.count ? '' : ' aria-disabled="true"'}>`
        + `${tile.sample ? '<canvas class="brush-preview" width="0" height="0" aria-hidden="true"></canvas>' : '<span class="brush-type-gap" aria-hidden="true"></span>'}<span class="brush-type-name">${esc(tile.name)}</span><span class="brush-type-count">none yet</span></button>`;
      cell = holder.firstChild;
      if (tile.sample) tiles.set(tile.sample, cell);
    }
    cell.tabIndex = -1;
    if (tile.count) cell.querySelector('.brush-type-count').textContent = tile.count === 1 ? '1 brush' : `${tile.count} brushes`;
    return cell;
  }

  // One cell in the grid takes Tab. Arrow keys move it.
  function setStop(cell) {
    for (const button of menu.querySelectorAll('#brush-lib-list [tabindex="0"]')) button.tabIndex = -1;
    for (const button of cell?.matches('button') ? [cell] : cell?.querySelectorAll('button') ?? []) button.tabIndex = 0;
  }
  // Brings a cell into view below the sticky family heading.
  function reveal(cell) {
    const list = $('#brush-lib-list'), frame = list.getBoundingClientRect(), box = cell.getBoundingClientRect(), head = list.querySelector('.menu-heading')?.offsetHeight ?? 0;
    if (box.top < frame.top + head) list.scrollTop += box.top - frame.top - head - 6;
    else if (box.bottom > frame.bottom) list.scrollTop += box.bottom - frame.bottom + 6;
  }

  function drawEntries() {
    for (const button of menu.querySelectorAll('[data-brush-entry]')) {
      const item = view.entries.find(e => e.id === button.dataset.brushEntry), selected = item.id === entry;
      button.querySelector('.brush-lib-count').textContent = item.count ?? '';
      button.classList.toggle('empty', item.count === 0);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    $('#brush-lib-main').setAttribute('aria-label', view.entries.find(e => e.id === entry).label);
  }

  function drawChips() {
    const box = $('#brush-lib-chips'), focused = box.contains(document.activeElement);
    box.hidden = !view.chips.length;
    box.innerHTML = view.chips.map(chip => `<button type="button" role="radio" data-brush-type="${esc(chip.type ?? '')}" aria-checked="${chip.type === type}" tabindex="${chip.type === type ? 0 : -1}">${esc(chip.label)}<span>${chip.count}</span></button>`).join('');
    if (focused) (box.querySelector('[aria-checked="true"]') ?? $('#brush-search')).focus();
  }

  // Above the brushes of a type picked under Browse types: the way back, and what the type is.
  function drawType() {
    const box = $('#brush-lib-type'), detail = view.detail, focused = box.contains(document.activeElement);
    box.hidden = !detail;
    box.innerHTML = detail ? `<button type="button" id="brush-lib-back"><span aria-hidden="true">←</span>Back to types</button><div class="brush-lib-type-text"><b>${esc(detail.name)}</b><span class="brush-lib-kind">${esc(detail.family)}</span><span class="brush-lib-alias">${detail.count === 1 ? '1 brush' : `${detail.count} brushes`}</span><span class="brush-lib-alias">Also called ${esc(detail.alias)}</span><p>${esc(detail.guide)}</p></div>` : '';
    if (focused) (box.querySelector('button') ?? $('#brush-search')).focus();
    // Tiles have one size, so the slider rests while they show.
    const slider = $('#brush-preview-size'), label = slider.closest('label');
    slider.disabled = Boolean(view.tiles);
    label.classList.toggle('off', slider.disabled);
    label.title = slider.disabled ? 'Type tiles have one size' : '';
  }

  function drawTiles(list) {
    const pairs = [];
    list.innerHTML = view.tiles.map(section => `<div class="menu-heading" role="presentation">${esc(section.heading)}<span>${section.tiles.filter(tile => tile.count).length} of ${section.tiles.length} types</span></div><div class="brush-type-tiles" role="none"></div>`).join('');
    list.querySelectorAll('.brush-type-tiles').forEach((box, index) => box.append(...view.tiles[index].tiles.map(tile => {
      const cell = tileFor(tile);
      if (tile.sample) pairs.push([cell.querySelector('canvas'), tile.sample]);
      return cell;
    })));
    setStop(list.querySelector('.brush-type-tile'));
    previews.show(list, pairs);
  }

  function drawList() {
    const list = $('#brush-lib-list'), pairs = [];
    list.classList.toggle('tiles', Boolean(view.tiles));
    list.setAttribute('aria-label', view.tiles ? 'Brush types' : 'Brushes');
    if (view.tiles) { drawTiles(list); return; }
    list.innerHTML = view.sections.map(section => `${section.heading ? `<div class="menu-heading" role="presentation">${esc(section.heading)}</div>` : ''}<div class="brush-lib-items" role="none"></div>`).join('')
      || `<p class="brush-lib-note">${esc(view.note)}</p>`;
    list.querySelectorAll('.brush-lib-items').forEach((box, index) => box.append(...view.sections[index].items.map(item => {
      const cell = cardFor(item), canvas = cell.querySelector('canvas');
      if (canvas) pairs.push([canvas, item]);
      return cell;
    })));
    setStop(list.querySelector('[data-command^="sjbrush:"][aria-checked="true"]')?.parentElement ?? list.querySelector('.brush-item'));
    previews.show(list, pairs);
  }

  function applySize() {
    const list = $('#brush-lib-list'), layout = previewLayout(size);
    list.classList.toggle('stacked', layout.stacked);
    for (const [name, value] of [['card', layout.card], ['width', layout.width], ['height', layout.height]]) list.style.setProperty(`--brush-${name}`, `${value}px`);
  }
  // The grid changes at once and the previews are redrawn sharp when the size stops changing.
  function setSize(value) {
    const list = $('#brush-lib-list'), slider = $('#brush-preview-size'), top = cell => cell.getBoundingClientRect().top;
    if (!anchor?.isConnected) {
      // One brush stays where it is while the cards change size: the current brush if it is in view, or the first one that is.
      const frame = list.getBoundingClientRect(), head = list.querySelector('.menu-heading')?.offsetHeight ?? 0;
      const inView = cell => { const box = cell.getBoundingClientRect(); return box.bottom > frame.top + head && box.top < frame.bottom; };
      const current = list.querySelector('[data-command^="sjbrush:"][aria-checked="true"]')?.parentElement;
      anchor = current && inView(current) ? current : cells().find(inView) ?? null;
    }
    const before = anchor && top(anchor);
    size = previewLayout(value).height;
    if (Number(slider.value) !== size) slider.value = size;
    applySize(); savePreviewSize(size);
    if (anchor) list.scrollTop += top(anchor) - before;
    clearTimeout(settle);
    settle = setTimeout(settled, 120);
  }
  function settled() {
    clearTimeout(settle);
    anchor = null;
    if (isOpen()) previews.sharpen();
  }

  function drawInfo(item) {
    const all = brushes();
    item ??= all.find(brush => brush.id === currentId());
    const box = $('#brush-lib-info');
    if (!item) { box.textContent = ''; return; }
    const info = brushInfo(item, kindOf);
    box.innerHTML = `<b>${esc(info.name)}</b><span class="brush-lib-kind">${esc(info.type ? `${info.family} › ${info.type}` : info.family)}</span><span class="brush-lib-guide" title="${esc(info.guide)}">${esc(info.guide)}</span>`;
  }
  const itemOf = cell => cell && view.items.find(item => item.id === cell.dataset.brush);
  // What the info line says for the brush card or type tile an element is in, or for the current brush.
  function drawInfoFor(element) {
    const cell = element?.closest?.(CELL), tile = cell?.dataset.brushTile && view.tiles?.flatMap(section => section.tiles).find(t => t.name === cell.dataset.brushTile);
    if (!tile) { drawInfo(itemOf(cell?.dataset.brush ? cell : null)); return; }
    $('#brush-lib-info').innerHTML = `<b>${esc(tile.name)}</b><span class="brush-lib-kind">${esc(tile.family)}</span>${tile.count ? '' : '<span class="brush-lib-none">No brushes yet</span>'}<span class="brush-lib-guide" title="${esc(tile.guide)}">${esc(tile.guide)}</span>`;
  }

  function work() {
    view = libraryView({ brushes: brushes(), favorites, recent, entry, type, text, kindOf });
    ({ entry, type } = view);
  }
  function draw() {
    work();
    drawEntries(); drawChips(); drawType(); drawList();
    drawInfoFor(document.activeElement);
  }
  function show() {
    draw();
    $('#brush-lib-list').scrollTop = view.tiles ? tilesTop : 0;
  }
  // A search looks everywhere without changing the place the library reopens on.
  const keepView = () => { if (!back) saveLibraryView({ entry, type }); };

  function setEntry(id) {
    // Choosing an entry during a search ends the way back.
    back = null;
    // Browse types shows every type, so it starts from an empty search and from the top.
    const searched = id === 'types' && hasText(text);
    if (searched) { text = ''; $('#brush-search').value = ''; }
    if (id !== entry || type && id === 'types' || searched) { entry = id; type = null; tilesTop = 0; show(); }
    keepView();
  }
  function openType(name) {
    tilesTop = $('#brush-lib-list').scrollTop;
    type = name;
    show(); keepView();
    $('#brush-lib-list [tabindex="0"]')?.focus();
  }
  function closeType() {
    const name = type;
    type = null;
    show(); keepView();
    const tile = cells().find(cell => cell.dataset.brushTile === name);
    if (!tile) return;
    setStop(tile);
    tile.focus({ preventScroll: true });
    reveal(tile);
  }
  function setType(name) {
    if (name === type) return;
    type = name;
    show(); keepView();
  }
  function setText(value) {
    const was = hasText(text), now = hasText(value);
    text = value;
    if (now) { if (!was) { back = { entry, type }; if (view.tiles) tilesTop = $('#brush-lib-list').scrollTop; } entry = 'all'; type = null; }
    else if (was && back) { ({ entry, type } = back); back = null; }
    show();
  }

  function starBrush(id) {
    const fav = !favorites.includes(id);
    favorites = fav ? [...favorites, id] : favorites.filter(f => f !== id);
    saveBrushFavorites(favorites);
    return fav;
  }

  function toggleFavorite(id) {
    const cell = cells().find(c => c.dataset.brush === id), index = cells().indexOf(cell), fav = starBrush(id);
    onFavorites?.();
    work();
    drawEntries();
    const item = brushes().find(brush => brush.id === id);
    if (view.items.includes(item)) {
      // The brush stays where it is, so only its star changes and the samples are not redrawn.
      const holder = document.createElement('div');
      holder.innerHTML = star(item, fav);
      cell.querySelector('.brush-fav').replaceWith(holder.firstChild);
      setStop(cell);
      cell.querySelector('.brush-fav').focus();
      return;
    }
    // The brush left Favorites. Focus the star that took its place.
    drawChips();
    const top = $('#brush-lib-list').scrollTop;
    drawList();
    $('#brush-lib-list').scrollTop = top;
    const next = cells()[Math.min(index, cells().length - 1)];
    if (next) { setStop(next); next.querySelector('.brush-fav').focus(); } else selectedEntry().focus();
    drawInfo(itemOf(next));
  }

  function fill() {
    if (back) ({ entry, type } = back);
    back = null; text = ''; tilesTop = 0;
    const mark = { favorites: '<span class="brush-lib-star" aria-hidden="true">★</span>', types: icon('grid', 14) };
    const entryButton = item => `<button type="button" role="tab" data-brush-entry="${esc(item.id)}"><span class="brush-lib-label">${mark[item.id] ?? ''}${esc(item.label)}</span><span class="brush-lib-count"></span></button>`;
    const nav = LIBRARY_ENTRIES.map((item, index) => `${index && item.group !== LIBRARY_ENTRIES[index - 1].group ? '<div class="brush-lib-sep" role="presentation"></div>' : ''}${entryButton(item)}`).join('');
    menu.innerHTML = `<div class="brush-lib-head"><input type="search" id="brush-search" placeholder="Search by name or kind: haze, pastel, halftone" aria-label="Search brushes" autocomplete="off" spellcheck="false">`
      + `<label class="brush-lib-size"><span>Preview size</span><input type="range" id="brush-preview-size" min="${PREVIEW_SIZE.min}" max="${PREVIEW_SIZE.max}" step="${PREVIEW_SIZE.step}" value="${size}"></label></div>`
      + `<div class="brush-lib-body"><div class="brush-lib-nav" id="brush-lib-nav" role="tablist" aria-orientation="vertical" aria-label="Brush library">${nav}</div>`
      + `<div class="brush-lib-main" id="brush-lib-main" role="tabpanel"><div class="brush-lib-chips" id="brush-lib-chips" role="radiogroup" aria-label="Brush types" hidden></div><div class="brush-lib-type" id="brush-lib-type" hidden></div><div class="brush-lib-list" id="brush-lib-list" role="menu" aria-label="Brushes"></div></div></div>`
      + `<div class="brush-lib-info" id="brush-lib-info"></div>`;
    // A notch of the mouse wheel over the slider is one step. Only the slider listens, so the wheel scrolls the list as usual.
    $('.brush-lib-size').addEventListener('wheel', event => {
      if (event.ctrlKey || !event.deltaY || $('#brush-preview-size').disabled) return;
      event.preventDefault();
      const next = previewLayout(size + (event.deltaY < 0 ? PREVIEW_SIZE.step : -PREVIEW_SIZE.step)).height;
      if (next !== size) setSize(next);
    }, { passive: false });
    anchor = null;
    applySize();
    draw();
  }

  /** Call once the popup is visible. Brings the current brush into view and returns what to focus. */
  function shown() {
    const list = $('#brush-lib-list'), current = list.querySelector('[data-command^="sjbrush:"][aria-checked="true"]');
    if (!current) return $('#brush-search');
    const cell = current.parentElement, box = cell.getBoundingClientRect(), frame = list.getBoundingClientRect();
    list.scrollTop += box.top - frame.top - (frame.height - box.height) / 2;
    return current;
  }

  function moveInGrid(event) {
    const all = cells(), cell = event.target.closest(CELL), onStar = event.target.classList.contains('brush-fav');
    const to = nextCell(all.map(c => { const { left, top } = c.getBoundingClientRect(); return { left, top }; }), all.indexOf(cell), event.key);
    if (to === null) {
      if (event.key === 'ArrowUp') ($('#brush-lib-chips [aria-checked="true"]') ?? $('#brush-lib-back') ?? $('#brush-search')).focus();
      return;
    }
    setStop(all[to]);
    const button = onStar && all[to].querySelector('.brush-fav') || mainOf(all[to]);
    button.focus({ preventScroll: true });
    reveal(all[to]);
  }

  function step(buttons, from, key, sideways) {
    const index = buttons.indexOf(from), before = sideways ? 'ArrowLeft' : 'ArrowUp', after = sideways ? 'ArrowRight' : 'ArrowDown';
    return key === 'Home' ? buttons[0] : key === 'End' ? buttons.at(-1) : key === before ? buttons[index - 1] : key === after ? buttons[index + 1] : undefined;
  }

  /** True when the key was used here. Other keys go on to the app. */
  function keydown(event) {
    const target = event.target, key = event.key;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (key === 'Tab') {
      // Tab stays inside the popup. Escape leaves.
      const stops = [...menu.querySelectorAll('input,button')].filter(el => el.tabIndex >= 0 && el.getClientRects().length);
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (target !== edge) return false;
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0]).focus();
      return true;
    }
    // The slider keeps its own keys.
    if (target.id === 'brush-preview-size' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(key)) return true;
    if (target.id === 'brush-search') {
      if (key === 'Enter') { event.preventDefault(); $('#brush-lib-list [data-command]')?.click(); return true; }
      if (key === 'ArrowDown') { event.preventDefault(); const first = cells()[0]; if (first) { setStop(first); mainOf(first).focus(); } return true; }
      return false;
    }
    const arrow = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key);
    if (!arrow) {
      // Typing anywhere else in the library goes to the search box.
      if (key.length === 1 && key !== ' ') { $('#brush-search').focus(); return true; }
      return false;
    }
    event.preventDefault();
    if (target.closest(CELL)) moveInGrid(event);
    else if (target.id === 'brush-lib-back') {
      if (key === 'ArrowUp') $('#brush-search').focus();
      else if (key === 'ArrowDown') $('#brush-lib-list [tabindex="0"]')?.focus();
    } else if (target.dataset.brushEntry) {
      const to = step([...menu.querySelectorAll('[data-brush-entry]')], target, key, false);
      if (to) { setEntry(to.dataset.brushEntry); to.focus(); }
    } else if ('brushType' in target.dataset) {
      if (key === 'ArrowUp') $('#brush-search').focus();
      else if (key === 'ArrowDown') $('#brush-lib-list [tabindex="0"]')?.focus();
      else { const to = step([...menu.querySelectorAll('[data-brush-type]')], target, key, true); if (to) setType(to.dataset.brushType || null); }
    }
    return true;
  }

  menu.addEventListener('input', event => {
    if (!isOpen()) return;
    if (event.target.id === 'brush-search') setText(event.target.value);
    else if (event.target.id === 'brush-preview-size') setSize(event.target.value);
  });
  menu.addEventListener('change', event => { if (isOpen() && event.target.id === 'brush-preview-size') settled(); });
  menu.addEventListener('click', event => {
    const button = isOpen() && event.target.closest('button');
    if (!button) return;
    if (button.dataset.brushEntry) setEntry(button.dataset.brushEntry);
    else if ('brushType' in button.dataset) setType(button.dataset.brushType || null);
    else if (button.dataset.brushFav) toggleFavorite(button.dataset.brushFav);
    else if (button.dataset.brushTile) { if (button.getAttribute('aria-disabled') !== 'true') openType(button.dataset.brushTile); }
    else if (button.id === 'brush-lib-back') closeType();
  });
  // The info line follows the pointer and the keyboard, whichever moved last.
  menu.addEventListener('pointerover', event => {
    if (!isOpen()) return;
    const cell = event.target.closest(CELL);
    if (cell) drawInfoFor(cell);
    else if (!event.target.closest('#brush-lib-list')) drawInfoFor(document.activeElement);
  });
  menu.addEventListener('pointerleave', () => { if (isOpen()) drawInfoFor(document.activeElement); });
  menu.addEventListener('focusin', event => {
    if (!isOpen()) return;
    const cell = event.target.closest(CELL);
    if (cell) setStop(cell);
    drawInfoFor(event.target);
  });

  return { open: fill, shown, keydown, remember, starBrush, lists: () => ({ favorites, recent }), quick: max => quickBrushes({ brushes: brushes(), favorites, recent, max }) };
}
