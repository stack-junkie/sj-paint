import { SJ_TOOLS } from './sj-tools.js';

const aliases = {
  'black-white': 'grayscale greyscale desaturate', 'reduce-colors': 'palette quantize dither',
  'temperature': 'white balance warmth tint', 'brightness': 'lighten darken',
  'color-to-alpha': 'transparent remove background key', 'line-art': 'scan sketch pencil ink drawing paper transparent trace lineart', 'noise': 'grain',
  'blur': 'soften', 'pixelate': 'mosaic', 'edges': 'outline contours',
  'history': 'undo redo', 'crunch-recorder': 'microphone record sound',
  'sj-customize': 'pin shortcuts quick bar favorites toolbar', 'wand': 'selection',
  'selection-brush': 'custom brush', 'transparent-color': 'eraser rubber clear color 1', 'lasso-fill': 'freehand outline block in flat color', 'lasso-erase': 'freehand outline clear cut out', 'vectorize': 'trace',
  'quick-menu': 'round radial pie popup favorite brushes recent colors zoom view',
  'custom-shortcuts': 'keyboard key hotkey mouse button assign'
};
const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const commands = new Map(SJ_TOOLS.map(tool => [tool.tool ? 'tool:' + tool.tool : tool.action, tool]));

// Filter existing rows so hidden pins keep their edits until the dialog is submitted.
export function installDiscovery(container, customize = false) {
  const results = customize ? container.querySelector('.sj-pick') : document.createElement('div');
  if (!customize) {
    results.className = 'sj-results';
    results.setAttribute('role', 'menu');
    results.setAttribute('aria-label', 'SJ Paint tools');
    results.append(...container.childNodes);
    container.append(results);
  }
  const header = document.createElement('div');
  header.className = 'sj-search';
  header.innerHTML = '<input type="search" placeholder="Search tools and filters" aria-label="Search tools and filters" autocomplete="off" spellcheck="false"><select aria-label="Tool group"><option value="">All groups</option></select><span role="status"></span>';
  results.before(header);
  const [input, select, status] = header.children;
  if (!customize) {
    const pin = results.querySelector('[data-command="sj-customize"]');
    pin.removeAttribute('role');
    pin.textContent = 'Customize shortcuts';
    header.append(pin);
  }
  const groups = [];
  for (const element of results.children) {
    if (element.matches('.menu-heading, h3')) {
      groups.push({ heading: element, rows: [] });
      select.add(new Option(element.textContent));
      continue;
    }
    const group = groups.at(-1);
    const tool = commands.get(element.dataset.command);
    const id = tool?.id ?? element.dataset.command;
    const label = tool?.label ?? element.textContent;
    const description = tool?.description ?? '';
    if (description) element.title = description;
    group.rows.push({ element, label: normalize(label),
      text: normalize([label, id, group.heading.textContent, description, aliases[id], tool?.action?.startsWith('fx-') ? 'filter effect' : ''].join(' ')) });
  }
  if (!customize) {
    for (const group of groups) {
      const section = document.createElement('div');
      section.className = 'sj-section';
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', group.heading.textContent);
      section.append(group.heading, ...group.rows.map(row => row.element));
      results.append(section);
    }
  }
  let first;
  function filter() {
    const query = normalize(input.value);
    const terms = query.split(' ');
    let count = 0, best = Infinity;
    first = null;
    for (const {heading, rows} of groups) {
      const included = !select.value || select.value === heading.textContent;
      heading.hidden = true;
      for (const {element, label, text} of rows) {
        element.hidden = !included || !terms.every(term => text.includes(term));
        if (element.hidden) continue;
        heading.hidden = false;
        count++;
        const rank = !query ? 0 : label === query ? 0 : label.startsWith(query) ? 1 : label.includes(query) ? 2 : 3;
        if (rank < best) { best = rank; first = element; }
      }
    }
    status.textContent = count ? count + (count === 1 ? ' result' : ' results') : 'No matches';
    results.scrollTop = 0;
    if (!customize && query && first) first.scrollIntoView({block:'nearest'});
    for (const row of results.querySelectorAll('.sj-match')) row.classList.remove('sj-match');
    if (!customize && query) first?.classList.add('sj-match');
  }
  input.oninput = select.onchange = filter;
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && customize) {
      event.preventDefault();
      container.querySelector('#dialog-cancel').click();
      return;
    }
    if (!['Enter','ArrowDown','ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (customize) first?.querySelector('input')?.focus();
    else if (event.key === 'Enter') first?.click();
    else if (event.key === 'ArrowDown') first?.focus();
    else [...results.querySelectorAll('button:not([hidden])')].at(-1)?.focus();
  };
  filter();
  return input;
}
