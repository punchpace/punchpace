/* End-to-end sync test (#57, `npm run test:sync`): the built app on two devices (browser contexts), signed in to one
   account, with the real Firebase SDK against the Auth and database emulators and the real database rules. It drives the
   app's own screens and reads what each device stores, what the account holds and what went over the WebSocket, because
   sync should send and download only what changed. Each test has an account of its own. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const AUTH = 'http://127.0.0.1:9099';
const DB = 'http://127.0.0.1:9000';
const OWNER = { Authorization: 'Bearer owner' }; // the emulator's admin: reads and writes past the rules

/* cloud.js as deployed, except that it points at the emulators */
const SOURCE = readFileSync(new URL('../../cloud.js', import.meta.url), 'utf8');
const CLOUD = SOURCE.replace(
  'const EMULATOR = null;',
  `const EMULATOR = { auth: '${AUTH}', db: ['127.0.0.1', 9000] };`,
);
const SDK = SOURCE.match(/const SDK = '([^']+)'/)[1];
const NS = SOURCE.match(/databaseURL: 'https:\/\/([\w-]+)\./)[1]; // the database's name, also in the emulator

/* the account's data, straight from the database (path under users/<uid>) */
const url = (path) => `${DB}/${path}.json?ns=${NS}`;
async function admin(method, path, body) {
  const r = await fetch(url(path), { method, headers: OWNER, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

test.beforeAll(async () => {
  expect(CLOUD, 'cloud.js has its EMULATOR line').not.toBe(SOURCE);
  const rules = readFileSync(new URL('../../database.rules.json', import.meta.url));
  const r = await fetch(url('.settings/rules'), { method: 'PUT', headers: OWNER, body: rules });
  expect(r.ok, 'the database rules load').toBe(true);
});

let who, uid, devs, errors;
test.beforeEach(async () => {
  devs = [];
  errors = [];
  // who signs in: what Google would vouch for. Signing in once here makes the account, so its uid is known
  const sub = randomUUID();
  who = JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true });
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestUri: 'http://localhost',
      postBody: `id_token=${encodeURIComponent(who)}&providerId=google.com`,
      returnSecureToken: true,
    }),
  });
  uid = (await r.json()).localId;
  expect(uid).toBeTruthy();
});
test.afterEach(async () => {
  for (const d of devs) await d.ctx.close();
  expect(errors, 'console errors').toEqual([]);
});

const account = (path = 'v2') => admin('GET', `users/${uid}/${path}`);

/* routines and workouts made up for a test, with a mark that shows whether one went over the wire */
const DAY = 24 * 60 * 60 * 1000;
const routine = (i) => ({
  id: `routine${i}`,
  name: `Routine ${i}`,
  color: 'blue',
  rounds: 1,
  prep: 5,
  cv: 3,
  upd: Date.now() - DAY + i,
  blocks: [{ id: 'b1', type: 'timed', name: `Work ${i}`, work: 30 + i }],
});
const workout = (i) => ({
  id: `workout${i}`,
  ts: Date.now() - DAY * (i + 1),
  rid: 'routine0',
  name: `Workout ${i}`,
  color: 'blue',
  dur: 60 + i,
  rounds: 1,
});
const list = (n, make) => Array.from({ length: n }, (_, i) => make(i));

/* console errors that aren't the app's: requests that fail while a device is offline or that the test blocks, and
   Firebase's fallback for a lost WebSocket (long polling), which listens for unload, something Chrome no longer allows */
const NOISE = /net::ERR_|Permissions policy violation: unload/;

/* a device: a browser context that keeps its storage while its page closes and opens. Everything its page receives and
   sends over WebSockets is kept in rx and tx until clear() */
async function device(browser, baseURL, { routines = [], history = [] } = {}) {
  // the security policy allows only the live database, so it's off here (test/csp.test.js and test:e2e check it)
  const ctx = await browser.newContext({ baseURL, bypassCSP: true, serviceWorkers: 'block' });
  await ctx.route('**/cloud.js', (r) => r.fulfill({ contentType: 'text/javascript', body: CLOUD }));
  // the pop-up's script, which would open a page of the live site: sign-in here needs no pop-up
  await ctx.route('https://apis.google.com/**', (r) => r.abort());
  await ctx.addInitScript(
    ([r, h]) => {
      if (localStorage.getItem('rf2_routines') !== null) return;
      localStorage.setItem('rf2_routines', JSON.stringify(r));
      localStorage.setItem('rf2_hist', JSON.stringify(h));
    },
    [routines, history],
  );
  const d = {
    ctx,
    page: null,
    rx: '',
    tx: '',
    clear() {
      d.rx = d.tx = '';
    },
    async open() {
      const page = (d.page = await ctx.newPage());
      page.on('websocket', (ws) => {
        ws.on('framereceived', (f) => (d.rx += f.payload));
        ws.on('framesent', (f) => (d.tx += f.payload));
      });
      page.on('console', (m) => m.type() === 'error' && !NOISE.test(m.text()) && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('dialog', (q) => q.accept()); // "Delete this routine?"
      await page.goto('./');
      await expect(page.locator('#lib')).toHaveClass(/\bon\b/);
    },
    async close() {
      await d.page.close();
    },
    get: (key) => d.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key),
    names: async () => (await d.get('rf2_routines')).map((r) => r.name).sort(),
    // everything on this device is in the account: a sync finished since `from`, and none is running or failed
    async synced(from) {
      await expect.poll(async () => ((await d.get('rf2_sync')) || {}).last || 0).toBeGreaterThanOrEqual(from);
      await expect(d.page.locator('#syncDot')).toBeHidden();
    },
  };
  devs.push(d);
  await d.open();
  return d;
}
/* signs in without the pop-up, in the app's own copy of the SDK, and waits for the first sync */
async function signIn(d) {
  const from = Date.now();
  await d.page.evaluate(
    async ([sdk, token]) => {
      await (await import('./ui/sync.js')).cloud();
      const a = await import(sdk + 'auth.js');
      await a.signInWithCredential(a.getAuth(), a.GoogleAuthProvider.credential(token));
    },
    [SDK, who],
  );
  await d.synced(from);
}
/* opens the app again on a signed-in device and waits for its sync */
async function reopen(d) {
  const from = Date.now();
  await d.open();
  await d.synced(from);
}

async function edit(d, name) {
  await d.page.getByRole('button', { name: 'All routines' }).click();
  await d.page.locator('#rlist button.info', { hasText: name }).click();
  await expect(d.page.locator('#edit')).toHaveClass(/\bon\b/);
}
async function home(d) {
  await d.page.locator('#routines').getByRole('button', { name: 'Back' }).click();
  await expect(d.page.getByRole('button', { name: 'All routines' })).toBeVisible();
}
async function rename(d, from, to) {
  await edit(d, from);
  await d.page.locator('#e2Name').fill(to);
  await d.page.locator('#edit .edback').click();
  await expect.poll(d.names).toContain(to);
  await home(d);
}

/* the account's items as if written an hour ago. A device asks again for what was written in the 10 minutes before it
   last looked (MARGIN in cloud.js), which in a test is everything */
async function age() {
  const v2 = await account();
  const old = {};
  for (const part of ['routines', 'history'])
    for (const [id, it] of Object.entries(v2[part] || {})) old[`${part}/${id}/m`] = it.m - 60 * 60 * 1000;
  await admin('PATCH', `users/${uid}/v2`, old);
}

// before #43 an account was one document, users/<uid>/doc: the first device to open it moves it to items (v2)
test('an old account moves to items, and a second device gets all of it', async ({ browser, baseURL }) => {
  const doc = {
    app: 'repflow',
    v: 1,
    routines: list(3, routine),
    deleted: { gone: Date.now() - DAY },
    order: { ids: ['routine2', 'routine0', 'routine1'], ts: Date.now() - DAY },
    history: list(2, workout),
    hdel: {},
  };
  await admin('PUT', `users/${uid}/doc`, JSON.stringify(doc));

  // the first device has a routine of its own, which joins the account's
  const a = await device(browser, baseURL, { routines: [{ ...routine(7), id: 'own', name: 'Own' }] });
  await signIn(a);
  await expect.poll(async () => (await account('v2/since')) !== null).toBe(true);
  const v2 = await account();
  expect(Object.keys(v2.routines).sort()).toEqual(['gone', 'own', 'routine0', 'routine1', 'routine2']);
  expect(v2.routines.gone.del).toBe(doc.deleted.gone);
  expect(Object.keys(v2.history).sort()).toEqual(['workout0', 'workout1']);

  const b = await device(browser, baseURL);
  await signIn(b);
  const all = ['Own', 'Routine 0', 'Routine 1', 'Routine 2'];
  for (const d of [a, b]) {
    expect(await d.names()).toEqual(all);
    expect((await d.get('rf2_routines')).map((r) => r.id).filter((id) => id !== 'own')).toEqual(doc.order.ids);
    expect((await d.get('rf2_hist')).map((h) => h.id).sort()).toEqual(['workout0', 'workout1']);
  }
  expect(b.rx, 'a moved account: its old document is not downloaded').not.toContain('repflow');
});

test('a rename sends only that routine, and the other device downloads only that one', async ({ browser, baseURL }) => {
  const a = await device(browser, baseURL, { routines: list(40, routine), history: list(20, workout) });
  await signIn(a);
  const b = await device(browser, baseURL);
  await signIn(b);
  expect(await b.names()).toHaveLength(40);
  const before = await account();

  a.clear();
  b.clear();
  await rename(a, 'Routine 5', 'Renamed');
  await expect.poll(b.names).toContain('Renamed');
  await expect(b.page.locator('#syncDot')).toBeHidden();

  // the account: one item differs, the rest wasn't written again (its m is as it was)
  const after = await account();
  const wrote = (part) => Object.keys(after[part]).filter((id) => after[part][id].m !== before[part][id].m);
  expect(wrote('routines')).toEqual(['routine5']);
  expect(wrote('history')).toEqual([]);
  expect(after.order.m).toBe(before.order.m);

  // on the wire: nothing of any other item
  const others = /"(Routine|Work|Workout) \d+/g; // names as JSON in JSON: \"Work 5\"
  const named = (s) => [...new Set(s.replaceAll('\\', '').match(others) || [])].sort();
  expect(named(a.tx), 'sent by the device that renamed').toEqual(['"Work 5']);
  expect(named(b.rx), 'downloaded by the other device').toEqual(['"Work 5']);
  expect(b.rx.length).toBeLessThan(2000);
});

test('opening the app again downloads only what changed since', async ({ browser, baseURL }) => {
  const a = await device(browser, baseURL, { routines: list(100, routine), history: list(100, workout) });
  await signIn(a);
  const b = await device(browser, baseURL);
  await signIn(b);
  expect(await b.names()).toHaveLength(100);
  const full = b.rx.length;
  expect(full, 'the first sync downloads everything').toBeGreaterThan(40000);

  await b.close();
  await age();
  b.clear();
  await reopen(b);
  expect(b.rx, 'connected and signed in').toContain('since');
  expect(b.rx).not.toContain('Work 5');
  // what's left: the order of the routines (their ids) and Firebase's own messages
  expect(b.rx.length, 'nothing changed').toBeLessThan(5000);
  expect(await b.names()).toHaveLength(100);

  // changed while it was closed: that one comes in too
  await b.close();
  await rename(a, 'Routine 50', 'Renamed');
  await expect.poll(async () => (await account('v2/routines/routine50')).d).toContain('Renamed');
  b.clear();
  await reopen(b);
  await expect.poll(b.names).toContain('Renamed');
  expect(b.rx.length, 'one routine changed').toBeLessThan(5500);
});

test('a deleted routine and a deleted workout go on the other device, and stay gone', async ({ browser, baseURL }) => {
  const a = await device(browser, baseURL, { routines: list(3, routine), history: list(3, workout) });
  await signIn(a);
  const b = await device(browser, baseURL);
  await signIn(b);
  expect(await b.names()).toHaveLength(3);
  expect(await b.get('rf2_hist')).toHaveLength(3);
  // a third device is closed while the others delete: it still has both when it opens again
  const c = await device(browser, baseURL);
  await signIn(c);
  await c.close();

  await edit(a, 'Routine 1');
  await a.page.getByRole('button', { name: 'Edit routine settings' }).click();
  await a.page.locator('#e2Set').getByRole('button', { name: 'Delete' }).click();
  await home(a);
  await a.page.getByRole('button', { name: 'History' }).click();
  await a.page.locator('.hitem', { hasText: 'Workout 1' }).locator('summary').click();
  await a.page.locator('.hitem[open]').getByRole('button', { name: 'Remove' }).click();

  const left = ['Routine 0', 'Routine 2'];
  const workouts = async (d) => (await d.get('rf2_hist')).map((h) => h.id).sort();
  await expect.poll(b.names).toEqual(left);
  await expect.poll(() => workouts(b)).toEqual(['workout0', 'workout2']);
  await b.close();
  await reopen(b);
  await reopen(c);
  for (const d of [a, b, c]) {
    await expect.poll(d.names).toEqual(left);
    await expect.poll(() => workouts(d)).toEqual(['workout0', 'workout2']);
  }
  const v2 = await account();
  expect(v2.routines.routine1).toEqual({ del: expect.any(Number), m: expect.any(Number) });
  expect(v2.history.workout1).toEqual({ del: expect.any(Number), m: expect.any(Number) });
});

/* every version of an item the account stores from now on, as the database streams them: an older edit that replaces a
   newer one is repaired by the next sync, so the end result alone doesn't show it */
async function versions(path) {
  const seen = [];
  const stop = new AbortController();
  const r = await fetch(url(`users/${uid}/v2/${path}`), {
    headers: { ...OWNER, Accept: 'text/event-stream' },
    signal: stop.signal,
  });
  (async () => {
    let text = '';
    for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
      text += part;
      const events = text.split('\n\n');
      text = events.pop();
      seen.push(...events.filter((e) => e.startsWith('event: put')));
    }
  })().catch(() => {}); // stopped
  await expect.poll(() => seen.length, 'the version stored now').toBe(1);
  return { seen, stop: () => stop.abort() };
}

/* two devices offline, each renames the same routine: the later edit wins, whichever device comes back last */
for (const last of ['earlier', 'later']) {
  test(`offline edits of one routine: the later one wins, the ${last} edit arriving last`, async ({
    browser,
    baseURL,
  }) => {
    const a = await device(browser, baseURL, { routines: list(3, routine) });
    await signIn(a);
    const b = await device(browser, baseURL);
    await signIn(b);
    for (const d of [a, b]) {
      await d.ctx.setOffline(true);
      await expect(d.page.locator('#syncDot')).toHaveClass('s-offline');
    }
    await rename(a, 'Routine 1', 'Earlier edit');
    await rename(b, 'Routine 1', 'Later edit');
    // an edit of another routine on the device whose rename loses still gets through
    await rename(a, 'Routine 2', 'Also edited');
    // the app syncs 1.5 s after an edit: start it now, so both writes are queued in Firebase before a device is back
    for (const d of [a, b]) await d.page.evaluate(async () => void (await import('./ui/sync.js')).syncNow());
    expect((await account('v2/routines/routine1')).d).toContain('Routine 1');

    const [first, second] = last === 'earlier' ? [b, a] : [a, b];
    const stored = async () => JSON.parse((await account('v2/routines/routine1')).d).name;
    await first.ctx.setOffline(false);
    await expect.poll(stored, { timeout: 20000 }).toBe(first === a ? 'Earlier edit' : 'Later edit');
    const log = await versions('routines/routine1');
    await second.ctx.setOffline(false);
    for (const d of [a, b])
      await expect.poll(d.names, { timeout: 20000 }).toEqual(['Also edited', 'Later edit', 'Routine 0']);
    await expect.poll(stored).toBe('Later edit');
    log.stop();
    const back = log.seen.slice(1).filter((e) => e.includes('Earlier edit'));
    expect(back, 'the earlier edit never replaces the later one').toEqual([]);
  });
}
