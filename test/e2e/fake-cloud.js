/* Stand-in for cloud.js in the browser tests, so they can sync without Firebase: signed in to a test account that
   stores nothing, with the running workout (users/<uid>/run) kept by the test and shared by every browser context, each
   one a device (test/e2e/devices.test.js). The test serves this file in place of cloud.js and adds ppGetRun, ppSetRun and ppPut.
   With ppStats (the counts per day) the account may read the usage counts (#277). */
import { runWins } from './core/merge.js'; // served as /cloud.js, so the same path as cloud.js's

let hooks = null;
export const now = () => Date.now();
export async function start(h) {
  hooks = h;
  window.ppRun = (v) => hooks.run(v); // the shared run changed (on this or another device)
  window.ppFail = (e) => hooks.error(e); // a sync that fails
  setTimeout(async () => {
    const email = 'test@example.com';
    h.user({ uid: 'test', email, name: '', providers: ['google.com'], methods: [{ id: 'google.com', label: email }] });
    h.conn(true);
    h.items({}, true);
    setTimeout(() => (window.ppSynced = true), 300); // after the sync the app plans on connecting (ui/sync.js onConn)
    h.run(await window.ppGetRun());
  });
  return true;
}
// the account takes every item as sent; the test sees what it receives and can hold the answer (ppPut)
export const put = async (list) => {
  if (window.ppPut) await window.ppPut(list);
  return list;
};
// like cloud.js: a write only replaces a version this device knew about (#119)
export const setRun = async (v, seen) => {
  if (runWins(await window.ppGetRun(), v, seen)) await window.ppSetRun(v);
};
// adding a second sign-in method never works here: Settings shows why
export const link = async () => {
  throw { code: 'auth/network-request-failed' };
};
export const signOut = async () => hooks.user(null);
export const isAdmin = async () => !!window.ppStats;
export const getStats = async (from) =>
  Object.fromEntries(Object.entries(window.ppStats).filter(([day]) => day >= from));
