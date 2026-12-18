// The Brush library popup: draws what brush-picker.js says to show and handles its clicks and keys.
// Choosing a brush stays with the menu's own command handling.
import { LIBRARY_ENTRIES, RECENT_BRUSHES, libraryView, brushInfo, loadLibraryView, saveLibraryView, nextCell } from './brush-picker.js';
import { loadBrushFavorites, saveBrushFavorites } from './sj-brushes.js';
import { loadRecent, withRecent, saveRecent } from './recent-list.js';
import { icon } from './icons.js';

const RECENT_KEY = 'sj-recent-brushes';
const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hasText = text => /\S/.test(text);

/**
 * `menu` is the popup element. `brushes()` lists every SJ brush, `currentId()` is the chosen brush,
 * `penActive()` says whether Pixel pen is the tool, and `drawPreviews(list)` paints the samples in a list.
 * Returns `open()` to fill the popup, `shown()` for the element to focus once it is visible,
 * `keydown(event)` which is true when it used the key, and `remember(id)` for a brush that was picked.
 */
export function createBrushLibrary({ menu, brushes, currentId, penActive, drawPreviews }) {
  let favorites = loadBrushFavorites(), recent = loadRecent(RECENT_KEY, RECENT_BRUSHES);
  let { entry, type } = loadLibraryView(), text = '', view;
  // The entry and type from before a search. Clearing the search goes back to them.
  let back = null;
  const $ = selector => menu.querySelector(selector);
  const isOpen = () => menu.classList.contains('brush-lib') && !menu.hidden;
  const cells = () => [...menu.querySelectorAll('#brush-lib-list .brush-item')];
  const selectedEntry = () => $('#brush-lib-nav [aria-selected="true"]');

  function remember(id) {
    recent = withRecent(recent, id, RECENT_BRUSHES);
    saveRecent(RECENT_KEY, recent);
  }

  function card(item) {
    if (item.tool) return `<div class="brush-item" role="none" data-brush="${item.id}"><button type="button" role="menuitemradio" tabindex="-1" data-command="tool:${item.tool}" aria-checked="${penActive()}"><span class="brush-name">${esc(item.label)}</span><span class="brush-tool-note">${icon(item.tool, 16)}Its own tool</span></button></div>`;
    const fav = favorites.includes(item.id);
    return `<div class="brush-item" role="none" data-brush="${esc(item.id)}"><button type="button" role="menuitemradio" tabindex="-1" data-command="sjbrush:${esc(item.id)}" aria-checked="${currentId() === item.id}"><span class="brush-name">${esc(item.label)}</span><canvas class="brush-preview" width="120" height="40" aria-hidden="true"></canvas></button>${star(item, fav)}</div>`;
  }
  const star = (item, fav) => `<button type="button" class="brush-fav" tabindex="-1" data-brush-fav="${esc(item.id)}" aria-pressed="${fav}" title="${fav ? 'Remove from favorites' : 'Add to favorites'}" aria-label="${fav ? 'Remove' : 'Add'} ${esc(item.label)} ${fav ? 'from' : 'to'} favorites">${fav ? '★' : '☆'}</button>`;

  // One cell in the grid takes Tab. Arrow keys move it.
  function setStop(cell) {
    for (const button of menu.querySelectorAll('#brush-lib-list [tabindex="0"]')) button.tabIndex = -1;
    for (const button of cell?.querySelectorAll('button') ?? []) button.tabIndex = 0;
  }

  function drawEntries() {
    for (const button of menu.querySelectorAll('[data-brush-entry]')) {
      const item = view.entries.find(e => e.id === button.dataset.brushEntry), selected = item.id === entry;
      button.querySelector('.brush-lib-count').textContent = item.count;
      button.classList.toggle('empty', !item.count);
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

  function drawList() {
    const list = $('#brush-lib-list');
    list.innerHTML = view.sections.map(section => `${section.heading ? `<div class="menu-heading" role="presentation">${esc(section.heading)}</div>` : ''}<div class="brush-lib-items" role="none">${section.items.map(card).join('')}</div>`).join('')
      || `<p class="brush-lib-note">${esc(view.note)}</p>`;
    setStop(list.querySelector('[data-command^="sjbrush:"][aria-checked="true"]')?.parentElement ?? list.querySelector('.brush-item'));
    drawPreviews(list);
  }

  function drawInfo(item) {
    const all = brushes();
    item ??= all.find(brush => brush.id === currentId());
    const box = $('#brush-lib-info');
    if (!item) { box.textContent = ''; return; }
    const info = brushInfo(item);
    box.innerHTML = `<b>${esc(info.name)}</b><span class="brush-lib-kind">${esc(info.type ? `${info.family} › ${info.type}` : info.family)}</span><span class="brush-lib-guide" title="${esc(info.guide)}">${esc(info.guide)}</span>`;
  }
  const itemOf = cell => cell && view.items.find(item => item.id === cell.dataset.brush);

  function work() {
    view = libraryView({ brushes: brushes(), favorites, recent, entry, type, text });
    ({ entry, type } = view);
  }
  function draw() {
    work();
    drawEntries(); drawChips(); drawList();
    drawInfo(itemOf(document.activeElement?.closest?.('.brush-item')));
  }
  function show() {
    draw();
    $('#brush-lib-list').scrollTop = 0;
  }
  // A search looks everywhere without changing the place the library reopens on.
  const keepView = () => { if (!back) saveLibraryView({ entry, type }); };

  function setEntry(id) {
    // Choosing an entry during a search ends the way back.
    back = null;
    if (id !== entry) { entry = id; type = null; show(); }
    keepView();
  }
  function setType(name) {
    if (name === type) return;
    type = name;
    show(); keepView();
  }
  function setText(value) {
    const was = hasText(text), now = hasText(value);
    text = value;
    if (now) { if (!was) back = { entry, type }; entry = 'all'; type = null; }
    else if (was && back) { ({ entry, type } = back); back = null; }
    show();
  }

  function toggleFavorite(id) {
    const cell = cells().find(c => c.dataset.brush === id), index = cells().indexOf(cell), fav = !favorites.includes(id);
    favorites = fav ? [...favorites, id] : favorites.filter(f => f !== id);
    saveBrushFavorites(favorites);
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
    back = null; text = '';
    const entryButton = item => `<button type="button" role="tab" data-brush-entry="${esc(item.id)}"><span class="brush-lib-label">${item.id === 'favorites' ? '<span class="brush-lib-star" aria-hidden="true">★</span>' : ''}${esc(item.label)}</span><span class="brush-lib-count"></span></button>`;
    const nav = LIBRARY_ENTRIES.map((item, index) => `${index && item.group !== LIBRARY_ENTRIES[index - 1].group ? '<div class="brush-lib-sep" role="presentation"></div>' : ''}${entryButton(item)}`).join('');
    menu.innerHTML = `<div class="brush-lib-head"><input type="search" id="brush-search" placeholder="Search by name or kind: haze, pastel, halftone" aria-label="Search brushes" autocomplete="off" spellcheck="false"></div>`
      + `<div class="brush-lib-body"><div class="brush-lib-nav" id="brush-lib-nav" role="tablist" aria-orientation="vertical" aria-label="Brush library">${nav}</div>`
      + `<div class="brush-lib-main" id="brush-lib-main" role="tabpanel"><div class="brush-lib-chips" id="brush-lib-chips" role="radiogroup" aria-label="Brush types" hidden></div><div class="brush-lib-list" id="brush-lib-list" role="menu" aria-label="Brushes"></div></div></div>`
      + `<div class="brush-lib-info" id="brush-lib-info"></div>`;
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
    const all = cells(), cell = event.target.closest('.brush-item'), onStar = event.target.classList.contains('brush-fav');
    const to = nextCell(all.map(c => { const { left, top } = c.getBoundingClientRect(); return { left, top }; }), all.indexOf(cell), event.key);
    if (to === null) {
      if (event.key === 'ArrowUp') ($('#brush-lib-chips [aria-checked="true"]') ?? $('#brush-search')).focus();
      return;
    }
    setStop(all[to]);
    const button = onStar && all[to].querySelector('.brush-fav') || all[to].querySelector('[data-command]');
    button.focus({ preventScroll: true });
    // Rows under a sticky family heading would be hidden by it, so leave room.
    const list = $('#brush-lib-list'), frame = list.getBoundingClientRect(), box = all[to].getBoundingClientRect(), head = list.querySelector('.menu-heading')?.offsetHeight ?? 0;
    if (box.top < frame.top + head) list.scrollTop += box.top - frame.top - head - 6;
    else if (box.bottom > frame.bottom) list.scrollTop += box.bottom - frame.bottom + 6;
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
    if (target.id === 'brush-search') {
      if (key === 'Enter') { event.preventDefault(); $('#brush-lib-list [data-command]')?.click(); return true; }
      if (key === 'ArrowDown') { event.preventDefault(); const first = cells()[0]; if (first) { setStop(first); first.querySelector('[data-command]').focus(); } return true; }
      return false;
    }
    const arrow = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key);
    if (!arrow) {
      // Typing anywhere else in the library goes to the search box.
      if (key.length === 1 && key !== ' ') { $('#brush-search').focus(); return true; }
      return false;
    }
    event.preventDefault();
    if (target.closest('.brush-item')) moveInGrid(event);
    else if (target.dataset.brushEntry) {
      const to = step([...menu.querySelectorAll('[data-brush-entry]')], target, key, false);
      if (to) { setEntry(to.dataset.brushEntry); to.focus(); }
    } else if ('brushType' in target.dataset) {
      if (key === 'ArrowUp') $('#brush-search').focus();
      else if (key === 'ArrowDown') $('#brush-lib-list [tabindex="0"]')?.focus();
      else { const to = step([...menu.querySelectorAll('[data-brush-type]')], target, key, true); if (to) setType(to.dataset.brushType || null); }
    }
    return true;
  }

  menu.addEventListener('input', event => { if (isOpen() && event.target.id === 'brush-search') setText(event.target.value); });
  menu.addEventListener('click', event => {
    const button = isOpen() && event.target.closest('button');
    if (!button) return;
    if (button.dataset.brushEntry) setEntry(button.dataset.brushEntry);
    else if ('brushType' in button.dataset) setType(button.dataset.brushType || null);
    else if (button.dataset.brushFav) toggleFavorite(button.dataset.brushFav);
  });
  // The info line follows the pointer and the keyboard, whichever moved last.
  menu.addEventListener('pointerover', event => {
    if (!isOpen()) return;
    const cell = event.target.closest('.brush-item');
    if (cell) drawInfo(itemOf(cell));
    else if (!event.target.closest('#brush-lib-list')) drawInfo(itemOf(document.activeElement?.closest?.('.brush-item')));
  });
  menu.addEventListener('pointerleave', () => { if (isOpen()) drawInfo(itemOf(document.activeElement?.closest?.('.brush-item'))); });
  menu.addEventListener('focusin', event => {
    if (!isOpen()) return;
    const cell = event.target.closest('.brush-item');
    if (cell) setStop(cell);
    drawInfo(itemOf(cell));
  });

  return { open: fill, shown, keydown, remember };
}
