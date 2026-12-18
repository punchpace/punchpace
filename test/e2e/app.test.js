/* Browser test: the built app loads without errors, a new routine can be made, started and stopped, and the app still
   opens offline. Catches what the core/ tests can't: a broken ui/ module, index.html, sw.js or security policy. */
import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures.js';

// New routine is on the Routines page (#207): opened from Home's All routines, unless it is open already
async function newRoutine(page) {
  if (!(await page.locator('#routines').evaluate((e) => e.classList.contains('on'))))
    await page.getByRole('button', { name: 'All routines' }).click();
  await page.locator('#routines').getByRole('button', { name: 'New routine' }).click();
}

// Every console error fails the test, CSP violations included (Chromium reports them as console errors). Checked after
// each test, also when a step failed, so the error that broke the page shows up next to the failed step.
let errors = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

// adds a step of a kind with its chip in the editor, and closes the sheet it opens
async function addStep(page, chip) {
  await page.getByRole('group', { name: 'Add a step' }).getByRole('button', { name: chip, exact: true }).click();
  await page.locator('#edSheet .shhead .shclose').click();
}

test('make a routine, run it, open the app offline', async ({ page, context }) => {
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'All routines' })).toBeVisible();

  // Make a routine with one timed step
  await newRoutine(page);
  await expect(page.locator('#edit')).toHaveClass(/\bon\b/);
  await page.locator('#e2Name').fill('Browser test');
  await addStep(page, 'Timed');
  await expect(page.locator('#e2List')).toContainText('Work');

  // Done: the new routine is on the Routines page (#207); + puts it on today, and Home lists it with its play button.
  // Start it: the run screen opens and the get-ready count goes down
  await page.locator('#edit').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('#routines')).toHaveClass(/\bon\b/);
  const tog = page.getByRole('button', { name: 'Today: Browser test' });
  await expect(tog).toHaveAttribute('aria-pressed', 'false');
  await tog.click();
  await expect(tog).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#routines').getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Start Browser test' }).first().click();
  await expect(page.locator('#run')).toHaveClass(/\bon\b/);
  const big = page.locator('#big');
  await expect(big).toHaveText(/^\d+$/);
  const first = Number(await big.textContent());
  await expect.poll(async () => Number(await big.textContent()), { timeout: 5000 }).toBeLessThan(first);

  // Stop it: back home, with the new routine in the list
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('#run')).not.toHaveClass(/\bon\b/);
  await expect(page.locator('#lib')).toHaveClass(/\bon\b/);
  await expect(page.locator('#list')).toContainText('Browser test');

  // Usage counts (#129): opening, the new routine and the start from Up next were counted on the device (sent only from punchpace.app)
  const counts = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('rf2_stats')))[0]);
  expect(counts).toEqual({ open: 1, routine_new: 1, run_start: 1, run_start_next: 1 }); // Home's first Start is Up next's

  // Offline: once the offline worker is ready, a reload still opens the app, with the routine
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#list')).toContainText('Browser test');
  await context.setOffline(false);
});

/* In the background the page queues the coming beeps on the audio clock (bgOn in ui/sound.js). Firefox keeps the run
   loop going there, slowed down, and its beeps doubled the queued ones (#295). Here the page says it is hidden while its
   loop keeps running, as in Firefox: every beep must come from the queue, once, and coming back repeats none */
// A new install (issue 303): no routines, Home offers New routine and the templates; a template adds a copy that is
// on today straight away, and Settings' Templates goes back to Settings
test.describe('the first run', () => {
  test.use({ presets: false });
  test('starts empty; a template adds a routine of your own, on today', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#list')).toContainText('No routines yet.');
    await expect(page.locator('#list').getByRole('button', { name: 'New routine' })).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rf2_routines')))).toEqual([]);

    await page.getByRole('button', { name: 'Start from a template' }).click();
    await expect(page.locator('#tpl')).toHaveClass(/\bon\b/);
    await expect(page).toHaveURL(/#\/templates$/);
    await expect(page.locator('#tplList .rcard')).toHaveCount(8);
    await page.getByRole('button', { name: 'Add Kettlebell basics' }).click();
    await expect(page.locator('#lib')).toHaveClass(/\bon\b/);
    await expect(page.locator('#toast')).toHaveText('Added Kettlebell basics');
    await expect(page.getByRole('button', { name: 'Start Kettlebell basics' }).first()).toBeVisible();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('rf2_routines')));
    expect(stored.map((r) => r.name)).toEqual(['Kettlebell basics']);
    expect(stored[0].id).not.toMatch(/^p-/);

    // the same template again is a second routine of its own, from Settings, which it goes back to
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.locator('#set').getByRole('button', { name: 'Templates' }).click();
    await page.getByRole('button', { name: 'Add Kettlebell basics' }).click();
    await expect(page.locator('#set')).toHaveClass(/\bon\b/);
    const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('rf2_routines')).map((r) => r.id));
    expect(new Set(ids).size).toBe(2);

    // with routines, the templates are at the end of the Routines page, which they go back to
    await page.locator('#set').getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'All routines' }).click();
    await page.locator('#routines').getByRole('button', { name: 'Start from a template' }).click();
    await page.getByRole('button', { name: 'Add Desk break' }).click();
    await expect(page.locator('#routines')).toHaveClass(/\bon\b/);
    await expect(page.locator('#rlist')).toContainText('Desk break');
  });
});

test('a workout in a background tab beeps once per count, also where the run loop keeps going', async ({ page }) => {
  const demo = JSON.parse(readFileSync(new URL('../../docs/screenshots/demo.json', import.meta.url), 'utf8'));
  await page.addInitScript((routines) => {
    if (localStorage.getItem('rf2_routines') === null) localStorage.setItem('rf2_routines', JSON.stringify(routines));
    // a page that says it is hidden whenever the test wants (window.__hidden), without the browser stopping anything
    window.__hidden = false;
    Object.defineProperty(Document.prototype, 'hidden', { get: () => window.__hidden, configurable: true });
    Object.defineProperty(Document.prototype, 'visibilityState', {
      get: () => (window.__hidden ? 'hidden' : 'visible'),
      configurable: true,
    });
    // every beep: when it sounds (audio clock), its pitch, whether it was queued for the background, and whether it was
    // stopped before it sounded (bgOff). The near-silent 50 Hz tone that keeps the page awake isn't a beep
    const B = (window.__beeps = []),
      start = OscillatorNode.prototype.start,
      stop = OscillatorNode.prototype.stop;
    OscillatorNode.prototype.start = function (when) {
      window.__ctx = this.context;
      if (this.frequency.value !== 50)
        B.push(
          (this.__b = {
            at: when || this.context.currentTime,
            f: this.frequency.value,
            hidden: window.__hidden,
            back: window.__back, // started after the page came back in view
            queued: /bgOn/.test(new Error().stack),
          }),
        );
      return start.apply(this, arguments);
    };
    OscillatorNode.prototype.stop = function (when) {
      if (when === undefined && this.__b && this.__b.at > this.context.currentTime) this.__b.cut = true;
      return stop.apply(this, arguments);
    };
  }, demo.routines);
  const vis = (hidden) =>
    page.evaluate((h) => {
      window.__hidden = h;
      if (!h) window.__back = true;
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);

  await page.goto('./');
  await page.locator(`[data-on="click:startRun"][data-args='["p-burpees12"]']`).first().click();
  await expect(page.locator('#run')).toHaveClass(/\bon\b/);
  const n = (f) => page.evaluate(f);
  // a beep of the get-ready countdown played in view; then hidden until four queued beeps have sounded (the end of
  // the countdown and the first counts of the guided reps); then back until the run loop beeps again
  await expect.poll(() => n(() => window.__beeps.length), { timeout: 15000 }).toBeGreaterThan(0);
  await vis(true);
  await expect
    .poll(() => n(() => window.__beeps.filter((b) => b.queued && b.at < window.__ctx.currentTime).length), {
      timeout: 10000,
    })
    .toBeGreaterThanOrEqual(4);
  await vis(false);
  await expect
    .poll(() => n(() => window.__beeps.filter((b) => !b.hidden && b.back).length), { timeout: 10000 })
    .toBeGreaterThan(0);

  const beeps = await page.evaluate(() => window.__beeps);
  const queued = beeps.filter((b) => b.queued);
  expect(queued.length, 'beeps queued in the background').toBeGreaterThan(0);
  expect(
    beeps.filter((b) => b.hidden && !b.queued),
    'beeps from the run loop while hidden',
  ).toEqual([]);
  // what is heard: no beep of the same pitch twice within a fraction of a second (a step's start and its first count
  // sound together on purpose, at two pitches)
  const heard = beeps.filter((b) => !b.cut).sort((a, b) => a.at - b.at);
  const twice = heard.filter((b, i) => heard.slice(0, i).some((a) => a.f === b.f && b.at - a.at < 0.3));
  expect(twice, 'beeps heard twice').toEqual([]);
});

test('usage counts: only event names wait on the device, nothing is sent from here, and Settings turns them off', async ({
  page,
}) => {
  const sent = [];
  page.on('request', (r) => r.url().includes('/stats.json') && sent.push(r.url()));
  await page.goto('./');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('rf2_stats')))
    .toMatch(/^\{"\d{4}-\d{2}-\d{2}":\{"open":1\}\}$/);

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#set')).toContainText('No ads, no tracking.');
  const sw = page.getByRole('checkbox', { name: /Share usage counts/ });
  await expect(sw).toBeChecked();
  await sw.uncheck();
  // off: what was waiting is dropped, and a new opening isn't counted
  expect(await page.evaluate(() => localStorage.getItem('rf2_stats'))).toBe(null);
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'All routines' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('rf2_stats'))).toBe(null);
  expect(sent).toEqual([]); // only punchpace.app sends
});

test('Settings shows the version and commit', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#set')).toHaveClass(/\bon\b/);
  // build.sh fills these in from package.json and git; "dev" would mean the placeholder was left in
  await expect(page.locator('#set')).toContainText(/Version \d+\.\d+(\.\d+)? · [0-9a-f]{7,}(-dirty)?/);
});

test('Settings fills in a problem report: version, browser and recent errors, never sent by itself', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Settings' }).click();
  // an error as the page would see one; dispatched, so it doesn't count as a console error for this test
  await page.evaluate(() =>
    dispatchEvent(
      new ErrorEvent('error', { message: 'Test error', filename: location.origin + '/ui/x.js', lineno: 7 }),
    ),
  );

  await page.getByText("What's in it").click();
  const preview = page.locator('#reportPreview');
  await expect(preview).toContainText(/Version: \d+\.\d+(\.\d+)? · [0-9a-f]{7,}/);
  await expect(preview).toContainText('Browser: Chrome');
  await expect(preview).toContainText('- Test error (x.js:7)');

  // the links are filled in as they're tapped; stop them opening anything, then read where they'd go
  await page.evaluate(() => addEventListener('click', (e) => e.target.closest('a') && e.preventDefault()));
  const email = page.getByRole('link', { name: 'Email a report' });
  await email.click();
  const mail = decodeURIComponent(await email.getAttribute('href'));
  expect(mail).toMatch(/^mailto:hello@punchpace\.app\?subject=PunchPace problem report&body=What happened\?/);
  expect(mail).toContain('Test error (x.js:7)');

  const issue = page.getByRole('link', { name: 'Open a GitHub issue' });
  await issue.click();
  const u = new URL(await issue.getAttribute('href'));
  expect(u.searchParams.get('template')).toBe('problem.yml');
  expect(u.searchParams.get('version')).toMatch(/^\d+\.\d+(\.\d+)? · [0-9a-f]{7,}/);
  expect(u.searchParams.get('more')).toContain('Test error (x.js:7)');

  // where no email app opens: Copy report puts the same report on the clipboard
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy report' }).click();
  await expect(page.locator('#toast')).toContainText('Report copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('- Test error (x.js:7)');
});
