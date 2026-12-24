import { icon } from './icons.js';

export const panes = [
  ['history', 'History', 'history'],
  ['filters', 'Filters', 'sliders'],
  ['brushes', 'Brushes', 'brushes-pane'],
  ['sj-palette', 'Palette', 'swatches'],
  ['reference', 'Reference', 'reference'],
  ['navigator', 'Navigator', 'navigator'],
  ['brush-settings', 'Brush settings', 'brush-settings'],
  ['tool-options', 'Tool options', 'tool-options'],
  ['transform', 'Transform', 'transform-pane'],
  ['favorites', 'Favorites', 'favorite-pane'],
];
export const panelId = id => id === 'sj-palette' ? id : id + '-panel';
export const additionalPanes = panes.filter(([id]) => !['history','sj-palette','reference'].includes(id));

export function paneButtons() {
  const buttons = panes.map(([id, name, image]) =>
    `<button type="button" title="SJ ${name}" aria-label="SJ ${name} pane" aria-controls="${panelId(id)}" data-pane="${id}">${icon(image, 19)}<span>${name}</span></button>`);
  return `<div class="toolgroup pane-buttons"><div class="group-content">${buttons.join('')}</div>
    <span class="group-label"><span class="sj-badge">SJ</span>SJ panes</span></div>`;
}

export function paneMarkup() {
  return additionalPanes.map(([id, name]) =>
    `<aside class="layers-panel sj-pane" id="${panelId(id)}" aria-label="SJ ${name}" hidden>
      <div class="panel-title"><strong><span class="sj-badge">SJ</span>${name}</strong>
        <button type="button" data-pane="${id}" aria-label="Close ${name}" title="Close ${name}">${icon('close',16)}</button></div>
      <div class="pane-body" id="${id}-body"></div>
    </aside>`).join('');
}
