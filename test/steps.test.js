import { describe, expect, it } from 'vitest';
import { TAP_EST } from '../core/routine.js';
import {
  MOVES,
  build,
  hasEst,
  moveId,
  moveTones,
  moves,
  movesOf,
  rTot,
  stepLen,
  timeLeft,
  toneMap,
  waitEst,
} from '../core/steps.js';

const timed = (name, work, extra = {}) => ({ id: name, type: 'timed', name, work, ...extra });
const routine = (blocks, extra = {}) => ({ id: 'r', name: 'R', rounds: 1, rest: 0, prep: 0, blocks, ...extra });
const labels = (steps) => steps.map((s) => (s.type === 'wait' ? `[${s.label}]` : `${s.label}@${s.round}`));

describe('build: the steps a routine plays', () => {
  it('prep, then each round with round rest between rounds (not after the last)', () => {
    const st = build(routine([timed('A', 30), timed('B', 20)], { rounds: 3, rest: 60, prep: 10 }));
    expect(labels(st)).toEqual([
      'Get ready@1',
      'A@1',
      'B@1',
      'Round rest@1',
      'A@2',
      'B@2',
      'Round rest@2',
      'A@3',
      'B@3',
    ]);
    expect(st[0]).toMatchObject({ type: 'time', kind: 'prep', dur: 10 });
    expect(st[3]).toMatchObject({ kind: 'rest', dur: 60 });
    expect(rTot(routine([timed('A', 30), timed('B', 20)], { rounds: 3, rest: 60, prep: 10 }))).toBe(
      10 + 3 * 50 + 2 * 60,
    );
  });

  it('warm-ups only in the first round, finishers only in the last', () => {
    const st = build(
      routine(
        [timed('Warm-up', 60, { firstOnly: true }), timed('Main', 30), timed('Finisher', 45, { lastOnly: true })],
        {
          rounds: 3,
        },
      ),
    );
    expect(labels(st)).toEqual(['Warm-up@1', 'Main@1', 'Main@2', 'Main@3', 'Finisher@3']);
  });

  it('a single round is both first and last', () => {
    const st = build(routine([timed('W', 5, { firstOnly: true }), timed('F', 5, { lastOnly: true })]));
    expect(labels(st)).toEqual(['W@1', 'F@1']);
  });

  it('rest after a block, except after the very last block', () => {
    const st = build(routine([timed('A', 30, { restAfter: 15 }), timed('B', 30, { restAfter: 15 })], { rounds: 2 }));
    expect(labels(st)).toEqual(['A@1', 'Rest@1', 'B@1', 'Rest@1', 'A@2', 'Rest@2', 'B@2']);
  });

  it('a timed rest is played as rest (issue 158)', () => {
    const st = build(routine([timed('A', 30), { id: 'x', type: 'timed', kind: 'rest', name: 'Breathe', work: 20 }]));
    expect(st.map((s) => [s.label, s.kind])).toEqual([
      ['A', 'work'],
      ['Breathe', 'rest'],
    ]);
  });

  describe('sets (issue 158)', () => {
    const S = (blocks, extra = {}) => ({ id: 'S', type: 'set', name: '', count: 2, rest: 20, blocks, ...extra });

    it('play their steps count times, with the rest between sets, and say which set', () => {
      const st = build(
        routine([S([timed('A', 30, { restAfter: 5 }), timed('B', 20, { restAfter: 9 })]), timed('C', 10)], {
          rounds: 2,
          rest: 60,
        }),
      );
      expect(labels(st).slice(0, 9)).toEqual([
        'A@1',
        'Rest@1',
        'B@1',
        'Rest between sets@1',
        'A@1',
        'Rest@1',
        'B@1',
        'C@1',
        'Round rest@1',
      ]);
      expect(st.slice(0, 7).map((s) => [s.set, s.sets, s.sid])).toEqual(
        Array(7)
          .fill(0)
          .map((_, i) => [i < 4 ? 1 : 2, 2, 'S']),
      );
      expect(st.filter((s) => s.sfirst).map((s) => `${s.label}${s.set}@${s.round}`)).toEqual([
        'A1@1',
        'A2@1',
        'A1@2',
        'A2@2',
      ]);
      expect(st[7].set).toBeUndefined();
    });

    it('a set runs in the rounds it is set to, and its Rest after comes after its last time through', () => {
      const st = build(
        routine([S([timed('A', 30)], { firstOnly: true, restAfter: 15 }), timed('B', 10)], { rounds: 2 }),
      );
      expect(labels(st)).toEqual(['A@1', 'Rest between sets@1', 'A@1', 'Rest@1', 'B@1', 'B@2']);
      expect(rTot(routine([S([timed('A', 30)], { count: 3 })]))).toBe(3 * 30 + 2 * 20);
    });

    it('Continue before every step: Next set between sets', () => {
      const st = build(routine([timed('W', 10), S([timed('A', 30)], { rest: 0 })], { hold: 'blocks' }));
      expect(labels(st)).toEqual(['W@1', '[Next block]', 'A@1', '[Next set]', 'A@1']);
    });

    it('boxing steps inside a set get their tones', () => {
      const st = build(routine([S([{ id: 'x', type: 'boxing', name: 'Box', work: 60, combos: 'hook' }])]));
      expect(st[0].tm.size).toBe(1);
    });
  });

  describe('Continue (hold)', () => {
    const blocks = [timed('A', 30), timed('B', 30)];

    it("'' starts everything on its own", () => {
      expect(build(routine(blocks, { rounds: 2 })).some((s) => s.type === 'wait')).toBe(false);
    });

    it("'rounds' waits for a tap before each next round, after the round rest", () => {
      const st = build(routine(blocks, { rounds: 3, rest: 60, hold: 'rounds' }));
      expect(labels(st)).toEqual([
        'A@1',
        'B@1',
        'Round rest@1',
        '[Next round]',
        'A@2',
        'B@2',
        'Round rest@2',
        '[Next round]',
        'A@3',
        'B@3',
      ]);
      expect(st[3].round).toBe(2);
    });

    it("'blocks' waits before every work step but the first", () => {
      const st = build(routine([timed('A', 30, { restAfter: 10 }), timed('B', 30)], { rounds: 2, hold: 'blocks' }));
      expect(labels(st)).toEqual([
        'A@1',
        'Rest@1',
        '[Next block]',
        'B@1',
        '[Next round]',
        'A@2',
        'Rest@2',
        '[Next block]',
        'B@2',
      ]);
    });

    it("'blocks' holds once before a sequence, not before each of its steps", () => {
      const st = build(
        routine([timed('A', 30), { id: 's', type: 'seq', name: 'S', work: 3, steps: 'one\ntwo\nthree' }], {
          hold: 'blocks',
        }),
      );
      expect(labels(st)).toEqual(['A@1', '[Next block]', 'one@1', 'two@1', 'three@1']);
    });

    it('no double tap when a sequence starts with its own tap step', () => {
      const st = build(
        routine([timed('A', 30), { id: 's', type: 'seq', name: 'S', steps: 'Get in position @tap\ngo @5' }], {
          hold: 'blocks',
        }),
      );
      expect(st.filter((s) => s.type === 'wait')).toHaveLength(1);
      expect(st.find((s) => s.type === 'wait')).toMatchObject({ seq: true, label: 'Get in position' });
    });
  });

  it('reps blocks: duration from reps, counts, tempo and breathers (none after the last rep)', () => {
    const [s] = build(
      routine([{ id: 'b', type: 'reps', name: 'Burpees', reps: 8, counts: 12, tempo: 1, repPause: 2, mode: 'guided' }]),
    );
    expect(s).toMatchObject({ type: 'reps', kind: 'work', reps: 8, counts: 12, tempo: 1, repPause: 2 });
    expect(s.dur).toBe(8 * 14 - 2);
  });

  it('reps blocks without their own tempo use the routine count length', () => {
    const [s] = build(
      routine([{ id: 'b', type: 'reps', name: 'R', reps: 2, counts: 4, mode: 'guided' }], { sec: 1.5 }),
    );
    expect(s.tempo).toBe(1.5);
    expect(s.dur).toBe(12);
  });

  it('reps cues come from a comma list', () => {
    const [s] = build(
      routine([{ id: 'b', type: 'reps', name: 'R', reps: 1, counts: 3, mode: 'guided', cues: ' down, up ,, jump ' }]),
    );
    expect(s.cues).toEqual(['down', 'up', 'jump']);
  });

  it('boxing blocks: combos one per line, defaults filled in', () => {
    const [s] = build(
      routine([{ id: 'bx', type: 'boxing', name: 'Box', work: 120, combos: '1-2\n\n 1-2-3 ', minGap: 1, maxGap: 2 }]),
    );
    expect(s).toMatchObject({
      boxing: true,
      combos: ['1-2', '1-2-3'],
      order: 'random',
      repeat: 1,
      poolPause: 0,
      vfit: '',
      bid: 'bx',
    });
  });

  it('sequence blocks: one step per line, with own times, taps and pauses', () => {
    const st = build(
      routine([{ id: 's', type: 'seq', name: 'Mobility', work: 4, steps: 'Cat\nCow @6\n@2\nHold @1:30\nReady? @tap' }]),
    );
    expect(st.map((s) => [s.type, s.label, s.dur])).toEqual([
      ['time', 'Cat', 4],
      ['time', 'Cow', 6],
      ['time', 'Pause', 2],
      ['time', 'Hold', 90],
      ['wait', 'Ready?', 10],
    ]);
    expect(st[2].q).toBe(true);
    expect(st.map((s) => s.si)).toEqual([0, 1, 2, 3, 4]);
  });

  it("a sequence's tap step waits for the tap, and its estimate counts in the length and time left (issue 248)", () => {
    const st = build(routine([{ id: 's', type: 'seq', name: 'S', work: 4, steps: 'Bands @1:00 @tap\nGo @20' }]));
    expect(st[0]).toMatchObject({ type: 'wait', label: 'Bands', dur: 60, est: true });
    expect(stepLen(st[0])).toBe(Infinity);
    expect(timeLeft(st, 0, 0)).toBe(80);
    expect([hasEst(st), hasEst(st, 1)]).toEqual([true, false]);
  });

  it('a tap step shows its own estimate, not the default one (issue 290)', () => {
    const st = build(
      routine([{ id: 's', type: 'seq', name: 'S', work: 4, steps: 'Ready @tap\nBands @1:00 @tap\nGo @20' }], {
        rounds: 2,
        hold: 'rounds',
      }),
    );
    expect(st[0]).toMatchObject({ type: 'wait', dur: 10, est: true, guess: true });
    expect(st[1].guess).toBeUndefined();
    // the second round's own Ready stands in for the hold between rounds (no double tap)
    expect(st.map((s) => [s.label, waitEst(s)])).toEqual([
      ['Ready', 0],
      ['Bands', 60],
      ['Go', 0],
      ['Ready', 0],
      ['Bands', 60],
      ['Go', 0],
    ]);
    expect(waitEst({ type: 'wait', kind: 'prep', label: 'Next round', round: 2 })).toBe(0);
  });

  it('reps counted by tapping count at their estimate, and still wait for the taps (issue 249)', () => {
    const tap = { id: 'p', type: 'reps', name: 'Push-ups', reps: 10, counts: 2, mode: 'tap' };
    const [s] = build(routine([tap], { sec: 1.5 }));
    expect(s).toMatchObject({ type: 'reps', mode: 'tap', dur: 30, est: true }); // as long as guided: 10 × 2 × 1.5 s
    expect(stepLen(s)).toBe(Infinity);
    expect(rTot(routine([tap], { sec: 1.5 }))).toBe(30);
    const own = build(routine([{ ...tap, est: 75 }, timed('A', 20)]));
    expect(own[0]).toMatchObject({ dur: 75, est: true });
    expect([timeLeft(own, 0, 15), hasEst(own), hasEst(own, 1)]).toEqual([60 + 20, true, false]);
    // guided reps aren't an estimate
    expect(build(routine([{ ...tap, mode: 'guided' }], { sec: 1.5 }))[0].est).toBeUndefined();
  });

  it("Continue waits count at the routine's estimate, or the default one, which the run screen doesn't show (issue 249)", () => {
    const blocks = [timed('A', 30), timed('B', 20)];
    const def = build(routine(blocks, { hold: 'blocks' })).filter((s) => s.type === 'wait');
    expect(def).toEqual([
      { type: 'wait', kind: 'prep', label: 'Next block', round: 1, dur: TAP_EST, est: true, guess: true },
    ]);
    expect(waitEst(def[0])).toBe(0);
    const r = routine(blocks, { rounds: 2, hold: 'rounds', holdEst: 40 });
    const own = build(r).filter((s) => s.type === 'wait');
    expect(own).toEqual([{ type: 'wait', kind: 'prep', label: 'Next round', round: 2, dur: 40, est: true }]);
    expect([waitEst(own[0]), stepLen(own[0]), rTot(r)]).toEqual([40, Infinity, 2 * 50 + 40]);
  });
});

describe('stepLen', () => {
  it('time steps last their duration; waits and tap reps until a tap', () => {
    expect(stepLen({ type: 'time', dur: 30 })).toBe(30);
    expect(stepLen({ type: 'time', dur: -1 })).toBe(0);
    expect(stepLen({ type: 'wait' })).toBe(Infinity);
    expect(stepLen({ type: 'reps', mode: 'tap', reps: 10 })).toBe(Infinity);
  });

  it('guided reps include the breather after the last rep (the step list stores it without)', () => {
    expect(stepLen({ type: 'reps', mode: 'guided', reps: 3, counts: 4, tempo: 1, repPause: 2 })).toBe(18);
  });
});

describe('boxing combos', () => {
  it('moves split on spaces, dashes and commas', () => {
    expect(movesOf('1-2 slip, 3—2')).toEqual(['1', '2', 'slip', '3', '2']);
    expect(moves('')).toBe(1);
    expect(moves('1-2-3')).toBe(3);
  });

  it('known moves get the same tone in every routine; others the next free one', () => {
    // a move of more than one word is joined with _ (spoken as a space)
    const tm = toneMap([{ type: 'boxing', combos: '1-2\njab cross\nlead_hook rear_hook\nslip duck roll\nspin' }]);
    expect(moveTones('1-2', tm)).toEqual([0, 1]);
    expect(moveTones('jab cross', tm)).toEqual([0, 1]);
    expect(moveTones('lead_hook rear_hook', tm)).toEqual([2, 3]);
    expect(moveTones('slip duck roll', tm)).toEqual([6, 7, 8]);
    expect(moveTones('spin', tm)).toEqual([9]);
    expect(moveTones('never-seen', tm)).toEqual([-1, -1]);
  });

  it('known moves have a stable id, however they are written', () => {
    const ids = (c) => movesOf(c).map(moveId);
    expect(ids('1-2-3-4-5-6')).toEqual(MOVES.slice(0, 6));
    expect(ids('jab cross straight')).toEqual(['jab', 'cross', 'cross']);
    expect(ids('Lead_hook rear_hook hook right_hook')).toEqual(['lead_hook', 'rear_hook', 'lead_hook', 'rear_hook']);
    expect(ids('uppercut rear_uppercut')).toEqual(['lead_uppercut', 'rear_uppercut']);
    expect(ids('slip duck roll bob weave')).toEqual(['slip', 'duck', 'roll', 'roll', 'roll']);
    expect(ids('directe linkse_hoek rechtse_opstoot ontwijk bukken')).toEqual([
      'cross',
      'lead_hook',
      'rear_uppercut',
      'slip',
      'duck',
    ]);
    expect(ids('Forward faint spin 12')).toEqual([null, null, null, null]);
  });

  it("a move's tone is its place in MOVES", () => {
    const tm = toneMap([{ type: 'boxing', combos: MOVES.join(' ') }]);
    expect(moveTones(MOVES.join(' '), tm)).toEqual(MOVES.map((m, i) => i));
  });
});

describe('timeLeft: the workout still to go', () => {
  const st = build(routine([timed('A', 30), timed('B', 20)], { rounds: 2, rest: 60, prep: 10 }));
  it('at the start it is the whole workout', () => {
    expect(timeLeft(st, 0, 0)).toBe(rTot(routine([timed('A', 30), timed('B', 20)], { rounds: 2, rest: 60, prep: 10 })));
  });
  it('counts what is left of the step and every step after it', () => {
    expect(timeLeft(st, 1, 12)).toBe(18 + 20 + 60 + 30 + 20);
  });
  it('never goes below zero, also past the end of a step', () => {
    expect(timeLeft(st, st.length - 1, 99)).toBe(0);
  });
  it('a step without a length counts as nothing', () => {
    const w = [{ type: 'wait', kind: 'prep', label: 'Tap', round: 1 }, ...st];
    expect(timeLeft(w, 0, 5)).toBe(timeLeft(st, 0, 0));
  });
});
