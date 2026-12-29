/* Export and import (issue 330): what goes in a file, what a file holds, which of its routines are here already, and the
   history as CSV. A file is JSON with any of routines, history, settings and parts (parts of the day), the shape every
   version of the app has written; one routine or a list of routines on its own is read too. No DOM or browser UI: runs
   in any JavaScript engine. */
import { DEF_SET, canon, isNewer, mig, norm, uid } from './routine.js';
import { dk } from './time.js';
/** @typedef {import('./routine.js').Routine} Routine */
/** @typedef {import('./merge.js').Workout} Workout */
/** @typedef {{ ts?: number, off?: boolean, mid?: number, eve?: number }} Parts */
/** @typedef {{ routines?: Routine[], history?: Workout[], settings?: Record<string, any>, parts?: Parts }} File */
/**
 * What a file holds, ready to add. bad: how many routines and workouts in it couldn't be read
 * @typedef {{ routines: any[], history: Workout[], settings: Record<string, any> | null, parts: Parts | null, bad: number }} Found
 */
/**
 * What happens to a routine in the file: add (not here yet), skip, replace the one here, or copy (a second one beside it)
 * @typedef {'add' | 'skip' | 'replace' | 'copy'} Pick
 */

// the database refuses longer ones (database.rules.json), and one refused item would keep the account from syncing
const MAX_ROUTINE = 100000;
const MAX_WORKOUT = 5000;
// an id that can be a key in the database
const idOk = (/** @type {any} */ id) => typeof id === 'string' && /^[^.#$/[\]\p{Cc}]{1,100}$/u.test(id);
const isObj = (/** @type {any} */ x) => !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * @param {{ routines: any[], history: Workout[], settings: Record<string, any>, parts?: Parts }} data this device's
 * @param {{ routines?: string[], history?: boolean, settings?: boolean }} pick routines: the ids that go in
 * @returns {File}
 */
function exportDoc(data, pick) {
  /** @type {File} */
  const doc = {};
  const ids = new Set(pick.routines || []);
  if (ids.size) doc.routines = data.routines.filter((r) => ids.has(r.id));
  if (pick.settings) {
    doc.settings = data.settings;
    if (data.parts) doc.parts = data.parts;
  }
  if (pick.history) doc.history = data.history;
  return doc;
}
/** @param {string} name a file name from a routine's name: "Boxing 3 × 3 min" → "boxing-3-3-min" */
const slug = (name) =>
  String(name)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
    .replace(/-$/, '') || 'routine';

/* A cell of a CSV file: quoted when it has to be. Text a spreadsheet would run as a formula (a routine named "=…") gets
   an apostrophe in front, which makes it text */
const cell = (/** @type {string | number} */ v) => {
  let s = String(v);
  if (typeof v === 'string' && /^\s*[=+\-@]|^[\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const CSV_HEAD = ['Date', 'Time finished', 'Routine', 'Duration (s)', 'Rounds', 'Reps', 'Combos', 'Counts for streak'];
/**
 * The history for a spreadsheet, oldest first, in this device's time zone. Starts with a byte order mark, or Excel
 * garbles accents
 * @param {Workout[]} history
 * @returns {string}
 */
function historyCsv(history) {
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const rows = [...history]
    .sort((a, b) => a.ts - b.ts)
    .map((h) => {
      const d = new Date(h.ts);
      return [
        dk(h.ts),
        `${two(d.getHours())}:${two(d.getMinutes())}`,
        String(h.name ?? ''),
        +(h.dur || 0),
        +(h.rounds || 0),
        +(h.reps || 0),
        +(h.calls || 0),
        h.streak === false ? 'no' : 'yes',
      ];
    });
  return '\ufeff' + [CSV_HEAD, ...rows].map((r) => r.map(cell).join(',') + '\r\n').join('');
}

/* Settings a file may set, by type: anything else in it is left out. A list or an object is checked further where it is
   used */
const SETTING = {
  ...Object.fromEntries(Object.entries(DEF_SET).map(([k, v]) => [k, typeof v])),
  mode: 'string',
  timer: 'string',
  rsort: 'string',
  stats: 'boolean',
  pvSound: 'boolean',
  tlScale: 'boolean',
};
/** @param {any} s */
function readSettings(s) {
  if (!isObj(s)) return null;
  const out = Object.fromEntries(
    Object.entries(s).filter(([k, v]) => Object.hasOwn(SETTING, k) && typeof v === SETTING[k] && !Number.isNaN(v)),
  );
  if ('volume' in out) out.volume = Math.min(1, Math.max(0, out.volume));
  if (Array.isArray(s.fold)) out.fold = s.fold.filter((/** @type {any} */ x) => typeof x === 'string');
  if (isObj(s.typeIn)) out.typeIn = s.typeIn;
  return Object.keys(out).length ? out : null;
}
/** @param {any} p @returns {Parts | null} */
function readParts(p) {
  if (!isObj(p)) return null;
  /** @type {Parts} */
  const out = {};
  if (Number.isInteger(p.mid) && Number.isInteger(p.eve) && p.mid > 0 && p.eve > p.mid && p.eve < 1440) {
    out.mid = p.mid;
    out.eve = p.eve;
  }
  if (p.off === true) out.off = true;
  return Object.keys(out).length ? out : null;
}
/** @param {any} h @returns {Workout | null} */
function readWorkout(h) {
  if (!isObj(h) || !idOk(h.id) || !(Number.isFinite(h.ts) && h.ts > 0 && h.ts < 8.64e15)) return null;
  const x = { ...h, name: typeof h.name === 'string' && h.name ? h.name : 'Workout' };
  for (const k of ['dur', 'rounds', 'reps', 'calls']) if (k in x && !(Number.isFinite(x[k]) && x[k] >= 0)) delete x[k];
  if (!x.rounds) x.rounds = 1;
  for (const k of ['rid', 'icon', 'color']) if (k in x && typeof x[k] !== 'string') delete x[k];
  return JSON.stringify(x).length > MAX_WORKOUT ? null : x;
}
/* a routine in the current format, its fields of the kind the app expects. From a newer version: exactly as it is */
/** @param {any} r */
function readRoutine(r) {
  if (!isObj(r) || !(Array.isArray(r.blocks) || r.name) || JSON.stringify(r).length > MAX_ROUTINE) return null;
  const id = idOk(r.id) ? r.id : uid();
  if (isNewer(r)) return { ...r, id };
  const x = { ...r, id };
  delete x._new;
  if (typeof x.name !== 'string') x.name = x.name == null ? '' : String(x.name);
  const dates = (/** @type {any} */ v) => typeof v === 'string';
  if ('days' in x)
    x.days = Array.isArray(x.days)
      ? x.days.filter((/** @type {any} */ d) => Number.isInteger(d) && d >= 0 && d < 7)
      : [];
  for (const k of ['skip', 'add']) if (k in x && !dates(x[k])) x[k] = Array.isArray(x[k]) ? x[k].filter(dates) : [];
  for (const k of ['notes', 'icon', 'color', 'when']) if (k in x && typeof x[k] !== 'string') delete x[k];
  if ('snd' in x && !isObj(x.snd)) delete x.snd;
  return norm(mig(x));
}
/**
 * Reads a file
 * @param {string} text
 * @returns {Found | null} null when it isn't a file with PunchPace data
 */
function readFile(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch (e) {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data.routines)
      ? data.routines
      : Array.isArray(data.blocks)
        ? [data]
        : [];
  const hist = Array.isArray(data.history) ? data.history : [];
  // two with the same id (a file put together by hand): the second gets one of its own
  const ids = new Set();
  const routines = list
    .map(readRoutine)
    .filter(Boolean)
    .map((/** @type {any} */ r) => {
      const x = ids.has(r.id) ? { ...r, id: uid() } : r;
      ids.add(x.id);
      return x;
    });
  const seen = new Set();
  let history = hist.map(readWorkout).filter(Boolean);
  const bad = list.length - routines.length + (hist.length - history.length);
  history = history.filter((/** @type {Workout} */ h) => !seen.has(h.id) && seen.add(h.id));
  const found = { routines, history, settings: readSettings(data.settings), parts: readParts(data.parts), bad };
  return routines.length || history.length || found.settings || found.parts ? found : null;
}

const nameKey = (/** @type {any} */ r) => String(r.name).trim().toLowerCase();
/* what two routines are compared by: everything but their ids and when they last changed */
const content = (/** @type {any} */ r) => {
  const plain = (/** @type {any} */ v) => {
    if (Array.isArray(v)) return v.map(plain);
    if (!isObj(v)) return v;
    const keys = Object.keys(v)
      .filter((k) => k !== 'id' && k !== 'upd')
      .sort();
    return Object.fromEntries(keys.map((k) => [k, plain(v[k])]));
  };
  return JSON.stringify(plain(r));
};
/**
 * Which routines of a file are here already: the one with the same id, or else the same name (files from before this
 * kept no ids on import, so the id alone would miss them). One here stands for at most one in the file.
 * @param {any[]} routines the file's
 * @param {any[]} mine this device's
 * @returns {{ have: any | null, same: boolean }[]} per routine of the file. same: no difference but the id
 */
function matchRoutines(routines, mine) {
  const byId = new Map(mine.map((r) => [r.id, r]));
  const have = routines.map((r) => byId.get(r.id) || null);
  const taken = new Set(have.filter(Boolean).map((r) => r.id));
  return routines.map((r, i) => {
    let m = have[i];
    if (!m) {
      m = mine.find((x) => !taken.has(x.id) && nameKey(x) === nameKey(r)) || null;
      if (m) taken.add(m.id);
    }
    return { have: m, same: !!m && content(m) === content(r) };
  });
}
/* A copy gets a name of its own: beside the one it copies you could not tell them apart, and sync would fold two
   identical routines into one (core/merge.js) */
/** @param {string} name @param {any[]} list */
function copyName(name, list) {
  const used = new Set(list.map(nameKey));
  for (let i = 1; ; i++) {
    const n = `${name} (copy${i > 1 ? ` ${i}` : ''})`;
    if (!used.has(n.toLowerCase())) return n;
  }
}
/**
 * Adds a file's routines to this device's
 * @param {any[]} mine
 * @param {any[]} routines the file's
 * @param {Pick[]} picks per routine of the file. What's here now decides: one to add that is here by now is skipped, one
 *   to replace that is gone is added
 * @returns {{ list: any[], added: number, replaced: number, newer: number, rids: Record<string, string> }} rids: a
 *   routine's id in the file → the one it stands for here, for its workouts
 */
function addRoutines(mine, routines, picks) {
  const list = [...mine];
  const match = matchRoutines(routines, mine);
  /** @type {Record<string, string>} */
  const rids = {};
  let added = 0,
    replaced = 0,
    newer = 0;
  routines.forEach((r, i) => {
    const { have } = match[i],
      pick = picks[i];
    if (have) rids[r.id] = have.id;
    if (pick === 'skip' || (pick === 'add' && have)) return;
    const { upd, ...x } = r;
    if (have && pick === 'replace') {
      if (isNewer(have) && !isNewer(r)) return; // it would lose what only the newer version knows
      list[list.findIndex((o) => o.id === have.id)] = { ...x, id: have.id };
      replaced++;
    } else {
      const copy = !!have || list.some((o) => o.id === r.id);
      const id = copy ? uid() : r.id;
      list.push({ ...x, id, name: have ? copyName(r.name, list) : r.name });
      if (!have) rids[r.id] = id;
      added++;
    }
    if (isNewer(r)) newer++;
  });
  // canon gives a starter routine its fixed id, as loading the app would: its workouts follow
  const out = canon(list);
  const now = new Map(list.map((r, i) => [r.id, out[i].id]));
  for (const k of Object.keys(rids)) rids[k] = now.get(rids[k]) || rids[k];
  return { list: out, added, replaced, newer, rids };
}
/**
 * Sorts a file's workouts: new here, here already, or removed here before (those stay removed)
 * @param {Workout[]} history the file's
 * @param {Workout[]} mine
 * @param {Record<string, number>} hdel removed workouts on this device: id → when
 */
function sortHistory(history, mine, hdel) {
  const ids = new Set(mine.map((h) => h.id));
  /** @type {{ fresh: Workout[], here: number, removed: number }} */
  const out = { fresh: [], here: 0, removed: 0 };
  history.forEach((h) => {
    if (ids.has(h.id)) out.here++;
    else if (hdel[h.id]) out.removed++;
    else out.fresh.push(h);
  });
  return out;
}
/**
 * @param {Workout[]} mine
 * @param {Workout[]} fresh
 * @param {Record<string, string>} [rids] from addRoutines
 * @returns {Workout[]} oldest first
 */
const addHistory = (mine, fresh, rids = {}) =>
  [...mine, ...fresh.map((h) => (h.rid && Object.hasOwn(rids, h.rid) ? { ...h, rid: rids[h.rid] } : h))].sort(
    (a, b) => a.ts - b.ts,
  );
export { exportDoc, slug, historyCsv, readFile, matchRoutines, addRoutines, sortHistory, addHistory };
