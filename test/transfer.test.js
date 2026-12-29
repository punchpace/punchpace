/* Export and import (issue 330): what goes in a file, reading old and broken ones, what's here already, and the CSV. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { merge } from '../core/merge.js';
import { CV, DEF_SET, PRESETS } from '../core/routine.js';
import {
  addHistory,
  addRoutines,
  exportDoc,
  historyCsv,
  matchRoutines,
  readFile,
  slug,
  sortHistory,
} from '../core/transfer.js';

const routine = (id, name, more = {}) => ({
  id,
  name,
  cv: CV,
  rounds: 2,
  rest: 30,
  prep: 10,
  blocks: [{ id: id + '1', type: 'timed', name: 'Plank', work: 30, cue: '', lastOnly: false, restAfter: 0 }],
  ...more,
});
const workout = (id, more = {}) => ({ id, ts: 1000, rid: 'a', name: 'Alpha', dur: 60, rounds: 2, ...more });
const read = (o) => readFile(JSON.stringify(o));
// all of a file into a device, as the import screen starts: new ones added, the rest skipped
const start = (found, mine) => matchRoutines(found.routines, mine).map((m) => (m.have ? 'skip' : 'add'));

describe('exportDoc', () => {
  const data = {
    routines: [routine('a', 'Alpha'), routine('b', 'Beta')],
    history: [workout('h1')],
    settings: { ...DEF_SET, mode: 'dark' },
    parts: { mid: 660, eve: 1080, ts: 5 },
  };
  it('holds only what was picked', () => {
    expect(exportDoc(data, { routines: ['b'] })).toEqual({ routines: [data.routines[1]] });
    expect(exportDoc(data, { history: true })).toEqual({ history: data.history });
    expect(exportDoc(data, { settings: true })).toEqual({ settings: data.settings, parts: data.parts });
    expect(Object.keys(exportDoc(data, { routines: ['a', 'b'], history: true, settings: true })).sort()).toEqual([
      'history',
      'parts',
      'routines',
      'settings',
    ]);
  });
  it('reads back as it was', () => {
    const f = read(exportDoc(data, { routines: ['a', 'b'], history: true, settings: true }));
    expect(f.routines).toEqual(data.routines);
    expect(f.history).toEqual(data.history);
    expect(f.settings).toEqual(data.settings);
    expect(f.parts).toEqual({ mid: 660, eve: 1080 });
    expect(f.bad).toBe(0);
  });
});

describe('readFile', () => {
  it('is null for a file that holds nothing of PunchPace', () => {
    for (const t of ['', 'not json', '3', 'null', '[]', '{}', '{"routines":[]}', '{"routines":"x"}', '[1,"a",null]'])
      expect(readFile(t), t).toBe(null);
  });
  it('reads one routine or a list of routines on its own', () => {
    expect(read(routine('a', 'Alpha')).routines).toHaveLength(1);
    expect(read([routine('a', 'Alpha'), routine('b', 'Beta')]).routines).toHaveLength(2);
  });
  it('brings an old routine to the current format', () => {
    const { cv, ...old } = routine('a', 'Alpha', { hold: true });
    const [r] = read({ routines: [old] }).routines;
    expect(r.cv).toBe(CV);
    expect(r.hold).toBe('rounds');
  });
  it('keeps a routine from a newer version exactly as it is', () => {
    const later = { id: 'l', name: 'Later', cv: 99, sets: [1], blocks: [{ type: 'new' }] };
    expect(read({ routines: [later] }).routines).toEqual([later]);
  });
  it('leaves out what it cannot read and says how much', () => {
    const f = read({
      routines: [routine('a', 'Alpha'), 3, null, {}, routine('big', 'x'.repeat(100001))],
      history: [workout('h1'), workout('h2', { ts: 'x' }), workout('bad/id'), { ts: 5 }, workout('h1')],
    });
    expect(f.routines.map((r) => r.id)).toEqual(['a']);
    expect(f.history.map((h) => h.id)).toEqual(['h1']);
    expect(f.bad).toBe(4 + 3);
  });
  it('gives a routine an id when it has none the database accepts, or one twice', () => {
    const f = read({
      routines: [routine('a.b', 'A'), routine('c', 'C'), routine('c', 'D'), { name: 'E', blocks: [] }],
    });
    const ids = f.routines.map((r) => r.id);
    expect(ids[1]).toBe('c');
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(id).toMatch(/^\w+$/);
  });
  it('repairs fields of the wrong kind', () => {
    const [r] = read(
      routine('a', 7, { days: ['x', 1, 9], skip: 4, add: ['2026-12-01', 3], notes: {}, snd: 'loud' }),
    ).routines;
    expect(r).toMatchObject({ name: '7', days: [1], skip: [], add: ['2026-12-01'] });
    expect(r).not.toHaveProperty('notes');
    expect(r).not.toHaveProperty('snd');
    const [h] = read({ history: [{ id: 'h', ts: 5, dur: '<b>', reps: -1, color: 3 }] }).history;
    expect(h).toEqual({ id: 'h', ts: 5, name: 'Workout', rounds: 1 });
  });
  it('takes only settings it knows, of the right type', () => {
    const f = read({ settings: { rate: 1.5, voice: 'yes', volume: 40, mode: 'dark', other: 1, __proto__x: 2 } });
    expect(f.settings).toEqual({ rate: 1.5, volume: 1, mode: 'dark' });
    expect(read({ settings: { rate: 1 }, parts: { mid: 900, eve: 600, off: true } }).parts).toEqual({ off: true });
  });
  const dir = new URL('../docs/guides/examples/', import.meta.url);
  it.each(readdirSync(dir))("reads the guides' example %s", (f) => {
    const found = readFile(readFileSync(new URL(f, dir), 'utf8'));
    expect(found.bad).toBe(0);
    expect(found.routines.length).toBeGreaterThan(0);
  });
});

describe('matchRoutines', () => {
  const mine = [routine('a', 'Alpha'), routine('b', 'Beta')];
  it('finds one by its id, also when renamed, or else by its name', () => {
    const m = matchRoutines([routine('a', 'Renamed'), routine('z', ' beta '), routine('y', 'New')], mine);
    expect(m.map((x) => x.have && x.have.id)).toEqual(['a', 'b', null]);
  });
  it('says when they are the same but for the id', () => {
    const m = matchRoutines([routine('z', 'Alpha'), routine('b', 'Beta', { rounds: 5 })], mine);
    expect(m.map((x) => x.same)).toEqual([true, false]);
  });
  it('one here stands for one in the file: a second with that name is new', () => {
    const m = matchRoutines([routine('x', 'Alpha'), routine('a', 'Alpha')], mine);
    expect(m.map((x) => x.have && x.have.id)).toEqual([null, 'a']);
  });
});

describe('addRoutines', () => {
  const file = read({ routines: [routine('a', 'Alpha', { rounds: 9 }), routine('n', 'New')] });
  const mine = [routine('b', 'Beta'), routine('a', 'Alpha', { upd: 5 })];
  it('the same file twice adds nothing the second time', () => {
    const one = addRoutines([], file.routines, start(file, []));
    expect(one).toMatchObject({ added: 2, replaced: 0 });
    expect(one.list.map((r) => r.id)).toEqual(['a', 'n']);
    const two = addRoutines(one.list, file.routines, start(file, one.list));
    expect(two).toMatchObject({ added: 0, replaced: 0 });
    expect(two.list).toEqual(one.list);
  });
  it('replace keeps the id and the place in the list', () => {
    const f = read({ routines: [routine('other', 'Alpha', { rounds: 9 })] });
    const out = addRoutines([mine[1], mine[0]], f.routines, ['replace']);
    expect(out.replaced).toBe(1);
    expect(out.list.map((r) => [r.id, r.rounds])).toEqual([
      ['a', 9],
      ['b', 2],
    ]);
    expect(out.rids).toEqual({ other: 'a' });
  });
  it('a copy gets an id and a name of its own, so sync keeps both', () => {
    const f = read({ routines: [routine('a', 'Alpha')] });
    const once = addRoutines(mine, f.routines, ['copy']).list;
    const { list } = addRoutines(once, f.routines, ['copy']);
    expect(list.map((r) => r.name)).toEqual(['Beta', 'Alpha', 'Alpha (copy)', 'Alpha (copy 2)']);
    expect(new Set(list.map((r) => r.id)).size).toBe(4);
    expect(merge({ routines: list.map((r) => ({ ...r, upd: 1 })) }, {}).routines).toHaveLength(4);
  });
  it('what is here now decides: added meanwhile is skipped, gone meanwhile is added', () => {
    expect(addRoutines(mine, file.routines, ['add', 'skip']).added).toBe(0);
    expect(addRoutines([], file.routines, ['replace', 'skip'])).toMatchObject({ added: 1, replaced: 0 });
  });
  it('never replaces a routine from a newer version with an older one', () => {
    const later = [{ id: 'a', name: 'Alpha', cv: 99, blocks: [] }];
    expect(addRoutines(later, file.routines, ['replace', 'skip']).list).toEqual(later);
  });
  it('a starter routine gets its fixed id, and its workouts follow', () => {
    const p = PRESETS()[0];
    const f = read({ routines: [{ ...p, id: 'old1' }] });
    const out = addRoutines([], f.routines, ['add']);
    expect(out.list[0].id).toBe(p.id);
    expect(out.rids).toEqual({ old1: p.id });
  });
});

describe('history', () => {
  it('sorts out new, here already and removed before', () => {
    const s = sortHistory([workout('h1'), workout('h2'), workout('h3')], [workout('h1')], { h2: 9 });
    expect(s.here).toBe(1);
    expect(s.removed).toBe(1);
    expect(s.fresh.map((h) => h.id)).toEqual(['h3']);
  });
  it('adds them in order of time, under the routine they stand for here', () => {
    const all = addHistory([workout('h2', { ts: 20 })], [workout('h1', { ts: 10, rid: 'x' })], { x: 'mine' });
    expect(all.map((h) => [h.id, h.rid])).toEqual([
      ['h1', 'mine'],
      ['h2', 'a'],
    ]);
  });
});

describe('historyCsv', () => {
  const ts = (...a) => new Date(...a).getTime();
  it('a header and a row per workout, oldest first', () => {
    const csv = historyCsv([
      workout('h2', { ts: ts(2026, 11, 2, 18, 5), name: 'Boxing', calls: 40, rounds: 3, streak: false }),
      workout('h1', { ts: ts(2026, 11, 1, 7, 30), reps: 24 }),
    ]);
    expect(csv).toBe(
      '\ufeffDate,Time finished,Routine,Duration (s),Rounds,Reps,Combos,Counts for streak\r\n' +
        '2026-12-01,07:30,Alpha,60,2,24,0,yes\r\n' +
        '2026-12-02,18:05,Boxing,60,3,0,40,no\r\n',
    );
  });
  it('quotes names that need it, and never leaves one a spreadsheet would run', () => {
    const name = (n) =>
      historyCsv([workout('h', { ts: ts(2026, 0, 1), name: n })])
        .split('\r\n')[1]
        .slice(17);
    expect(name('Legs, "core"')).toMatch(/^"Legs, ""core""",/);
    for (const n of ['=1+1', '+1', '-1', '@x', '\t=1', ' =1']) expect(name(n), n).toMatch(/^'/);
    expect(name('Push-ups')).toMatch(/^Push-ups,/);
  });
});

describe('slug', () => {
  it.each([
    ['Boxing 3 × 3 min', 'boxing-3-3-min'],
    ['Étirements!', 'etirements'],
    ['../..', 'routine'],
    ['朝の体操', '朝の体操'],
  ])('%s → %s', (a, b) => expect(slug(a)).toBe(b));
});
