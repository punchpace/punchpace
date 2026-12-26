import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIREBASE_CONFIG } from '../cloud.js';
import {
  EVENTS,
  KEEP_DAYS,
  MAX_ADD,
  STATS_DB,
  addCount,
  mergeCounts,
  openEvents,
  patchOf,
  statsTable,
  statsWeeks,
  tidy,
} from '../core/stats.js';

const T = new Date(2026, 11, 10, 9).getTime(); // 10 December 2026, local time

describe('addCount: one more of an event today', () => {
  it('counts by day and event', () => {
    let q = addCount({}, 'run_start', T);
    q = addCount(q, 'run_start', T);
    q = addCount(q, 'open', T + 864e5);
    expect(q).toEqual({ '2026-12-10': { run_start: 2 }, '2026-12-11': { open: 1 } });
  });
  it('ignores anything that isn’t a known event, so no content can be counted', () => {
    expect(addCount({}, 'My morning routine', T)).toEqual({});
  });
  it('stops a count at what the database accepts in one write', () => {
    let q = {};
    for (let i = 0; i < MAX_ADD + 10; i++) q = addCount(q, 'open', T);
    expect(q['2026-12-10'].open).toBe(MAX_ADD);
  });
  it('leaves the queue it was given as it was', () => {
    const q = { '2026-12-10': { open: 1 } };
    addCount(q, 'open', T);
    expect(q['2026-12-10'].open).toBe(1);
  });
});

describe('tidy: a stored queue made safe to send', () => {
  it('drops days older than it keeps, unknown events and anything that isn’t a count', () => {
    const old = new Date(2026, 11, 10 - KEEP_DAYS - 1).getTime();
    const q = {
      [`${new Date(old).getFullYear()}-11-25`]: { open: 3 },
      '2026-12-09': { open: 2, name: 4, run_done: -1, run_start: 1.5, routine_new: '3' },
      'not a day': { open: 1 },
      '2026-12-10': { run_done: 999 },
    };
    expect(tidy(q, T)).toEqual({ '2026-12-09': { open: 2 }, '2026-12-10': { run_done: MAX_ADD } });
  });
  it('copes with nothing stored', () => {
    expect(tidy(null, T)).toEqual({});
  });
});

describe('patchOf: one write that adds the counts on the server', () => {
  it('adds each count with a server increment, by day and event', () => {
    expect(patchOf({ '2026-12-10': { open: 2, run_done: 1 } })).toEqual({
      '2026-12-10/open': { '.sv': { increment: 2 } },
      '2026-12-10/run_done': { '.sv': { increment: 1 } },
    });
  });
  it('sends nothing when nothing is counted', () => {
    expect(patchOf({})).toBe(null);
  });
});

describe('mergeCounts: counts that couldn’t be sent go back in the queue', () => {
  it('adds them to what was counted meanwhile', () => {
    expect(mergeCounts({ '2026-12-10': { open: 1 } }, { '2026-12-10': { open: 2, run_done: 1 } })).toEqual({
      '2026-12-10': { open: 3, run_done: 1 },
    });
  });
});

describe('openEvents: what opening the app counts', () => {
  it('counts the opening, and how: installed, signed in, parts of the day off', () => {
    expect(openEvents({ installed: false, account: false, partsOff: false })).toEqual(['open']);
    expect(openEvents({ installed: true, account: true, partsOff: true })).toEqual([
      'open',
      'open_app',
      'open_account',
      'open_parts_off',
    ]);
  });
});

describe('the counts and the database', () => {
  it('go to the app’s own database', () => {
    expect(STATS_DB).toBe(FIREBASE_CONFIG.databaseURL);
  });
  it('are only the events the database rules accept', () => {
    const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'));
    expect(Object.keys(rules.rules.stats.$day).filter((k) => !k.startsWith('.') && !k.startsWith('$'))).toEqual(EVENTS);
  });
});

describe('statsTable: the counts per day, for npm run stats', () => {
  it('has a row per day, newest first, empty days as 0, and a total', () => {
    const t = statsTable({ '2026-12-10': { open: 3, run_done: 1 }, '2026-12-08': { open: 2 } }, '2026-12-10', 3);
    const lines = t.split('\n');
    expect(lines[0]).toMatch(
      /^day\s+opened\s+installed\s+signed in\s+parts off\s+new routine\s+started\s+from Up next\s+finished$/,
    );
    expect(lines.slice(1).map((l) => l.split(/\s{2,}/))).toEqual([
      ['2026-12-10', '3', '0', '0', '0', '0', '0', '0', '1'],
      ['2026-12-09', '0', '0', '0', '0', '0', '0', '0', '0'],
      ['2026-12-08', '2', '0', '0', '0', '0', '0', '0', '0'],
      ['total', '5', '0', '0', '0', '0', '0', '0', '1'],
    ]);
  });
  it('shows zeros when nothing is stored yet', () => {
    expect(statsTable(null, '2026-12-10', 1).split('\n')[1]).toMatch(/^2026-12-10(\s+0){8}$/);
  });
});

describe('statsWeeks: the counts per week, with what they compare to', () => {
  // 10 December 2026 is a Thursday: its week starts on Monday the 7th
  const data = {
    '2026-12-10': { open: 4, open_app: 3, run_start: 2, run_done: 1 },
    '2026-12-07': { open: 2, open_account: 1, run_start: 1, run_start_next: 1, routine_new: 1 },
    '2026-12-06': { open: 5, open_parts_off: 5 },
    '2026-11-15': { open: 9 },
  };
  it('starts with this week and goes back week by week, empty weeks included', () => {
    const w = statsWeeks(data, '2026-12-10');
    expect(w.map((x) => x.start)).toEqual(['2026-12-07', '2026-11-30', '2026-11-23', '2026-11-16']);
    expect(w.map((x) => x.n.open)).toEqual([6, 5, 0, 0]);
    expect(w[0].n).toMatchObject({ run_start: 3, routine_new: 1 });
  });
  it('compares with the times opened and the workouts started', () => {
    const [now, last] = statsWeeks(data, '2026-12-10');
    expect(now.pct).toEqual({ installed: 50, account: 17, partsOff: 0, next: 33, done: 33 });
    expect(last.pct.partsOff).toBe(100);
  });
  it('has no percentage where there is nothing to compare with', () => {
    const none = { installed: null, account: null, partsOff: null, next: null, done: null };
    expect(statsWeeks(data, '2026-12-10')[2].pct).toEqual(none);
    expect(statsWeeks(null, '2026-12-10', 1)[0].pct).toEqual(none);
  });
});
