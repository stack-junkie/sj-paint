import { colorsOf } from './palette.js';

// Which colors an SJ brush draws with: the current color, a shade family, the whole palette or a picked set.
// The options of the select, in order, are paint, family, all and picked.
export function brushColorMode(mode) {
  let picked = null;
  function describe() {
    const pick = document.querySelector('#sj-brush-pick');
    if (!pick) return;
    pick.title = mode.value === 'paint' ? 'Choose an SJ brush' : 'Brush colors: ' + mode.selectedOptions[0].text;
    pick.classList.toggle('uses-palette', mode.value !== 'paint');
  }
  mode.onchange = describe;
  return {
    /** Back to the current color, forgetting any picked set. */
    reset() {
      picked = null;
      mode.value = 'paint';
    },
    /** Enable the choices that make sense for the selected row and show the picked count. */
    sync(row, hasColors) {
      mode.options[1].disabled = !(row?.base >= 0 || row?.keepRow);
      mode.options[2].disabled = !hasColors;
      mode.options[3].hidden = mode.options[3].disabled = !picked;
      mode.options[3].textContent = picked ? 'Selected colors (' + picked.length + ')' : 'Selected colors';
      if (mode.selectedOptions[0]?.disabled) mode.value = 'paint';
      describe();
    },
    /** Draw with exactly these colors. */
    use(colors) {
      picked = colors;
      mode.options[3].disabled = false;
      mode.value = 'picked';
    },
    /** A list of color lists for the brush to draw with, or null to use the current color. */
    colors(rows, selection) {
      if (mode.value === 'family' && selection) return [colorsOf(rows[selection[0]])];
      if (mode.value === 'all') return rows.map(colorsOf);
      if (mode.value === 'picked' && picked) return [picked];
      return null;
    },
  };
}
