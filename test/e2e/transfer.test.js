/* Browser test: export and import (issue 330). What goes in the file is what was picked, a routine's own Export saves
   only that one, and Import adds only what is picked: the same file twice changes nothing, Replace keeps the routine
   here and its place, an old file still works, and all of it works offline. */
import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures.js';

const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const HIST = [
  { id: 'h1', ts: new Date(2026, 11, 1, 7, 30).getTime(), rid: 'p-boxing', name: '=Boxing, hard', dur: 600, rounds: 3 },
  { id: 'h2', ts: new Date(2026, 11, 2, 8).getTime(), rid: 'p-snack', name: 'Snack', dur: 90, rounds: 1, reps: 6 },
];
const settings = (page) => page.getByRole('button', { name: 'Settings' }).click();
async function open(page) {
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'All routines' })).toBeVisible();
  await page.evaluate((h) => localStorage.setItem('rf2_hist', JSON.stringify(h)), HIST);
  await page.reload();
  await settings(page);
}
const openExport = (page) => page.locator('#set').getByRole('button', { name: 'Export', exact: true }).click();
// taps a button that saves a file: its name and text
async function saved(page, button) {
  const [d] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') };
}
const exportNow = (page) => saved(page, page.locator('#exGo'));
async function pick(page, data, name = 'export.json') {
  const text = typeof data === 'string' ? data : JSON.stringify(data);
  await page.locator('#impFile').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('#imp')).toHaveClass(/\bon\b/);
}
const importNow = async (page) => {
  await page.locator('#imGo').click();
  await expect(page.locator('#set')).toHaveClass(/\bon\b/);
};
const sw = (page, scope, name) => page.locator(scope).getByRole('checkbox', { name });

test('exports everything, or any mix of routines, history and settings', async ({ page }) => {
  await open(page);
  await openExport(page);
  const all = await exportNow(page);
  expect(all.name).toMatch(/^punchpace-\d{4}-\d\d-\d\d\.json$/);
  expect(Object.keys(JSON.parse(all.text)).sort()).toEqual(['history', 'routines', 'settings']);
  expect(JSON.parse(all.text).routines).toHaveLength(5);

  // two of the routines, no settings and no history
  await sw(page, '#exp', 'Settings').uncheck();
  await sw(page, '#exp', 'History').uncheck();
  await page.locator('#exOpen').click();
  await page.getByRole('button', { name: 'Pick none' }).click();
  await expect(page.locator('#exGo')).toBeDisabled();
  await sw(page, '#exList', 'Burpee Tabata').check();
  await sw(page, '#exList', 'Boxing 3 × 3 min').check();
  await expect(page.locator('#exOpen')).toHaveText('2 of 5 routines');
  const two = JSON.parse((await exportNow(page)).text);
  expect(Object.keys(two)).toEqual(['routines']);
  expect(two.routines.map((r) => r.id)).toEqual(['p-tabata', 'p-boxing']);
  await expect(page.locator('#exFmt')).toBeHidden();
});

test('only the history: as CSV for a spreadsheet, a name never a formula', async ({ page }) => {
  await open(page);
  await openExport(page);
  await sw(page, '#exp', 'Settings').uncheck();
  await sw(page, '#exp', 'Routines').uncheck();
  await page.getByRole('radio', { name: 'CSV' }).click();
  const csv = await exportNow(page);
  expect(csv.name).toMatch(/^punchpace-history-.*\.csv$/);
  expect(csv.text.split('\r\n').slice(1, 3)).toEqual([
    `2026-12-01,07:30,"'=Boxing, hard",600,3,0,0,yes`,
    '2026-12-02,08:00,Snack,90,1,6,0,yes',
  ]);
});

test('one routine from its settings goes to another device, and only once', async ({ page, browser }) => {
  await open(page);
  await page.goto('./#/edit/p-boxing');
  await page.reload();
  await page.getByRole('button', { name: 'Edit routine settings' }).click();
  const one = await saved(page, page.locator('#e2Set').getByRole('button', { name: 'Export', exact: true }));
  expect(one.name).toBe('punchpace-boxing-3-3-min.json');
  expect(Object.keys(JSON.parse(one.text))).toEqual(['routines']);

  const other = await (await browser.newContext()).newPage();
  await other.goto(new URL('./', page.url()).href);
  await settings(other);
  for (const added of [1, 0]) {
    await pick(other, one.text);
    if (added) await importNow(other);
    else {
      await expect(other.locator('#impBody')).toContainText('The same as yours');
      await expect(other.locator('#imGo')).toBeDisabled(); // nothing to do
    }
    expect((await stored(other, 'rf2_routines')).map((r) => r.id)).toEqual(['p-boxing']);
  }
  await other.context().close();
});

test('import adds only what is picked; Replace keeps the id and place; settings only when chosen', async ({ page }) => {
  await open(page);
  const mine = await stored(page, 'rf2_routines');
  const file = {
    routines: [
      { ...mine[2], id: 'elsewhere', rounds: 3 },
      { ...mine[0], id: 'n1', name: 'New one' },
      { ...mine[0], id: 'n2', name: 'Not this one' },
    ],
    history: [HIST[0], { ...HIST[1], id: 'h3', rid: 'elsewhere' }],
    settings: { mode: 'dark', rate: 1.6 },
    parts: { mid: 660, eve: 1080 },
  };
  await pick(page, file);
  expect(await stored(page, 'rf2_routines')).toEqual(mine); // nothing yet
  await sw(page, '#imp', 'Not this one').uncheck();
  await page.locator('#imp').getByRole('radio', { name: 'Replace' }).click();
  await expect(page.locator('#imp')).toContainText('1 already here');
  await importNow(page);
  await expect(page.locator('#toast')).toContainText('1 routine added · 1 routine replaced · 1 workout added');
  const now = await stored(page, 'rf2_routines');
  expect(now.map((r) => r.name)).toEqual([...mine.map((r) => r.name), 'New one']);
  expect(now[2]).toMatchObject({ id: mine[2].id, rounds: 3 });
  expect((await stored(page, 'rf2_hist')).find((h) => h.id === 'h3').rid).toBe(mine[2].id);
  expect((await stored(page, 'rf2_set')).mode).not.toBe('dark');

  // the settings, once chosen: at once, parts of the day too
  await page.locator('#toast').click(); // away, or it covers the button
  await pick(page, file);
  await sw(page, '#imp', 'Use the settings in this file').check();
  await sw(page, '#imp', 'Not this one').uncheck();
  await importNow(page);
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(page.locator('#pMid')).toHaveValue('11:00');
  expect(await stored(page, 'rf2_routines')).toHaveLength(6);
});

test('a file from before this still imports; one that is not an export says so', async ({ page }) => {
  await open(page);
  await pick(page, '<html>', 'page.json');
  await expect(page.locator('#imp').getByRole('alert')).toContainText('page.json isn’t a PunchPace export');
  // as version 2 wrote it: no cv, a Rest block
  await pick(page, {
    routines: [
      {
        id: 'x1',
        name: 'Old one',
        rounds: 1,
        rest: 0,
        prep: 5,
        blocks: [
          { id: 'a', type: 'timed', name: 'Plank', work: 30 },
          { id: 'b', type: 'rest', name: 'Rest', work: 15 },
          { id: 'c', type: 'timed', name: 'Squats', work: 30 },
        ],
      },
    ],
    settings: {},
    history: [],
  });
  await importNow(page);
  const old = (await stored(page, 'rf2_routines')).find((r) => r.name === 'Old one');
  expect(old.blocks.map((b) => [b.name, b.restAfter])).toEqual([
    ['Plank', 15],
    ['Squats', 0],
  ]);
});

test('works offline', async ({ page, context }) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload(); // still in Settings
  await openExport(page);
  const { text } = await exportNow(page);
  await pick(page, text);
  await expect(page.locator('#imp')).toContainText('Nothing new: 2 already here.');
});
