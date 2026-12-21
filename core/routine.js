/* The routine model: presets, migration of older data, repair of blocks, and what a routine's settings mean.
   No DOM or browser UI: runs in any JavaScript engine. */
import { parseDur } from './time.js';
/* The routine format as types, for `npm run typecheck` and editors (schema/routine.schema.json is the full description,
   with what each field means). Data from storage, sync or an import can be older or broken: mig() and norm() bring it
   into this shape, so code that takes a Routine can rely on it. */
/* A routine's blocks are its steps, and sets (issue 158): a set holds steps of its own, one level deep, and plays them
   count times. Until v5 a Rest block was a step of its own; MIGRATIONS[5] turns it into rests between steps. */
/** @typedef {'reps' | 'timed' | 'boxing' | 'seq' | 'set'} BlockType */
/**
 * @typedef {object} Block
 * @property {string} id unique within the routine
 * @property {BlockType} type
 * @property {string} name
 * @property {boolean} [firstOnly] only in the first round (warm-up)
 * @property {boolean} [lastOnly] only in the last round (finisher)
 * @property {number} [restAfter]
 * @property {number} [work] timed, boxing, rest: duration · seq: time per step
 * @property {number} [tempo] reps, boxing: own count length (s); 0 or absent: the routine's sec
 * @property {number} [reps]
 * @property {number} [counts] counts per rep
 * @property {'guided' | 'tap'} [mode]
 * @property {number} [repPause]
 * @property {number} [est] reps counted by tapping: about how long they take (s); absent: worked out as if guided (issue 249)
 * @property {string} [cues] comma-separated, said instead of the count numbers
 * @property {'both' | 'cue' | 'number'} [display]
 * @property {string} [cue] timed: said at the start
 * @property {string} [combos] boxing: one combo per line
 * @property {number} [minGap]
 * @property {number} [maxGap]
 * @property {'random' | 'shuffle' | 'sequence'} [order] boxing: which combo is called next
 * @property {number} [repeat]
 * @property {number} [poolPause]
 * @property {'' | 'wait' | 'pace' | 'tones'} [vfit]
 * @property {string} [steps] seq: one step per line
 * @property {'work' | 'rest'} [kind] timed: a rest (shown and played as one) instead of work; absent: work (issue 158)
 * @property {number} [count] set: how many times its steps play
 * @property {number} [rest] set: rest between sets (s), none after the last
 * @property {Block[]} [blocks] set: its steps, never a set
 */
/**
 * @typedef {object} Sound a routine's own sound & voice (all of SND), or the Settings ones
 * @property {boolean} [beeps]
 * @property {boolean} [voice]
 * @property {string} [lang]
 * @property {string} [voiceURI]
 * @property {'every' | 'reps' | 'off'} [speakCounts]
 * @property {number} [countdown]
 * @property {number} [rate]
 * @property {number} [pitch]
 */
/**
 * @typedef {object} Routine
 * @property {string} id
 * @property {string} name
 * @property {number} rounds
 * @property {number} rest rest between rounds (s)
 * @property {number} prep get ready (s)
 * @property {Block[]} blocks
 * @property {number} [cv] format version (CV)
 * @property {string} [icon]
 * @property {string} [color]
 * @property {string} [notes]
 * @property {number} [sec] count length (s)
 * @property {'rounds' | 'blocks'} [hold]
 * @property {number} [holdEst] Continue: about how long each wait for a tap takes (s); absent: TAP_EST (issue 249)
 * @property {number[]} [days] 0 = Sunday … 6 = Saturday
 * @property {'am' | 'mid' | 'pm'} [when]
 * @property {string[]} [skip]
 * @property {string[]} [add]
 * @property {boolean} [archived]
 * @property {boolean} [nolog]
 * @property {boolean} [streak]
 * @property {Sound} [snd]
 * @property {number} [upd] last change (ms since 1970)
 */
/**
 * One line of a sequence block: its text and time (s); tap: waits for a tap, and dur is an estimate (def: the default
 * one, TAP_EST, as the line gives none) · bad: the time v couldn't be read ·
 * q: a silent pause
 * @typedef {{ t: string, dur: number, tap?: boolean, def?: boolean, bad?: boolean, v?: string, q?: boolean }} SeqStep
 */
const ROUTINE_ICONS = [
  'activity',
  'wind',
  'zap',
  'flame',
  'glove',
  'dumbbell',
  'timer',
  'heart',
  'target',
  'trending',
  'mountain',
  'repeat',
  'star',
  'basketball',
  'soccer',
  'volleyball',
  'tennis',
  'medball',
  'juggle',
  'bounce',
];
const EMOJI2IC = {
  '🌪️': 'wind',
  '🌪': 'wind',
  '⚡': 'zap',
  '🔥': 'flame',
  '🥊': 'glove',
  '💪': 'dumbbell',
  '🏋️': 'dumbbell',
  '🏋': 'dumbbell',
  '⏱': 'timer',
  '⏱️': 'timer',
  '❤️': 'heart',
  '🎯': 'target',
  '🏀': 'basketball',
  '⚽': 'soccer',
  '🏐': 'volleyball',
  '🎾': 'tennis',
  '⚾': 'tennis',
  '🤹': 'juggle',
};
const iconKey = (r) => (ROUTINE_ICONS.includes(r && r.icon) ? r.icon : 'activity');
const uid = () => Math.random().toString(36).slice(2, 10);
const PRESETS = () => PRESETS0().map((p) => ({ ...p, cv: CV, sec: 1 }));
const PRESETS0 = () => [
  {
    id: 'p-burpees12',
    name: 'Burpees 12-count',
    icon: 'wind',
    color: 'orange',
    rounds: 3,
    rest: 75,
    prep: 10,
    notes:
      'Breathe in on the way down (1–4), out on the push-up (5) and the jump (12). Pick a pace you can hold for 3 rounds.',
    blocks: [
      {
        id: uid(),
        type: 'reps',
        name: 'A · Reps',
        reps: 8,
        counts: 12,
        mode: 'guided',
        repPause: 2,
        cues: '',
        lastOnly: false,
        restAfter: 0,
      },
      {
        id: uid(),
        type: 'reps',
        name: 'B · Finisher non-stop',
        reps: 5,
        counts: 12,
        tempo: 0.8,
        mode: 'guided',
        repPause: 0,
        cues: '',
        lastOnly: true,
        restAfter: 0,
      },
    ],
  },
  {
    id: 'p-snack',
    name: 'Quick burpee snack',
    icon: 'zap',
    color: 'yellow',
    rounds: 1,
    rest: 0,
    prep: 5,
    notes: 'Short version: 6 burpees, ~2 min.',
    blocks: [
      {
        id: uid(),
        type: 'reps',
        name: 'Burpees',
        reps: 6,
        counts: 12,
        mode: 'guided',
        repPause: 2,
        cues: '',
        lastOnly: false,
        restAfter: 0,
      },
    ],
  },
  {
    id: 'p-tabata',
    name: 'Burpee Tabata',
    icon: 'flame',
    color: 'red',
    rounds: 8,
    rest: 10,
    prep: 10,
    notes: '20 s max effort, 10 s rest, 8 rounds.',
    blocks: [
      {
        id: uid(),
        type: 'timed',
        name: 'Burpees — max reps',
        work: 20,
        cue: 'Go go go',
        lastOnly: false,
        restAfter: 0,
      },
    ],
  },
  {
    id: 'p-boxing',
    name: 'Boxing 3 × 3 min',
    icon: 'glove',
    color: 'blue',
    rounds: 3,
    rest: 60,
    prep: 10,
    notes: '1 jab · 2 cross · 3 lead hook · 4 rear hook · 5 lead uppercut · 6 rear uppercut',
    blocks: [
      {
        id: uid(),
        type: 'boxing',
        name: 'Shadow boxing',
        work: 180,
        combos: '1-2\n1-1-2\n1-2-3\n1-2-3-2\n1-6-3-2\n2-3-2\n1-2 slip slip\n3-2-3\njab body\n1-2-5-2',
        minGap: 1,
        maxGap: 2,
        lastOnly: false,
        restAfter: 0,
      },
    ],
  },
  {
    id: 'p-pushup',
    name: 'Push-up tap counter',
    icon: 'dumbbell',
    color: 'green',
    rounds: 3,
    rest: 60,
    prep: 5,
    notes: 'Tap the circle for each rep — set pace yourself.',
    blocks: [
      {
        id: uid(),
        type: 'reps',
        name: 'Push-ups',
        reps: 15,
        counts: 1,
        tempo: 2,
        mode: 'tap',
        repPause: 0,
        cues: '',
        lastOnly: false,
        restAfter: 0,
      },
    ],
  },
];
const DEF_SET = {
  voice: true,
  beeps: true,
  lang: 'en-US',
  voiceURI: '',
  pitch: 1,
  speakCounts: 'every',
  countdown: 3,
  vibrate: true,
  volume: 0.8,
  rate: 1.1,
  wake: true,
};
/* sound & voice: Settings, or a routine's own (r.snd: all of SND). Not the volume: that is one per device, for the whole app
   (a volume older routines still have is kept, so exports and other devices keep working, but not used) */
const SND = ['beeps', 'voice', 'lang', 'voiceURI', 'speakCounts', 'countdown', 'rate', 'pitch'];
const sndCopy = (o) => Object.fromEntries(SND.map((k) => [k, o[k]]));
const PRESET_IDS = () => {
  const m = {};
  PRESETS().forEach((p) => (m[p.name] = p.id));
  return m;
};
/* The routine format has a version, cv (schema/routine.schema.json). A change to the format adds a step to MIGRATIONS that
   brings a routine from the version before up to its own, and bumps CV. mig runs the steps a routine still needs; every
   place routines come in (storage, sync, import, a running workout) goes through it. Routines without cv are read as v2,
   the format before the schema; v1 (pre-October 2026, relative count lengths) is no longer read. */
const CV = 5;
const MIGRATIONS = {
  // v3: older forms the app used to translate on every read are stored in their current form
  3: (r) => {
    const x = { ...r };
    if (x.hold === true) x.hold = 'rounds';
    else if (x.hold !== 'rounds' && x.hold !== 'blocks') delete x.hold;
    if (x.icon in EMOJI2IC) x.icon = EMOJI2IC[x.icon];
    if (x.lang) {
      if (!x.snd) x.snd = { ...sndCopy(DEF_SET), lang: x.lang }; // a voice language only: its own sound & voice
      delete x.lang;
    }
    ['skip', 'add'].forEach((k) => {
      if (typeof x[k] === 'string') x[k] = [x[k]];
    });
    return x;
  },
  // v4: optional time estimates for reps counted by tapping (a block's est) and Continue waits (holdEst), issue 249.
  // Nothing to change: the version only tells an older device that it may not know these fields (isNewer)
  4: (r) => r,
  // v5: sets (a set block, issue 158), and the Rest block goes: rests between steps instead, the total time unchanged
  5: (r) => restsBetween(r),
};
/**
 * A routine from a newer version of the app (cv above this app's CV, issue 155): this app may not know all of its
 * fields, so it leaves it exactly as it is: no repairs, no edits, nothing written back
 * @param {any} r
 * @returns {boolean}
 */
const isNewer = (r) => !!r && typeof r === 'object' && +r.cv > CV;
/**
 * @param {any} r a routine as stored, synced or imported, in any older format
 * @returns {any} the same in the current format (cv: CV); anything that isn't an object as it was
 */
function mig(r) {
  if (!r || typeof r !== 'object' || r.cv >= CV) return r;
  let x = r;
  for (let v = Math.max(2, r.cv | 0) + 1; v <= CV; v++) x = MIGRATIONS[v](x);
  return { ...x, cv: CV };
}
/* repair blocks: every block needs a unique id (inputs edit blocks by id) and its type's defaults */
const BDEF = {
  reps: { name: 'Reps', reps: 10, counts: 12, mode: 'guided', repPause: 0, cues: '', display: 'both' },
  timed: { name: 'Work', work: 30, cue: '' },
  boxing: { name: 'Shadow boxing', work: 120, combos: '1-2', minGap: 1, maxGap: 2 },
  seq: { name: 'Sequence', work: 3, steps: '' },
  set: { name: '', count: 2, rest: 0, blocks: [] },
};
/**
 * @param {any} r
 * @returns {Routine}
 */
function norm(r) {
  if (!r || typeof r !== 'object' || isNewer(r)) return r;
  const seen = new Set();
  let fixed = false;
  const one = (b, i) => {
    // a Rest block from a hand-made v5 file: a timed rest, which is what v5 has instead
    const rb = b.type === 'rest' ? { ...b, type: 'timed', kind: 'rest' } : b;
    const t = BDEF[rb.type] ? rb.type : 'timed';
    let id = rb.id != null && rb.id !== '' ? String(rb.id) : '';
    if (!id || seen.has(id)) {
      id = (r.id || 'r') + '-b' + i;
      while (seen.has(id)) id += 'x';
    }
    seen.add(id);
    const x = { ...BDEF[t], lastOnly: false, restAfter: 0, ...rb, id, type: t };
    [
      'reps',
      'counts',
      'repPause',
      'work',
      'minGap',
      'maxGap',
      'restAfter',
      'tempo',
      'repeat',
      'poolPause',
      'rest',
    ].forEach((k) => {
      if (k in x && typeof x[k] !== 'number') {
        const n = +x[k];
        x[k] = isFinite(n) ? n : (BDEF[t][k] ?? 0);
      }
    });
    if (t === 'set') {
      if (!Number.isInteger(x.count) || x.count < 1) x.count = Math.max(1, Math.round(+x.count) || 1);
      // one level deep: a set inside a set gives its steps to the outer one
      const inner = (Array.isArray(x.blocks) ? x.blocks : [])
        .filter((c) => c && typeof c === 'object')
        .flatMap((c) => (c.type === 'set' ? (Array.isArray(c.blocks) ? c.blocks : []) : [c]))
        .filter((c) => c && typeof c === 'object');
      x.blocks = inner.map((c, j) => one(c, i + '-' + j));
    }
    if (JSON.stringify(x) !== JSON.stringify(b)) fixed = true;
    return x;
  };
  const blocks = (Array.isArray(r.blocks) ? r.blocks : [])
    .filter((b) => b && typeof b === 'object')
    .map(one)
    .filter((b) => b.type !== 'set' || b.blocks.length > 0); // a set with no steps plays nothing
  if (blocks.length !== (Array.isArray(r.blocks) ? r.blocks.filter((b) => b && typeof b === 'object').length : 0))
    fixed = true;
  const out = { ...r, blocks };
  if (!Number.isInteger(out.rounds) || out.rounds < 1) {
    out.rounds = Math.max(1, Math.round(+out.rounds) || 1);
    fixed = true;
  }
  if (typeof out.rest !== 'number') {
    out.rest = +out.rest || 0;
    fixed = true;
  }
  if (typeof out.prep !== 'number') {
    out.prep = +out.prep || 0;
    fixed = true;
  }
  if (!out.name) {
    out.name = 'Routine';
    fixed = true;
  }
  return fixed || !Array.isArray(r.blocks) ? out : r;
}
/**
 * @param {any[]} list
 * @returns {Routine[]}
 */
function canon(list) {
  list = list.filter((r) => r && typeof r === 'object').map((r) => norm(mig(r)));
  const P = PRESET_IDS(),
    have = new Set(list.map((r) => r.id));
  return list.map((r) => {
    const pid = P[r.name];
    if (pid && r.id !== pid && !have.has(pid) && !isNewer(r)) {
      have.add(pid);
      return { ...r, id: pid };
    }
    return r;
  });
}
const sig = (/** @type {Routine} */ r) => {
  const { upd, ...x } = r;
  return JSON.stringify(x);
};
/* Sequence block: one step per line, spoken and shown as typed. "@6" (s), "@1.5", "@1:30" or "@tap" at the end of a line
   gives it its own time or waits for a tap; other lines get the block's time per step; a line with only a time is a silent pause.
   A line that waits for a tap may give a time too, "@1:00 @tap": an estimate of how long it takes, for the timeline and the
   routine's length; the workout still waits for the tap (issue 248). Without one it counts as TAP_EST. "@tap @1:00" reads the same. */
// how long a step that waits for a tap counts when it doesn't say (s): about as long as "Ready? @tap" takes
const TAP_EST = 10;
/** @param {string} v */
function stepSec(v) {
  v = v.replace(/,/g, '.');
  const m = v.match(/^(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?$/);
  if (m) return +m[1];
  const s = parseDur(v);
  return s > 0 ? s : NaN;
}
/**
 * @param {Block} b
 * @returns {SeqStep[]}
 */
function seqSteps(b) {
  const d = +b.work > 0 ? +b.work : 3;
  return (b.steps || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      // a time after @tap reads as if it came before it
      const sw = l.match(/^(.*?)\s*@\s*tap\s*(@[^@]*)$/i);
      if (sw) l = `${sw[1]} ${sw[2]} @tap`.trim();
      const tap = l.match(/^(.*?)\s*@\s*tap$/i);
      if (!tap) return seqLine(l, d);
      const x = seqLine(tap[1], 0);
      if (!/@/.test(tap[1]) || x.bad)
        return { t: tap[1], tap: true, dur: TAP_EST, def: true, ...(x.bad ? { bad: true, v: x.v } : {}) };
      return { t: x.q ? '' : x.t, tap: true, dur: x.dur };
    });
}
// one line of a sequence without @tap: its own time after the last @, or the block's time per step d
function seqLine(/** @type {string} */ l, /** @type {number} */ d) {
  const m = l.match(/^(.*?)\s*@\s*([^@]*)$/);
  if (!m) return { t: l, dur: d };
  const t = m[1].trim(),
    s = stepSec(m[2].trim().toLowerCase());
  if (!(s > 0)) return { t: l, dur: d, bad: true, v: m[2].trim() };
  return t ? { t, dur: s } : { t: 'Pause', dur: s, q: true };
}
/* Every step that ends with a tap has a time estimate, for the timeline, the clock and the routine's length; the workout
   still waits for the tap (issues 248, 249). Reps counted by tapping: the block's own (est), or as long as they would take
   guided, at the counts and seconds per count it has. A Continue wait: the routine's own (holdEst), or TAP_EST. */
// a block's length includes an estimate (a sequence line that waits for a tap, reps counted by tapping): it reads as approximate
const hasEstimate = (/** @type {Block} */ b) =>
  (b.type === 'set' && (b.blocks || []).some(hasEstimate)) ||
  (b.type === 'seq' && seqSteps(b).some((x) => x.tap)) ||
  (b.type === 'reps' && b.mode === 'tap');
/**
 * How long a reps block takes guided, at its counts and seconds per count (s)
 * @param {Block} b
 * @param {Routine} r
 * @returns {number}
 */
function repsLen(b, r) {
  const t = b.tempo > 0 ? b.tempo : r.sec || 1,
    n = Math.max(1, b.reps | 0);
  return n * Math.max(1, b.counts | 0) * t + (n - 1) * (b.repPause || 0);
}
/**
 * @param {Block} b
 * @param {Routine} r
 * @returns {number} s; reps counted by tapping: their estimate
 */
function bDur(b, r) {
  if (b.type === 'set') {
    const L = b.blocks || [],
      n = Math.max(1, b.count | 0);
    const once = L.reduce((a, x, i) => a + bDur(x, r) + (i < L.length - 1 ? +x.restAfter || 0 : 0), 0);
    return n * once + (n - 1) * (+b.rest || 0);
  }
  if (b.type === 'seq') return seqSteps(b).reduce((a, x) => a + x.dur, 0);
  if (b.type === 'reps') return b.mode === 'tap' && +b.est > 0 ? +b.est : repsLen(b, r);
  return +b.work || 0;
}
/**
 * How long each Continue wait is said to take (s): the routine's own, or TAP_EST
 * @param {Routine} r
 */
const holdLen = (r) => (+r.holdEst > 0 ? +r.holdEst : TAP_EST);

// A block runs in every round, or only in the first round (warm-up) or only in the last round (finisher)
/**
 * @param {Block} b
 * @param {boolean} first
 * @param {boolean} last
 */
function inRound(b, first, last) {
  return b.firstOnly ? first : b.lastOnly ? last : true;
}
/* Continue: '' = auto-start; 'rounds' = wait for a tap before each next round; 'blocks' = before each next block */
/**
 * @param {Routine} r
 * @returns {'' | 'rounds' | 'blocks'}
 */
function holdMode(r) {
  return r.hold === 'blocks' || r.hold === 'rounds' ? r.hold : '';
}
/* logging per routine: nolog = No logging; streak:false = Log only (the workout is logged with streak:false: in history, not in streaks); neither = Log and count for streak */
/**
 * @param {Routine} r
 * @returns {'off' | 'log' | 'streak'}
 */
function logMode(r) {
  return r.nolog ? 'off' : r.streak === false ? 'log' : 'streak';
}
/* what a new step of each kind starts as in the editor: plain and short, so adding one doesn't make a routine minutes
   longer by surprise (issue 151 review, point 7) */
const NEW_BLOCK = {
  reps: { name: 'Reps', reps: 10, counts: 2, mode: 'guided', repPause: 0, cues: '', display: 'both' },
  timed: { name: 'Work', work: 30, cue: '' },
  boxing: { name: 'Shadow boxing', work: 120, combos: '1-2\n1-2-3\n1-1-2\n2-3-2', minGap: 1, maxGap: 2 },
  seq: { name: 'Sequence', work: 3, steps: 'Ready @tap\nStep one\nStep two\nHold @10' },
};
/**
 * A new step of a kind, as the editor adds it.
 * @param {BlockType} t
 * @param {string} id
 * @returns {Block}
 */
function newBlock(t, id) {
  return /** @type {Block} */ ({ id, type: t, lastOnly: false, restAfter: 0, ...NEW_BLOCK[t] });
}
/**
 * Every step of a routine in order, those inside a set too (not the sets themselves)
 * @param {Routine} r
 * @returns {Block[]}
 */
const allSteps = (r) => (r.blocks || []).flatMap((b) => (b.type === 'set' ? b.blocks || [] : [b]));
/**
 * A block by its id, a set or a step, also inside a set
 * @param {Routine} r
 * @param {string} id
 * @returns {Block | undefined}
 */
function findB(r, id) {
  for (const b of r.blocks || []) {
    if (b.id === id) return b;
    if (b.type === 'set') {
      const c = (b.blocks || []).find((x) => x.id === id);
      if (c) return c;
    }
  }
  return undefined;
}
/**
 * The set a step is in, if any
 * @param {Routine} r
 * @param {string} id
 * @returns {Block | undefined}
 */
const setOf = (r, id) => (r.blocks || []).find((b) => b.type === 'set' && (b.blocks || []).some((x) => x.id === id));
/**
 * The list a block is in: the routine's blocks, or its set's steps
 * @param {Routine} r
 * @param {string} id
 * @returns {Block[]}
 */
const listOf = (r, id) => {
  const s = setOf(r, id);
  return s ? s.blocks : r.blocks;
};
/**
 * Picked steps into a set of 2 (issue 158), where the first of them was. Steps that weren't next to each other move
 * together (moved: true). Where all of them ran in the same rounds, the set does; the last one's Rest after becomes the
 * set's, as a Rest after on a set's last step isn't played. Steps already in a set, and sets, stay where they are.
 * @param {Routine} r
 * @param {string[]} ids
 * @param {string} sid the new set's id
 * @returns {{ blocks: Block[], moved: boolean } | null} the routine's new blocks; null: nothing to put in a set
 */
function group(r, ids, sid) {
  const at = r.blocks.map((b, i) => (ids.includes(b.id) && b.type !== 'set' ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return null;
  const picked = at.map((i) => ({ ...r.blocks[i] }));
  const runs = (/** @type {Block} */ b) => (b.firstOnly ? 'first' : b.lastOnly ? 'last' : 'all');
  const same = picked.every((b) => runs(b) === runs(picked[0])) ? runs(picked[0]) : 'all';
  const last = picked[picked.length - 1];
  const set = /** @type {Block} */ ({
    id: sid,
    type: 'set',
    name: '',
    count: 2,
    rest: 0,
    ...(same === 'first' ? { firstOnly: true } : {}),
    lastOnly: same === 'last',
    restAfter: +last.restAfter || 0,
    blocks: picked.map((b) => {
      const { firstOnly, ...x } = b;
      return { ...x, lastOnly: false };
    }),
  });
  set.blocks[set.blocks.length - 1].restAfter = 0;
  const blocks = r.blocks.filter((b, i) => !at.includes(i));
  blocks.splice(at[0], 0, set);
  return { blocks, moved: at[at.length - 1] - at[0] !== at.length - 1 };
}
/**
 * A set's steps back in the routine where it was, each running in the set's rounds, the last with the set's Rest after
 * @param {Routine} r
 * @param {string} sid
 * @returns {Block[]} the routine's new blocks
 */
function ungroup(r, sid) {
  const i = r.blocks.findIndex((b) => b.id === sid && b.type === 'set');
  if (i < 0) return r.blocks;
  const s = r.blocks[i],
    L = (s.blocks || []).map((b) => ({ ...b, lastOnly: !!s.lastOnly, ...(s.firstOnly ? { firstOnly: true } : {}) }));
  if (L.length) L[L.length - 1].restAfter = (+L[L.length - 1].restAfter || 0) + (+s.restAfter || 0);
  return [...r.blocks.slice(0, i), ...L, ...r.blocks.slice(i + 1)];
}
/* MIGRATIONS[5]: a Rest block becomes a rest between steps without changing how long the workout takes, or when its
   time can't be kept that way, or it has a name of its own ("Walk"), a timed rest (kind rest) in its place.
   - after a step that runs in the same rounds, and always right before it: that step's Rest after (two in a row add up).
     Not when it ends the last round: a Rest after is never played there;
   - first in every round it runs in, those being every round after the first (Rest between rounds), round 1 (Get
     ready), or both. */
function restsBetween(r) {
  if (!Array.isArray(r.blocks)) return r;
  const n = Math.max(1, Math.round(+r.rounds) || 1);
  const ok = (/** @type {any} */ b) => !!b && typeof b === 'object';
  const isRest = (/** @type {any} */ b) => ok(b) && b.type === 'rest';
  const runs = (/** @type {any} */ b) => [...Array(n)].map((_, k) => k + 1).filter((k) => inRound(b, k === 1, k === n));
  let bl = r.blocks.slice(),
    prep = +r.prep || 0,
    rest = +r.rest || 0,
    i;
  const out = { ...r };
  while ((i = bl.findIndex(isRest)) >= 0) {
    const x = bl[i],
      w = Math.max(0, +x.work || 0),
      S = runs(x);
    const drop = () => (bl = bl.filter((_, j) => j !== i));
    if (!x.name || x.name === 'Rest') {
      if (!S.length) {
        drop(); // it never runs
        continue;
      }
      // in each round it runs in: the step before it, and whether anything comes after it
      const at = S.map((k) => {
        const l = bl.filter((b) => ok(b) && inRound(b, k === 1, k === n)),
          j = l.indexOf(x);
        return { k, p: j > 0 ? l[j - 1] : null, end: j === l.length - 1 };
      });
      const p = at[0].p;
      if (at.every((a) => a.p === p)) {
        if (p && runs(p).join() === S.join() && !at.some((a) => a.k === n && a.end)) {
          bl[bl.indexOf(p)] = { ...p, restAfter: (+p.restAfter || 0) + w };
          drop();
          continue;
        }
        const later = S.filter((k) => k > 1);
        if (!p && (later.length === n - 1 || !later.length)) {
          if (S.includes(1)) prep += w;
          if (later.length) rest += w;
          drop();
          continue;
        }
      }
    }
    const { work, restAfter, ...keep } = x;
    bl[i] = { ...keep, type: 'timed', kind: 'rest', name: x.name || 'Rest', work: w, restAfter: 0 };
  }
  if (prep !== (+r.prep || 0)) out.prep = prep;
  if (rest !== (+r.rest || 0)) out.rest = rest;
  return { ...out, blocks: bl };
}
export {
  NEW_BLOCK,
  newBlock,
  allSteps,
  findB,
  setOf,
  listOf,
  group,
  ungroup,
  ROUTINE_ICONS,
  CV,
  isNewer,
  iconKey,
  uid,
  PRESETS,
  DEF_SET,
  sndCopy,
  mig,
  norm,
  canon,
  sig,
  seqSteps,
  TAP_EST,
  hasEstimate,
  bDur,
  repsLen,
  holdLen,
  inRound,
  holdMode,
  logMode,
};
