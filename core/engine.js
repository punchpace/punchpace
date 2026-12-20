/* The timer engine: where a workout is at a given time, which combo comes next, which cues a second or count gets,
   the beeps ahead (for the background), and the cues the editor's preview plays. Times are ms on the wall clock. No DOM or browser UI: runs in any JavaScript engine. */
import { mig, norm } from './routine.js';
import { build, moves, stepLen } from './steps.js';
/** @typedef {import('./steps.js').Step} Step */
/* the beeps of a workout from step i0 (started at s0, ms) on, as they will sound: {ms, f (Hz), d (s), type, vol}, in order, up to an hour
   ahead of now and until a step that waits for a tap, or to the end bell. {box, i, s0}: Tones only combo calls of step i (drawn by the caller).
   cd(s): countdown beeps (last s) of step s */
/**
 * @param {Step[]} steps
 * @param {number} i0
 * @param {number} s0
 * @param {number} now
 * @param {(s: Step) => number} cd
 */
function cuePlan(steps, i0, s0, now, cd) {
  const ev = [],
    at = (ms, f, d, type = 'sine', vol = 1) => ev.push({ ms, f, d, type, vol }),
    bellAt = (ms) => [0, 180, 360].forEach((d) => at(ms + d, 1320, 0.35, 'triangle'));
  for (let i = i0; i < steps.length; i++) {
    const s = steps[i],
      L = stepLen(s);
    if (s0 - now > 3600e3) return ev; // up to an hour ahead
    if (i > i0) {
      if (s.type === 'wait') at(s0, 784, 0.2);
      else if (s.kind === 'work') at(s0, 1046, 0.25, 'square', 0.6);
      else if (s.kind === 'rest') bellAt(s0);
    } // same as enter()
    if (!isFinite(L)) return ev; // waits for a tap
    if (s.type === 'time')
      for (let k = Math.min(cd(s), Math.ceil(s.dur)); k > 0; k--)
        at(s0 + Math.max(0, s.dur - k) * 1000, k === 1 ? 880 : 660, 0.12); // same as tick()
    else if (s.mode === 'guided') {
      const per = s.counts * s.tempo + s.repPause;
      for (let r = 0; r < s.reps; r++)
        for (let k = 0; k < s.counts; k++) {
          const t = s0 + (r * per + k * s.tempo) * 1000;
          if (k) at(t, 740, 0.06, 'sine', 0.5);
          else at(t, 1175, 0.12, 'square', 0.7);
        }
    } // same as countFx()
    if (s.boxing && s.vfit === 'tones' && s.combos.length) ev.push({ box: true, i, s0 });
    s0 += L * 1000;
  }
  bellAt(s0);
  return ev;
} // done
const countdownOf = (/** @type {Step} */ s, /** @type {number} */ countdown) =>
  s.seq && s.dur < 10 ? 0 : countdown | 0; // countdown beeps (last s): none on short sequence steps
const boxStr = (b) => JSON.stringify(b || {}, (k, v) => (v instanceof Set ? [...v] : v));
function unbox(s) {
  let b = {};
  try {
    b = JSON.parse(s || '{}') || {};
  } catch (e) {}
  Object.values(b).forEach((B) => {
    if (B && typeof B === 'object') B.seen = new Set(B.seen || []);
  });
  return b;
}
/* where a workout is at time now (ms), from step i that started at s0: the step it is in and when that started (moved: not i any more),
   or done (the last step ended at end). late: ms since the last step change. wait: a following device gives the playing one a moment to finish first */
/**
 * @param {Step[]} steps
 * @param {number} i
 * @param {number} s0
 * @param {number} now
 * @param {boolean} [wait]
 */
function advance(steps, i, s0, now, wait) {
  let moved = false,
    late = 0;
  for (let n = 0; n < 1e4; n++) {
    const end = s0 + stepLen(steps[i]) * 1000;
    if (!(now >= end)) break;
    late = now - end;
    if (i + 1 >= steps.length) {
      if (wait && late < 3000) break;
      return { i, s0, moved, late, end, done: true };
    }
    i++;
    s0 = end;
    moved = true;
  }
  return { i, s0, moved, late, done: false };
}
/* the next call of boxing step s; box: the draw state per block (which combos were called, the shuffle bag, repeats left) */
/**
 * @param {Step} s
 * @param {Record<string, any>} box
 * @returns {string}
 */
function drawCombo(s, box) {
  const L = s.combos,
    n = L.length;
  if (!n) return '';
  const B = box[s.bid] || (box[s.bid] = { i: -1, left: 0, bag: [], last: -1, num: 0, seen: new Set() });
  B.poolDone = false;
  if (B.left > 0) {
    B.left--;
    poolChk(B, n);
    return L[B.last];
  } // repeat same combo
  let k;
  if (s.order === 'sequence') {
    k = (B.last + 1) % n;
  } else if (s.order === 'shuffle') {
    if (!B.bag.length) {
      B.bag = [...Array(n).keys()].sort(() => Math.random() - 0.5);
      if (n > 1 && B.bag[0] === B.last) B.bag.push(B.bag.shift());
    }
    k = B.bag.shift();
  } else {
    k = (Math.random() * n) | 0;
    if (n > 1 && k === B.last) k = (k + 1 + ((Math.random() * (n - 1)) | 0)) % n;
  }
  B.last = k;
  B.left = s.repeat - 1;
  B.num = k + 1;
  B.seen.add(k);
  poolChk(B, n);
  return L[k];
}
function poolChk(B, n) {
  if (B.left === 0 && B.seen.size >= n) {
    B.poolDone = true;
    B.seen = new Set();
  }
}
const comboGap = (/** @type {Step} */ s, /** @type {string} */ c, /** @type {Record<string, any>} */ box) =>
  moves(c) * (s.cl || 1) +
  s.minGap +
  Math.random() * Math.max(0, s.maxGap - s.minGap) +
  (s.poolPause > 0 && box[s.bid] && box[s.bid].poolDone ? s.poolPause : 0); // until the next call, right after drawCombo drew c
/* a timed step at a new whole second left (sec): beep = countdown beep pitch (0: none), count: also say the number, halfway / ten: say so. cd: countdown beeps (last s) */
/**
 * @param {Step} s
 * @param {number} sec
 * @param {number} cd
 */
function secondCues(s, sec, cd) {
  const b = sec <= cd && sec > 0,
    w = s.kind === 'work';
  return {
    beep: b ? (sec === 1 ? 880 : 660) : 0,
    count: b && !w && sec <= 3,
    halfway: w && !s.boxing && sec === Math.floor(s.dur / 2) && s.dur >= 20,
    ten: w && sec === 10 && s.dur >= 30,
  };
}
/* a guided reps step at t s: rep (0-based) and count c (0-based; -2 = breather) */
/**
 * @param {Step} s
 * @param {number} t
 */
function guidedAt(s, t) {
  const per = s.counts * s.tempo + s.repPause,
    rep = Math.floor(t / per),
    inRep = t - rep * per;
  return { rep, c: inRep < s.counts * s.tempo ? Math.floor(inRep / s.tempo) : -2 };
}
/**
 * A cue of the editor's preview with sound (issue 242): what the run screen plays at `at` (s on the routine's clock).
 * enter: step i starts (its beep and announcement, enter() in ui/runner.js); sec: a timed step has sec whole s left
 * (secondCues); count: a guided rep's count (rep, c: 0-based); call: a boxing call (c, the combo); done: the end.
 * @typedef {{ at: number, cue: 'enter' | 'sec' | 'count' | 'call' | 'done', i: number, sec?: number, rep?: number, c?: number | string }} Cue
 */
/* where the preview has a boxing step call its combos: in order, as it shows them (core/preview.js), the first after
   1.5 s as on the run screen, each after the one before plus its moves and the middle of the extra time, while more
   than 1.5 s is left (the run screen draws them at random, so its calls fall at other moments) */
/**
 * @param {Step} s
 * @returns {{ at: number, c: string }[]}
 */
function previewCalls(s) {
  const L = s.combos || [],
    out = [],
    g = (Math.max(0, s.minGap || 0) + Math.max(0, s.maxGap || 0)) / 2,
    dur = s.dur || 0;
  if (!L.length) return out;
  for (let t = 1.5, k = 0; dur - t > 1.5; k++) {
    const c = L[k % L.length];
    out.push({ at: t, c });
    t += Math.max(0.5, moves(c) * (s.cl || 1) + g);
  }
  return out;
}
/**
 * The cues the run screen would play from `a` to `b` (s on the routine's clock, each step as long as its dur, a step
 * that waits for a tap as long as its estimate), in order: a ≤ at < b. Done is at the end, so a b of Infinity plays it.
 * cd(s): the countdown beeps (last s) of step s.
 * @param {Step[]} steps
 * @param {number} a
 * @param {number} b
 * @param {(s: Step) => number} cd
 * @returns {Cue[]}
 */
function cuesBetween(steps, a, b, cd) {
  /** @type {Cue[]} */
  const out = [];
  const add = (/** @type {Cue} */ q) => {
    if (q.at >= a && q.at < b) out.push(q);
  };
  let st = 0;
  for (let i = 0; i < steps.length && st < b; i++) {
    const s = steps[i],
      dur = Math.max(0, +(s.dur || 0)),
      end = st + dur;
    if (end >= a || dur === 0) {
      add({ at: st, cue: 'enter', i });
      if (s.type === 'time') {
        for (let k = Math.ceil(dur); k > 0; k--) {
          const q = secondCues(s, k, cd(s));
          if (q.beep || q.halfway || q.ten) add({ at: st + Math.max(0, dur - k), cue: 'sec', i, sec: k });
        }
        if (s.boxing) for (const x of previewCalls(s)) add({ at: st + x.at, cue: 'call', i, c: x.c });
      } else if (s.type === 'reps' && s.mode === 'guided') {
        const tempo = s.tempo || 1,
          counts = s.counts || 1,
          per = counts * tempo + (s.repPause || 0);
        for (let r = 0; r < (s.reps || 0); r++)
          for (let c = 0; c < counts; c++) add({ at: st + r * per + c * tempo, cue: 'count', i, rep: r, c });
      }
    }
    st = end;
  }
  if (steps.length && st >= a && st < b) out.push({ at: st, cue: 'done', i: steps.length });
  return out.sort((x, y) => x.at - y.at);
}
/* a stored workout (v) that is still going at time now (ms) */
function runLive(v, now) {
  if (!v || v.end || now - (+v.u || 0) > 12 * 3600e3) return false;
  let st;
  try {
    st = build(norm(mig(JSON.parse(v.r))));
  } catch (e) {
    return false;
  }
  if (v.p != null) return true;
  let t = +v.s0;
  for (let i = v.i | 0; i < st.length; i++) {
    const l = stepLen(st[i]);
    if (!isFinite(l)) return true;
    t += l * 1000;
  }
  return now < t + 3000;
}
/* where a stored workout (v: by, dn) runs, as the user reads it, seen from device me ({id, name}). The name is only a guess
   from the browser, and another browser, browser profile or address of the app gives the same computer a new code: so a
   workout from a device with this one's name but another code is said to be in another browser or app (issue 121) */
function runDevice(v, me) {
  if (v.by && v.by === me.id) return 'this device';
  if (!v.dn || v.dn === 'another device') return 'another device'; // also the name of a device whose kind isn't known
  return v.dn === me.name ? `${v.dn} (another browser or app)` : v.dn;
}
export {
  cuePlan,
  countdownOf,
  boxStr,
  unbox,
  advance,
  drawCombo,
  comboGap,
  secondCues,
  guidedAt,
  previewCalls,
  cuesBetween,
  runLive,
  runDevice,
};
