/* The browser tests' `test`: its page starts on a device that already has the 5 presets, as an existing user's does,
   so the tests can open and play them. A new install starts with none (issue 303): a test of the first run sets
   test.use({ presets: false }). Only when the device has no routines stored yet, so a reload keeps what's there, and
   only once the page is parsed (readyState interactive, just before the app's module scripts run), so routines a test
   stores in its own init script come first. */
import { test as base, expect } from '@playwright/test';
import { PRESETS } from '../../core/routine.js';

export const test = base.extend({
  presets: [true, { option: true }],
  page: async ({ page, presets }, use) => {
    if (presets)
      await page.addInitScript(
        (list) =>
          document.addEventListener('readystatechange', () => {
            if (document.readyState === 'interactive' && localStorage.getItem('rf2_routines') === null)
              localStorage.setItem('rf2_routines', JSON.stringify(list));
          }),
        PRESETS().map((r) => ({ ...r, upd: 0 })),
      );
    await use(page);
  },
});
export { expect };
