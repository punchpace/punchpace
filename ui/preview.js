/* The editor's preview (issue 151): the routine played on a clock of its own, showing what the run screen would at the
   playhead: what kind of step, its name, the time left in it and what it says right then. Play runs it at its real
   pace, also across a part the timeline draws longer than it runs (issue 240); a tap on the timeline or opening a step
   moves the playhead there. It stops when the editor closes. What it shows comes from core/preview.js.
   Silent by default; with its sound switch on (issue 242, remembered on this device) it plays the run screen's beeps
   and voice at the same moments (core/engine.js cuesBetween), with the routine's own sound settings and this device's
   voice and volume. Pausing, moving the playhead or closing the editor stops what is being said. */
import { allSteps } from '../core/routine.js';
import { cuesBetween } from '../core/engine.js';
import { clockAt, onDrawing, partAt, rate, real, showAt } from '../core/preview.js';
import { build, callTxt } from '../core/steps.js';
import { mmss } from '../core/time.js';
import { svgi } from './html.js';
import {
  SV,
  ac,
  beep,
  cdn,
  comboTones,
  countSound,
  doneSound,
  enterSound,
  hush,
  ph,
  say,
  secondSound,
  waitTx,
  withSnd,
} from './sound.js';
import { S, persist } from './storage.js';

let RT = null; // the routine
let P = []; // its timeline's parts (core/timeline.js)
let SP = []; // where each sits on the drawing
let ALL = 0; // the drawing's length (s)
let TOTAL = 0; // the routine's fixed time (s)
let T = 0; // the playhead, s of the drawing
let RAF = 0,
  LAST = 0;
let MOVED = null; // the timeline's playhead and scroll follow (ui/outline.js)
let ST = []; // the routine's steps as the run screen plays them (core/steps.js build), for the sound
let HEARD = 0; // with sound: the clock (s) up to which the cues have played

const COL = { Work: 'var(--rc)', Rest: 'var(--step-rest)', 'Get ready': 'var(--step-prep)', Tap: 'var(--text-muted)' };

/* the routine or the timeline's drawing (core/preview.js layout) changed: the same moment again, at the same share of
   the same part, as far as it still exists */
function pvSet(r, parts, total, moved, d) {
  const was = partAt(SP, T),
    share = SP[was.i] && SP[was.i].len ? was.off / SP[was.i].len : 0;
  RT = r;
  P = parts;
  ({ spans: SP, all: ALL } = d);
  TOTAL = total;
  MOVED = moved;
  T = SP[was.i] ? SP[was.i].at + share * SP[was.i].len : Math.min(T, ALL);
  try {
    ST = build(r);
  } catch (e) {
    ST = [];
  }
  HEARD = clock();
  draw();
}
const playing = () => !!RAF;
// the playhead as a share of the drawing, for the timeline
const pvShare = () => (ALL ? T / ALL : 0);
const drawing = () => ({ spans: SP, all: ALL });

// the routine's clock at the playhead (s)
function clock() {
  const { i, off } = partAt(SP, T);
  return P[i] ? clockAt(P[i], real(SP[i], off)) : 0;
}
const loud = () => !!S.pvSound;

/* to a moment of the drawing (s): what was being said stops, and the cues go on from there */
function pvSeek(t) {
  T = Math.max(0, Math.min(ALL, t));
  if (loud()) hush();
  HEARD = clock();
  draw();
}
/* forward or back by s of the routine's clock (Shift and an arrow): real time, however the parts are drawn */
function pvNudge(s) {
  const { i, off } = partAt(SP, T);
  if (P[i]) pvSeek(onDrawing(P, SP, Math.max(0, clockAt(P[i], real(SP[i], off)) + s)));
}
/* to the start of a part */
function pvSeekPart(i) {
  if (SP[i]) pvSeek(SP[i].at);
}
function pvToggle() {
  if (RAF) return pvStop();
  if (!ALL) return;
  if (T >= ALL) T = 0; // at the end: from the start again
  LAST = performance.now();
  HEARD = clock();
  if (loud()) {
    ac(); // the tap unlocks the sound
    here();
  }
  RAF = requestAnimationFrame(tick);
  draw();
}
function pvStop() {
  if (RAF) cancelAnimationFrame(RAF);
  if (RAF && loud()) hush();
  RAF = 0;
  draw();
}
/* the sound switch: on plays the cues from here on, off stops what is being said */
function pvSound() {
  S.pvSound = !loud();
  persist();
  if (!loud()) hush();
  else if (RAF) {
    ac();
    HEARD = clock();
    here();
  }
  draw();
}
/* back to the start, stopped: a routine just opened */
function pvReset() {
  pvStop();
  T = 0;
  HEARD = 0;
}
function tick(now) {
  // the editor closed, or the page was hidden for a while: stop rather than jump ahead
  if (!document.getElementById('edit').classList.contains('on')) return pvStop();
  // a frame can be stamped before Play was pressed; a part drawn longer than it runs is crossed faster
  const s = SP[partAt(SP, T).i];
  T += Math.max(0, Math.min(0.25, (now - LAST) / 1000)) * (s ? rate(s) : 1);
  LAST = now;
  if (T >= ALL) {
    T = ALL;
    RAF = 0;
  } else RAF = requestAnimationFrame(tick);
  hear(T >= ALL);
  draw();
}

/* with sound: the cues from where they last played up to the playhead, as the run screen plays them (an end reached
   also plays Done) */
function hear(end) {
  const to = clock();
  if (loud() && to >= HEARD)
    withSnd(RT, () => {
      for (const q of cuesBetween(ST, HEARD, end ? Infinity : to, cdn)) play(q);
    });
  HEARD = to;
}
function play(q) {
  const s = ST[q.i];
  if (q.cue === 'done') return doneSound(false);
  if (!s) return;
  if (q.cue === 'enter') enterSound(s, RT.name, false);
  else if (q.cue === 'sec') secondSound(s, q.sec);
  else if (q.cue === 'count') countSound(q.rep, q.c, s);
  else if (q.cue === 'call') {
    // as the run screen calls a combo: said with a click, or as tones (Tones only, or with the voice off)
    const c = String(q.c);
    if (s.vfit === 'tones' || !SV().voice) comboTones(c, s.cl || 1, s.tm);
    else {
      say(callTxt(c), false, false, { call: true });
      beep(1500, 0.05, 'square', 0.4);
    }
  }
}
/* Play pressed in the middle of a step: its name, as the run screen says it when you come back to a workout (back()
   in ui/runner.js); at its start, its announcement plays with the cues */
function here() {
  let st = 0;
  const c = HEARD;
  for (const s of ST) {
    const d = s.dur || 0;
    if (c < st + d) {
      if (c > st + 0.25)
        withSnd(RT, () => {
          beep(1046, 0.12, 'sine', 0.5);
          say(s.type === 'wait' ? waitTx(s) : s.kind === 'work' ? (s.q ? '' : s.label) : ph(s.label));
        });
      return;
    }
    st += d;
  }
}

// what the number says: seconds under a minute, as on the run screen; Tap for a part that waits for a tap
const big = (s) => (s == null ? 'Tap' : s >= 60 ? mmss(s) : String(s));
// "Step 3 · Right knee": a step by its number among the steps (rests aren't numbered), anything else by its name
function where(p) {
  if (!p) return '';
  if (p.kind !== 'work') return p.label;
  const n =
    allSteps(RT)
      .filter((b) => !(b.type === 'timed' && b.kind === 'rest'))
      .findIndex((b) => b.id === p.bid) + 1;
  return `${p.sid ? `Set ${p.set}/${p.sets} · ` : ''}Step ${n} · ${p.label}`;
}

function draw() {
  if (!RT) return;
  const { i, off } = partAt(SP, T),
    p = P[i];
  const o = p ? real(SP[i], off) : 0; // how far into the part, in its own time
  const s = p ? showAt(RT, P, i, o) : { kind: '', name: 'No steps yet', line: 'Add one below', left: null };
  pvKind.textContent = s.kind;
  pvKind.style.setProperty('--pc', COL[s.kind] || 'var(--text-muted)');
  pvName.textContent = s.name;
  pvBig.textContent = p ? big(s.left) : '';
  pvLine.textContent = s.line;
  // the clock: whole seconds, as the run screen counts
  pvAt.textContent = mmss(Math.floor(p ? clockAt(p, o) : 0));
  pvAll.textContent = mmss(TOTAL);
  pvWhere.textContent = where(p);
  const on = !!RAF;
  // the button only when it changes, not every frame
  if (pvPlay.dataset.playing !== String(on) || !pvPlay.firstChild) {
    pvPlay.dataset.playing = String(on);
    pvPlay.innerHTML = svgi(on ? 'pause' : 'play', 18);
    pvPlay.setAttribute('aria-label', on ? 'Pause preview' : 'Play preview');
  }
  pvPlay.disabled = !ALL;
  const snd = String(loud());
  if (pvSnd.getAttribute('aria-pressed') !== snd || !pvSnd.firstChild) {
    pvSnd.setAttribute('aria-pressed', snd);
    pvSnd.innerHTML = svgi(loud() ? 'vol' : 'mute', 18);
  }
  if (MOVED) MOVED(pvShare(), on, pvAt.textContent);
}

export { pvSet, pvSeek, pvNudge, pvSeekPart, pvToggle, pvStop, pvSound, pvReset, pvShare, playing, drawing };
