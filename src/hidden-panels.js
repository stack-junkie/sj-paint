// Hide panels: one command takes the ribbon, bars, panels and status bar off the screen and leaves the canvas. Nothing is
// closed, moved or resized. The same command, Escape, or a small button on the canvas puts them back as they were.

export const PANELS_BUTTON_KEY = 'sj-panels-button';
/** Sent on `document` when the panels hide or return, with `detail.hidden`. Panel layout waits for it before it measures. */
export const PANELS_EVENT = 'panelsvisibility';

/** Whether the small return button shows while the panels are hidden. On unless the setting turned it off. */
export function loadPanelsButton(storage = localStorage) {
  try { return storage.getItem(PANELS_BUTTON_KEY) !== 'off'; } catch { return true; }
}
/** Store the setting. False when storage refused it. */
export function savePanelsButton(on, storage = localStorage) {
  try {
    if (on) storage.removeItem(PANELS_BUTTON_KEY); else storage.setItem(PANELS_BUTTON_KEY, 'off');
    return true;
  } catch { return false; }
}

/** Escape returns the panels only when it has no other job: a stroke, text, a shape or a selection to drop come first. */
export const escapeShowsPanels = ({ hidden, drawing, selection }) => hidden && !drawing && !selection;

/** Where the picture scrolls to when the panels return: where it was before they hid, unless the user scrolled while they were hidden. */
export function scrollAfterShow(before, whileHidden, now) {
  return now[0] === whileHidden[0] && now[1] === whileHidden[1] ? before : now;
}

/**
 * `viewport` is the scrolling area of the picture and `focus` takes the keyboard when the control that had it goes out of sight.
 * While `busy()` is true the panels neither hide nor return.
 * The hidden state is never stored: the app starts with its panels showing.
 */
export function createHiddenPanels({ viewport, focus, icon, busy = () => false }) {
  const body = document.body;
  let hidden = false, wantButton = loadPanelsButton(), before = [0, 0], whileHidden = [0, 0];
  const button = document.createElement('button');
  button.type = 'button'; button.id = 'show-panels'; button.hidden = true;
  button.title = 'Show panels'; button.setAttribute('aria-label', 'Show panels');
  button.innerHTML = icon('show-panels', 16);
  document.body.append(button);
  const draw = () => { button.hidden = !(hidden && wantButton); };

  function set(next) {
    // The picture must not move under a stroke, drag or pan that is going on.
    if (next === hidden || busy()) return;
    const scroll = () => [viewport.scrollLeft, viewport.scrollTop];
    const here = scroll();
    hidden = next;
    body.classList.toggle('panels-hidden', hidden);
    document.dispatchEvent(new CustomEvent(PANELS_EVENT, { detail: { hidden } }));
    // The picture keeps its scroll and zoom. The area it scrolls in changes size, so put the scroll back and let the browser limit it.
    if (hidden) {
      before = here;
      [viewport.scrollLeft, viewport.scrollTop] = here;
      whileHidden = scroll();
    } else {
      [viewport.scrollLeft, viewport.scrollTop] = scrollAfterShow(before, whileHidden, here);
    }
    draw();
    // A control that went out of sight cannot keep the keyboard.
    const active = document.activeElement;
    if (active && active !== body && !active.getClientRects().length) focus.focus({ preventScroll: true });
  }
  button.onclick = () => set(false);
  return {
    hidden: () => hidden,
    button: () => wantButton,
    toggle: () => set(!hidden),
    show: () => set(false),
    setButton(on) { wantButton = on; draw(); }
  };
}
