// What the Brush library shows: its entries, counts, type chips and brushes.
// Nothing here touches the page, so it also runs in Node.
import { BRUSH_FAMILIES, BRUSH_TYPES, LEGACY_SET, brushKind, brushType } from './brush-types.js';
import { searchBrushes } from './sj-brushes.js';

/** Options for the recent brushes kept with recent-list.js. */
export const RECENT_BRUSHES = { accept: id => typeof id === 'string' ? id : null, max: 16 };

/** Pixel pen is its own tool. The library lists it beside the pixel brushes. */
export const PIXEL_PEN = { id: 'pixel-pen', label: 'Pixel pen', tool: 'pixel-pen' };
const PEN_KIND = { family: 'Surface and print', type: 'Pixel brush' };

/** The left list, top to bottom. A family's id is its name. */
export const LIBRARY_ENTRIES = [
  { id: 'all', label: 'All brushes', group: 'top' },
  { id: 'favorites', label: 'Favorites', group: 'top' },
  { id: 'recent', label: 'Recent', group: 'top' },
  { id: 'custom', label: 'Custom', group: 'top' },
  ...BRUSH_FAMILIES.map(family => ({ id: family, label: family, group: 'family' })),
  { id: 'legacy', label: LEGACY_SET, group: 'set' },
  // Another way to look at the library: a tile for every type. It has no count of its own.
  { id: 'types', label: 'Browse types', group: 'view' },
];
const ENTRY = new Map(LIBRARY_ENTRIES.map(entry => [entry.id, entry]));
const isFamily = id => ENTRY.get(id)?.group === 'family';
// These entries are long, so their brushes sit under family headings.
const HEADED = new Set(['all', 'legacy']);

const TYPE_ORDER = new Map(BRUSH_TYPES.map((type, index) => [type.name, BRUSH_FAMILIES.indexOf(type.family) * 1000 + index]));
// How an item is filed. `filing` is brushKind unless the caller files brushes its own way.
const kinds = filing => item => item.tool ? PEN_KIND : filing(item);

const words = text => String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
const PEN_WORDS = (() => {
  const type = brushType(PEN_KIND.type);
  return `${PIXEL_PEN.label} pixel ${type.name} ${type.alias} ${type.words} ${type.family}`.toLowerCase();
})();
const penMatches = text => words(text).every(word => PEN_WORDS.includes(word));

function emptyNote(entry, searching) {
  if (searching) return entry === 'all' ? 'No brush matches.' : `Nothing in ${ENTRY.get(entry).label} matches.`;
  if (entry === 'favorites') return 'Use the star on a brush to keep it here.';
  if (entry === 'recent') return 'Brushes you pick are listed here.';
  if (entry === 'custom') return 'No custom brushes yet. Use Edit brush, beside the brush name, to change a brush and save it as your own.';
  return 'No brushes here.';
}

/**
 * The library for one entry, type chip and search text.
 * `entry` and `type` come back corrected when they do not fit.
 * `sections` are the brushes to draw, `chips` the type chips, `entries` the left list with counts.
 * `kindOf(brush)` files a brush under a family and type. It is brushKind unless given.
 * Under Browse types, `tiles` holds a tile for every type by family, or, once a type is picked,
 * `detail` describes it and `sections` hold its brushes. A search does not narrow Browse types.
 */
export function libraryView({ brushes, favorites = [], recent = [], entry = 'all', type = null, text = '', kindOf: filing = brushKind }) {
  if (!ENTRY.has(entry)) entry = 'all';
  const kindOf = kinds(filing);
  // Custom brushes have no type and come first.
  const order = item => TYPE_ORDER.get(kindOf(item)?.type) ?? -1;
  const searching = words(text).length > 0;
  const found = new Set(searchBrushes(brushes, text));
  const byId = new Map(brushes.map(brush => [brush.id, brush]));
  const listed = ids => ids.map(id => byId.get(id)).filter(brush => found.has(brush));
  const filed = [...brushes.filter(brush => found.has(brush)), ...(penMatches(text) ? [PIXEL_PEN] : [])]
    .map((item, index) => [order(item), index, item]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , item]) => item);
  const lists = {
    all: filed,
    favorites: listed(favorites),
    recent: listed(recent),
    custom: filed.filter(item => !kindOf(item)),
    legacy: filed.filter(item => !item.tool && kindOf(item)?.set === LEGACY_SET),
  };
  for (const family of BRUSH_FAMILIES) lists[family] = filed.filter(item => kindOf(item)?.family === family);
  const entries = LIBRARY_ENTRIES.map(item => ({ ...item, count: lists[item.id]?.length ?? null }));
  if (entry === 'types') return { entry, entries, ...typesView(brushes, kindOf, type) };

  const list = lists[entry];
  let chips = [];
  if (isFamily(entry) || searching) {
    const counts = new Map();
    for (const item of list) { const kind = kindOf(item); if (kind) counts.set(kind.type, (counts.get(kind.type) || 0) + 1); }
    const types = [...counts.keys()].sort((a, b) => TYPE_ORDER.get(a) - TYPE_ORDER.get(b));
    if (types.length) chips = [{ type: null, label: 'All types', count: list.length }, ...types.map(name => ({ type: name, label: name, count: counts.get(name) }))];
  }
  if (!chips.some(chip => chip.type === type)) type = null;
  const items = type ? list.filter(item => kindOf(item)?.type === type) : list;

  let sections = [];
  if (HEADED.has(entry)) {
    for (const item of items) {
      const heading = kindOf(item)?.family ?? 'Custom';
      if (sections.at(-1)?.heading !== heading) sections.push({ heading, items: [] });
      sections.at(-1).items.push(item);
    }
  } else if (items.length) sections = [{ heading: null, items }];
  return { entry, type, entries, chips, sections, items, note: items.length ? '' : emptyNote(entry, searching), tiles: null, detail: null };
}

// Browse types: every type as a tile, or the brushes of the picked type.
function typesView(brushes, kindOf, picked) {
  const byType = new Map(BRUSH_TYPES.map(type => [type.name, []]));
  for (const item of [...brushes, PIXEL_PEN]) byType.get(kindOf(item)?.type)?.push(item);
  const items = byType.get(picked) ?? [];
  if (items.length) {
    const { name, family, alias, guide } = brushType(picked);
    return { type: picked, chips: [], sections: [{ heading: null, items }], items, note: '', tiles: null, detail: { name, family, alias, guide, count: items.length } };
  }
  const tiles = BRUSH_FAMILIES.map(family => ({ heading: family, tiles: BRUSH_TYPES.filter(type => type.family === family).map(({ name, alias, guide }) => {
    // Pixel pen is counted with its type and never stands for it. A Legacy brush does only when the type has no other.
    const held = byType.get(name), drawn = held.filter(item => !item.tool);
    return { name, family, alias, guide, count: held.length, sample: drawn.find(item => kindOf(item).set !== LEGACY_SET) ?? drawn[0] ?? null };
  }) }));
  return { type: null, chips: [], sections: [], items: [], note: '', tiles, detail: null };
}

/** What the info line says about a brush or Pixel pen. A custom brush has the family Custom and no type. */
export function brushInfo(item, kindOf = brushKind) {
  const kind = kinds(kindOf)(item);
  if (!kind) return { name: item.label, family: 'Custom', type: null, guide: 'Made in the brush editor. Edit brush changes or deletes it.' };
  return { name: item.label, family: kind.family, type: kind.type, guide: brushType(kind.type).guide };
}

/** The first `max` brushes for the quick menu: the favorites, or the recent brushes when there is no favorite. `source` says which. */
export function quickBrushes({ brushes, favorites, recent, max }) {
  const listed = ids => ids.map(id => brushes.find(brush => brush.id === id)).filter(Boolean).slice(0, max);
  const starred = listed(favorites), used = starred.length ? [] : listed(recent);
  return { source: starred.length ? 'favorites' : used.length ? 'recent' : 'none', brushes: [...starred, ...used] };
}

const VIEW_KEY = 'sj-brush-library-view';
function validView(view) {
  const entry = ENTRY.has(view?.entry) ? view.entry : 'all', type = typeof view?.type === 'string' ? brushType(view.type) : undefined;
  return { entry, type: type && (entry === 'types' || (isFamily(entry) && type.family === entry)) ? view.type : null };
}
/** The entry and type last looked at. A type is kept only under its own family or under Browse types. */
export function loadLibraryView(storage = localStorage) {
  try { return validView(JSON.parse(storage.getItem(VIEW_KEY))); } catch { return validView(); }
}
export function saveLibraryView(view, storage = localStorage) {
  try { storage.setItem(VIEW_KEY, JSON.stringify(validView(view))); } catch {}
}

/**
 * The cell an arrow key, Home or End moves to, or null when there is none.
 * `boxes` are the left and top of each cell in reading order.
 */
export function nextCell(boxes, index, key) {
  const here = boxes[index];
  if (!here) return null;
  const last = boxes.length - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  if (key === 'ArrowLeft') return index > 0 ? index - 1 : null;
  if (key === 'ArrowRight') return index < last ? index + 1 : null;
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null;
  const step = key === 'ArrowDown' ? 1 : -1;
  let best = null, row = null;
  for (let i = index + step; i >= 0 && i <= last; i += step) {
    const box = boxes[i];
    if (Math.abs(box.top - here.top) < 1) continue;
    row ??= box.top;
    if (Math.abs(box.top - row) >= 1) break;
    if (best === null || Math.abs(box.left - here.left) < Math.abs(boxes[best].left - here.left)) best = i;
  }
  return best;
}

/** The Preview size slider: the height of a brush preview in CSS pixels. From `stacked` up the name sits above the stroke. */
export const PREVIEW_SIZE = { min: 24, max: 120, step: 4, normal: 40, stacked: 48 };
const validSize = value => {
  const size = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(size)) return PREVIEW_SIZE.normal;
  return Math.max(PREVIEW_SIZE.min, Math.min(PREVIEW_SIZE.max, Math.round(size / PREVIEW_SIZE.step) * PREVIEW_SIZE.step));
};
/**
 * The card for a preview size. `width` and `height` are the preview and `card` is the narrowest a card may be.
 * A stacked preview is as wide as its card, so `width` is then its least width.
 */
export function previewLayout(value) {
  const height = validSize(value), width = height * 3, stacked = height >= PREVIEW_SIZE.stacked;
  // Beside the stroke a card keeps room for a name on two lines.
  return { stacked, width, height, card: width + (stacked ? 14 : 128) };
}
const SIZE_KEY = 'sj-brush-preview-size';
export function loadPreviewSize(storage = localStorage) {
  try { return validSize(storage.getItem(SIZE_KEY)); } catch { return PREVIEW_SIZE.normal; }
}
export function savePreviewSize(size, storage = localStorage) {
  try { storage.setItem(SIZE_KEY, String(validSize(size))); } catch {}
}
