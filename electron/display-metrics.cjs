function validateMetrics(value) {
  if (!value || !['width', 'height'].every(axis => Number.isSafeInteger(value[axis]) && value[axis] > 0 && value[axis] <= 0x7fffffff)) {
    throw new Error('The primary display dimensions could not be read.');
  }
  return { width: value.width, height: value.height };
}

// Chromium builds Display bounds from the physical monitor rect with
// gfx::ScaleToEnclosingRect(screen_rect, 1 / scale) in ui/display/win/screen_win.cc
// (CreateDisplayFromDisplayInfo), so the DIP size D is ceil(W / s) and W lies in
// ((D - 1) * s, D * s]. At scales above 1 that range can hold several whole
// numbers. Screen sizes are even, so take the candidate divisible by the highest
// power of two (the largest wins a tie). screen.dipToScreenRect is not used: it
// rounds the DIP size to 2561x1601 for a 2560x1600 display at 150%.
function physicalExtent(dip, scale) {
  if (!Number.isSafeInteger(dip) || dip <= 0) return 0;
  const epsilon = 1e-4;
  const low = Math.floor((dip - 1) * scale + epsilon) + 1;
  const high = Math.floor(dip * scale + epsilon);
  let best = high, bestPower = -1;
  for (let candidate = high; candidate >= low; candidate--) {
    let power = 0;
    while (candidate % (2 ** (power + 1)) === 0) power++;
    if (power > bestPower) { best = candidate; bestPower = power; }
  }
  return best;
}

function createDisplayMetrics({ platform = process.platform, getPrimaryDisplay } = {}) {
  async function load() {
    if (platform !== 'win32' && platform !== 'linux') throw new Error('Primary display dimensions are unavailable on this platform.');
    const display = getPrimaryDisplay();
    if (!Number.isFinite(display?.scaleFactor) || display.scaleFactor <= 0) throw new Error('The primary display scale could not be read.');
    const { scaleFactor } = display;
    if (platform === 'linux') {
      // Electron exposes DIP bounds, not exact native pixel extents.
      return { ...validateMetrics({ width: Math.round(display.size.width * scaleFactor), height: Math.round(display.size.height * scaleFactor) }), source: 'electron-primary-display' };
    }
    return { ...validateMetrics({ width: physicalExtent(display.size?.width, scaleFactor), height: physicalExtent(display.size?.height, scaleFactor) }), source: 'windows-primary-pixels' };
  }
  return { load };
}

module.exports = { createDisplayMetrics, validateMetrics };
