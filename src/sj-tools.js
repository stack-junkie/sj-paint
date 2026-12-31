// SJ Paint tools: the registry behind the SJ menu, the SJ bar and the quick bar, and the saved layout.
// Each entry sets `tool` (a drawing tool id) or `action` (a command id).
import { EFFECTS } from './sj-effects.js';
import { additionalPanes } from './panes.js';
export const SJ_TOOLS = [
  { id: 'wand', label: 'Magic wand', group: 'Select', icon: 'wand', tool: 'wand' },
  { id: 'magic-select', label: 'Magic select', group: 'Select', icon: 'magic-select', action: 'magic-select' },
  { id: 'sj-brush', label: 'SJ brushes', group: 'Draw', icon: 'sj-brush', tool: 'sj-brush' },
  { id: 'transparent-color', label: 'Transparent color', group: 'Draw', icon: 'transparent-color', action: 'transparent-color', description: 'SJ brushes erase with it, as Color 1.' },
  { id: 'selection-brush', label: 'Make brush from selection', group: 'Draw', icon: 'selection-brush', action: 'selection-brush' },
  { id: 'gradient', label: 'Gradient', group: 'Draw', icon: 'gradient', tool: 'gradient' },
  { id: 'lasso-fill', label: 'Lasso fill', group: 'Draw', icon: 'lasso-fill', tool: 'lasso-fill' },
  { id: 'lasso-erase', label: 'Lasso erase', group: 'Draw', icon: 'lasso-erase', tool: 'lasso-erase' },
  { id: 'line-fill', label: 'Line art fill', group: 'Draw', icon: 'line-fill', tool: 'line-fill' },
  { id: 'snap', label: 'Snap shapes (hold still at the end of a stroke)', group: 'Draw', icon: 'snap', action: 'sj-snap' },
  { id: 'perspective-guides', label: 'Perspective guides', group: 'Draw', icon: 'perspective-guides', action: 'perspective-guides' },
  { id: 'sj-palette', label: 'SJ Palette', group: 'Palettes', icon: 'swatches', action: 'sj-palette' },
  { id: 'palette-from-picture', label: 'Palette from picture', group: 'Palettes', icon: 'picture-colors', action: 'palette-from-picture' },
  { id: 'swap-color', label: 'Swap with the previous color', group: 'Palettes', icon: 'swap-color', action: 'swap-color' },
  { id: 'reference', label: 'Reference window', group: 'Palettes', icon: 'reference', action: 'reference' },
  { id: 'pixel-pen', label: 'Pixel pen', group: 'Pixel art', icon: 'pixel-pen', tool: 'pixel-pen' },
  { id: 'pixel-scale', label: 'Pixel scale', group: 'Pixel art', icon: 'pixel-scale', action: 'pixel-scale' },
  { id: 'ai-upscale', label: 'AI upscale', group: 'AI', icon: 'ai-upscale', action: 'ai-upscale' },
  { id: 'crunch-recorder', label: 'Crunch recorder', group: 'Audio', icon: 'crunch', action: 'crunch-recorder' },
  { id: 'rotate-view', label: 'Rotate view', group: 'View', icon: 'rotate-view', action: 'rotate-view' },
  { id: 'reset-view-angle', label: 'Reset view angle', group: 'View', icon: 'reset-view-angle', action: 'reset-view-angle' },
  { id: 'filter-actions', label: 'Filter actions', group: 'Edit', icon: 'filter-actions', action: 'filter-actions' },
  { id: 'history', label: 'History', group: 'Edit', icon: 'history', action: 'history' },
  { id: 'quick-menu', label: 'Quick menu at the pointer', group: 'Edit', icon: 'quick-menu', action: 'quick-menu' },
  { id: 'custom-shortcuts', label: 'Custom shortcuts…', group: 'Edit', icon: 'keyboard', action: 'custom-shortcuts' },
  { id: 'adjustment-layer', label: 'Adjustment layer', group: 'Layers', icon: 'adjustment-layer', action: 'adjustment-layer', description: 'Change colors below the layer without changing their pixels.' },
  { id: 'vector-lines', label: 'Vector lines', group: 'Layers', icon: 'vector-lines', action: 'vector-lines', description: 'Draw, reshape and erase lines between crossings.' },
  { id: 'time-lapse', label: 'Time-lapse', group: 'Export', icon: 'time-lapse', action: 'time-lapse', description: 'Record changes to this picture and export a video from File.' },
  { id: 'vectorize', label: 'Vectorize to SVG', group: 'Export', icon: 'vectorize', action: 'vectorize' },
  { id: 'export-ico', label: 'Export icon (ICO)', group: 'Export', icon: 'export-ico', action: 'export-ico' },
  { id: 'export-psd', label: 'Export Photoshop file (PSD)', group: 'Export', icon: 'export-psd', action: 'export-psd' },
  { id: 'export-ora', label: 'Export OpenRaster file (ORA)', group: 'Export', icon: 'export-ora', action: 'export-ora' },
  ...additionalPanes.map(([id, name, icon]) => ({ id, label: `${name} pane`, icon, group: 'Panes', action: id })),
  ...EFFECTS.map(({ id, label, group, icon, description }) => ({ id, label, group, icon, description, action: `fx-${id}` })),
];
const STORAGE_KEY = 'sj-tools';
// Layouts saved before version 2 had every tool on the bar. Those bars are replaced with the short default.
const LAYOUT_VERSION = 2;
export const SJ_GROUPS = [...new Set(SJ_TOOLS.map(tool => tool.group))];
export const SJ_DEFAULT_BAR = ['wand', 'sj-brush', 'gradient', 'line-fill', 'sj-palette', 'palette-from-picture', 'pixel-pen', 'history'];
export const SJ_ICON_SIZE = { min: 16, max: 48, initial: 20 };
const known = ids => Array.isArray(ids) ? [...new Set(ids)].filter(id => SJ_TOOLS.some(tool => tool.id === id)) : null;
const iconSize = value => Number.isFinite(Number(value)) && value !== null && value !== '' ? Math.min(SJ_ICON_SIZE.max, Math.max(SJ_ICON_SIZE.min, Math.round(Number(value)))) : SJ_ICON_SIZE.initial;
/** Bring a layout into its valid form: known tools in registry order, a position and an icon size in range. */
export function normalizeSjLayout(layout) {
  const bar = known(layout?.bar) ?? SJ_DEFAULT_BAR;
  return { visible: layout?.visible !== false, position: layout?.position === 'left' ? 'left' : 'top', size: iconSize(layout?.size),
    bar: SJ_TOOLS.map(tool => tool.id).filter(id => bar.includes(id)), quick: known(layout?.quick) ?? [] };
}
/** Read the saved layout. The SJ menu always lists every tool, so tools added later stay off the bar unless they are in the default set. */
export function loadSjLayout(storage = localStorage) {
  let saved = null;
  try { saved = JSON.parse(storage.getItem(STORAGE_KEY) || 'null'); } catch {}
  if (saved?.version !== LAYOUT_VERSION) return normalizeSjLayout({ visible: saved?.visible, quick: saved?.quick });
  const seen = known(saved.seen) ?? [], bar = known(saved.bar) ?? [];
  for (const id of SJ_DEFAULT_BAR) if (!seen.includes(id) && !bar.includes(id)) bar.push(id);
  return normalizeSjLayout({ ...saved, bar });
}
export function saveSjLayout(layout, storage = localStorage) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify({ ...normalizeSjLayout(layout), version: LAYOUT_VERSION, seen: SJ_TOOLS.map(tool => tool.id) })); } catch {}
}
