// SJ Paint tools: the registry behind the SJ bar and the quick bar, and the saved layout.
// Each entry sets `tool` (a drawing tool id) or `action` (a command id).
import { EFFECTS } from './sj-effects.js';
export const SJ_TOOLS = [
  { id: 'wand', label: 'Magic wand', group: 'Select', icon: 'wand', tool: 'wand' },
  { id: 'magic-select', label: 'Magic select', group: 'Select', icon: 'magic-select', action: 'magic-select' },
  { id: 'sj-brush', label: 'SJ brushes', group: 'Draw', icon: 'sj-brush', tool: 'sj-brush' },
  { id: 'gradient', label: 'Gradient', group: 'Draw', icon: 'gradient', tool: 'gradient' },
  { id: 'line-fill', label: 'Line art fill', group: 'Draw', icon: 'line-fill', tool: 'line-fill' },
  { id: 'snap', label: 'Snap shapes (hold still at the end of a stroke)', group: 'Draw', icon: 'snap', action: 'sj-snap' },
  { id: 'pixel-pen', label: 'Pixel pen', group: 'Pixel art', icon: 'pixel-pen', tool: 'pixel-pen' },
  { id: 'pixel-scale', label: 'Pixel scale', group: 'Pixel art', icon: 'pixel-scale', action: 'pixel-scale' },
  { id: 'palette-from-picture', label: 'Palette from picture', group: 'Pixel art', icon: 'palette', action: 'palette-from-picture' },
  ...EFFECTS.map(effect => ({ id: effect.id, label: effect.label, group: effect.group, icon: effect.icon, action: `fx-${effect.id}` })),
  { id: 'history', label: 'History', group: 'Edit', icon: 'history', action: 'history' },
  { id: 'vectorize', label: 'Vectorize to SVG', group: 'Export', icon: 'vectorize', action: 'vectorize' },
  { id: 'export-ico', label: 'Export icon (ICO)', group: 'Export', icon: 'export-ico', action: 'export-ico' },
  { id: 'export-psd', label: 'Export Photoshop file (PSD)', group: 'Export', icon: 'export-psd', action: 'export-psd' },
];
const STORAGE_KEY = 'sj-tools';
const known = ids => Array.isArray(ids) ? [...new Set(ids)].filter(id => SJ_TOOLS.some(tool => tool.id === id)) : null;

/** Read the saved layout. Tools added after the layout was saved appear in the bar. */
export function loadSjLayout(storage = localStorage) {
  let saved = null;
  try { saved = JSON.parse(storage.getItem(STORAGE_KEY) || 'null'); } catch {}
  const seen = known(saved?.seen) ?? [];
  const bar = known(saved?.bar) ?? [];
  for (const tool of SJ_TOOLS) if (!seen.includes(tool.id)) bar.push(tool.id);
  return { visible: saved?.visible !== false, bar: SJ_TOOLS.map(tool => tool.id).filter(id => bar.includes(id)), quick: known(saved?.quick) ?? [] };
}
export function saveSjLayout(layout, storage = localStorage) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify({ ...layout, seen: SJ_TOOLS.map(tool => tool.id) })); } catch {}
}
