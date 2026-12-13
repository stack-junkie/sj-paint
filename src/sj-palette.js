import './sj-palette.css';
import { paletteWindow } from './palette-window.js';
import { histogram } from './palette-extract.js';
import { hex, parseList, color, shades, expand, appendRows, total, loose, moveSwatch } from './palette.js';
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
    <button type="button" class="accent" data-pal="done" title="Show a small, movable palette">Done</button>
    <button type="button" data-pal="builder" title="Edit palette">Edit</button>
    <button type="button" data-pal="close" aria-label="Close palette">${icon('close', 16)}</button></div>
    <div class="pal-line" id="pal-chooser"><select aria-label="Saved palettes" id="pal-names"></select>
    <select id="pal-position" aria-label="Palette position" title="Dock here or drag the title bar">
      <option value="float">Float</option><option value="left">Left</option><option value="right">Right</option><option value="top">Top</option><option value="bottom">Bottom</option></select>
    <button type="button" data-pal="more" aria-expanded="false" aria-label="Palette options">•••</button></div>
    <div id="pal-more" hidden>${button('new', 'New')}${button('rename', 'Rename')}${button('duplicate', 'Duplicate')}${button('export', 'Export')}${button('delete', 'Delete palette')}</div>
    <div class="pal-line">${button('add', '+ Add')}${button('import', 'Import')}${button('picture', 'From picture')}</div>
    <input type="file" hidden id="pal-file" accept=".zip,.json,.gpl,.ase,.css,.txt,.hex">
    <div class="pal-line" id="pal-filters"><input type="search" aria-label="Search palette" placeholder="Name or hex" id="pal-search"><label><input type="checkbox" id="pal-bases"> Originals</label></div>
    <div id="pal-grid"></div><div class="pal-line" id="pal-pages">${button('prev', 'Previous')}<span></span>${button('next', 'Next')}</div>
    <div class="pal-line"><span id="pal-count"></span><span id="pal-base-note">● Original</span></div>
    <div class="pal-line"><output id="pal-value"></output>${button('edit', 'Edit')}${button('remove', 'Delete color')}</div>
    <div class="pal-line">${button('undo', 'Undo palette edit')}${button('shades', 'Make shades')}</div>
    <div class="pal-line"><label for="pal-mode">Brush colors</label><select id="pal-mode"><option value="paint">Current color</option><option value="family">Shade family</option><option value="all">Whole palette</option><option value="picked">Selected colors</option></select></div>
    <div class="pal-line">${button('select', 'Select colors')}${button('clear', 'Clear selection')}</div>
    <div id="pal-error" role="status"></div>`;
  const dock = document.createElement('div');
  dock.id = 'palette-dock';
  const layers = document.querySelector('#layers-panel');
  layers.before(dock);
  dock.append(layers, panel);
  const layout = paletteWindow(panel, dock, render);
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
    if (value && innerWidth < 700 && state.layers) {
      state.layers = false;
      layers.hidden = true;
    }
    render();
  }
  function reset(focus) {
    start = 0;
    search.value = '';
    bases.checked = false;
    picked.clear();
    selecting = false;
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
    const row = selection && current.rows[selection[0]],
      v = row?.colors[selection[1]];
    find('#pal-value').textContent = row ? hex(v) : '';
    cmd('done').disabled = !row;
    cmd('edit').disabled = cmd('remove').disabled = !row;
    cmd('remove').title = row ? 'Delete ' + hex(v) : 'Select a color';
    cmd('shades').disabled = !row;
    cmd('shades').textContent = picked.size ? 'Make shades (' + picked.size + ')' : row?.base >= 0 ? 'Add shades' : 'Make shades';
    mode.options[1].disabled = !(row?.base >= 0);
    mode.options[2].disabled = !row;
    mode.options[3].disabled = !picked.size;
    if (mode.selectedOptions[0]?.disabled) mode.value = 'paint';
    cmd('select').textContent = selecting ? 'Done selecting' : 'Select colors';
    cmd('clear').hidden = !picked.size;
    brushModeChanged();
    for (const b of grid.querySelectorAll('[data-pos]')) {
      b.classList.toggle('chosen', selection?.join() === b.dataset.pos);
      b.classList.toggle('picked', picked.has(b.dataset.pos));
    }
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
            (r.base < 0 ? 'pal-loose' : 'pal-row') +
            '">' +
            items +
            '</div>'
        );
    });
    grid.innerHTML =
      html.join('') || (size ? 'No matching colors.' : 'Add colors, import a palette or collect colors from a picture.');
    grid.scrollTop = 0;
    find('#pal-count').textContent = size.toLocaleString() + ' colors';
    find('#pal-filters').hidden = !size;
    find('#pal-pages').hidden = offset <= pageSize;
    find('#pal-pages span').textContent = start + 1 + ' - ' + (start + visible);
    cmd('prev').disabled = !start;
    cmd('next').disabled = start + visible >= offset;
    for (const id of ['rename', 'duplicate', 'delete', 'export']) cmd(id).disabled = !current.name;
    cmd('undo').disabled = !undo;
    for (const b of grid.querySelectorAll('[data-pos]')) b.draggable = !layout.compact();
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
      const display = value => {
        rows = value;
        output.innerHTML = preview(rows);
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
    const row = current.rows[selection[0]],
      multiple = picked.size > 0,
      gaps = !multiple && row.base >= 0 && row.colors.length > 1;
    const controls = gaps
      ? number('steps', 'New shades per gap', 1, 32)
      : number('darker', 'Darker', 2) +
        number('lighter', 'Lighter', 2) +
        '<label>Subtle to wide<input type="range" name="spread" min="2" max="100" value="20"></label>';
    const pending = dialog(
      gaps ? 'Add intermediate shades' : 'Make shades',
      '<div class="pal-dialog"><div class="pal-line">' + controls + '</div><div id="pal-preview"></div></div>',
      'Apply'
    );
    const form = document.querySelector('#dialog form'),
      f = form.elements;
    let changed;
    form.oninput = () => {
      const positions = multiple ? [...picked].map(p => p.split(',').map(Number)) : [selection];
      const submit = form.querySelector('[type=submit]');
      const invalid =
        !form.checkValidity() ||
        (gaps ? row.colors.length * (+f.steps.value + 1) : positions.length * (1 + +f.darker.value + +f.lighter.value)) > 100000;
      submit.disabled = invalid;
      if (invalid) {
        findPreview().textContent = 'Choose fewer steps or colors.';
        return;
      }
      changed = gaps
        ? [expand(row, +f.steps.value)]
        : positions.map(([i, j]) => {
            const source = current.rows[i];
            return shades(
              source.colors[j],
              source.labels?.[j] || source.name,
              +f.darker.value,
              +f.lighter.value,
              +f.spread.value / 100
            );
          });
      findPreview().innerHTML = preview(changed);
    };
    const findPreview = () => form.querySelector('#pal-preview');
    form.oninput();
    if (await pending) {
      const rows = gaps ? current.rows.map(r => (r === row ? changed[0] : r)) : [...changed, ...current.rows];
      await change({ ...current, rows }, current);
    }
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
        (row.base >= 0
          ? '<label class="check-label"><input type="checkbox" name="base" ' +
            (row.base === j ? 'checked' : '') +
            '>Mark as original</label>'
          : ''),
      'Save',
      'Remove color'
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
    rows[i] = next;
    await change({ ...current, rows }, current, false, [i, j]);
  }
  async function rearrange(from, to) {
    if (!from || busy || layout.compact()) return;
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
      '<div class="pal-line"><label>Colors<select name="kind"><option value="main">Representative colors</option><option value="exact">Exact colors</option><option value="all">All exact colors</option></select></label>' +
      '<label>Up to<input name="count" type="number" list="pal-counts" min="1" max="16777216" required value="16"></label></div>' +
      '<datalist id="pal-counts">' +
      [8, 16, 32, 64, 128, 256].map(option).join('') +
      '</datalist>';
    let canvas, source;
    await offer('Palette from picture', body, 'Save colors', state.name.replace(/\.\w+$/, ''), (f, display, fail, out) => {
      const all = f.kind.value === 'all',
        exact = f.kind.value !== 'main';
      f.count.disabled = all;
      if (!all && !f.count.validity.valid) throw Error('Enter a whole number from 1 to 16777216.');
      const count = all ? 16777216 : Number(f.count.value);
      if (!canvas || source !== f.source?.value) {
        source = f.source?.value;
        canvas = source === 'Selection' ? doc.selectionCanvas() : doc.composite();
      }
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
  const actions = {
    done: () => {
      selecting = false;
      search.value = '';
      bases.checked = false;
      start = 0;
      layout.finish();
      draw();
    },
    builder: () => {
      layout.edit();
      draw();
    },
    remove: () => rearrange(selection),
    close: () => show(false),
    more: () => {
      const more = find('#pal-more');
      more.hidden = !more.hidden;
      cmd('more').setAttribute('aria-expanded', String(!more.hidden));
    },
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
      selecting = !selecting;
      status();
    },
    clear: () => {
      picked.clear();
      status();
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
      if (id === 'import') return actions.import();
      await ready;
      if (id !== 'more') {
        find('#pal-more').hidden = true;
        cmd('more').setAttribute('aria-expanded', 'false');
      }
      await (actions[id] ? actions[id]() : manage(id));
    })
  );
  list.onchange = safe(async () => {
    if (busy) return;
    current = await db.read(list.value);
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
    if (layout.compact() || busy || !e.target.dataset.pos) {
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
    selection = pos.split(',').map(Number);
    if (!layout.compact() && e.type === 'click' && (selecting || e.ctrlKey || e.metaKey)) {
      e.stopPropagation();
      if (picked.has(pos)) picked.delete(pos);
      else picked.add(pos);
      if (picked.size) mode.value = 'picked';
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
      if (!layout.compact() && !e.repeat) void safe(() => rearrange(e.target.dataset.pos.split(',').map(Number)))();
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
    if (mode.value === 'picked' && picked.size)
      return [
        Uint32Array.from(picked, p => {
          const [i, j] = p.split(',');
          return current.rows[i].colors[j];
        }),
      ];
    return null;
  }
  return {
    toggle: async () => {
      await ready;
      show(panel.hidden);
    },
    picture,
    brushColors,
    layersChanged: () => {
      if (state.layers && innerWidth < 700) panel.hidden = true;
    },
  };
}
