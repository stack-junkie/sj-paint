// Drawing defaults are independent of the current document, saved palettes and bar layouts.
import { recentList, withRecent, saveRecent } from './recent-list.js';
const DEFAULTS = 'sj-drawing-defaults';
const RECENT = 'sj-recent-colors';
export const MAX_RECENT = 8;
const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const limits = {
  size: [1, 500], opacity: [1, 100], eraserSize: [1, 500], eraserOpacity: [1, 100],
  tolerance: [0, 100], sjStabilizer: [0, 20]
};

const RECENT_COLORS = { accept: value => color(value) ? value.toLowerCase() : null, max: MAX_RECENT };
export const recentColors = values => recentList(values, RECENT_COLORS);

export function currentDefaults(state) {
  return {
    tool: state.tool, sjBrush: state.sjBrush, primary: state.primary, secondary: state.secondary,
    size: state.tool === 'eraser' ? state.lastBrushSize : state.size,
    eraserSize: state.eraserSize, opacity: Math.round(state.opacity * 100),
    eraserOpacity: Math.round(state.eraserOpacity * 100), tolerance: state.tolerance,
    sjStabilizer: state.sjStabilizer, pixelPerfect: state.pixelPerfect
  };
}

export function validateDefaults(saved, original, tools, brushes) {
  const next = { ...original };
  if (!saved || typeof saved !== 'object') return next;
  if (tools.some(t => t.id === saved.tool)) next.tool = saved.tool;
  if (brushes.some(b => b.id === saved.sjBrush)) next.sjBrush = saved.sjBrush;
  for (const key of ['primary','secondary']) if (color(saved[key])) next[key] = saved[key].toLowerCase();
  for (const [key, [min,max]] of Object.entries(limits)) {
    if (Number.isInteger(saved[key]) && saved[key] >= min && saved[key] <= max) next[key] = saved[key];
  }
  if (typeof saved.pixelPerfect === 'boolean') next.pixelPerfect = saved.pixelPerfect;
  return next;
}

/** What saving the form does to the stored drawing defaults. A reset leaves nothing stored so later built-in changes still reach this user. */
export function defaultsUpdate(valid, saved, original, reset) {
  if (reset && JSON.stringify(valid) === JSON.stringify(original)) return 'remove';
  return JSON.stringify(valid) === JSON.stringify(saved) ? 'keep' : 'write';
}

export function applyDefaults(state, values, brushes) {
  Object.assign(state, values, {
    brush: brushes.some(b => b.id === values.tool) ? values.tool : state.brush,
    size: values.tool === 'eraser' ? values.eraserSize : values.size,
    lastBrushSize: values.size,
    opacity: values.opacity / 100,
    eraserOpacity: values.eraserOpacity / 100
  });
}

const numberField = (key, title) => {
  const [min,max] = limits[key];
  return `<label>${title}<input name="default-${key}" type="number" min="${min}" max="${max}" required></label>`;
};

export const preferencesMarkup = `
<details class="drawing-defaults">
  <summary>Drawing defaults</summary>
  <p class="hint">These choices apply when you start SJ Paint.</p>
  <div class="defaults-grid">
    <label>Starting tool<select name="default-tool"></select></label>
    <label>SJ brush<select name="default-sjBrush"></select></label>
    ${numberField('size','Brush size (px)')}${numberField('opacity','Brush opacity (%)')}
    ${numberField('eraserSize','Eraser size (px)')}${numberField('eraserOpacity','Eraser opacity (%)')}
    ${numberField('tolerance','Fill and wand tolerance (%)')}${numberField('sjStabilizer','SJ brush stabilizer (0 to 20)')}
    <label>Color 1<input type="color" name="default-primary"></label>
    <label>Color 2<input type="color" name="default-secondary"></label>
  </div>
  <label class="settings-check"><input type="checkbox" name="default-pixelPerfect">Pixel perfect for Pixel pen</label>
  <div class="defaults-actions">
    <button type="button" id="defaults-use">Use current tools and colors</button>
    <button type="button" id="defaults-reset">Reset drawing defaults</button>
  </div>
</details>
<div class="recent-settings">
  <label class="settings-check"><input type="checkbox" name="remember-colors">Remember recent colors in SJ Palette</label>
  <button type="button" id="recent-clear">Clear recent colors</button>
</div>
<span id="recent-note" class="hint" role="status"></span>`;

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

export function setupPreferences({ state, brushes, sjBrushes, extras, shapes, label, toast }) {
  const original = currentDefaults(state);
  const groups = {
    Brushes: brushes,
    Tools: [
      { id:'eraser', label:'Eraser' }, { id:'fill', label:'Fill with color' },
      { id:'select', label:'Rectangle selection' }, { id:'lasso', label:'Free-form selection' },
      { id:'picker', label:'Color picker' }, { id:'zoom', label:'Magnifier' }, { id:'text', label:'Text' }
    ],
    'SJ Paint tools': extras.filter(t => t.tool).map(t => ({ id:t.tool, label:t.label })),
    Shapes: shapes.map(id => ({ id, label:label(id) }))
  };
  const tools = Object.values(groups).flat();
  const normalize = value => validateDefaults(value, original, tools, sjBrushes());
  applyDefaults(state, normalize(read(DEFAULTS)), brushes);

  // A missing entry starts empty. A saved false records an explicit opt-out.
  const history = document.createElement('div');
  history.id = 'sj-recent-colors';
  history.setAttribute('role', 'group');
  history.setAttribute('aria-label', 'Recent colors');
  document.querySelector('#pal-grid').before(history);
  let entries = [];
  function display(saved) {
    entries = saved === false ? false : recentColors(saved);
    history.hidden = !entries.length;
    const selected = document.activeElement?.dataset.recent;
    history.replaceChildren();
    if (!entries.length) return;
    const heading = document.createElement('span');
    heading.textContent = 'Recent';
    history.append(heading);
    for (const value of entries) {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.dataset.recent = value;
      swatch.style.background = value;
      swatch.title = value + ' (right-click or Shift+click for Color 2)';
      swatch.setAttribute('aria-label', 'Recent color ' + value);
      history.append(swatch);
      if (selected === value) swatch.focus({preventScroll:true});
    }
  }
  display(read(RECENT));
  window.addEventListener('storage', e => {
    if (e.key === RECENT || e.key === null) display(read(RECENT));
  });
  function remember(value) {
    if (entries === false || !color(value) || entries[0] === value.toLowerCase()) return;
    const latest = read(RECENT);
    if (latest === false) return display(false);
    const colors = withRecent(Array.isArray(latest) ? latest : entries, value, RECENT_COLORS);
    display(colors);
    saveRecent(RECENT, colors); // A refused write keeps this session's swatches.
  }

  function configure(form) {
    const field = name => form.elements.namedItem('default-' + name);
    for (const [group, items] of Object.entries(groups)) {
      const list = document.createElement('optgroup');
      list.label = group;
      for (const item of items) list.append(new Option(item.label, item.id));
      field('tool').append(list);
    }
    for (const brush of sjBrushes()) field('sjBrush').add(new Option(brush.label, brush.id));
    function fill(values) {
      for (const [name, value] of Object.entries(values)) {
        if (name === 'pixelPerfect') field(name).checked = value;
        else field(name).value = value;
      }
    }
    const saved = normalize(read(DEFAULTS));
    fill(saved);
    let reset = false;
    form.querySelector('#defaults-use').onclick = () => { reset = false; fill(normalize(currentDefaults(state))); };
    form.querySelector('#defaults-reset').onclick = () => { reset = true; fill(original); };
    const clear = form.querySelector('#recent-clear'), remember = form.elements.namedItem('remember-colors');
    const enabled = entries !== false;
    let clearOnSave = false;
    remember.checked = enabled;
    function update() {
      clear.disabled = !entries.length || !remember.checked;
      clear.textContent = clearOnSave ? 'Undo clear' : 'Clear recent colors';
      form.querySelector('#recent-note').textContent = (!remember.checked && enabled || clearOnSave)
        ? 'OK will clear recent colors. Saved palettes stay intact.' : '';
    }
    clear.onclick = () => { clearOnSave = !clearOnSave; update(); };
    remember.onchange = update;
    update();

    return values => {
      if (!values) return;
      const next = {};
      for (const key of Object.keys(original)) {
        const value = values['default-' + key];
        next[key] = key === 'pixelPerfect' ? value !== undefined : key in limits ? Number(value) : value;
      }
      try {
        const valid = normalize(next);
        const update = defaultsUpdate(valid, saved, original, reset);
        if (update === 'remove') localStorage.removeItem(DEFAULTS);
        else if (update === 'write') localStorage.setItem(DEFAULTS, JSON.stringify(valid));
        const keep = 'remember-colors' in values;
        if (clearOnSave || enabled !== keep) {
          const colors = keep ? [] : false;
          localStorage.setItem(RECENT, JSON.stringify(colors));
          display(colors);
        }
      } catch { toast('Could not save drawing preferences. Check available storage.'); }
    };
  }
  return { configure, remember, recent: () => entries || [], toolGroups: groups };
}
