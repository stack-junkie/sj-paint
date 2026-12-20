function validateMetrics(value) {
  if (!value || !['width', 'height'].every(axis => Number.isSafeInteger(value[axis]) && value[axis] > 0 && value[axis] <= 0x7fffffff)) {
    throw new Error('The primary display dimensions could not be read.');
  }
  return { width: value.width, height: value.height };
}

// Display.size is in DIPs, rounded up from the physical size (Chromium encloses
// the physical rect), so the physical size is the largest whole number of pixels
// that still rounds up to it. screen.dipToScreenRect rounds the other way and
// returns 2561x1601 for a 2560x1600 display at 150%.
function physicalExtent(dip, scale) {
  return Math.floor(dip * scale + 1e-6);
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
  return { load, active: false, cancel: () => Promise.resolve() };
}

module.exports = { createDisplayMetrics, validateMetrics };
