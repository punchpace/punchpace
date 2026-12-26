/* Usage counts (issue 129; what's counted is in core/stats.js): counts wait in rf2_stats and go to the database in one
   write when the app is opened and when it's put away. Only the live app sends them; Settings → About turns them off.
   It also shows the counts per week there, to an account that may read them (issue 277). */
import {
  STATS_DB,
  STATS_HOST,
  STAT_WEEKS,
  addCount,
  mergeCounts,
  openEvents,
  patchOf,
  statsWeeks,
  tidy,
} from '../core/stats.js';
import { dayAdd, dk, weekRange, weekStart } from '../core/time.js';
import { does } from './actions.js';
import { toast } from './html.js';
import { S } from './storage.js';

const KEY = 'rf2_stats';
const LIVE = location.hostname === STATS_HOST;

function load() {
  try {
    return tidy(JSON.parse(localStorage.getItem(KEY) || 'null'), Date.now());
  } catch (e) {
    return {};
  }
}
function save(q) {
  try {
    if (Object.keys(q).length) localStorage.setItem(KEY, JSON.stringify(q));
    else localStorage.removeItem(KEY);
  } catch (e) {} // storage full: a count is lost, nothing else
}

/** one more of an event (core/stats.js EVENTS) */
function count(ev) {
  if (S.stats === false) return;
  save(addCount(load(), ev, Date.now()));
}

let sending = false;
/* the queue goes out in one write; it leaves the queue first, so a second window or a quick reopen can't send it
   twice, and comes back if the write fails */
function sendCounts() {
  if (!LIVE || S.stats === false || sending || !navigator.onLine) return;
  const q = load(),
    body = patchOf(q);
  if (!body) return;
  save({});
  sending = true;
  fetch(`${STATS_DB}/stats.json`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    keepalive: true, // still sent when the app is closed right after
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
    .then((r) => {
      // refused by the rules (4xx): sending it again wouldn't help, so it's dropped
      if (r.status >= 500) throw new Error(String(r.status));
    })
    .catch(() => save(mergeCounts(load(), q)))
    .finally(() => (sending = false));
}

/* the app was opened: count it, and send what's waiting once it has settled */
function countOpen(o) {
  openEvents(o).forEach(count);
  setTimeout(sendCounts, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sendCounts();
  });
}

/* Settings switch: off also drops what's waiting */
function statsSwitched(on) {
  if (!on) save({});
}

/* Settings → About → Usage counts per week (issue 277). The group is empty and hidden unless the database says this
   account may read the counts; the database rules, not this, keep them from everyone else.
   reader: the account the answer is about, so it is asked once per account */
let reader = null,
  source = null;
const group = () => document.getElementById('countsGrp');
function countsShow(cloud, user) {
  const uid = (cloud && user && user.uid) || null;
  if (uid === reader) return;
  reader = uid;
  source = cloud;
  group().hidden = true;
  group().innerHTML = '';
  if (!uid) return;
  cloud
    .isAdmin()
    .then((yes) => {
      if (!yes || reader !== uid) return;
      group().innerHTML = `<h4 class="ssub">Usage counts per week</h4><div class="row"><button ${does('click:loadCounts')}>Show counts</button></div>`;
      group().hidden = false;
    })
    .catch(() => {
      if (reader === uid) reader = null; // no answer (offline): ask again next time Settings opens
    });
}
const pc = (n) => (n === null ? '–' : n + '%');
const weekRow = ({ start, n, pct }, i) =>
  `<div class="srow"><span class="srt">${i ? weekRange(start) : 'This week'}${[
    `Opened ${n.open} · installed ${pc(pct.installed)} · signed in ${pc(pct.account)}`,
    `Started ${n.run_start} · finished ${pc(pct.done)} · from Up next ${pc(pct.next)}`,
    `Parts of the day off ${pc(pct.partsOff)} · new routines ${n.routine_new}`,
  ]
    .map((t) => `<span class="muted">${t}</span>`)
    .join('')}</span></div>`;
/* the button stays, to load them again, so the keyboard's focus does too */
async function loadCounts(btn) {
  const uid = reader,
    today = dk(Date.now());
  try {
    const data = await source.getStats(dayAdd(weekStart(today), -7 * (STAT_WEEKS - 1)));
    if (reader !== uid) return;
    group().querySelector('.srows')?.remove();
    btn.parentElement.insertAdjacentHTML(
      'beforebegin',
      `<div class="srows">${statsWeeks(data, today).map(weekRow).join('')}</div>`,
    );
    btn.textContent = 'Refresh';
  } catch (e) {
    toast('Could not load the counts. Check your connection and try again.');
  }
}

export { count, countOpen, countsShow, loadCounts, sendCounts, statsSwitched };
