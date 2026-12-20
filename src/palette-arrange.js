import { EMPTY, hex, moveSwatch, slots, swatchName, total } from './palette.js';
import { keepOrder } from './palette-order.js';
import { sortPalette } from './palette-sort.js';

const LIMIT = 200;
/** The rows cut off after the first 200 swatches, which are all that a preview shows. */
export function firstRows(rows) {
  const shown = [];
  let left = LIMIT;
  for (const row of rows) {
    if (!left) break;
    const colors = row.colors.subarray(0, left);
    left -= colors.length;
    shown.push({ ...row, colors });
  }
  return shown;
}
/** What to say under such a preview. */
export const firstRowsNote = rows => (slots(rows) > LIMIT ? `Showing the first ${LIMIT} colors. ` : '');

/**
 * The Order menu and the swatch preview under it. `changed(rows)` gets the rows in the order on screen each time they
 * change, and null while a large palette is being sorted.
 * `show(rows, { start, edited })` gives it new colors. `start` is the order to begin with, and `edited` keeps a custom
 * order because the same set only gained or lost some swatches. `hide()` also stops the sorting.
 */
export function arrangeSwatches(host, esc, changed) {
  host.className = 'pal-arrange';
  host.hidden = true;
  host.innerHTML = `<div class="pal-line"><p></p><label>Order<select>
      <option value="found">As found</option><option value="color">By color</option><option value="custom">Custom</option></select></label></div>
    <div class="pal-rows"></div><p class="pal-hint"></p><span class="pal-spoken" role="status"></span>`;
  const [count, hint] = host.querySelectorAll('p');
  const menu = host.querySelector('select'),
    box = host.querySelector('.pal-rows'),
    spoken = host.querySelector('.pal-spoken');
  const line = document.createElement('div'),
    ghost = document.createElement('div');
  line.className = 'pal-drop';
  ghost.className = 'pal-ghost';
  let source = [],
    rows = [],
    start,
    chosen = 'found',
    stopSorting,
    drag;

  function draw() {
    finish();
    const size = total(rows),
      shown = firstRows(rows),
      tab = menu.value === 'custom' ? 0 : -1;
    box.style.setProperty('--columns', Math.max(20, ...shown.map(row => Math.min(26, row.colors.length))));
    box.innerHTML = shown
      .map(
        (row, i) =>
          `<div class="pal-group" data-row="${i}">` +
          (row.name ? `<strong>${esc(row.name)}</strong>` : '') +
          (rows.length > 1
            ? `<span class="pal-grip" data-grip="${i}" role="button" tabindex="${tab}" title="Drag to move this row" aria-label="${esc('Row ' + (i + 1) + (row.name ? ', ' + row.name : ''))}">⠿</span>`
            : '') +
          `<div class="${row.base < 0 ? 'pal-loose' : 'pal-row'}">` +
          Array.from(row.colors, (v, j) => {
            const title = (row.labels?.[j] ? row.labels[j] + ' ' : '') + swatchName(v) + (row.base === j ? ' (original)' : '');
            return `<span data-at="${i},${j}" role="button" tabindex="${tab}" title="${esc(title)}" aria-label="${esc(title)}" ${v === EMPTY ? 'class="pal-slot"' : `style="background:${hex(v)}"`}>${row.base === j ? '●' : ''}</span>`;
          }).join('') +
          '</div></div>'
      )
      .join('');
    count.textContent = size.toLocaleString() + (size === 1 ? ' color' : ' colors');
    hint.textContent =
      firstRowsNote(rows) +
      (slots(rows) > 1 ? 'Drag a swatch' + (rows.length > 1 ? ' or a row handle' : '') + ' to move it.' : '');
    spoken.textContent = '';
    host.hidden = !slots(rows);
  }
  function publish() {
    draw();
    changed(rows);
  }
  // Put the source in the chosen order and show it.
  function order() {
    rows = source;
    if (menu.value !== 'color') return publish();
    draw();
    box.replaceChildren();
    hint.textContent = spoken.textContent = 'Sorting colors…';
    changed(null);
    stopSorting = sortPalette(
      source,
      value => {
        rows = value;
        publish();
      },
      error => {
        hint.textContent = spoken.textContent = error.message;
      }
    );
  }
  menu.onchange = () => {
    stopSorting?.();
    if (menu.value === 'custom') return publish();
    chosen = menu.value;
    order();
  };
  // The dialog rebuilds its colors on input. Changing the order must not.
  menu.oninput = e => e.stopPropagation();

  // Put a swatch or a row in another one's place and keep it focused.
  function move(from, to, speak) {
    let focus;
    if (from.length === 1) {
      rows = rows.slice();
      rows.splice(to[0], 0, rows.splice(from[0], 1)[0]);
      focus = `[data-grip="${to[0]}"]`;
    } else {
      const emptied = rows[from[0]].colors.length === 1 && from[0] !== to[0];
      rows = moveSwatch(rows, from, to);
      to = [to[0] - (emptied && from[0] < to[0] ? 1 : 0), to[1]];
      focus = `[data-at="${to}"]`;
    }
    const top = box.scrollTop;
    menu.value = 'custom';
    publish();
    box.scrollTop = top;
    const item = box.querySelector(focus);
    item?.focus({ preventScroll: !speak });
    if (!item || !speak) return;
    item.scrollIntoView({ block: 'nearest' });
    spoken.textContent =
      to.length === 1
        ? `Row ${to[0] + 1} of ${rows.length}`
        : `${swatchName(rows[to[0]].colors[to[1]])}, ${to[1] + 1} of ${rows[to[0]].colors.length}` +
          (rows.length > 1 ? `, row ${to[0] + 1} of ${rows.length}` : '');
  }

  const position = item => (item.dataset.at || item.dataset.grip).split(',').map(Number);
  const span = (value, low, high) => Math.max(0, low - value, value - high);

  // Where a drop at this point lands, and the edge that shows it.
  function landing(x, y) {
    // The dialog can scroll part of the swatches out of sight. Nothing lands there.
    for (const area of [box, host.closest('.dialog-content')]) {
      const edge = area.getBoundingClientRect();
      if (x < edge.left || x > edge.right || y < edge.top || y > edge.bottom) return null;
    }
    const from = drag.from;
    const groups = [...box.querySelectorAll('.pal-group')].map(node => ({ node, rect: node.getBoundingClientRect() }));
    const { node } = groups.reduce((a, b) => (span(y, b.rect.top, b.rect.bottom) < span(y, a.rect.top, a.rect.bottom) ? b : a));
    const row = Number(node.dataset.row);
    if (from.length === 1) {
      const rect = node.getBoundingClientRect(),
        after = from[0] < row;
      return { to: [row], same: from[0] === row, rect: { left: rect.left, width: rect.width, top: (after ? rect.bottom + 4 : rect.top - 4) - 1, height: 3 } };
    }
    const cells = [...node.querySelectorAll('[data-at]')].map(cell => cell.getBoundingClientRect());
    const near = Math.min(...cells.map(r => span(y, r.top, r.bottom)));
    const band = cells.map((r, i) => ({ r, i })).filter(({ r }) => span(y, r.top, r.bottom) === near);
    const { r, i } = band.reduce((a, b) => (span(x, b.r.left, b.r.right) < span(x, a.r.left, a.r.right) ? b : a));
    const own = from[0] === row,
      last = i === cells.length - 1 && x > r.right - r.width * (own ? 0 : 0.5);
    const after = own ? from[1] < i : last;
    return {
      to: [row, own ? i : i + (last ? 1 : 0)],
      same: own && from[1] === i,
      rect: { left: (after ? r.right + 1.5 : r.left - 1.5) - 1.5, width: 3, top: r.top - 2, height: r.height + 4 },
    };
  }
  function aim() {
    const { x, y } = drag;
    ghost.style.transform = `translate(${x + 10}px, ${y + 10}px)`;
    drag.drop = landing(x, y);
    const rect = drag.drop && !drag.drop.same && drag.drop.rect;
    line.hidden = !rect;
    if (!rect) return;
    const edge = box.getBoundingClientRect();
    line.style.left = rect.left - edge.left + box.scrollLeft + 'px';
    line.style.top = rect.top - edge.top + box.scrollTop + 'px';
    line.style.width = rect.width + 'px';
    line.style.height = rect.height + 'px';
  }
  // Scroll the swatches, or the dialog when it is the one that scrolls, while the pointer rests near an edge.
  function scroll() {
    if (!drag?.moving) return;
    for (const area of [box, host.closest('.dialog-content')]) {
      if (area.scrollHeight <= area.clientHeight + 1) continue;
      const { top, bottom } = area.getBoundingClientRect(),
        step = drag.y < top + 28 ? -8 : drag.y > bottom - 28 ? 8 : 0,
        before = area.scrollTop;
      area.scrollTop += step;
      if (area.scrollTop === before) continue;
      aim();
      break;
    }
    drag.frame = requestAnimationFrame(scroll);
  }
  function finish() {
    if (!drag) return;
    const { item, pointer, frame } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    line.remove();
    ghost.remove();
    item.classList.remove('moving');
    box.classList.remove('dragging');
    if (item.hasPointerCapture?.(pointer)) item.releasePointerCapture(pointer);
    removeEventListener('keydown', escape, true);
    removeEventListener('blur', finish);
  }
  // Escape stops the drag. The dialog stays open.
  function escape(e) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish();
  }
  box.onpointerdown = e => {
    const item = e.target.closest('[data-at], [data-grip]');
    if (!item || drag || e.button !== 0 || !e.isPrimary) return;
    drag = { item, pointer: e.pointerId, from: position(item), left: e.clientX, top: e.clientY };
    item.setPointerCapture(e.pointerId);
    addEventListener('keydown', escape, true);
    addEventListener('blur', finish);
  };
  box.onpointermove = e => {
    if (!drag || e.pointerId !== drag.pointer) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.moving) {
      if (Math.hypot(e.clientX - drag.left, e.clientY - drag.top) < 5) return;
      drag.moving = true;
      const whole = drag.from.length === 1 && rows[drag.from[0]];
      ghost.style.background = whole ? '' : drag.item.style.background;
      ghost.replaceChildren(
        ...Array.from(whole ? whole.colors.subarray(0, 12) : [], v => {
          const chip = document.createElement('i');
          if (v !== EMPTY) chip.style.background = hex(v);
          return chip;
        })
      );
      drag.item.classList.add('moving');
      box.classList.add('dragging');
      box.append(line);
      host.append(ghost);
      drag.frame = requestAnimationFrame(scroll);
    }
    aim();
  };
  box.onpointerup = e => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { from, moving, drop } = drag;
    finish();
    if (moving && drop && !drop.same) move(from, drop.to);
  };
  box.onpointercancel = box.onlostpointercapture = e => {
    if (drag && e.pointerId === drag.pointer) finish();
  };

  box.onkeydown = e => {
    const item = e.target.closest('[data-at], [data-grip]'),
      back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    if (!item || drag || e.ctrlKey || e.metaKey || e.altKey || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const from = position(item),
      step = back ? -1 : 1,
      [i, j] = from;
    const shown = at => box.querySelector(`[data-at="${at}"]`);
    let to;
    if (from.length === 1) {
      if (shown([i + step, 0])) to = [i + step];
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (shown([i, j + step])) to = [i, j + step];
      else if (j + step === (back ? -1 : rows[i].colors.length) && shown([i + step, 0])) to = [i + step, back ? rows[i - 1].colors.length : 0];
    } else {
      const here = item.getBoundingClientRect();
      const cells = [...box.querySelectorAll('[data-at]')]
        .map(cell => ({ cell, r: cell.getBoundingClientRect() }))
        .filter(({ r }) => (r.top - here.top) * step > 1)
        .sort((a, b) => Math.abs(a.r.top - here.top) - Math.abs(b.r.top - here.top) || Math.abs(a.r.left - here.left) - Math.abs(b.r.left - here.left));
      if (cells.length) to = position(cells[0].cell);
    }
    if (to) move(from, to, true);
  };

  return {
    show(next, { start: first = 'found', edited = false } = {}) {
      stopSorting?.();
      source = next;
      if (first !== start) {
        start = chosen = first;
        menu.value = chosen;
      }
      if (menu.value === 'custom' && edited) {
        rows = keepOrder(rows, source);
        return publish();
      }
      menu.value = chosen;
      order();
    },
    hide() {
      stopSorting?.();
      finish();
      host.hidden = true;
    },
  };
}
