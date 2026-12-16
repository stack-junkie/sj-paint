import './sj-palette.css';
import './panel-layout.css';
import { panelLayout } from './panel-layout.js';
import { histogram } from './palette-extract.js';
import { reviewSwatches } from './swatch-review.js';
import {
  hex,
  parseList,
  color,
  shades,
  expand,
  appendRows,
  total,
  loose,
  moveSwatch,
  removeSwatches,
  shadePreview,
  insertShades,
} from './palette.js';
import { importPalette, serializePalette } from './palette-import.js';
import { paletteStore } from './palette-store.js';

const pageSize = 120;
const empty = () => ({ name: '', rows: [] });
const button = (id, label) => '<button type="button" data-pal="' + id + '">' + label + '</button>';
const number = (key, label, value, max = 128) =>
  '<label>' + label + '<input type="number" name="' + key + '" min="0" max="' + max + '" value="' + value + '" required></label>';
const errorText = e => e?.message || 'Could not save this palette.';

export function setupPalette({ doc, state, dialog, esc, toast, icon, render, safe }) {
  const panel = document.createElement('aside');
  panel.id = 'sj-palette';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'SJ Palette');
  panel.innerHTML = `<div class="panel-title"><strong><span class="sj-badge">SJ</span> Palette</strong>
    <button type="button" data-pal="builder" title="Edit palette">Edit</button>
    <button type="button" data-pal="close" aria-label="Close palette">${icon('close', 16)}</button></div>
    <div class="pal-line" id="pal-chooser"><select aria-label="Saved palettes" id="pal-names"></select>
    <select id="pal-position" aria-label="Palette position" title="Dock here or drag the title bar">
      <option value="float">Float</option><option value="left">Left</option><option value="right">Right</option><option value="top">Top</option><option value="bottom">Bottom</option></select>
    <button type="button" data-pal="more" aria-expanded="false" aria-label="Palette options">•••</button></div>
    <div id="pal-more" hidden>
      <div class="pal-line" id="pal-filters"><input type="search" aria-label="Search palette" placeholder="Name or hex" id="pal-search"><label><input type="checkbox" id="pal-bases"> Originals only</label></div>
      <div class="pal-line" id="pal-paint"><label for="pal-mode">Brush colors</label><select id="pal-mode"><option value="paint">Current color</option><option value="family">Shade family</option><option value="all">Whole palette</option><option value="picked">Selected colors</option></select></div>
      ${button('select', 'Select multiple')}${button('remove', 'Delete color')}
      ${button('new', 'New palette')}${button('rename', 'Rename')}${button('duplicate', 'Duplicate')}${button('export', 'Export')}${button('delete', 'Delete palette')}
    </div>
    <div class="pal-line" id="pal-toolbar">
      <button type="button" data-pal="sources" aria-expanded="false" aria-controls="pal-sources">+ Add colors ▾</button>
      <span id="pal-count" role="status"></span>
      <button type="button" aria-label="Undo palette edit" title="Undo palette edit" data-pal="undo">${icon('undo', 16)}</button>
    </div>
    <div id="pal-sources" hidden>${button('add', 'Enter or paste colors…')}${button('import', 'Import palette…')}${button('picture', 'From picture…')}</div>
    <input type="file" hidden id="pal-file" accept=".zip,.json,.gpl,.ase,.css,.txt,.hex">
    <button type="button" data-pal="unfilter" hidden>Clear filter</button>
    <div class="pal-line" id="pal-selection" hidden><span></span>${button('clear', 'Cancel')}</div>
    <div id="pal-grid"></div><div class="pal-line" id="pal-pages">${button('prev', 'Previous')}<span></span>${button('next', 'Next')}</div>
    <div id="pal-footer">
      <div class="pal-line" id="pal-actions">
        <button type="button" data-pal="edit" title="Edit or delete this color" aria-label="Edit or delete this color"><span id="pal-chip"></span><span id="pal-value"></span>${icon('pencil', 14)}</button>
        ${button('use', 'Use for brush')}${button('shades', 'Make shades…')}${button('remove-many', 'Delete')}
      </div>
      <button type="button" class="accent" data-pal="done" title="Changes save automatically. Switch to compact swatches.">Finish palette</button>
    </div>
    <div id="pal-error" role="status"></div>`;
  const layout = panelLayout(panel, state);
  function brushModeChanged() {
    const pick = document.querySelector('#sj-brush-pick');
    if (!pick) return;
    const title = mode.value === 'paint' ? 'Choose an SJ brush' : 'Brush colors: ' + mode.selectedOptions[0].text;
    pick.title = title;
    pick.classList.toggle('uses-palette', mode.value !== 'paint');
  }
  const find = q => panel.querySelector(q),
    cmd = id => find('[data-pal="' + id + '"]');
  const list = find('#pal-names'),
    grid = find('#pal-grid'),
    mode = find('#pal-mode');
  mode.onchange = brushModeChanged;
  const search = find('#pal-search'),
    bases = find('#pal-bases'),
    picked = new Set();
  const option = name => '<option>' + esc(name) + '</option>';
  let db,
    names = [],
    current = empty(),
    selection,
    start = 0,
    undo,
    selecting = false,
    brushSelection,
    busy = false,
    failed;
  const ready = paletteStore()
    .then(async store => {
      db = store;
      names = await db.names();
      const saved = localStorage.getItem('sj-active-palette');
      if (names.length) current = await db.read(names.includes(saved) ? saved : names[0]);
      reset();
      if (current.name) {
        layout.restore();
        if (layout.compact()) draw();
      }
    })
    .catch(error => {
      find('#pal-error').textContent = errorText(error);
    });
  function show(value = true) {
    panel.hidden = !value;
    layout.visibility();
    render();
  }
  function reset(focus) {
    start = 0;
    search.value = '';
    bases.checked = false;
    picked.clear();
    selecting = false;
    brushSelection = null;
    mode.value = 'paint';
    selection = current.rows.length ? [0, Math.max(0, current.rows[0].base)] : null;
    if (focus && current.rows.length) {
      const i = Math.min(focus[0], current.rows.length - 1),
        j = Math.min(focus[1], current.rows[i].colors.length - 1);
      selection = [i, j];
      start = Math.floor((total(current.rows.slice(0, i)) + j) / pageSize) * pageSize;
    }
    list.innerHTML = names.map(option).join('') || '<option>New palette</option>';
    if (current.name) list.value = current.name;
    try {
      localStorage.setItem('sj-active-palette', current.name);
    } catch {}
    draw();
  }
  function status() {
    const row = selection && current.rows[selection[0]];
    const color = row ? hex(row.colors[selection[1]]) : '';
    const n = picked.size;
    const multi = selecting && !layout.compact();
    const visible = !!find('.pal-row [data-pos], .pal-loose [data-pos]');
    const shown = row && !!find('[data-pos="' + selection.join() + '"]');
    const hasColors = current.rows.length > 0;
    panel.classList.toggle('pal-selecting', multi);
    find('#pal-count').textContent = grid.dataset.count;
    find('#pal-selection').hidden = !multi;
    find('#pal-selection span').textContent = n ? n + ' selected' : 'Choose colors';
    find('#pal-toolbar').hidden = multi;
    find('#pal-actions').hidden = !multi && !shown;
    find('#pal-paint').hidden = multi || !hasColors;
    find('#pal-chip').style.backgroundColor = color;
    find('#pal-value').textContent = color;
    cmd('done').disabled = !hasColors;
    cmd('done').hidden = multi;
    cmd('select').hidden = multi || !visible;
    cmd('edit').hidden = multi;
    cmd('use').hidden = !multi;
    cmd('use').disabled = !n;
    cmd('remove').hidden = multi || !shown;
    cmd('remove').textContent = 'Delete ' + color;
    cmd('remove-many').hidden = !multi;
    cmd('remove-many').textContent = n ? 'Delete ' + n : 'Delete';
    cmd('remove-many').disabled = !n;
    cmd('shades').disabled = multi ? !n : !shown;
    mode.options[1].disabled = !(row?.base >= 0 || row?.keepRow);
    mode.options[2].disabled = !hasColors;
    mode.options[3].hidden = mode.options[3].disabled = !brushSelection;
    mode.options[3].textContent = brushSelection ? 'Selected colors (' + brushSelection.length + ')' : 'Selected colors';
    if (mode.selectedOptions[0]?.disabled) mode.value = 'paint';
    brushModeChanged();
    for (const b of grid.querySelectorAll('[data-pos]')) {
      const checked = multi && picked.has(b.dataset.pos);
      const chosen = !multi && selection?.join() === b.dataset.pos;
      b.draggable = !multi && !layout.compact();
      b.classList.toggle('chosen', chosen);
      b.classList.toggle('picked', checked);
      b.setAttribute('aria-pressed', String(checked || chosen));
    }
  }
  function stopSelecting() {
    picked.clear();
    selecting = false;
    status();
  }
  function draw() {
    const rows = current.rows,
      size = total(rows),
      query = search.value.trim().toLowerCase();
    const html = [];
    let offset = 0,
      visible = 0;
    rows.forEach((r, i) => {
      const groupMatch = !query || r.name.toLowerCase().includes(query);
      let items = '';
      const add = j => {
        const value = hex(r.colors[j]),
          title = (r.labels?.[j] || r.name || '') + ' ' + value + (j === r.base ? ' (original)' : '');
        items +=
          '<button type="button" data-color="' +
          value.toLowerCase() +
          '" data-pos="' +
          i +
          ',' +
          j +
          '" style="background:' +
          value +
          '" title="' +
          esc(title) +
          '" aria-label="' +
          esc(title) +
          '">' +
          (j === r.base ? '●' : '') +
          '</button>';
        visible++;
      };
      if (bases.checked) {
        if (
          r.base >= 0 &&
          (groupMatch || hex(r.colors[r.base]).toLowerCase().includes(query)) &&
          offset++ >= start &&
          visible < pageSize
        )
          add(r.base);
      } else if (groupMatch) {
        for (let j = Math.max(0, start - offset); j < r.colors.length && visible < pageSize; j++) add(j);
        offset += r.colors.length;
      } else {
        for (let j = 0; j < r.colors.length; j++) {
          if (!(r.labels?.[j] || '').toLowerCase().includes(query) && !hex(r.colors[j]).toLowerCase().includes(query)) continue;
          if (offset++ >= start && visible < pageSize) add(j);
        }
      }
      if (items)
        html.push(
          (r.name ? '<strong>' + esc(r.name) + '</strong>' : '') +
            '<div class="' +
            (r.keepRow && !bases.checked ? 'pal-loose pal-keep-row' : r.base < 0 ? 'pal-loose' : 'pal-row') +
            '">' +
            items +
            '</div>'
        );
    });
    grid.innerHTML =
      html.join('') ||
      '<span class="pal-empty">' +
        (size ? 'No matching colors.' : 'Choose Add colors to paste, import or sample a picture.') +
        '</span>';
    grid.scrollTop = 0;
    cmd('unfilter').hidden = !(query || bases.checked);
    grid.dataset.count =
      (query || bases.checked ? offset.toLocaleString() + ' of ' : '') +
      size.toLocaleString() +
      (size === 1 ? ' color' : ' colors');
    find('#pal-filters').hidden = !size;
    bases.parentElement.hidden = !rows.some(row => row.base >= 0);
    find('#pal-pages').hidden = offset <= pageSize;
    find('#pal-pages span').textContent = start + 1 + ' - ' + (start + visible);
    cmd('prev').disabled = !start;
    cmd('next').disabled = start + visible >= offset;
    for (const id of ['rename', 'duplicate', 'delete', 'export']) cmd(id).disabled = !current.name;
    cmd('undo').hidden = cmd('undo').disabled = !undo;
    status();
  }
  async function change(next, previous, restoring = false, focus) {
    if (busy) return;
    if (!db) throw Error('Palette storage is unavailable.');
    if (next && (!next.name || (next.name !== previous?.name && names.includes(next.name))))
      throw Error('Choose a unique palette name.');
    busy = true;
    try {
      await db.write(next, previous?.name);
      undo = restoring ? null : { next: previous, previous: next };
      names = await db.names();
      current = next || (names.length ? await db.read(names[0]) : empty());
      failed = null;
      find('#pal-error').replaceChildren();
      reset(focus);
      show();
      if (focus) find('.chosen')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } catch (error) {
      failed = () => change(next, previous, restoring, focus);
      find('#pal-error').innerHTML = esc(errorText(error)) + ' ' + button('retry', 'Retry');
      show();
    } finally {
      busy = false;
    }
  }
  const unique = text => {
    const stem = (text || 'Palette').slice(0, 86);
    let candidate = stem;
    for (let n = 2; names.includes(candidate); n++) candidate = stem + ' ' + n;
    return candidate;
  };
  const nameField = name => '<label>Name<input name="title" maxlength="100" required value="' + esc(name) + '"></label>';
  const preview = rows => {
    const count = total(rows);
    let left = 80,
      html = '<p>' + count.toLocaleString() + ' colors</p>';
    for (const row of rows) {
      if (!left) break;
      const slice = row.colors.subarray(0, left);
      left -= slice.length;
      if (row.name) html += '<strong>' + esc(row.name) + '</strong>';
      html +=
        '<div class="' +
        (row.base < 0 ? 'pal-loose' : 'pal-row') +
        '">' +
        Array.from(
          slice,
          (v, i) => '<span title="' + hex(v) + '" style="background:' + hex(v) + '">' + (row.base === i ? '●' : '') + '</span>'
        ).join('') +
        '</div>';
    }
    return html + (count > 80 ? '<p>Showing the first 80 colors.</p>' : '');
  };
  // The existing Paint dialog owns cancellation, keyboard focus and submission.
  async function offer(title, body, label, initial, build, append = false, metadata) {
    const target = names.length
      ? '<label>Save as<select name="operation"><option value="new">New</option><option value="append">Append</option><option value="replace">Replace</option></select></label><label id="pal-existing">Saved palette<select name="dest">' +
        names.map(option).join('') +
        '</select></label>'
      : '';
    const pending = dialog(
      title,
      '<div class="pal-dialog">' +
        body +
        '<div class="pal-line">' +
        target +
        nameField(unique(initial)) +
        '</div><div id="pal-preview" aria-live="polite"></div></div>',
      label
    );
    const form = document.querySelector('#dialog form'),
      fields = form.elements,
      submit = form.querySelector('[type=submit]'),
      output = form.querySelector('#pal-preview');
    if (fields.dest) {
      fields.dest.value = current.name;
      if (append) fields.operation.value = 'append';
    }
    function destination() {
      const existing = fields.operation && fields.operation.value !== 'new';
      fields.title.disabled = !!existing;
      fields.title.parentElement.hidden = !!existing;
      if (fields.dest) {
        fields.dest.disabled = !existing;
        fields.dest.parentElement.hidden = !existing;
        submit.textContent = existing ? (fields.operation.value === 'replace' ? 'Replace palette…' : 'Append colors') : label;
      }
      fields.title.setCustomValidity(
        !existing && (!fields.title.value.trim() || names.includes(fields.title.value.trim()))
          ? 'Choose a unique name or select Replace.'
          : ''
      );
    }
    let rows, cancel;
    const update = () => {
      destination();
      submit.disabled = true;
      const display = (value, showPreview = true) => {
        rows = value;
        if (showPreview) output.innerHTML = preview(rows);
        submit.disabled = !total(rows);
      };
      const fail = e => {
        output.textContent = errorText(e);
        submit.disabled = true;
      };
      cancel?.();
      try {
        cancel = build(fields, display, fail, output);
      } catch (e) {
        fail(e);
      }
    };
    form.oninput = e => {
      if (['title', 'dest', 'operation'].includes(e.target.name)) return destination();
      update();
    };
    update();
    const result = await pending;
    cancel?.();
    if (!result || !rows) return;
    const previous = result.dest ? await db.read(result.dest) : null;
    const replace = result.operation === 'replace';
    if (
      replace &&
      !(await dialog(
        'Replace palette?',
        `<p>Replace all ${total(previous.rows).toLocaleString()} colors in <strong>${esc(previous.name)}</strong> with ${total(rows).toLocaleString()} colors?</p>`,
        'Replace'
      ))
    )
      return;
    const next =
      previous && !replace
        ? { ...previous, rows: appendRows(previous.rows, rows) }
        : { name: previous?.name || result.title.trim(), rows, metadata };
    const skipped = previous && !replace ? total(rows) + total(previous.rows) - total(next.rows) : 0;
    await change(next, previous);
    if (skipped) toast('Skipped ' + skipped + ' duplicate colors.');
  }

  function add() {
    const body =
      '<label>Paste colors<textarea name="codes" rows="3" placeholder="#173957, #753053 or rgb(16, 20, 30)">' +
      esc(state.primary) +
      '</textarea></label>' +
      '<div class="pal-line">' +
      number('darker', 'Darker', 2) +
      number('lighter', 'Lighter', 2) +
      '<label>Subtle to wide<input type="range" name="spread" min="2" max="100" value="20"></label></div>';
    return offer(
      'Add colors',
      body,
      'Add colors',
      'Palette',
      (f, display) => {
        const input = parseList(f.codes.value);
        if (!(+f.darker.value || +f.lighter.value)) return display([input]);
        if (input.colors.length * (1 + +f.darker.value + +f.lighter.value) > 100000)
          throw Error('Generate fewer shades at once.');
        display(
          Array.from(input.colors, (v, i) => shades(v, input.labels[i], +f.darker.value, +f.lighter.value, f.spread.value / 100))
        );
      },
      true
    );
  }
  async function makeShades() {
    const positions = selecting ? [...picked].map(p => p.split(',').map(Number)) : [selection];
    if (!positions.length || !positions[0]) return;
    const [i, j] = positions[0],
      row = current.rows[i];
    const canFill = positions.length === 1 && (row.base >= 0 || row.keepRow) && row.colors.length > 1;
    const method = canFill
      ? '<label>Make shades<select name="method"><option value="color">From ' +
        hex(row.colors[j]) +
        '</option><option value="gaps">Between colors in this family</option></select></label>'
      : '';
    const pending = dialog(
      'Make shades',
      '<div class="pal-dialog">' +
        method +
        '<div id="pal-adjust" class="pal-line">' +
        number('darker', 'Darker', 2) +
        number('lighter', 'Lighter', 2) +
        '<label>Range<input type="range" name="spread" min="2" max="100" value="20"></label></div>' +
        '<div id="pal-gaps" hidden>' +
        number('steps', 'New shades per gap', 1, 32) +
        '</div>' +
        '<div id="pal-preview" aria-live="polite"></div></div>',
      'Add to palette'
    );
    const form = document.querySelector('#dialog form'),
      f = form.elements;
    const output = form.querySelector('#pal-preview'),
      submit = form.querySelector('[type=submit]');
    const build = shadePreview(current.rows, positions);
    let gaps, families, count;
    form.oninput = () => {
      gaps = f.method?.value === 'gaps';
      form.querySelector('#pal-adjust').hidden = gaps;
      form.querySelector('#pal-gaps').hidden = !gaps;
      f.steps.disabled = !gaps;
      f.darker.disabled = f.lighter.disabled = gaps;
      submit.disabled = true;
      if (
        !form.checkValidity() ||
        (gaps ? row.colors.length * (+f.steps.value + 1) : positions.length * (1 + +f.darker.value + +f.lighter.value)) > 100000
      ) {
        output.textContent = 'Choose fewer steps or colors.';
        return;
      }
      if (gaps) {
        families = [expand(row, +f.steps.value)];
        count = families[0].colors.length - row.colors.length;
      } else ({ families, count } = build(+f.darker.value, +f.lighter.value, f.spread.value / 100));
      output.innerHTML = preview(families);
      output.querySelector('p').textContent = count
        ? count + ' new shade' + (count === 1 ? '' : 's') + ' · ● Original'
        : 'No new shades. Try a different range.';
      submit.disabled = !count;
    };
    form.oninput();
    if (!(await pending) || !count) return;
    const plan = gaps
      ? { rows: current.rows.map(r => (r === row ? families[0] : r)), focus: [i, families[0].base] }
      : insertShades(current.rows, positions, families);
    await change({ ...current, rows: plan.rows }, current, false, plan.focus);
    if (!failed) toast('Added ' + count + (count === 1 ? ' shade to ' : ' shades to ') + current.name + '.');
  }
  async function edit() {
    const [i, j] = selection,
      row = current.rows[i],
      value = hex(row.colors[j]);
    const result = await dialog(
      'Edit color',
      nameField(row.base < 0 ? row.labels?.[j] || '' : row.name || value).replace(' required', '') +
        '<label>Color<input name="hex" required pattern="#?[a-fA-F0-9]{6}" value="' +
        value +
        '"></label>' +
        (row.base >= 0 || row.keepRow
          ? '<label class="check-label"><input type="checkbox" name="base" ' +
            (row.base === j ? 'checked' : '') +
            '>Mark as original</label>'
          : ''),
      'Save',
      'Delete color'
    );
    if (!result) return;
    const rows = current.rows.slice(),
      next = { ...row, colors: row.colors.slice() };
    if (result.alternate) return rearrange([i, j]);
    next.colors[j] = color(result.hex);
    if (next.base < 0) {
      next.labels = [...(row.labels || [])];
      next.labels[j] = result.title.trim();
    } else next.name = result.title.trim();
    if (result.base) next.base = j;
    else if (next.keepRow && next.base === j) next.base = -1;
    rows[i] = next;
    await change({ ...current, rows }, current, false, [i, j]);
  }
  async function rearrange(from, to) {
    if (!from || busy) return;
    const rows = moveSwatch(current.rows, from, to);
    const focus = to ? [to[0] - (from[0] < to[0] && current.rows[from[0]].colors.length === 1 ? 1 : 0), to[1]] : from;
    await change({ ...current, rows }, current, false, focus);
  }
  async function read(file) {
    if (!file) return;
    await ready;
    const imported = await importPalette(file, async paths => {
      const result = await dialog(
        'Choose a palette',
        '<label>File<select name="index">' +
          paths.map((path, i) => '<option value="' + i + '">' + esc(path) + '</option>').join('') +
          '</select></label>'
      );
      return result ? Number(result.index) : null;
    });
    if (imported)
      await offer(
        'Import palette',
        '<p>' + esc(imported.source) + '</p>',
        'Import palette',
        imported.name,
        (_, display) => display(imported.rows),
        false,
        imported.metadata
      );
  }
  async function picture() {
    await ready;
    const body =
      (doc.selection
        ? '<label>Source<select name="source"><option>Picture</option><option>Selection</option></select></label>'
        : '') +
      '<div class="pal-line"><label>Colors<select name="kind"><option value="main">Representative colors</option><option value="exact">Exact colors</option><option value="all">All exact colors</option><option value="swatches">Detect swatches</option></select></label>' +
      '<label>Up to<input name="count" type="number" list="pal-counts" min="1" max="16777216" required value="16"></label></div>' +
      '<datalist id="pal-counts">' +
      [8, 16, 32, 64, 128, 256].map(option).join('') +
      '</datalist>';
    let canvas, source;
    await offer('Palette from picture', body, 'Save colors', state.name.replace(/\.\w+$/, ''), (f, display, fail, out) => {
      const all = f.kind.value === 'all',
        exact = f.kind.value !== 'main';
      const detect = f.kind.value === 'swatches';
      f.count.disabled = f.count.parentElement.hidden = all || detect;
      out.replaceChildren();
      if (!f.count.disabled && !f.count.validity.valid) throw Error('Enter a whole number from 1 to 16777216.');
      const count = all ? 16777216 : Number(f.count.value);
      if (!canvas || source !== f.source?.value) {
        source = f.source?.value;
        canvas = source === 'Selection' ? doc.selectionCanvas() : doc.composite();
      }
      if (detect) return reviewSwatches(canvas, out, display, fail);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      out.textContent = 'Collecting colors…';
      let worker,
        y = 0,
        fallbackTimer,
        cancelled = false;
      function strip() {
        const h = Math.min(canvas.height - y, Math.max(1, Math.floor(1048576 / canvas.width)));
        const pixels = context.getImageData(0, y, canvas.width, h).data;
        y += h;
        return pixels;
      }
      function finish(colors) {
        worker?.terminate();
        if (!colors.length) return fail(Error('There are no visible colors.'));
        display([{ base: -1, name: '', colors }]);
      }
      // Local file origins may refuse module workers. Yield between strips there too.
      function fallback() {
        worker?.terminate();
        if (cancelled) return;
        y = 0;
        let bins;
        function next() {
          if (cancelled) return;
          try {
            bins ??= histogram(exact);
            if (y === canvas.height) return finish(bins.result(count));
            bins.add(strip());
            fallbackTimer = setTimeout(next, 0);
          } catch (error) {
            fail(error);
          }
        }
        next();
      }
      const stop = e => {
        worker?.terminate();
        fail(e);
      };
      const timer = setTimeout(() => {
        try {
          worker = new Worker(new URL('./palette-worker.js', import.meta.url), { type: 'module' });
          worker.onerror = e => {
            e.preventDefault();
            fallback();
          };
          worker.onmessage = ({ data }) => {
            try {
              if (data.error) return stop(Error(data.error));
              if (cancelled) return;
              if (data.colors) return finish(data.colors);
              if (y >= canvas.height) {
                worker.postMessage({ count });
                return;
              }
              const pixels = strip();
              worker.postMessage({ pixels }, [pixels.buffer]);
            } catch (e) {
              stop(e);
            }
          };
          worker.postMessage({ start: true, exact });
        } catch {
          fallback();
        }
      }, 120);
      return () => {
        cancelled = true;
        clearTimeout(timer);
        clearTimeout(fallbackTimer);
        worker?.terminate();
      };
    });
  }
  async function manage(id) {
    if (id === 'delete') {
      if (await dialog('Delete palette?', '<p>' + esc(current.name) + '</p>', 'Delete')) await change(null, current);
      return;
    }
    const title = { new: 'New palette', rename: 'Rename palette', duplicate: 'Duplicate palette' }[id];
    const result = await dialog(
      title,
      nameField(id === 'rename' ? current.name : unique(id === 'new' ? 'Palette' : current.name + ' copy')),
      'Save'
    );
    if (result)
      await change({ ...(id === 'new' ? empty() : current), name: result.title.trim() }, id === 'rename' ? current : null);
  }
  function reveal(id, open) {
    find('#pal-' + id).hidden = !open;
    cmd(id).setAttribute('aria-expanded', String(open));
  }
  function closeOptions() {
    reveal('more', false);
    reveal('sources', false);
  }
  panel.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (selecting || !find('#pal-more').hidden || !find('#pal-sources').hidden) {
      e.stopPropagation();
      e.preventDefault();
      closeOptions();
      stopSelecting();
    }
  });
  const actions = {
    done: () => {
      stopSelecting();
      search.value = '';
      bases.checked = false;
      const offset = selection ? total(current.rows.slice(0, selection[0])) + selection[1] : 0;
      start = Math.floor(offset / pageSize) * pageSize;
      layout.finish();
      draw();
      find('.chosen')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    builder: () => {
      layout.edit();
      draw();
    },
    'remove-many': () => actions.remove(),
    remove: async () => {
      if (!selecting) return rearrange(selection);
      if (!picked.size) return;
      const count = picked.size;
      if (
        !(await dialog(
          'Delete selected colors?',
          '<p>Remove ' + count + (count === 1 ? ' color' : ' colors') + ' from <strong>' + esc(current.name) + '</strong>?</p>',
          'Delete'
        ))
      )
        return;
      await change({ ...current, rows: removeSwatches(current.rows, picked) }, current);
    },
    close: () => {
      stopSelecting();
      show(false);
    },
    more: () => reveal('more', find('#pal-more').hidden),
    sources: () => reveal('sources', find('#pal-sources').hidden),
    add,
    picture,
    edit,
    shades: makeShades,
    import: () => find('#pal-file').click(),
    export: async () => {
      const text = serializePalette(current);
      if (!window.paintDesktop?.exportPalette) throw Error('Export requires the desktop app.');
      await window.paintDesktop.exportPalette({ text, suggestedName: current.name + '.json' });
    },
    undo: () => change(undo.next, undo.previous, true),
    retry: () => failed?.(),
    select: () => {
      selecting = true;
      status();
    },
    clear: stopSelecting,
    unfilter: () => {
      search.value = '';
      bases.checked = false;
      start = 0;
      draw();
    },
    use: () => {
      if (!picked.size) return;
      brushSelection = Uint32Array.from(picked, pos => {
        const [i, j] = pos.split(',').map(Number);
        return current.rows[i].colors[j];
      });
      mode.options[3].disabled = false;
      mode.value = 'picked';
      stopSelecting();
      toast('Brush uses ' + brushSelection.length + ' selected colors. Change this in ••• under Brush colors.');
    },
    next: () => {
      start += pageSize;
      draw();
    },
    prev: () => {
      start -= pageSize;
      draw();
    },
  };
  panel.addEventListener(
    'click',
    safe(async e => {
      const id = e.target.closest('[data-pal]')?.dataset.pal;
      if (!id || busy) return;
      if (id !== 'more') reveal('more', false);
      if (id !== 'sources') reveal('sources', false);
      if (id === 'import') return actions.import();
      await ready;
      await (actions[id] ? actions[id]() : manage(id));
    })
  );
  list.onchange = safe(async () => {
    if (busy) return;
    current = await db.read(list.value);
    undo = null;
    closeOptions();
    reset();
  });
  search.oninput = bases.onchange = () => {
    start = 0;
    draw();
  };
  find('#pal-file').onchange = safe(e => {
    const file = e.target.files[0];
    e.target.value = '';
    return read(file);
  });
  let moving, target;
  function clearTarget() {
    target?.classList.remove('pal-target');
    target = null;
  }
  grid.ondragstart = e => {
    if (layout.compact() || selecting || busy || !e.target.dataset.pos) {
      e.preventDefault();
      return;
    }
    moving = e.target.dataset.pos;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-sj-swatch', moving);
  };
  grid.ondragover = e => {
    if (!moving) return;
    e.preventDefault();
    clearTarget();
    if (e.target.dataset.pos && e.target.dataset.pos !== moving) {
      target = e.target;
      target.classList.add('pal-target');
    }
  };
  grid.ondragleave = clearTarget;
  grid.ondragend = () => {
    moving = null;
    clearTarget();
  };
  grid.ondrop = safe(async e => {
    if (!moving) return;
    e.preventDefault();
    e.stopPropagation();
    const from = moving,
      to = e.target.dataset.pos;
    grid.ondragend();
    if (to && from !== to) await rearrange(from.split(',').map(Number), to.split(',').map(Number));
  });
  panel.ondragover = e => e.preventDefault();
  panel.ondrop = safe(e => {
    e.preventDefault();
    return read(e.dataTransfer.files[0]);
  });
  function choose(e) {
    const pos = e.target.dataset.pos;
    if (!pos) return;
    closeOptions();
    if (!layout.compact() && (selecting || (e.type === 'click' && (e.ctrlKey || e.metaKey)))) {
      e.preventDefault();
      selecting = true;
      e.stopPropagation();
      if (picked.has(pos)) picked.delete(pos);
      else picked.add(pos);
    } else {
      selection = pos.split(',').map(Number);
    }
    status();
  }
  grid.onclick = grid.oncontextmenu = choose;
  grid.onkeydown = e => {
    const items = [...grid.querySelectorAll('[data-pos]')],
      i = items.indexOf(e.target);
    if (i < 0) return;
    if (e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      if (!layout.compact() && !e.repeat) {
        if (selecting) cmd('remove-many').click();
        else void safe(() => rearrange(e.target.dataset.pos.split(',').map(Number)))();
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: e.shiftKey }));
      return;
    }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step) {
      e.preventDefault();
      items[i + step]?.focus();
    } else if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      const d = e.key === 'ArrowUp' ? -1 : 1,
        b = e.target.getBoundingClientRect();
      const choices = items.filter(x => (x.getBoundingClientRect().top - b.top) * d > 1);
      const distance = x => {
        const r = x.getBoundingClientRect();
        return Math.abs(r.top - b.top) * 1000 + Math.abs(r.left - b.left);
      };
      choices.sort((a, b) => distance(a) - distance(b))[0]?.focus();
    }
    e.stopPropagation();
  };
  function brushColors() {
    if (mode.value === 'family' && selection) return [current.rows[selection[0]].colors];
    if (mode.value === 'all') return current.rows.map(r => r.colors);
    if (mode.value === 'picked' && brushSelection) return [brushSelection];
    return null;
  }
  return {
    toggle: async () => {
      await ready;
      show(panel.hidden);
    },
    picture,
    brushColors,
    panelsChanged: layout.visibility,
    resetPanels: layout.reset,
  };
}
