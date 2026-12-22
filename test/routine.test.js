import { describe, expect, it } from 'vitest';
import {
  CV,
  DEF_SET,
  PRESETS,
  bDur,
  canon,
  hasEstimate,
  holdLen,
  holdMode,
  isNewer,
  inRound,
  logMode,
  mig,
  norm,
  seqSteps,
  TAP_EST,
  allSteps,
  findB,
  setOf,
  sndCopy,
} from '../core/routine.js';
import { rTot } from '../core/steps.js';
import { v4Total } from './v4.js';

describe('norm: repairing blocks', () => {
  // norm compares blocks as JSON, so a block whose keys are in another order counts as repaired and comes back as a
  // new object with the same content. Nothing relies on getting the same object back, so these check the content.
  it('changes nothing in a routine that needs no repair', () => {
    const r = {
      id: 'r',
      name: 'R',
      rounds: 2,
      rest: 30,
      prep: 5,
      blocks: [{ id: 'a', type: 'timed', name: 'Work', work: 30, cue: '', lastOnly: false, restAfter: 0 }],
    };
    expect(norm(r)).toEqual(r);
  });

  it('gives blocks without an id, or with a repeated one, a unique id', () => {
    const r = norm({
      id: 'r',
      name: 'R',
      rounds: 1,
      rest: 0,
      prep: 0,
      blocks: [{ type: 'timed' }, { id: 'x', type: 'timed' }, { id: 'x', type: 'timed' }, { id: '', type: 'timed' }],
    });
    const ids = r.blocks.map((b) => b.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids[1]).toBe('x');
    expect(ids[0]).toBe('r-b0');
  });

  it('an id that clashes with a generated one still ends up unique', () => {
    const r = norm({
      id: 'r',
      name: 'R',
      rounds: 1,
      rest: 0,
      prep: 0,
      blocks: [{ id: 'r-b1', type: 'rest' }, { type: 'rest' }],
    });
    expect(r.blocks.map((b) => b.id)).toEqual(['r-b1', 'r-b1x']);
  });

  it("fills in each type's defaults and makes unknown types timed", () => {
    const r = norm({
      id: 'r',
      name: 'R',
      rounds: 1,
      rest: 0,
      prep: 0,
      blocks: [
        { id: 'a', type: 'reps' },
        { id: 'b', type: 'dance' },
      ],
    });
    expect(r.blocks[0]).toMatchObject({
      type: 'reps',
      name: 'Reps',
      reps: 10,
      counts: 12,
      mode: 'guided',
      lastOnly: false,
      restAfter: 0,
    });
    expect(r.blocks[1]).toMatchObject({ type: 'timed', name: 'Work', work: 30 });
  });

  it('turns numbers stored as text into numbers, and bad ones into the default', () => {
    const r = norm({
      id: 'r',
      name: 'R',
      rounds: 1,
      rest: 0,
      prep: 0,
      blocks: [{ id: 'a', type: 'timed', work: '45', restAfter: 'abc' }],
    });
    expect(r.blocks[0].work).toBe(45);
    expect(r.blocks[0].restAfter).toBe(0);
  });

  it('drops blocks that are not objects, and repairs the routine itself', () => {
    const r = norm({ id: 'r', rounds: 0, rest: '20', prep: 'x', blocks: [null, 'x', { id: 'a', type: 'rest' }] });
    expect(r.blocks).toHaveLength(1);
    expect(r).toMatchObject({ rounds: 1, rest: 20, prep: 0, name: 'Routine' });
  });

  it('a routine without a blocks list gets an empty one', () => {
    expect(norm({ id: 'r', name: 'R', rounds: 1, rest: 0, prep: 0 }).blocks).toEqual([]);
  });

  it('passes through things that are not routines', () => {
    expect(norm(null)).toBeNull();
    expect(norm('x')).toBe('x');
  });

  it('keeps everything the presets set (it only fills in defaults they leave out)', () => {
    PRESETS().forEach((p) => expect(norm(p)).toMatchObject(p));
  });
});

describe('mig: older data', () => {
  it('v2 → v3: older forms are stored as they are read now', () => {
    const r = mig({ id: 'r', cv: 2, hold: true, icon: '🔥', skip: '2026-10-23', add: '2026-10-24', blocks: [] });
    expect(r).toEqual({
      id: 'r',
      cv: CV,
      hold: 'rounds',
      icon: 'flame',
      skip: ['2026-10-23'],
      add: ['2026-10-24'],
      blocks: [],
    });
    expect(mig({ cv: 2, hold: false, blocks: [] })).toEqual({ cv: CV, blocks: [] });
  });

  it('v2 → v3: a voice language only becomes its own sound & voice', () => {
    const r = mig({ cv: 2, lang: 'nl-NL', blocks: [] });
    expect(r.lang).toBeUndefined();
    expect(r.snd).toMatchObject({ lang: 'nl-NL', voice: true, beeps: true });
    expect(mig({ cv: 2, lang: 'nl-NL', snd: { lang: 'en-GB' }, blocks: [] }).snd).toEqual({ lang: 'en-GB' });
  });

  it("a routine's own sound & voice has no volume: that is one for the whole app", () => {
    expect(sndCopy(DEF_SET)).not.toHaveProperty('volume');
    expect(sndCopy(DEF_SET)).toMatchObject({ beeps: true, voice: true, rate: DEF_SET.rate });
    expect(mig({ cv: 2, lang: 'nl-NL', blocks: [] }).snd).not.toHaveProperty('volume');
  });

  it('a routine without a version is read as v2', () => {
    expect(mig({ hold: true, blocks: [] })).toEqual({ cv: CV, hold: 'rounds', blocks: [] });
  });

  it('leaves the current version alone, and runs only the steps a routine still needs', () => {
    const r = { cv: CV, hold: true, blocks: [] };
    expect(mig(r)).toBe(r);
    expect(mig('x')).toBe('x');
  });

  it('keeps routines it changes otherwise the same', () => {
    const r = { id: 'r', cv: 2, sec: 1.5, blocks: [{ id: 'a', type: 'reps', tempo: 2 }], upd: 5 };
    expect(mig(r)).toEqual({ ...r, cv: CV });
  });

  it('v4 adds only optional time estimates (issue 249): a v3 routine plays as before', () => {
    const r = { id: 'r', cv: 3, hold: 'rounds', blocks: [{ id: 'a', type: 'reps', mode: 'tap', reps: 5 }], upd: 5 };
    expect(mig(r)).toEqual({ ...r, cv: CV });
  });
});

describe('mig v5: Rest blocks become rests between steps, the time unchanged (issue 158)', () => {
  const T = (id, work, extra = {}) => ({
    id,
    type: 'timed',
    name: id,
    work,
    cue: '',
    lastOnly: false,
    restAfter: 0,
    ...extra,
  });
  const R = (id, work, extra = {}) => ({
    id,
    type: 'rest',
    name: 'Rest',
    work,
    lastOnly: false,
    restAfter: 0,
    ...extra,
  });
  const v4 = (blocks, extra = {}) => ({ id: 'r', name: 'R', cv: 4, rounds: 3, rest: 0, prep: 0, blocks, ...extra });
  // the migrated routine, checked to take exactly as long as before
  const up = (r) => {
    const x = norm(mig(structuredClone(r)));
    expect(x.cv).toBe(CV);
    expect(rTot(x)).toBe(v4Total(r));
    expect(allSteps(x).some((b) => b.type === 'rest')).toBe(false);
    return x;
  };

  it('after a step: that step’s Rest after', () => {
    const x = up(v4([T('A', 30), R('x', 20), T('B', 30)]));
    expect(x.blocks.map((b) => [b.id, b.restAfter])).toEqual([
      ['A', 20],
      ['B', 0],
    ]);
  });

  it('two in a row, and a Rest after the step already has, add up', () => {
    const x = up(v4([T('A', 30, { restAfter: 5 }), R('x', 20), R('y', 10), T('B', 30)]));
    expect(x.blocks.map((b) => [b.id, b.restAfter])).toEqual([
      ['A', 35],
      ['B', 0],
    ]);
  });

  it('first in every round: Rest between rounds, and in round 1 Get ready', () => {
    const x = up(v4([R('x', 15), T('A', 30)], { prep: 10, rest: 60 }));
    expect([x.prep, x.rest, x.blocks.length]).toEqual([25, 75, 1]);
  });

  it('first and only in round 1: Get ready', () => {
    const x = up(v4([R('x', 15, { firstOnly: true }), T('A', 30)]));
    expect([x.prep, x.rest, x.blocks.length]).toEqual([15, 0, 1]);
  });

  it('first in a one-round routine: Get ready', () => {
    const x = up(v4([R('x', 15), T('A', 30)], { rounds: 1 }));
    expect([x.prep, x.blocks.length]).toEqual([15, 1]);
  });

  it('where the time can’t be kept that way: a timed rest called Rest', () => {
    // the end of every round: a Rest after isn't played after the last step of the routine
    let x = up(v4([T('A', 30), R('x', 20)]));
    expect(x.blocks[1]).toMatchObject({ id: 'x', type: 'timed', kind: 'rest', name: 'Rest', work: 20, restAfter: 0 });
    // only in the last round, after a step that runs in every round
    x = up(v4([T('A', 30), R('x', 20, { lastOnly: true }), T('B', 30)]));
    expect(x.blocks[1]).toMatchObject({ type: 'timed', kind: 'rest', lastOnly: true });
    // after a warm-up in round 1, after another step in the other rounds
    x = up(v4([T('A', 30), T('W', 30, { firstOnly: true }), R('x', 20), T('B', 30)]));
    expect(x.blocks[2]).toMatchObject({ type: 'timed', kind: 'rest' });
    // first in round 1 only of three rounds, and first only in the last
    x = up(v4([R('x', 15, { lastOnly: true }), T('A', 30)]));
    expect(x.blocks[0]).toMatchObject({ type: 'timed', kind: 'rest' });
  });

  it('a rest with a name of its own stays a step: a timed rest with that name', () => {
    const x = up(v4([T('Run', 60), { ...R('w', 90), name: 'Walk' }], { rounds: 6 }));
    expect(x.blocks[1]).toMatchObject({ type: 'timed', kind: 'rest', name: 'Walk', work: 90 });
  });

  it('a rest of no time goes the same way, so the steps before it keep their Rest after', () => {
    let x = up(v4([T('A', 30), R('x', 0), T('B', 30)]));
    expect(x.blocks.map((b) => b.id)).toEqual(['A', 'B']);
    // dropped, A would be the last step of the routine, and its Rest after would no longer play
    x = up(v4([T('A', 30, { restAfter: 10 }), R('x', 0)]));
    expect(x.blocks.map((b) => b.id)).toEqual(['A', 'x']);
  });

  it('any mix of steps, rests, warm-ups and finishers takes as long as before', () => {
    let seed = 7;
    const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
    for (let t = 0; t < 400; t++) {
      const blocks = [...Array(1 + rnd(6))].map((_, i) => {
        const f = rnd(4),
          extra = { firstOnly: f === 1, lastOnly: f === 2 };
        return rnd(2)
          ? R('x' + i, rnd(3) * 10, { ...extra, ...(rnd(4) ? {} : { name: 'Walk' }) })
          : T('s' + i, 10 + rnd(3) * 10, { ...extra, restAfter: rnd(3) * 5 });
      });
      const r = v4(blocks, { rounds: 1 + rnd(4), rest: rnd(3) * 30, prep: rnd(2) * 10 });
      up(r);
    }
  });
});

describe('sets (issue 158)', () => {
  const T = (id, work, extra = {}) => ({
    id,
    type: 'timed',
    name: id,
    work,
    cue: '',
    lastOnly: false,
    restAfter: 0,
    ...extra,
  });
  const set = (blocks, extra = {}) => ({
    id: 'S',
    type: 'set',
    name: '',
    count: 2,
    rest: 20,
    lastOnly: false,
    restAfter: 0,
    blocks,
    ...extra,
  });
  const r5 = (blocks) => ({ id: 'r', name: 'R', cv: CV, rounds: 1, rest: 0, prep: 0, blocks });

  it('a set takes its steps count times, the rest between them, no Rest after on its last step', () => {
    const r = r5([set([T('A', 30, { restAfter: 10 }), T('B', 20, { restAfter: 99 })], { count: 3 })]);
    expect(bDur(r.blocks[0], r)).toBe(3 * (30 + 10 + 20) + 2 * 20);
    expect(hasEstimate(r.blocks[0])).toBe(false);
    expect(hasEstimate(set([{ id: 't', type: 'reps', name: 't', mode: 'tap', reps: 5 }]))).toBe(true);
  });

  it('allSteps, findB and setOf reach the steps inside sets', () => {
    const r = r5([T('A', 30), set([T('B', 20), T('C', 20)])]);
    expect(allSteps(r).map((b) => b.id)).toEqual(['A', 'B', 'C']);
    expect(findB(r, 'C').name).toBe('C');
    expect(findB(r, 'S').type).toBe('set');
    expect(setOf(r, 'B').id).toBe('S');
    expect(setOf(r, 'A')).toBeUndefined();
  });

  it('norm leaves a good set alone', () => {
    const r = r5([T('A', 30), set([T('B', 20), T('C', 20)])]);
    expect(norm(r)).toEqual(r);
  });

  it('norm repairs sets: ids unique across the routine, a count of at least 1, one level deep, none empty', () => {
    const r = norm(
      r5([
        T('A', 30),
        {
          type: 'set',
          count: '0',
          blocks: [
            { id: 'A', type: 'timed' },
            { type: 'set', blocks: [{ type: 'reps' }] },
          ],
        },
        { id: 'E', type: 'set', blocks: [] },
      ]),
    );
    expect(r.blocks.length).toBe(2);
    const s = r.blocks[1];
    expect(s).toMatchObject({ type: 'set', count: 1, rest: 0 });
    expect(s.blocks.map((b) => b.type)).toEqual(['timed', 'reps']);
    expect(new Set(allSteps(r).map((b) => b.id)).size).toBe(3);
  });

  it('a Rest block in a v5 file becomes a timed rest', () => {
    const r = norm(r5([{ id: 'x', type: 'rest', name: 'Walk', work: 30 }]));
    expect(r.blocks[0]).toMatchObject({ type: 'timed', kind: 'rest', name: 'Walk', work: 30 });
  });
});

describe('canon: routines from storage or the account', () => {
  it('migrates, repairs, and gives an old copy of a preset its preset id', () => {
    const [r] = canon([
      { id: 'old123', name: 'Burpee Tabata', rounds: 8, rest: 10, prep: 10, blocks: [{ type: 'timed', work: 20 }] },
    ]);
    expect(r.id).toBe('p-tabata');
    expect(r.cv).toBe(CV);
    expect(r.blocks[0].id).toBeTruthy();
  });

  it("doesn't take a preset id that is already in use", () => {
    const list = canon([
      { id: 'p-tabata', name: 'Burpee Tabata', rounds: 1, rest: 0, prep: 0, blocks: [] },
      { id: 'copy', name: 'Burpee Tabata', rounds: 1, rest: 0, prep: 0, blocks: [] },
    ]);
    expect(list.map((r) => r.id)).toEqual(['p-tabata', 'copy']);
  });
});

describe('a routine from a newer version of the app (issue 155)', () => {
  // as a later app might write it: a higher cv, a block type and fields this version doesn't know
  const later = () => ({
    id: 'r1',
    name: 'Burpee Tabata',
    cv: CV + 1,
    rounds: '3',
    rest: 30,
    prep: 10,
    sets: [{ of: ['b1', 'b2'], n: 2 }],
    blocks: [
      { id: 'b1', type: 'sets', name: 'Twice' },
      { id: 'b1', type: 'timed', work: 30, restBefore: 5 },
    ],
  });

  it("isNewer: only a cv above this app's", () => {
    expect(isNewer(later())).toBe(true);
    expect(isNewer({ cv: CV })).toBe(false);
    expect(isNewer({})).toBe(false);
    expect(isNewer(null)).toBe(false);
    expect(isNewer({ cv: String(CV + 1) })).toBe(true);
  });

  it('mig, norm and canon leave it exactly as it is: no repairs, no preset id, the same object', () => {
    const r = later();
    const copy = JSON.stringify(r);
    expect(mig(r)).toBe(r);
    expect(norm(r)).toBe(r);
    const [c] = canon([r]);
    expect(c).toBe(r);
    expect(JSON.stringify(c)).toBe(copy);
    // the same routine at this app's cv would be repaired: unknown block type, duplicate id, rounds as text
    const [now] = canon([{ ...later(), cv: CV }]);
    expect(now.blocks[0].type).toBe('timed');
    expect(now.id).toBe('p-tabata');
  });
});

describe('seqSteps: the Sequence block', () => {
  it('reads times, taps and pauses at the end of a line', () => {
    expect(
      seqSteps({ work: 3, steps: 'Plain\nOwn @6\nDecimal @1,5\nClock @1:30\nWords @ 10 sec\nWait @tap\n@4\n\n  ' }),
    ).toEqual([
      { t: 'Plain', dur: 3 },
      { t: 'Own', dur: 6 },
      { t: 'Decimal', dur: 1.5 },
      { t: 'Clock', dur: 90 },
      { t: 'Words', dur: 10 },
      { t: 'Wait', tap: true, dur: TAP_EST, def: true },
      { t: 'Pause', dur: 4, q: true },
    ]);
  });

  it('a line that waits for a tap takes a time as its estimate, before or after @tap (issue 248)', () => {
    expect(seqSteps({ work: 3, steps: 'Hold @6s @tap\nBands @1:00 @tap\nSwap @tap @6\n@5 @tap\nReady @TAP' })).toEqual([
      { t: 'Hold', tap: true, dur: 6 },
      { t: 'Bands', tap: true, dur: 60 },
      { t: 'Swap', tap: true, dur: 6 },
      { t: '', tap: true, dur: 5 },
      { t: 'Ready', tap: true, dur: TAP_EST, def: true },
    ]);
    expect(TAP_EST).toBe(10);
  });

  it('a tap line with a time it cannot read waits for the tap at the default estimate, and flags the time', () => {
    expect(seqSteps({ steps: 'Hold @soon @tap' })).toEqual([
      { t: 'Hold @soon', tap: true, dur: TAP_EST, def: true, bad: true, v: 'soon' },
    ]);
  });

  it('without @tap a time is an ordinary step', () => {
    expect(seqSteps({ steps: 'Hold @6s' })).toEqual([{ t: 'Hold', dur: 6 }]);
  });

  it('keeps a line with a time it cannot read as typed, and flags it', () => {
    expect(seqSteps({ work: 5, steps: 'Hold @soon' })).toEqual([{ t: 'Hold @soon', dur: 5, bad: true, v: 'soon' }]);
  });

  it('falls back to 3 s per step', () => {
    expect(seqSteps({ steps: 'a' })).toEqual([{ t: 'a', dur: 3 }]);
  });
});

describe("what a routine's settings mean", () => {
  it('bDur: block length in seconds (tap reps: their estimate, issue 249)', () => {
    expect(bDur({ type: 'timed', work: 30 }, {})).toBe(30);
    expect(bDur({ type: 'reps', mode: 'guided', reps: 3, counts: 4, repPause: 2 }, { sec: 1 })).toBe(16);
    // counted by tapping: as long as guided, or the step's own estimate
    expect(bDur({ type: 'reps', mode: 'tap', reps: 3, counts: 4, repPause: 2 }, { sec: 1 })).toBe(16);
    expect(bDur({ type: 'reps', mode: 'tap', reps: 3, counts: 4, tempo: 2 }, { sec: 1 })).toBe(24);
    expect(bDur({ type: 'reps', mode: 'tap', reps: 3, counts: 4, est: 45 }, { sec: 1 })).toBe(45);
    expect(bDur({ type: 'reps', mode: 'tap', reps: 3, counts: 4, est: 0 }, { sec: 1 })).toBe(12);
    // an estimate only counts when the reps are counted by tapping
    expect(bDur({ type: 'reps', mode: 'guided', reps: 3, counts: 4, est: 45 }, { sec: 1 })).toBe(12);
    expect(hasEstimate({ type: 'reps', mode: 'tap' })).toBe(true);
    expect(hasEstimate({ type: 'reps', mode: 'guided', est: 45 })).toBe(false);
    expect(hasEstimate({ type: 'timed', work: 30 })).toBe(false);
    expect(bDur({ type: 'seq', work: 2, steps: 'a\nb @5\nc @tap' }, {})).toBe(7 + TAP_EST);
    expect(bDur({ type: 'seq', work: 2, steps: 'a\nc @30 @tap' }, {})).toBe(32);
  });

  it("holdLen: each Continue wait counts as the routine's own estimate, or TAP_EST (issue 249)", () => {
    expect(holdLen({})).toBe(TAP_EST);
    expect(holdLen({ holdEst: 45 })).toBe(45);
    expect(holdLen({ holdEst: 0 })).toBe(TAP_EST);
  });

  it('inRound: every round, warm-up or finisher', () => {
    expect([inRound({}, true, false), inRound({}, false, false)]).toEqual([true, true]);
    expect([inRound({ firstOnly: true }, true, false), inRound({ firstOnly: true }, false, true)]).toEqual([
      true,
      false,
    ]);
    expect([inRound({ lastOnly: true }, true, false), inRound({ lastOnly: true }, false, true)]).toEqual([false, true]);
  });

  it('holdMode and logMode', () => {
    expect([holdMode({}), holdMode({ hold: 'rounds' }), holdMode({ hold: 'blocks' })]).toEqual([
      '',
      'rounds',
      'blocks',
    ]);
    expect([logMode({}), logMode({ streak: false }), logMode({ nolog: true })]).toEqual(['streak', 'log', 'off']);
  });
});
