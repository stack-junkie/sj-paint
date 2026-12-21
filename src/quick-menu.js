// The quick menu: a circle at the pointer with favorite brushes, recent colors, zoom and view commands. Its buttons carry the same
// data-command and data-color as the other menus and swatches, so the app runs a choice the way it does there. While it is open a
// clear layer over the whole window takes every press, so nothing under it paints, pans or is chosen.
import './quick-menu.css';
import { clamp } from './math.js';
import { icon } from './icons.js';

/** How many brushes and recent colors fit in the circle. */
export const QUICK_BRUSHES = 8, QUICK_COLORS = 8;
// The space kept to the sides of the window, in CSS pixels.
const MARGIN = 8;
// The outer ring has 15 places: the brushes over the top and the commands under them, both from left to right.
const STEP = 360 / 15, brushAngle = index => -90 + (index - 3.5) * STEP, commandAngle = index => 90 - (index - 3) * STEP, colorAngle = index => -90 + index * 45;
const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const CAPTIONS = { favorites: 'Favorite brushes', recent: 'Recent brushes', none: 'Star a brush in the Brush library to keep it here' };

// How far aside an arrow key may go for each pixel it goes ahead.
const SPREAD = 3.5;
/** The place an arrow key goes to from `from`: the closest one that way, where a step aside counts double. -1 when there is none. */
function placeToward(places, from, [dx, dy]) {
  let best = -1, least = Infinity;
  places.forEach(([x, y], index) => {
    const along = (x - from[0]) * dx + (y - from[1]) * dy, aside = Math.abs((x - from[0]) * dy) + Math.abs((y - from[1]) * dx);
    if (along > 1 && aside <= along * SPREAD && along + 2 * aside < least) { best = index; least = along + 2 * aside; }
  });
  return best;
}

/**
 * `content()` gives what to show: { brushes, source, brush, colors, commands }. `source` is favorites, recent or none, `brush` the id in
 * use or null, and a command is { command, label, icon or text, checked }. `previews` draws the strokes, see brush-previews.js.
 * The menu opens at the pointer, or in the middle of `viewport` when the pointer is not in the window. `canvas` takes the keyboard
 * after it when what had it before is gone.
 */
export function createQuickMenu({ content, previews, viewport, canvas }) {
  const layer = document.createElement('div'), disc = document.createElement('div'), caption = document.createElement('span');
  layer.id = 'quick-menu';
  disc.className = 'quick-disc'; disc.tabIndex = -1; disc.setAttribute('role', 'menu'); disc.setAttribute('aria-label', 'Quick menu');
  caption.className = 'quick-caption'; caption.setAttribute('aria-hidden', 'true');
  layer.append(disc);
  // A brush keeps its button, so a stroke that was drawn is there at once the next time.
  const brushButtons = new WeakMap();
  let pointer = null, place = null, before = null, heading = '';

  for (const type of ['pointermove', 'pointerdown']) window.addEventListener(type, event => { pointer = [event.clientX, event.clientY]; }, true);
  document.documentElement.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') pointer = null; });

  const isOpen = () => layer.isConnected;
  const buttons = () => [...disc.querySelectorAll('button')];
  const middleOf = element => { const box = element.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; };

  function button(name, inside) {
    const made = document.createElement('button');
    made.type = 'button'; made.innerHTML = inside; made.setAttribute('aria-label', name);
    return made;
  }
  function brushButton(brush, current) {
    let made = brushButtons.get(brush);
    if (!made) {
      made = button(brush.label, '<canvas width="0" height="0" aria-hidden="true"></canvas>');
      made.dataset.command = 'sjbrush:' + brush.id; made.setAttribute('role', 'menuitemradio');
      brushButtons.set(brush, made);
    }
    made.setAttribute('aria-checked', String(brush.id === current));
    return made;
  }
  function colorButton(color) {
    const made = button(`Recent color ${color}`, '');
    made.dataset.color = color; made.setAttribute('role', 'menuitem'); made.style.background = color;
    made.title = `${color} (right-click or Shift+click for Color 2)`;
    return made;
  }
  function commandButton({ command, label, icon: glyph, text, checked }) {
    const made = button(label, text ?? icon(glyph, 20));
    made.dataset.command = command; made.setAttribute('role', checked === undefined ? 'menuitem' : 'menuitemcheckbox');
    if (checked !== undefined) made.setAttribute('aria-checked', String(checked));
    return made;
  }
  /** One ring or part of it. Places with nothing in them show as empty. */
  function ring(kind, name, items, count, angle) {
    const group = document.createElement('div');
    group.className = `quick-${kind}`; group.setAttribute('role', 'group'); group.setAttribute('aria-label', name);
    for (let index = 0; index < count; index++) {
      const item = items[index] ?? Object.assign(document.createElement('span'), { className: 'quick-empty' });
      item.style.setProperty('--angle', `${angle(index)}deg`);
      group.append(item);
    }
    return group;
  }
  function draw() {
    const { brushes, source, brush, colors, commands } = content();
    const center = document.createElement('div'), badge = document.createElement('span');
    center.className = 'quick-center'; badge.className = 'sj-badge'; badge.textContent = 'SJ'; badge.setAttribute('aria-hidden', 'true');
    center.append(badge, caption);
    disc.replaceChildren(
      ring('brushes', CAPTIONS[source], brushes.map(item => brushButton(item, brush)), QUICK_BRUSHES, brushAngle),
      ring('colors', 'Recent colors', colors.slice(0, QUICK_COLORS).map(colorButton), QUICK_COLORS, colorAngle),
      ring('commands', 'Zoom and view', commands.map(commandButton), commands.length, commandAngle), center);
    heading = CAPTIONS[source]; name(null);
    return brushes;
  }
  /** The middle names the item under the pointer or with the keyboard, which have no words of their own. */
  function name(target) {
    const item = target?.closest?.('button') ?? document.activeElement?.closest?.('#quick-menu button');
    caption.textContent = item?.getAttribute('aria-label').replace('Recent color ', '') ?? heading;
  }
  function settle() {
    const half = disc.offsetWidth / 2, at = [innerWidth, innerHeight].map((size, axis) => clamp(place[axis], MARGIN + half, Math.max(MARGIN + half, size - MARGIN - half)));
    Object.assign(disc.style, { left: `${at[0] - half}px`, top: `${at[1] - half}px` });
  }

  function open() {
    if (isOpen()) return;
    place = pointer ?? middleOf(viewport); before = document.activeElement;
    const brushes = draw();
    document.body.append(layer);
    settle();
    previews.show(disc, brushes.map(brush => [brushButtons.get(brush).querySelector('canvas'), brush]));
    disc.focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen()) return;
    const inside = layer.contains(document.activeElement);
    layer.remove();
    if (inside) (before?.isConnected && before !== document.body && before.getClientRects().length ? before : canvas).focus({ preventScroll: true });
    before = null;
  }

  /** True when the menu used the key. */
  function keydown(event) {
    const { key } = event;
    if (key === 'Escape') { event.preventDefault(); close(); return true; }
    // The button with the keyboard takes these itself. The key that opened the menu can still be down.
    if (key === 'Enter' || key === ' ') { if (event.repeat || event.target === disc) event.preventDefault(); return true; }
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const all = buttons(), index = all.indexOf(document.activeElement);
    let next;
    if (key === 'Tab') next = index < 0 ? (event.shiftKey ? all.length - 1 : 0) : (index + (event.shiftKey ? all.length - 1 : 1)) % all.length;
    else if (key === 'Home') next = 0;
    else if (key === 'End') next = all.length - 1;
    else if (key in ARROWS) next = placeToward(all.map(middleOf), middleOf(all[index] ?? disc), ARROWS[key]);
    else return false;
    event.preventDefault();
    all[next]?.focus({ preventScroll: true });
    return true;
  }

  // A press outside closes the menu. mousedown also comes while another mouse button is down, when there is no pointerdown.
  layer.addEventListener('mousedown', event => { if (!disc.contains(event.target) && event.button < 2) { event.preventDefault(); close(); } });
  // The right button gives its context menu on the press or on the release, so the layer waits for that and no other menu opens.
  layer.addEventListener('contextmenu', event => { event.preventDefault(); if (!disc.contains(event.target) || event.target.closest('[data-color]')) close(); });
  // The app runs the choice after this, when the event reaches the document.
  disc.addEventListener('click', event => { if (event.target.closest('button')) close(); });
  disc.addEventListener('pointerover', event => name(event.target));
  disc.addEventListener('pointerleave', () => name(null));
  disc.addEventListener('focusin', event => name(event.target));
  window.addEventListener('resize', () => { if (isOpen()) settle(); });

  return { isOpen, open, close, keydown };
}
