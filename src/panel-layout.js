import { PANELS_EVENT } from './hidden-panels.js';
import { additionalPanes, panelId, panes } from './panes.js';
const storageKey = 'sj-panel-layout';
const edges = ['left', 'right', 'top', 'bottom'];
const horizontal = side => side === 'top' || side === 'bottom';
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const number = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const rect = el => el.getBoundingClientRect();
// While the panels are hidden they have no size, so nothing is measured, saved or fitted until they return.
const concealed = () => document.body.classList.contains('panels-hidden');

export function nearEdge(x, y, bounds) {
  const gaps = [x - bounds.left, bounds.right - x, y - bounds.top, bounds.bottom - y];
  const closest = Math.min(...gaps);
  return closest <= 28 ? edges[gaps.indexOf(closest)] : 'float';
}

export function splitSizes(a, b, delta, minimum) {
  const total = a + b,
    min = Math.min(total / 2, minimum);
  const first = clamp(a + delta, min, total - min);
  return [first, total - first];
}

function defaults() {
  const pane = (order, w, h) => ({ dock: 'right', floating: false, order, weight: 1, x: null, y: 16 + order * 28, w, h });
  return {
    sizes: {},
    ...Object.fromEntries(additionalPanes.map(([id], i) => [id, {
      ...pane(i + 4, 286, 360),
      dock: ['brushes','brush-settings','tool-options','favorites'].includes(id) ? 'left' : 'right',
    }])),
    layers: pane(0, 260, 410),
    builder: pane(1, 308, 450),
    history: pane(-1, 260, 300),
    swatches: { ...pane(1, 234, 226), floating: true },
    reference: { ...pane(3, 300, 280), floating: true },
  };
}

function readLayout() {
  const data = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return data;
    for (const side of edges) if (Number.isFinite(saved.sizes?.[side])) data.sizes[side] = saved.sizes[side];
    for (const key of ['layers', 'builder', 'history', 'swatches', 'reference', ...additionalPanes.map(([id]) => id)]) {
      const p = data[key],
        item = saved[key];
      if (!item || !edges.includes(item.dock)) continue;
      p.dock = item.dock;
      p.collapsed = item.collapsed === true;
      p.open = item.open === true;
      p.floating = item.floating === true;
      for (const k of ['x', 'y', 'w', 'h', 'order']) p[k] = number(item[k], p[k]);
      p.weight = clamp(number(item.weight, 1), 0.01, 100);
    }
    for (const key of ['compact', 'paletteOpen', 'layersOpen', 'historyOpen', 'referenceOpen']) data[key] = saved[key] === true;
  } catch {}
  return data;
}

// Panels stay in the editor window. Each edge has a shared depth control,
// and each adjacent pair shares a divider. Floating bounds are independent.
export function panelLayout(palette, state) {
  const workspace = document.querySelector('.workspace'),
    viewport = workspace.querySelector('#viewport');
  const layers = document.querySelector('#layers-panel'),
    history = document.querySelector('#history-panel'),
    reference = document.querySelector('#reference-panel');
  const position = palette.querySelector('#pal-position');
  const extras = additionalPanes.map(([id]) => document.getElementById(panelId(id)));
  const panels = [layers, palette, history, reference, ...extras],
    docks = {};
  let data = readLayout(),
    compact = false,
    active;
  const key = p => p === palette ? (compact ? 'swatches' : 'builder') : p.id.replace(/-panel$/, '');
  const config = p => data[key(p)];
  const name = p => p === layers ? 'Layers' : p === palette ? 'SJ Palette' : panes.find(([id]) => id === key(p))[1];
  const expanded = p => !config(p).collapsed;
  const members = side =>
    panels
      .filter(p => !p.hidden && !config(p).floating && config(p).dock === side)
      .sort((a, b) => config(a).order - config(b).order);
  // Flexbox hands out only part of the dock when the grow factors add up to less than 1,
  // which a panel left alone after a divider drag would. Weights are at least 0.01.
  const grow = p => (p.style.flexGrow = config(p).weight * 100);
  const save = () => {
    try {
      for (const p of extras) config(p).open = !p.hidden;
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          ...data,
          compact,
          paletteOpen: !palette.hidden,
          layersOpen: !layers.hidden,
          historyOpen: !history.hidden,
          referenceOpen: !reference.hidden,
        })
      );
    } catch {}
  };
  const ghost = document.createElement('div');
  ghost.id = 'panel-preview';
  ghost.hidden = true;
  document.body.append(ghost);
  for (const side of edges) {
    const dock = (docks[side] = document.createElement('div'));
    dock.className = 'pane-dock';
    dock.dataset.dock = side;
    dock.hidden = true;
    if (side === 'top') workspace.before(dock);
    else if (side === 'bottom') workspace.after(dock);
    else if (side === 'left') viewport.before(dock);
    else viewport.after(dock);
  }
  const depth = side =>
    data.sizes[side] ??
    (horizontal(side)
      ? compact && members(side).length === 1 && members(side)[0] === palette
        ? 108
        : 210
      : Math.max(...members(side).map(p => (p === palette ? (compact ? 234 : 296) : p === layers ? 238 : p === history ? 244 : 274)), 180));

  function floatBox(p) {
    const b = rect(workspace),
      c = config(p);
    const width = clamp(c.w, p === history || p === reference ? 180 : p === layers || compact ? 222 : 274, b.width);
    const height = c.collapsed ? 40 : clamp(c.h, 132, b.height);
    return {
      width,
      height,
      left: b.left + clamp(c.x ?? b.width - width - 14, 0, b.width - width),
      top: b.top + clamp(c.y, 0, b.height - height),
    };
  }
  function bounds(el, box) {
    for (const k of ['left', 'top', 'width', 'height']) el.style[k] = box[k] + 'px';
  }
  function fit() {
    if (concealed()) return;
    // Reserve canvas space even when opposite edges are occupied.
    const available = workspace.offsetHeight + docks.top.offsetHeight + docks.bottom.offsetHeight;
    for (const side of edges) {
      const dock = docks[side];
      if (dock.hidden) continue;
      const row = horizontal(side);
      const opposite = docks[{ left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[side]];
      const limit = row
        ? (available - 115) / (opposite.hidden ? 1 : 2)
        : (workspace.clientWidth - 205) / (opposite.hidden ? 1 : 2);
      dock.style[row ? 'height' : 'width'] = clamp(depth(side), row ? 86 : 182, Math.max(row ? 86 : 182, limit)) + 'px';
    }
    for (const p of panels) if (!p.hidden && config(p).floating) bounds(p, floatBox(p));
  }

  function begin(e, move, finish) {
    if (active || e.button !== 0) return;
    e.preventDefault();
    const anchor = e.currentTarget,
      id = e.pointerId;
    anchor.setPointerCapture(id);
    const end = commit => {
      active = null;
      anchor.onpointermove = anchor.onpointerup = anchor.onpointercancel = anchor.onlostpointercapture = null;
      if (anchor.hasPointerCapture(id)) anchor.releasePointerCapture(id);
      ghost.hidden = true;
      finish(commit);
    };
    active = () => end(false);
    anchor.onpointermove = event => {
      if (event.pointerId === id) move(event);
    };
    anchor.onpointerup = event => {
      if (event.pointerId === id) end(true);
    };
    anchor.onpointercancel = anchor.onlostpointercapture = () => end(false);
  }
  document.addEventListener(
    'keydown',
    e => {
      if (active && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        active();
      }
    },
    true
  );

  function divider(vertical, label, resize) {
    const bar = document.createElement('div');
    bar.className = 'pane-split';
    bar.tabIndex = 0;
    bar.title = label;
    bar.setAttribute('role', 'separator');
    bar.setAttribute('aria-label', label);
    bar.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
    const axis = vertical ? 'clientX' : 'clientY';
    bar.onpointerdown = e => {
      const adjust = resize();
      begin(
        e,
        event => adjust(event[axis] - e[axis]),
        commit => {
          if (!commit) adjust(0);
          save();
        }
      );
    };
    bar.onkeydown = e => {
      const direction = vertical ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
      if (!direction[e.key]) return;
      e.preventDefault();
      e.stopPropagation();
      resize()(direction[e.key] * 10);
      save();
    };
    return bar;
  }
  function split(a, b, row) {
    const prop = row ? 'width' : 'height',
      sum = config(a).weight + config(b).weight;
    const first = rect(a)[prop],
      second = rect(b)[prop];
    return delta => {
      const sizes = splitSizes(first, second, delta, row ? 174 : 90);
      [a, b].forEach((p, i) => {
        config(p).weight = (sizes[i] * sum) / Math.max(1, first + second);
        grow(p);
      });
    };
  }
  function arrange() {
    for (const dock of Object.values(docks)) dock.querySelectorAll('.pane-split').forEach(el => el.remove());
    if (compact) {
      position.value = palette.dataset.side = config(palette).floating ? 'float' : config(palette).dock;
    } else delete palette.dataset.side;
    for (const p of panels) {
      const c = config(p),
        button = p.querySelector('.pane-toggle');
      const fold = p.querySelector('.pane-fold');
      fold.title = (c.collapsed ? 'Expand ' : 'Collapse ') + name(p);
      fold.setAttribute('aria-label', fold.title);
      fold.setAttribute('aria-expanded', String(expanded(p)));
      p.classList.toggle('collapsed-pane', !expanded(p));
      if (c.collapsed) p.scrollTop = 0;
      p.classList.toggle('floating-pane', c.floating);
      const trigger = document.querySelector(p === layers ? '.layers-group button' : '[data-pane="' + (p === palette ? p.id : key(p)) + '"]');
      trigger.setAttribute('aria-pressed', String(!p.hidden));
      button.title = c.floating ? 'Dock ' + name(p) + ' at ' + c.dock : 'Float ' + name(p);
      button.setAttribute('aria-label', button.title);
      button.textContent = c.floating ? '↙' : '↗';
      if (p.hidden || c.floating) {
        if (p.parentElement !== workspace) workspace.append(p);
      } else {
        for (const k of ['top', 'left', 'width', 'height']) p.style[k] = '';
        grow(p);
      }
    }
    for (const side of edges) {
      const dock = docks[side],
        items = members(side),
        row = horizontal(side);
      dock.hidden = !items.length;
      if (!items.length) continue;
      const reverse = side === 'right' || side === 'bottom';
      const edge = divider(!row, 'Resize ' + side + ' dock', () => {
        const initial = rect(dock)[row ? 'height' : 'width'];
        return delta => {
          data.sizes[side] = initial + delta * (reverse ? -1 : 1);
          fit();
        };
      });
      edge.classList.add('pane-depth');
      dock.append(edge);
      dock.classList.toggle('all-collapsed', items.every(p => !expanded(p)));
      let previous;
      items.forEach(p => {
        if (expanded(p)) {
          const first = previous;
          if (first) dock.append(divider(row, 'Resize ' + name(first) + ' and ' + name(p), () => split(first, p, row)));
          previous = p;
        }
        dock.append(p);
      });
    }
    fit();
  }

  function place(p, side, index) {
    const c = config(p);
    c.floating = side === 'float';
    if (!c.floating) {
      if (index != null || side !== c.dock) {
        const items = members(side).filter(item => item !== p);
        items.splice(index ?? items.length, 0, p);
        items.forEach((item, i) => (config(item).order = i));
      }
      c.dock = side;
    }
    arrange();
    save();
    if (c.floating) raise(p);
  }
  function raise(p) {
    for (const item of panels) item.classList.toggle('pane-front', p === item);
  }
  function dropPoint(p, e, dx, dy) {
    const b = rect(workspace),
      x = e.clientX,
      y = e.clientY;
    if (!e.ctrlKey && !e.metaKey) {
      for (const side of edges) {
        const dock = docks[side],
          box = rect(dock);
        if (dock.hidden || x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
        const row = horizontal(side),
          items = members(side).filter(item => item !== p);
        const before = items.find(item => {
          const r = rect(item);
          return row ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
        });
        const index = before ? items.indexOf(before) : items.length;
        const size = (row ? box.width : box.height) / (items.length + 1);
        return {
          side,
          index,
          box: {
            left: box.left + (row ? index * size : 0),
            top: box.top + (row ? 0 : index * size),
            width: row ? size : box.width,
            height: row ? box.height : size,
          },
        };
      }
      const side = nearEdge(x, y, b);
      if (side !== 'float') {
        const row = horizontal(side),
          size = Math.max(80, Math.min(depth(side), (row ? b.height : b.width) / 2));
        return {
          side,
          box: {
            left: side === 'right' ? b.right - size : b.left,
            top: side === 'bottom' ? b.bottom - size : b.top,
            width: row ? b.width : size,
            height: row ? size : b.height,
          },
        };
      }
    }
    const box = floatBox(p);
    box.left = clamp(x - Math.min(dx, box.width - 38), b.left, b.right - box.width);
    box.top = clamp(y - dy, b.top, b.bottom - box.height);
    return { side: 'float', box };
  }
  function movePane(p, e) {
    if (e.target.closest('button,select')) return;
    const origin = rect(p),
      dx = e.clientX - origin.left,
      dy = e.clientY - origin.top;
    let drop;
    begin(
      e,
      event => {
        if (!drop && Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 4) return;
        drop = dropPoint(p, event, dx, dy);
        ghost.hidden = false;
        ghost.textContent = drop.side === 'float' ? 'Float' : 'Dock ' + drop.side;
        bounds(ghost, drop.box);
      },
      commit => {
        if (!commit || !drop) return;
        if (drop.side === 'float') {
          const b = rect(workspace);
          config(p).x = drop.box.left - b.left;
          config(p).y = drop.box.top - b.top;
        }
        place(p, drop.side, drop.index);
      }
    );
  }
  for (const p of panels) {
    const handle = p.querySelector('.panel-title');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pane-toggle';
    handle.lastElementChild.before(button);
    const fold = document.createElement('button');
    fold.type = 'button';
    fold.className = 'pane-fold';
    fold.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
    handle.prepend(fold);
    fold.onclick = () => {
      config(p).collapsed = expanded(p);
      arrange();
      save();
      fold.focus({ preventScroll: true });
    };
    handle.title = 'Drag to dock or float. Hold Ctrl to keep floating. Double-click to toggle.';
    p.classList.add('workspace-pane');
    p.addEventListener(
      'pointerdown',
      () => {
        if (config(p).floating) raise(p);
      },
      true
    );
    handle.onpointerdown = e => movePane(p, e);
    const toggle = () => place(p, config(p).floating ? config(p).dock : 'float');
    button.onclick = toggle;
    handle.ondblclick = e => {
      if (!e.target.closest('button,select')) toggle();
    };
    button.onkeydown = e => {
      const side = { ArrowUp: 'top', ArrowDown: 'bottom', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
      if (!side) return;
      e.preventDefault();
      e.stopPropagation();
      place(p, side);
      button.focus();
    };
    new ResizeObserver(() => {
      if (!config(p).floating || !expanded(p) || p.hidden || concealed()) return;
      const r = rect(p),
        box = floatBox(p);
      if (Math.abs(r.width - box.width) < 1 && Math.abs(r.height - box.height) < 1) return;
      config(p).w = r.width;
      config(p).h = r.height;
      fit();
      save();
    }).observe(p);
  }
  new ResizeObserver(fit).observe(workspace);
  window.addEventListener('resize', fit);
  document.addEventListener(PANELS_EVENT, event => {
    if (event.detail.hidden) active?.();
    else fit();
  });
  position.onchange = () => place(palette, position.value);
  state.layers = !!data.layersOpen;
  layers.hidden = !state.layers;
  state.history = !!data.historyOpen;
  history.hidden = !state.history;
  reference.hidden = data.referenceOpen !== true;
  for (const p of extras) p.hidden = !config(p).open;
  arrange();
  const visibility = () => {
    arrange();
    save();
  };
  return {
    compact: () => compact,
    finish() {
      compact = true;
      visibility();
    },
    edit() {
      compact = false;
      visibility();
    },
    visibility,
    restore() {
      compact = !!data.compact;
      palette.hidden = !data.paletteOpen;
      arrange();
    },
    reset() {
      data = defaults();
      data.swatches.floating = false;
      visibility();
    },
  };
}
