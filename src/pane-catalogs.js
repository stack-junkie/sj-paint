import { icon } from './icons.js';
import { SJ_TOOLS } from './sj-tools.js';
import { EFFECTS } from './sj-effects.js';
import { LIBRARY_ENTRIES, libraryView } from './brush-picker.js';
import { createBrushPreviews } from './brush-previews.js';

const pinKey = 'sj-favorite-commands';
const byId = new Map(SJ_TOOLS.map(item => [item.id, item]));
const pageSize = 48;

function loadPins() {
  try {
    const saved = JSON.parse(localStorage.getItem(pinKey));
    if (Array.isArray(saved)) return new Set(saved.filter(id => byId.has(id)));
  } catch {}
  return new Set();
}

export function setupCatalogs({brushLibrary, sjBrushes, state, chooseTarget, executeAction, safe, esc, toast, custom, toHex}) {
  const pinned = loadPins();
  const brushes = document.getElementById('brushes-body');
  const filters = document.getElementById('filters-body');
  const favorites = document.getElementById('favorites-body');
  const previews = createBrushPreviews({color: () => toHex(getComputedStyle(brushes).color), budget: 12 * 2**20});
  new MutationObserver(previews.sharpen).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
  let page = 0;
  const search = (body, name, groups) => {
    body.innerHTML = `<div class="catalog-search">
      <input type="search" placeholder="Search ${name}" aria-label="Search ${name}" spellcheck="false">
      <select aria-label="Filter ${name}"></select></div><div class="catalog-list"></div>`;
    const input = body.querySelector('input'), select = body.querySelector('select'), list = body.lastElementChild;
    for (const {id,label} of groups) select.add(new Option(label,id));
    input.oninput = select.onchange = () => {
      if (body === brushes) page = 0;
      list.scrollTop = 0;
      draw(body);
    };
    return {input,select,list};
  };
  const brush = search(brushes,'brushes',LIBRARY_ENTRIES.filter(item => item.id !== 'types'));
  const filter = search(filters,'filters',[{id:'',label:'All filters'}, ...Array.from(new Set(EFFECTS.map(f => f.group)), id => ({id,label:id}))]);
  const pager = document.createElement('div');
  pager.className = 'pane-row';
  pager.innerHTML = '<button type="button">Previous</button><output></output><button type="button">Next</button>';
  brushes.append(pager);
  pager.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    page += button === pager.firstElementChild ? -1 : 1;
    brush.list.scrollTop = 0;
    draw(brushes);
  };
  favorites.innerHTML = '<select aria-label="Add a favorite command"></select><div class="catalog-list"></div>';
  const add = favorites.firstElementChild;
  add.add(new Option('Add a tool or filter…',''));
  for (const tool of SJ_TOOLS) add.add(new Option(tool.label,tool.id));
  add.onchange = () => {
    if (add.value && !pinned.has(add.value)) togglePin(add.value);
    add.value = '';
  };
  function togglePin(id) {
    if (pinned.has(id)) pinned.delete(id); else pinned.add(id);
    try { localStorage.setItem(pinKey, JSON.stringify([...pinned])); }
    catch { toast('Could not save favorite commands.'); }
    draw(filters); draw(favorites);
  }
  const star = (id, title, on) => `<button type="button" class="pane-star" data-star="${esc(id)}" aria-pressed="${on}" title="${on?'Remove from favorites':'Add to favorites'}" aria-label="Favorite ${esc(title)}">${on?'★':'☆'}</button>`;
  function toolRow(tool) {
    return `<div class="catalog-row"><button type="button" data-pick="${tool.id}" title="${esc(tool.description||tool.label)}">
      ${icon(tool.icon,18)}<span>${esc(tool.label)}</span><small>${esc(tool.group)}</small></button>${star(tool.id,tool.label,pinned.has(tool.id))}</div>`;
  }
  function brushRow(item, favorite, sample) {
    const id = 'sjbrush:'+item.id;
    return `<div class="catalog-row"><button type="button" data-pick="${esc(id)}" title="${esc(item.label)}">
      <span>${esc(item.label)}</span>${sample?'<canvas aria-hidden="true" width="0" height="0"></canvas>':''}</button>${star(id,item.label,favorite)}</div>`;
  }
  function draw(body) {
    if (body.parentElement.hidden) return;
    const {favorites:stars,recent} = brushLibrary.lists();
    if (body === brushes) {
      const view = libraryView({brushes:sjBrushes(),favorites:stars,recent,entry:brush.select.value,text:brush.input.value});
      const items = view.items.filter(item => !item.tool);
      const pages = Math.ceil(items.length/pageSize);
      page = Math.max(0,Math.min(page,pages-1));
      const shown = items.slice(page*pageSize,(page+1)*pageSize);
      brush.list.innerHTML = shown.map(item => brushRow(item,stars.includes(item.id),true)).join('') || '<p>'+esc(view.note||'No matching brushes.')+'</p>';
      pager.hidden = pages <= 1;
      pager.firstElementChild.disabled = page === 0;
      pager.lastElementChild.disabled = page+1 >= pages;
      pager.querySelector('output').textContent = (page+1)+' / '+pages;
      previews.show(brush.list,[...brush.list.querySelectorAll('canvas')].map((canvas,i) => [canvas,shown[i]]));
    } else if (body === filters) {
      const query = filter.input.value.toLowerCase().trim().split(/\s+/);
      const matches = EFFECTS.filter(f => (!filter.select.value || f.group === filter.select.value) &&
        query.every(word => [f.label,f.description,f.group,f.id].join(' ').toLowerCase().includes(word)));
      filter.list.innerHTML = matches.map(f => toolRow(byId.get(f.id))).join('') || '<p>No matching filters.</p>';
    } else {
      const all = new Map(sjBrushes().map(b => [b.id,b]));
      const rows = stars.filter(id => all.has(id)).map(id => brushRow(all.get(id),true,false));
      for (const id of pinned) rows.push(toolRow(byId.get(id)));
      favorites.lastElementChild.innerHTML = rows.join('') || '<p>Star a brush or filter, or add a tool above.</p>';
      for (const option of add.options) option.disabled = pinned.has(option.value);
    }
    markBrush(body);
  }
  function markBrush(body) {
    if (body.parentElement.hidden) return;
    for (const button of body.querySelectorAll('[data-pick^="sjbrush:"]')) {
      button.setAttribute('aria-pressed',String(state.tool==='sj-brush' && button.dataset.pick === 'sjbrush:'+state.sjBrush));
    }
  }
  const bodies = [brushes,filters,favorites];
  for (const body of bodies) {
    body.addEventListener('click',safe(async e => {
      const button = e.target.closest('button');
      if (!button) return;
      const {star,pick} = button.dataset;
      if (star) {
        const index = [...body.querySelectorAll('[data-star]')].indexOf(button);
        if (star.startsWith('sjbrush:')) { brushLibrary.starBrush(star.slice(8)); update(); }
        else togglePin(star);
        const buttons = body.querySelectorAll('[data-star]');
        (buttons[index] || buttons[index-1] || body.querySelector('select')).focus({preventScroll:true});
      } else if (pick?.startsWith('sjbrush:')) chooseTarget(pick);
      else if (byId.has(pick)) {
        const item = byId.get(pick);
        if (item.tool) chooseTarget('tool:'+item.tool);
        else await executeAction(item.action,e);
      }
    }));
  }
  let lastStars, lastRecent, lastCustom, lastBrush;
  const open = new Set();
  function update() {
    const {favorites:stars,recent} = brushLibrary.lists();
    const active = state.tool === 'sj-brush' ? state.sjBrush : null;
    for (const body of bodies) {
      if (body.parentElement.hidden) { open.delete(body); continue; }
      if (!open.has(body) || (body!==filters && (lastStars!==stars || lastCustom!==custom())) ||
        (body===brushes && brush.select.value==='recent' && lastRecent!==recent)) draw(body);
      else if (lastBrush!==active && body!==filters) markBrush(body);
      open.add(body);
    }
    lastStars=stars; lastRecent=recent; lastCustom=custom(); lastBrush=active;
  }
  return {update};
}
