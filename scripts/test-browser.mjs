import { chromium } from 'playwright-core';

/**
 * Start the headless browser of the tests. PAINT_CHROME_PATH or PAINT_CHROME_CHANNEL choose which one. PAINT_TEST_NO_GPU=1 starts it
 * without a graphics card, as in CI, where zoomed pictures and thin lines have slightly different colors.
 */
export const launchTestBrowser = (args = []) => chromium.launch({ headless: true, args: [...(process.env.PAINT_TEST_NO_GPU ? ['--disable-gpu'] : []), ...args],
  ...(process.env.PAINT_CHROME_PATH ? { executablePath: process.env.PAINT_CHROME_PATH } : { channel: process.env.PAINT_CHROME_CHANNEL || 'chrome' }) });
