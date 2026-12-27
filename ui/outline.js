/* The editor's main screen (issue 152, the only editor since 191; the Focus layout since 151): a preview, the
   routine as tiles on a timeline drawn to scale, and as a flat outline. It writes the routine through the fields
   ui/editor.js reads (readHead): the routine settings are in Routine settings, the rest in a hidden holder (#edFields),
   and a step opens in a sheet, or in the panel beside the outline on a wide screen. */
import { does } from './actions.js';
import { allSteps, bDur, findB, group, hasEstimate, TAP_EST, uid, ungroup } from '../core/routine.js';
import { mmss } from '../core/time.js';
import { timeline, tlTotal } from '../core/timeline.js';
import {
  canZoomIn,
  layout,
  scaleDiffers,
  zoomFit,
  minorTicks,
  onDrawing,
  partAt as atDrawing,
  ticks,
} from '../core/preview.js';
import { addBlock, cur, ds, dur, durIn, durOut, playCombo, renderBlocks, rm, setB, setRun, summary } from './editor.js';
import { drawing, playing, pvNudge, pvReset, pvSeek, pvSeekPart, pvStop, pvSet, pvShare } from './preview.js';
import * as SH from './sheets.js';
import { sortable } from './drag.js';
import { COLORS, esc, svgi } from './html.js';
import { aboutRoutine } from '../core/about.js';
import { showNotes } from './notes.js';
import { partsOn } from './views.js';
import { S, store } from './storage.js';
/* wide enough for two columns (issue 156): what you open shows in a panel beside the outline instead of a sheet over
   it. In em, so a larger text size keeps the phone layout longer */
const WIDE = matchMedia('(min-width: 48em)');
const wide = () => WIDE.matches;
let SEL = -1; // the timeline part that's picked, -1: none
let PARTS = [];
let SHEET = null; // what the sheet shows: { kind, id, at }
let OPENER = null; // where focus goes back to when the sheet closes

/* a routine opens on its outline: Routine settings closed, nothing picked on the timeline */
function edReset() {
  edit.classList.remove('more');
  MOVING = null;
  SEL = -1;
  ZOOM = 1;
  pvReset();
  undoHide();
}

// what happens after each round (the routine's Continue setting), as said under Rest between rounds
const HOLD = { '': 'Go on', rounds: 'Wait for a tap', blocks: 'Tap before every step' };
const time = (s) => (s == null ? 'tap' : mmss(s));
const runs = (b) => (b.firstOnly ? ' · round 1 only' : b.lastOnly ? ' · last round only' : '');
// which outline row a timeline part lights up: a step's, its Rest after's, a set's rest between sets (its row), …
const keyOf = (p) => (p.bid ? 'b:' + p.bid : p.after ? 'a:' + p.after : p.sid ? 's:' + p.sid : p.kind);

/* folded sets (issue 324): a view setting this device remembers (S.fold, rf2_set; not synced, not in the routine).
   Set ids are unique, so one list serves every routine; it keeps the latest 100 */
const folded = (id) => (S.fold || []).includes(id);
function foldSet(id, on) {
  const L = (S.fold || []).filter((x) => x !== id);
  S.fold = on ? [...L, id].slice(-100) : L;
  store(localStorage, 'rf2_set', JSON.stringify(S));
}
function e2Fold(sid) {
  foldSet(sid, !folded(sid));
  renderOutline();
  const b = document.getElementById(`${sid}-fold`);
  if (b) b.focus();
}
// a part in a folded set has no row of its own: the set's row stands for it
const rowKey = (p) => (p.sid && folded(p.sid) ? 'b:' + p.sid : keyOf(p));

/* the settings and notes card: what the routine's settings say, in its colour (core/about.js) */
function renderAbout() {
  const a = aboutRoutine(cur, { parts: partsOn() });
  edit.style.setProperty('--rc', COLORS[cur.color] || COLORS.orange);
  e2When.textContent = a.when;
  e2How.textContent = a.more;
  // another routine opens with its notes cut again
  if (cur.id !== notesOf) e2AllNotes(false);
  notesOf = cur.id;
  showNotes(e2Notes, a.notes);
  e2NotesG.hidden = !a.notes;
  notesFit();
}
/* long notes take three lines on the card (styles.css, .e2notes); Show all opens them in place and Show less cuts
   them again. The button shows only when there's more to see, so it's measured when the text or the card's width
   changes (the card is hidden when the panel shows something else, so it's measured again once it's back) */
let notesOf = null;
function notesFit() {
  // measured as cut, open or not: headings and lists have gaps between them, so a height doesn't say how many lines
  const all = e2Notes.classList.contains('all');
  e2Notes.classList.remove('all');
  e2All.hidden = e2Notes.scrollHeight <= e2Notes.clientHeight + 1;
  e2Notes.classList.toggle('all', all);
}
new ResizeObserver(notesFit).observe(e2Notes);
// a link past the cut, reached with the keyboard: the notes open, so the focus is never on something you can't see
e2Notes.addEventListener('focusin', (e) => {
  if (e2Notes.classList.contains('all')) return;
  const cut =
    e2Notes.scrollTop > 0 || e.target.getBoundingClientRect().bottom > e2Notes.getBoundingClientRect().bottom + 1;
  if (cut) e2AllNotes(true);
});
function e2AllNotes(on = !e2Notes.classList.contains('all')) {
  e2Notes.classList.toggle('all', on);
  e2All.setAttribute('aria-expanded', String(on));
  e2All.textContent = on ? 'Show less' : 'Show all';
  notesFit();
}
/* one row of the outline: its number, a bar (the routine's colour for work, muted for get ready and rests), the name,
   the time and an arrow. kind: work, prep or rest */
function row(k, no, kind, name, time, act, extra = '') {
  return `<button class="olrow ${kind}" data-k="${k}" ${act}${extra}><span class="olno tnum">${no || ''}</span><span class="olbar"></span><span class="grow">${name}</span><span class="tnum">${time}</span><span class="olgo">${svgi('right', 16)}</span></button>`;
}
/* the name's length against its limit (issue 220), shown only near it so it stays quiet while you type a short name */
const NAME_MAX = 40,
  NAME_COUNT = 30;
function nameCount() {
  const n = e2Name.value.length;
  e2Count.hidden = n < NAME_COUNT;
  e2Count.textContent = n < NAME_COUNT ? '' : `${n} / ${NAME_MAX}`;
}
/* fills in the card, the timeline and the outline from the routine being edited */
function renderOutline() {
  if (!cur) return;
  // the name as typed (eName): a new routine's is empty, with its placeholder, until you name it
  if (document.activeElement !== e2Name) e2Name.value = eName.value;
  nameCount();
  renderAbout();
  renderTimeline();
  // only the steps are numbered, as in the header's count and the preview (issue 151 review, point 5)
  let no = 0;
  // only the steps: Get ready and the rounds sit in the timeline's heading, on a phone too (issue 151 review)
  // each step a numbered row; a step's rest after it a row of its own
  const list = [];
  if (!cur.blocks.length) list.push('<p class="olempty muted fs-sm">No steps yet. Add one above.</p>');
  if (PICK) list.push(pickBar());
  // one step's row, a rest (a timed step that rests) unnumbered; and its Rest after, unless it has none or is the
  // last step of a set (the rest between sets comes there)
  const stepRows = (b, inSet, last) => {
    const when = !inSet && runs(b) ? `<span class="muted fs-sm">${runs(b).slice(3)}</span>` : '';
    if (PICK && !inSet) return pickRow(b, SH.isRest(b) ? 0 : ++no, when);
    const out = [
      SH.isRest(b)
        ? row(
            `b:${b.id}`,
            0,
            'olrest olrb',
            esc(b.name || 'Rest') + when,
            mmss(b.work),
            does('click:edSheet', 'step', b.id),
          )
        : row(
            `b:${b.id}`,
            ++no,
            'olwork',
            `<b>${esc(b.name)}</b>${when}`,
            (hasEstimate(b) ? '~' : '') + time(bDur(b, cur)),
            does('click:edSheet', 'step', b.id),
          ),
    ];
    if (b.restAfter > 0 && !last) out.push(afterRow(b));
    return out.join('');
  };
  cur.blocks.forEach((b) => {
    // a step and its Rest after: one item, which press and hold moves as one (issue 162); a set and all in it too
    list.push(
      `<div class="olitem${b.type === 'set' ? ' olset' : ''}${b.id === MOVING ? ' held' : ''}" data-id="${b.id}">`,
    );
    if (b.type === 'set') {
      const L = b.blocks || [];
      const when = runs(b) ? `<span class="muted fs-sm">${runs(b).slice(3)}</span>` : '';
      /* the set's row: a fold button where a step has its number (issue 324), then the row itself (its sheet) with the
         repeat icon where a step has its bar. Two buttons side by side, as a button can't hold another. Folded, the
         row says what's in the set; open, its steps are indented under it beside a line that hangs from the fold
         button, then the rest between sets and + Step in these sets */
      const f = folded(b.id),
        name = SH.setName(b),
        inside = f
          ? `<span class="muted fs-sm">${[
              L.map((c) => esc(c.name || 'Rest')).join(', '),
              +b.rest > 0 ? `${mmss(b.rest)} between` : '',
              runs(b) ? runs(b).slice(3) : '',
            ]
              .filter(Boolean)
              .join(' · ')}</span>`
          : when;
      list.push(
        `<div class="olsethw"><button type="button" class="ghost olfold" id="${b.id}-fold" aria-expanded="${!f}" aria-label="${f ? 'Unfold' : 'Fold'} ${name}" ${does('click:e2Fold', b.id)}${PICK ? ' disabled' : ''}>${svgi(f ? 'right' : 'down', 16)}</button><button class="olrow olsethd" data-k="b:${b.id}" ${does('click:edSheet', 'step', b.id)}${PICK ? ' disabled' : ''}><span class="olrep">${svgi('repeat', 16)}</span><span class="grow"><b>${name}</b>${inside}</span><span class="tnum">${(hasEstimate(b) ? '~' : '') + time(bDur(b, cur))}</span><span class="olgo">${svgi('right', 16)}</span></button></div>`,
      );
      if (f) {
        no += L.filter((c) => !SH.isRest(c)).length; // the steps after it keep their numbers
        if (b.restAfter > 0) list.push(afterRow(b));
        list.push('</div>');
        return;
      }
      list.push(`<div class="olsetin" role="group" aria-label="${SH.setName(b)}">`);
      L.forEach((c, ci) => list.push(stepRows(c, b, ci === L.length - 1)));
      if (+b.rest > 0)
        list.push(
          row(
            `s:${b.id}`,
            0,
            'olrest olr',
            'Rest between sets',
            mmss(b.rest),
            does('click:edSheet', 'step', b.id),
            PICK ? ' disabled' : '',
          ),
        );
      if (!PICK) list.push(addIn(b));
      list.push('</div>');
      if (b.restAfter > 0) list.push(afterRow(b));
    } else list.push(stepRows(b, null, false));
    list.push('</div>');
  });
  if (MOVING && !cur.blocks.some((b) => b.id === MOVING)) MOVING = null;
  // how to move a step, under the steps while there are two or more to order (issue 162)
  const hint =
    cur.blocks.length > 1 && !MOVING && !PICK
      ? `<p class="olhint muted fs-sm">${matchMedia('(pointer: coarse)').matches ? 'Tap a step to open it, press and hold to move it.' : 'Click a step to open it, drag it to move it.'}</p>`
      : '';
  e2List.innerHTML = `<div class="olcard">${list.join('')}</div>${moveBar() || hint}`;
  if (MOVING) e2List.classList.add('moving');
  else e2List.classList.remove('moving');
  light();
  markNow(true);
  // the open step's summary line follows its changes
  const b = SHEET && SHEET.kind === 'step' && findB(cur, SHEET.id),
    sum = document.getElementById('shSum'),
    title = document.getElementById('edSheetT');
  if (b && sum) sum.textContent = SH.sumLine(b);
  if (b && title) title.textContent = SH.stepTitle(b);
  const mt = b && document.getElementById(b.id + '-moreT');
  if (mt) mt.innerHTML = SH.moreTitle(b);
  const cn = b && b.type === 'boxing' && document.getElementById(b.id + '-combos-n');
  if (cn) cn.textContent = `· ${SH.items(b, 'combos').length}`;
}
// a step's (or a set's) Rest after, a row of its own
function afterRow(b) {
  const name = b.type === 'set' ? SH.setName(b) : b.name;
  return row(
    `a:${b.id}`,
    0,
    'olrest olr',
    'Rest',
    mmss(b.restAfter),
    does('click:edSheet', 'after', b.id),
    ` aria-label="Rest after ${esc(name)}: ${mmss(b.restAfter)}"${PICK ? ' disabled' : ''}`,
  );
}
/* + Step in these sets (issue 158): the set's own add, at the end of its steps; it opens the kinds of step to add */
let ADDIN = ''; // the set whose kinds of step are open
const KINDS = [
  ['reps', 'Reps'],
  ['timed', 'Timed'],
  ['seq', 'Sequence'],
  ['boxing', 'Boxing'],
];
function addIn(b) {
  if (ADDIN !== b.id)
    // a quiet row of the list, its + where a step has its number, so it doesn't pull more attention than the steps
    return `<button type="button" class="olrow oladd" id="${b.id}-addin" aria-expanded="false" ${does('click:e2AddIn', b.id)}><span class="olno">${svgi('plus', 16)}</span><span class="olbar"></span><span class="grow">Step in these sets</span></button>`;
  return `<div class="row e2add olsetkinds" role="group" aria-label="Add a step to these sets">${KINDS.map(
    ([t, l]) =>
      `<button type="button" class="ib" id="${b.id}-add-${t}" ${does('click:e2AddTo', b.id, t)}>${svgi('plus', 18)}${l}</button>`,
  ).join(
    '',
  )}<button type="button" class="ghost" id="${b.id}-addin" aria-expanded="true" ${does('click:e2AddIn', b.id)}>Cancel</button></div>`;
}
function e2AddIn(sid) {
  ADDIN = ADDIN === sid ? '' : sid;
  renderOutline();
  const f = document.getElementById(ADDIN ? `${sid}-add-reps` : `${sid}-addin`);
  if (f) f.focus();
}
function e2AddTo(sid, t, el) {
  ADDIN = '';
  openSheet('step', addBlock(t, sid), el);
}

/* Add sets (issue 158): tick the steps that repeat, then Done puts them in a set of 2 and opens its sheet. Steps that
   weren't next to each other move together, where the first of them was, and the sheet says so. Steps already in a
   set, and the sets, can't be picked. */
let PICK = null; // the ids ticked while picking, null when not picking
function pickBar() {
  const n = PICK.size;
  return `<div class="olpick" role="group" aria-labelledby="e2PickT"><p id="e2PickT" class="grow">Tick the steps that repeat${n ? ` · ${n} picked` : ''}</p><div class="row"><button type="button" class="ghost" id="e2PickNo" ${does('click:e2PickEnd', 0)}>Cancel</button><button type="button" class="primary" id="e2PickOk" ${n ? '' : 'disabled'} ${does('click:e2PickEnd', 1)}>Done</button></div></div>`;
}
function pickRow(b, no, when) {
  const on = PICK.has(b.id);
  return `<button type="button" class="olrow olwork olpk${on ? ' on' : ''}" role="checkbox" aria-checked="${on}" data-k="b:${b.id}" id="${b.id}-pk" ${does('click:e2PickTog', b.id)}><span class="olno tnum">${no || ''}</span><span class="olck" aria-hidden="true">${on ? svgi('check', 16, 2.5) : ''}</span><span class="grow"><b>${esc(b.name || 'Rest')}</b>${when}</span><span class="tnum">${(hasEstimate(b) ? '~' : '') + time(bDur(b, cur))}</span></button>`;
}
function e2Pick() {
  if (!cur.blocks.some((b) => b.type !== 'set')) return;
  closeSheet();
  MOVING = null;
  ADDIN = '';
  PICK = new Set();
  renderOutline();
  const f = e2List.querySelector('.olpk');
  if (f) f.focus();
}
function e2PickTog(id) {
  if (PICK.has(id)) PICK.delete(id);
  else PICK.add(id);
  renderOutline();
  document.getElementById(id + '-pk')?.focus();
}
// Done (ok) or Cancel
function e2PickEnd(ok) {
  const ids = [...(PICK || [])],
    sid = uid();
  PICK = null;
  const g = ok ? group(cur, ids, sid) : null;
  if (!g) {
    renderOutline();
    return e2AddSets.focus();
  }
  cur.blocks = g.blocks;
  SH.setMoved(g.moved);
  renderBlocks();
  openSheet('step', sid, e2List.querySelector(`[data-k="b:${sid}"]`));
}

/* Press and hold a step to move it (issue 162, ui/drag.js; a mouse drags it right away), past one step at a time, its
   Rest after with it. Each place it would land on is said for a screen reader. Held without dragging, it stays lifted
   (MOVING) with a bar under the steps: ↑ and ↓ move it a place, Done (or Esc) puts it down. The Position line in its
   sheet stays the keyboard way. */
let MOVING = null; // the id of the step lifted with the bar
const blockName = (b) => (b.type === 'set' ? SH.setName(b) : b.name || 'Rest');
// "Push-ups: after Plank": where a step is now, said for a screen reader
function placeSay(id, ids = cur.blocks.map((b) => b.id)) {
  const i = ids.indexOf(id),
    by = (x) => cur.blocks.find((b) => b.id === x),
    me = by(id);
  if (!me) return;
  e2MoveSay.textContent = `${blockName(me)}: ${i > 0 ? `after ${blockName(by(ids[i - 1]))}` : 'first'}`;
}
function moveBar() {
  const i = cur.blocks.findIndex((b) => b.id === MOVING);
  if (i < 0) return '';
  const b = cur.blocks[i];
  return `<div class="e2move" role="group" aria-labelledby="e2MoveT"><span id="e2MoveT" class="grow">Moving <b>${esc(blockName(b))}</b></span><div class="shmvs"><button type="button" id="e2MoveUp" class="shmv" aria-label="Move earlier" ${i <= 0 ? 'disabled' : ''} ${does('click:e2MoveBy', -1)}>${svgi('up', 20)}</button><button type="button" id="e2MoveDown" class="shmv" aria-label="Move later" ${i >= cur.blocks.length - 1 ? 'disabled' : ''} ${does('click:e2MoveBy', 1)}>${svgi('down', 20)}</button></div><button type="button" id="e2MoveOk" class="primary" ${does('click:e2MoveDone')}>Done</button></div>`;
}
/* ↑ or ↓ on the bar: a place earlier or later; focus stays on the button, or goes to the other one at the top or the
   bottom */
function e2MoveBy(d) {
  const i = cur.blocks.findIndex((b) => b.id === MOVING),
    j = i + d;
  if (i < 0 || j < 0 || j >= cur.blocks.length) return;
  const [m] = cur.blocks.splice(i, 1);
  cur.blocks.splice(j, 0, m);
  renderBlocks();
  placeSay(MOVING);
  const f = document.getElementById(d < 0 ? 'e2MoveUp' : 'e2MoveDown');
  (f && !f.disabled ? f : document.getElementById(d < 0 ? 'e2MoveDown' : 'e2MoveUp')).focus();
  const it = e2List.querySelector(`.olitem[data-id="${MOVING}"]`);
  if (it) it.scrollIntoView({ block: 'nearest' });
}
// Done: put it down, focus on its row
function e2MoveDone() {
  const id = MOVING;
  MOVING = null;
  renderOutline();
  e2MoveSay.textContent = '';
  const r = id && e2List.querySelector(`[data-k="b:${id}"]`);
  if (r) r.focus();
}
e2List.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && MOVING) {
    e.preventDefault();
    e2MoveDone();
  }
});
sortable(e2List, {
  item: '.olitem',
  ok: () => !!cur && cur.blocks.length > 1 && !edit.classList.contains('ro') && !PICK,
  lifted: (it) => {
    if (MOVING && MOVING !== it.dataset.id) {
      MOVING = null;
      e2List.querySelector('.e2move')?.remove();
      e2List.classList.remove('moving');
    }
    placeSay(it.dataset.id);
  },
  over: (it, to) => {
    const ids = cur.blocks.map((b) => b.id),
      from = ids.indexOf(it.dataset.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    placeSay(it.dataset.id, ids);
  },
  drop: (it, from, to) => {
    const [m] = cur.blocks.splice(from, 1);
    cur.blocks.splice(to, 0, m);
  },
  settled: (it, moved) => {
    const id = it.dataset.id;
    MOVING = null;
    if (moved) renderBlocks();
    else renderOutline();
    placeSay(id);
    const r = e2List.querySelector(`.olitem[data-id="${id}"]`);
    if (r && moved) {
      r.classList.add('flash');
      setTimeout(() => r.classList.remove('flash'), 1300);
    }
  },
  // held still and let go: it stays lifted, with the bar
  still: (it) => {
    MOVING = it.dataset.id;
    renderOutline();
    placeSay(MOVING);
    const f = document.getElementById('e2MoveOk');
    if (f) f.focus({ preventScroll: true });
    return true;
  },
});

/* the timeline (Focus board): every part a tile as long as it runs (a part without a fixed length a short striped one),
   its name and time on it, under a ruler, with the preview's playhead. A short part is drawn at least TL_MIN wide, so
   its time shows and a tap finds it (issue 240; core/preview.js layout). It opens fitted to the width, however long the
   routine (issue 270); only a routine with too many parts for that scrolls sideways. + zooms in, − out, and Fit shows
   the whole routine, its short parts thinner when it has many (issue 284). With nothing to zoom, the buttons hide.
   To scale (issue 288, S.tlScale: this device remembers it) every second is the same width and short parts can be thin
   strips; the switch hides when that would look the same as readable */
const TL_MIN = 4; // rem: the narrowest tile, so it grows with the text size
let ZOOM = 1; // 1: readable, where it opens; 2, 4, …: that many times as wide; under 1: zoomed out, down to ZFIT
let ZFIT = 1; // the zoom that shows the whole routine (core/preview.js zoomFit)
let LAID = -1; // the width the timeline was laid out for
/* where each child of el sits on the timeline, in % of its width: [left] or [left, width]. Set here rather than in
   style="…", which the security policy blocks (#61) */
function place(el, at) {
  at.forEach(([left, width], i) => {
    const c = el.children[i].style;
    c.left = `${left}%`;
    if (width != null) c.width = `${width}%`;
  });
}
function renderTimeline() {
  PARTS = timeline(cur);
  if (SEL >= PARTS.length) SEL = -1;
  const t = tlTotal(PARTS);
  e2Tot.textContent = `≈ ${mmss(t.time)}`; // every step that waits for a tap counts at its estimate (issue 249)
  const steps = allSteps(cur).filter((b) => !SH.isRest(b)).length;
  e2Shape.textContent = `${steps} step${steps !== 1 ? 's' : ''}`;
  const min = TL_MIN * parseFloat(getComputedStyle(document.documentElement).fontSize);
  LAID = e2TlS.clientWidth;
  const scale = !!S.tlScale;
  ZFIT = zoomFit(PARTS, LAID, min, scale);
  ZOOM = Math.max(ZOOM, ZFIT);
  const d = layout(PARTS, LAID, min, ZOOM, scale);
  pvSet(cur, PARTS, t.time, follow, d);
  const { spans, all, px } = d,
    pc = (x) => (all ? (x / all) * 100 : 0);
  e2TlIn.style.setProperty('--tlw', `${Math.round(px)}px`);
  e2Tl.innerHTML = PARTS.map((p, i) => {
    const time = p.kind === 'wait' ? 'Tap' : p.dur == null ? 'Tap' : `${p.est ? '~' : ''}${mmss(p.dur)}`;
    // its name and time as a tooltip too: a tile too narrow shows neither (tiny)
    return `<span class="tls ${p.kind}${p.dur == null ? ' open' : ''}" data-i="${i}" title="${esc(p.label)} · ${time}"><span class="tln">${esc(p.label)}</span><span class="tlt tnum">${time}</span></span>`;
  }).join('');
  place(
    e2Tl,
    spans.map((s) => [pc(s.at), pc(s.len)]),
  );
  // the rounds over the tiles: each round's stretch, from its first part to its last (Get ready belongs to none)
  const n = Math.max(1, cur.rounds | 0);
  const bands = [];
  if (n > 1)
    PARTS.forEach((p, i) => {
      if (p.kind === 'prep' || p.kind === 'round') return;
      const b = bands[p.round - 1] || (bands[p.round - 1] = { at: spans[i].at, end: 0 });
      b.end = spans[i].at + spans[i].len;
    });
  e2Bands.innerHTML = bands.map((b, k) => `<span>Round ${k + 1}</span>`).join('');
  place(
    e2Bands,
    bands.map((b) => [pc(b.at), pc(b.end - b.at)]),
  );
  e2Bands.hidden = !bands.length;
  // the sets over the tiles, under the rounds (issue 158): each time through a set, from its first part to its last
  const sets = [];
  PARTS.forEach((p, i) => {
    if (!p.sid) return;
    const k = `${p.sid}:${p.round}:${p.set}`,
      b = sets[sets.length - 1];
    if (b && b.k === k) b.end = spans[i].at + spans[i].len;
    else sets.push({ k, set: p.set, sets: p.sets, at: spans[i].at, end: spans[i].at + spans[i].len });
  });
  e2SetBands.innerHTML = sets.map((b) => `<span>Set ${b.set}/${b.sets}</span>`).join('');
  place(
    e2SetBands,
    sets.map((b) => [pc(b.at), pc(b.end - b.at)]),
  );
  e2SetBands.hidden = !sets.length;
  e2AddSets.disabled = !cur.blocks.some((b) => b.type !== 'set');
  e2PrepT.textContent = mmss(cur.prep || 0);
  e2RndT.textContent = `${n} round${n > 1 ? 's' : ''}`;
  // a labelled mark too close to the one before it (short parts drawn wider squeeze the long ones) is left out
  let last = -Infinity;
  const major = ticks(t.time).filter((x) => {
      const at = all ? (onDrawing(PARTS, spans, x) / all) * px : 0;
      if (at - last < min) return false;
      last = at;
      return true;
    }),
    minor = minorTicks(t.time);
  e2Marks.innerHTML =
    major.map((x) => `<span>${mmss(x)}</span>`).join('') + minor.map(() => '<span class="mn"></span>').join('');
  place(
    e2Marks,
    [...major, ...minor].map((x) => [pc(onDrawing(PARTS, spans, x))]),
  );
  e2Tl.setAttribute('aria-valuemin', '0');
  e2Tl.setAttribute('aria-valuemax', String(Math.max(0, PARTS.length - 1)));
  e2ZOut.disabled = e2Fit.disabled = ZOOM <= ZFIT + 1e-6;
  e2ZIn.disabled = !canZoomIn(PARTS, LAID, min, ZOOM, scale);
  // nothing to zoom (a short routine that fits): no buttons that do nothing
  e2Zoom.hidden = e2ZOut.disabled && e2ZIn.disabled;
  // to scale would look the same as readable (every part already as long as it runs, nothing scrolls): no switch
  e2Scale.hidden = !scaleDiffers(PARTS, LAID, min);
  [
    [e2ScaleR, !scale],
    [e2ScaleS, scale],
  ].forEach(([b, on]) => {
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
  follow(pvShare(), playing());
  requestAnimationFrame(tiny);
}
/* − (-1), + (1) or Fit (0): the timeline drawn half or twice as wide (+ from zoomed out back to readable), or the whole
   routine. The playhead stays where it was on screen, or comes into the middle when it was out of view */
function tlZoom(dir) {
  const z = dir > 0 ? (ZOOM < 1 ? 1 : ZOOM * 2) : dir < 0 ? Math.max(ZFIT, ZOOM / 2) : ZFIT;
  if (z === ZOOM) return;
  const w = e2TlS.clientWidth,
    was = e2Head.offsetLeft - e2TlS.scrollLeft;
  ZOOM = z;
  renderTimeline();
  e2TlS.scrollLeft = e2Head.offsetLeft - (was >= 0 && was <= w ? was : w / 2);
  // the button pressed can turn off (all the way in or out): focus stays in the group
  if (document.activeElement && document.activeElement.disabled) (e2ZIn.disabled ? e2ZOut : e2ZIn).focus();
}
/* Readable (false) or To scale (true): remembered on this device. It opens fitted to the width again, the playhead in
   view */
function tlScale(on) {
  if (!!S.tlScale === on) return;
  S.tlScale = on;
  store(localStorage, 'rf2_set', JSON.stringify(S));
  ZOOM = 1;
  renderTimeline();
  const w = e2TlS.clientWidth,
    x = e2Head.offsetLeft;
  if (x < e2TlS.scrollLeft || x > e2TlS.scrollLeft + w) e2TlS.scrollLeft = Math.max(0, x - w / 2);
}
// a tile too narrow for its name and time shows only its colour
function tiny() {
  e2Tl.querySelectorAll('.tls').forEach((e) => e.classList.toggle('tiny', e.offsetWidth < 48));
}
new ResizeObserver(() => tiny()).observe(e2TlIn);
// a wider or narrower view (a window resized, a phone turned, the editor shown): lay the timeline out again
new ResizeObserver(() => {
  if (cur && e2TlS.clientWidth !== LAID) renderTimeline();
}).observe(e2TlS);
/* the playhead follows the preview, its head showing the preview's clock; while it plays on a phone, the timeline
   scrolls to keep it in view */
function follow(share, on, at) {
  const h = e2Head;
  h.style.left = `${share * 100}%`;
  // the time stays inside the timeline: right of the line at the start, centred halfway, left of it at the end
  e2HeadT.style.transform = `translateX(${-share * 100}%)`;
  if (at != null) e2HeadT.textContent = at;
  markNow(false, on);
  if (!on) return;
  const x = h.offsetLeft,
    w = e2TlS.clientWidth;
  if (x < e2TlS.scrollLeft || x > e2TlS.scrollLeft + w - 24) e2TlS.scrollLeft = Math.max(0, x - w / 3);
}
/* the row of the step at the playhead (issue 245), so the list shows where the preview is. While it plays on a wide
   screen, where the list scrolls inside the panel, that row stays in view */
let NOW = ''; // the key (data-k) of the row marked
function markNow(again, on) {
  const d = drawing(),
    p = PARTS[atDrawing(d.spans, pvShare() * d.all).i],
    k = p ? rowKey(p) : ''; // playing through a folded set marks its row and leaves it folded
  if (k === NOW && !again) return;
  NOW = k;
  let at = null;
  e2List.querySelectorAll('[data-k]').forEach((e) => {
    e.classList.toggle('now', e.dataset.k === k);
    if (e.dataset.k === k) at = e;
  });
  if (at && on && wide()) at.scrollIntoView({ block: 'nearest' });
}
// what a part is, for the line under the timeline and for a screen reader
function caption(p) {
  if (!p) return 'Tap a part of the timeline to open it.';
  const r = (Math.max(1, cur.rounds | 0) > 1 ? `Round ${p.round} · ` : '') + (p.sid ? `Set ${p.set}/${p.sets} · ` : '');
  if (p.kind === 'wait') return `${r}waits for a tap`;
  const what = p.after ? `Rest after ${blockName(findB(cur, p.after) || { name: '' })}` : p.label;
  const when =
    p.dur == null ? 'as long as it takes' : `${p.est ? 'about ' : ''}${mmss(p.start)}–${mmss(p.start + p.dur)}`;
  return `${r}${what} · ${when}`;
}
/* the picked tile is ringed (the step's other tiles marked too), the line under it says what and when, and its row in
   the outline lights up */
function light() {
  const p = PARTS[SEL];
  e2Tl.querySelectorAll('.tls').forEach((e, i) => {
    e.classList.toggle('on', i === SEL);
    e.classList.toggle('same', !!p && i !== SEL && keyOf(PARTS[i]) === keyOf(p));
  });
  e2Cap.textContent = caption(p);
  e2Tl.setAttribute('aria-valuenow', String(Math.max(0, SEL)));
  e2Tl.setAttribute('aria-valuetext', caption(p));
  e2List.querySelectorAll('[data-k]').forEach((e) => e.classList.toggle('lit', !!p && e.dataset.k === keyOf(p)));
  markOpen();
}
// the row whose sheet is open: on a wide screen it sits beside it in the panel, so the row shows which one it is
// the key (data-k) of the row whose sheet is open, '' when none
const openKey = () =>
  !SHEET ? '' : SHEET.kind === 'step' ? 'b:' + SHEET.id : SHEET.kind === 'after' ? 'a:' + SHEET.id : SHEET.kind;
function markOpen() {
  const k = openKey();
  // and its tiles, ringed while it's open whatever the pointer does: on a wide screen the rows make way for the panel
  e2Tl.querySelectorAll('.tls').forEach((e, i) => e.classList.toggle('cur', !!k && keyOf(PARTS[i]) === k));
  e2List.querySelectorAll('[data-k]').forEach((e) => {
    const on = !!k && e.dataset.k === k;
    e.classList.toggle('open', on);
    if (on) e.setAttribute('aria-current', 'true');
    else e.removeAttribute('aria-current');
  });
}
/* the timeline: hovering a part (or moving to it with the arrow keys) highlights its item in the list and names it under
   the timeline; a click (or Enter) opens that item, in its sheet or the panel, and brings its row into view */
function partAt(e) {
  const seg = e.target.closest('.tls');
  if (seg) return +seg.dataset.i;
  // between two thin parts: the nearest one
  let best = -1,
    d = Infinity;
  e2Tl.querySelectorAll('.tls').forEach((s, i) => {
    const r = s.getBoundingClientRect(),
      dd = Math.abs(e.clientX - (r.left + r.right) / 2);
    if (dd < d) [best, d] = [i, dd];
  });
  return best;
}
function tlHover(el, e) {
  const i = partAt(e);
  if (i !== SEL) {
    SEL = i;
    light();
  }
}
// the pointer leaves the timeline: the highlight goes, unless the keyboard is on it
function tlLeave(el, e) {
  if (e.target !== el || document.activeElement === el) return;
  SEL = -1;
  light();
}
/* a tap on the timeline opens that part, and the preview's playhead goes to its start. A tap never closes it (the
   panel's × and Esc do): one tap, one thing, wherever on the tile it lands */
function tlPick(el, e) {
  const i = partAt(e),
    p = PARTS[i];
  if (i >= 0) pvSeekPart(i);
  SEL = i;
  light();
  openPart(p);
}
/* the ruler (and the rounds over it) scrubs, as in a video editor: press and drag to move the preview's playhead. It
   opens nothing: that's what a tap on a tile does */
function tlScrub(el, e) {
  if (e.button > 0 || e.target.closest('#e2Tl')) return;
  e.preventDefault();
  pvStop();
  const to = (ev) => {
    const r = el.getBoundingClientRect();
    pvSeek(Math.max(0, Math.min(1, (ev.clientX - r.left) / (r.width || 1))) * drawing().all);
  };
  const end = () => {
    el.removeEventListener('pointermove', to);
    el.removeEventListener('pointerup', end);
    el.removeEventListener('pointercancel', end);
  };
  to(e);
  el.setPointerCapture(e.pointerId);
  el.addEventListener('pointermove', to);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
function tlKey(el, e) {
  // Shift and an arrow: the preview 5 s on or back, what a drag along the ruler does with a pointer (WCAG 2.1.1)
  if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    pvStop();
    return pvNudge(e.key === 'ArrowRight' ? 5 : -5);
  }
  const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (k) SEL = Math.min(PARTS.length - 1, Math.max(0, SEL + k));
  else if (e.key === 'Home') SEL = 0;
  else if (e.key === 'End') SEL = PARTS.length - 1;
  else if (e.key === 'Escape' && SEL >= 0) SEL = -1;
  else if ((e.key === 'Enter' || e.key === ' ') && SEL >= 0) {
    e.preventDefault();
    return openPart(PARTS[SEL]);
  } else return;
  e.preventDefault();
  if (SEL >= 0 && !playing()) pvSeekPart(SEL);
  light();
  // on a phone, where the timeline scrolls: the picked tile comes into view
  const t = e2Tl.querySelectorAll('.tls')[SEL];
  if (t) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// a timeline part's item: a step, a rest (a Rest block or a step's Rest after), Get ready, or the round's end (which
// also holds a wait for a tap between rounds)
function openPart(p) {
  if (!p) return;
  // a tap on a tile of a folded set opens the set, so the step it points at is in view
  if (p.sid && folded(p.sid)) {
    foldSet(p.sid, false);
    renderOutline();
  }
  const [kind, id] = p.bid
    ? ['step', p.bid]
    : p.after
      ? ['after', p.after]
      : p.sid
        ? ['step', p.sid] // the rest between sets: the set's sheet
        : p.kind === 'prep'
          ? ['prep']
          : Math.max(1, cur.rounds | 0) > 1
            ? ['round']
            : [];
  if (!kind) return;
  const row = e2List.querySelector(`[data-k="${keyOf(p)}"]`) || e2List.querySelector(`[data-k="${kind}"]`);
  if (row)
    row.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  // focus goes back to the timeline it was opened from; on a phone, where the panel is a sheet over it, to its row
  openSheet(kind, id, (!wide() && row) || e2Tl);
}

// an empty estimate field says it's optional again
function optional(el) {
  const h = el.closest('.durw').parentNode.querySelector('.dh');
  if (!el.value.trim() && h) h.textContent = '· optional';
}
/* the sheet: one step's fields, the rest after a step, get ready, or rest between rounds */
function sheetHtml(s) {
  const head = (title) =>
    `<div class="shhead"><h2 id="edSheetT" class="shtitle" tabindex="-1">${esc(title)}</h2><button class="ghost shclose" aria-label="Close" title="Close" ${does('click:edSheetClose')}>${svgi('x', 20)}</button></div>`;
  const b = s.id && findB(cur, s.id);
  if (s.kind === 'step' && b) return SH.stepSheet(b);
  if (s.kind === 'after' && b)
    return (
      head(`Rest after ${blockName(b)}`) +
      `<div class="shbody"><div>${dur(b.id, 'restAfter', b.restAfter, 'Rest after')}<p class="fhint">After ${esc(blockName(b))}, in every round it runs in. Not after the very last step.</p></div><div class="row"><button type="button" class="rm danger ib" ${does('click:e2NoRest', b.id)}>${svgi('trash', 18)}No rest</button></div></div>`
    );
  // the rounds (from the timeline's heading on a wide screen): how many, then the rest between them and what comes after
  if (s.kind === 'rounds') {
    const n = Math.max(1, cur.rounds | 0);
    return (
      head('Rounds') +
      `<div class="shbody"><div><span class="lbl2" id="e2RndL">Rounds</span><div class="nstep" role="group" aria-labelledby="e2RndL"><button type="button" id="e2RndM" aria-label="One round fewer" ${n <= 1 ? 'disabled' : ''} ${does('click:e2Rounds', -1)}>−</button><span class="nval"><input id="e2RndN" type="number" inputmode="numeric" min="1" step="1" value="${n}" aria-label="Rounds" ${does('input:e2RoundsIn')}></span><button type="button" id="e2RndP" aria-label="One round more" ${does('click:e2Rounds', 1)}>+</button></div>${
        n > 1 ? '' : '<p class="fhint">One round: the steps run once. Add one to repeat them.</p>'
      }</div>${n > 1 ? roundFields('Rest between rounds') : ''}</div>`
    );
  }
  if (s.kind === 'prep' || s.kind === 'round') {
    const title = s.kind === 'prep' ? 'Get ready' : 'Rest between rounds';
    return (
      head(title) +
      `<div class="shbody">${s.kind === 'prep' ? lenField(ePrep, 'Length', 'Before the first step. 0:00: no get ready.') : roundFields('Length')}</div>`
    );
  }
  return '';
}
// a length in the sheet for one of the routine's own fields (#edFields): get ready, or the rest between rounds
function lenField(src, label, note) {
  return `<div><label for="e2Dur">${label} <span class="dh"></span></label><div class="durw"><input id="e2Dur" class="dur" inputmode="decimal" autocomplete="off" placeholder="0:00" data-min="0" data-v="${src.dataset.v}" value="${esc(src.value)}" ${does('input:e2Dur blur:durOut', src.id)}>${ds(label)}</div><p class="fhint">${note}</p></div>`;
}
// the rest between rounds and what comes after it
function roundFields(label) {
  return (
    lenField(eRest, label, 'After every round but the last.') +
    `<div><span class="lbl2" id="e2HoldL">Then</span><div class="seg seg3" role="radiogroup" aria-labelledby="e2HoldL">${Object.entries(
      HOLD,
    )
      .map(
        ([v, l]) =>
          `<button type="button" role="radio" id="e2hold-${v || 'go'}" aria-checked="${(cur.hold || '') === v}" class="${(cur.hold || '') === v ? 'on' : ''}" ${does('click:e2HoldSet', v)}>${l}</button>`,
      )
      .join(
        '',
      )}</div></div>${cur.hold ? SH.estField('e2HoldEst', 'About how long each wait', cur.holdEst, TAP_EST, 'holdEst') : ''}`
  );
}
function openSheet(kind, x, opener) {
  MOVING = null;
  PICK = null;
  SHEET = { kind, id: kind === 'step' || kind === 'after' ? x : null };
  // the preview shows it, unless it is playing or the playhead is on it already (a tap on the timeline put it there)
  const k = openKey(),
    d = drawing(),
    at = PARTS.findIndex((p) => keyOf(p) === k),
    now = PARTS[atDrawing(d.spans, pvShare() * d.all).i];
  if (at >= 0 && !playing() && !(now && keyOf(now) === k)) pvSeekPart(at);
  SH.resetSheets();
  if (opener) OPENER = opener;
  edSheet.innerHTML = sheetHtml(SHEET);
  if (wide()) {
    // the panel: Routine settings makes way for it, and another step just takes its place
    edit.classList.remove('more');
    if (!edSheet.open) edSheet.show();
  } else if (!edSheet.open) {
    edSheet.showModal();
    layerOn();
  }
  markOpen();
  /* focus on the title, as each view's heading: a screen reader says what opened, the next Tab reaches its first field
     (the name), and a phone doesn't open its keyboard over the sheet before you've picked what to change */
  document.getElementById('edSheetT').focus();
}
/* after a change that redraws the step (a move, a mode change): the same sheet again, or closed when its step is gone */
function refreshSheet() {
  if (!SHEET || !edSheet.open) return;
  const html = sheetHtml(SHEET);
  if (!html) return edSheet.close();
  // focus stays on the same field or button (Move earlier keeps focus while the step moves), found by its id or name. By id
  // with getElementById: a block's id can start with a digit, which a CSS selector (#9u…) can't
  const a = document.activeElement,
    inside = a && edSheet.contains(a),
    id = inside && a.id,
    title = inside && !a.id && a.title;
  edSheet.innerHTML = html;
  const back = id
    ? document.getElementById(id)
    : title
      ? [...edSheet.querySelectorAll('[title]')].find((e) => e.title === title)
      : null;
  // a move button that got switched off (the step reached the top or the bottom): the other one
  if (back && back.disabled && /^sh(Up|Down)$/.test(back.id))
    document.getElementById(back.id === 'shUp' ? 'shDown' : 'shUp').focus();
  else if (back) back.focus();
}
function closeSheet() {
  if (edSheet.open) edSheet.close();
}
// the dialog's own close (Done, Esc, Back): the outline again, and focus back where the sheet was opened from
edSheet.addEventListener('close', () => {
  /* closed only to open again in the other layout: it has already, and its content is the new one (the close event
     comes after the reopening), so leave it be */
  if (KEEP) {
    KEEP = false;
    return;
  }
  layerDrop();
  SHEET = null;
  edSheet.innerHTML = '';
  renderOutline();
  const k = OPENER && OPENER.dataset && OPENER.dataset.k;
  const again = (k && e2List.querySelector(`[data-k="${k}"]`)) || (OPENER && OPENER.isConnected && OPENER);
  OPENER = null;
  shown(again).focus();
});
// where focus goes: the element, or the timeline when it isn't on screen (a row hidden while Routine settings is open
// in the panel)
const shown = (el) => (el && el.getClientRects().length ? el : e2Tl);
/* a tap on the dimmed backdrop closes the sheet, like Done. The backdrop is the dialog itself to the click, and so is
   the sheet's own empty space (its padding, issue 236): only a tap outside the sheet counts, and only over a phone's
   backdrop: the panel beside the preview has none */
edSheet.addEventListener('click', (e) => {
  if (e.target !== edSheet || !edSheet.matches(':modal')) return;
  const r = edSheet.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSheet();
});
// Esc closes the panel too (a modal sheet does that by itself)
edSheet.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !edSheet.matches(':modal')) {
    e.preventDefault();
    closeSheet();
  }
});
// turned or resized across the two layouts with something open: it opens again as a sheet or in the panel
WIDE.addEventListener('change', () => {
  if (edSheet.open && SHEET) {
    const s = SHEET,
      o = OPENER;
    KEEP = true; // its step in the history stays or goes below, once it has opened again
    edSheet.close();
    openSheet(s.kind, s.id, o);
  }
  // a panel or Routine settings beside the preview has no step in the history; a sheet or Routine settings over the
  // whole phone screen does
  if (wide()) layerDrop();
  else if (edSheet.open || edit.classList.contains('more')) layerOn();
});

/* Back on a phone closes what covers the editor (issue 182): a step's sheet or Routine settings adds a step to the browser
   history at the same address, so Back takes that off and the editor stays. Closing it any other way (Done, ×, Esc,
   Delete) takes the step back off too, so the next Back leaves the editor as before; views.js lets that one pass (SKIP).
   A panel on a wide screen adds none: there Back leaves the editor, and what's open in the panel goes with it. */
let LAYER = false, // the step is there
  SKIP = false, // the popstate of taking it off is on its way
  KEEP = false; // the sheet closes only to open again in the other layout
function layerOn() {
  if (LAYER || wide()) return;
  LAYER = true;
  history.pushState({ ...history.state, sheet: 1 }, '', location.href);
}
function layerDrop() {
  if (!LAYER) return;
  LAYER = false;
  SKIP = true;
  history.back();
}
// leaving the editor while the step is there (Archive or Delete in Routine settings): views.js takes it off with its own
function layerOff() {
  const on = LAYER;
  LAYER = false;
  return on;
}
/* a popstate (views.js asks first): true when it was this step, handled here. Otherwise Back leaves the editor, and a
   sheet or panel (in the top layer, over every view) goes with it */
function layerPop() {
  if (SKIP) {
    SKIP = false;
    return true;
  }
  if (!LAYER) {
    closeSheet();
    return false;
  }
  LAYER = false;
  if (edSheet.open) edSheet.close();
  else if (edit.classList.contains('more')) e2More(false);
  return true;
}

/* changes the outline makes to the routine's fields (#edFields, Routine settings), which readHead reads (and trigger the summary,
   the autosave and everything else that listens to them) */
function copyTo(id, v) {
  const el = document.getElementById(id);
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
function e2Rounds(d) {
  const inSheet = edSheet.contains(document.activeElement);
  copyTo('eRounds', Math.max(1, (+eRounds.value || 1) + d));
  // focus stays on the button used, or on + when − can't go lower: in the Rounds sheet, or the outline's stepper
  if (inSheet) refreshSheet();
  const minus = document.getElementById('e2RndM'),
    plus = document.getElementById('e2RndP');
  if (inSheet) (d < 0 && !minus.disabled ? minus : plus).focus();
}
// rounds typed in the Rounds sheet: stored once it's a number from 1; the rest between rounds shows from 2 on
function e2RoundsIn(el) {
  const n = Math.floor(+el.value);
  if (!(n >= 1)) return;
  const was = Math.max(1, +eRounds.value || 1);
  copyTo('eRounds', n);
  // the rest between rounds comes or goes; the field keeps focus (refreshSheet finds it by its id)
  if (was > 1 !== n > 1) refreshSheet();
  document.getElementById('e2RndM').disabled = n <= 1;
}
// what happens after each round, from the Rest between rounds sheet: the choice keeps focus as the sheet is drawn again
function e2HoldSet(v) {
  copyTo('eHold', v);
  refreshSheet();
  const f = document.getElementById('e2hold-' + (v || 'go'));
  if (f) f.focus();
}
/* a chip under the outline: a step of that kind at the end, opened in its sheet */
function e2Add(t, chip) {
  openSheet('step', addBlock(t), chip);
}
function e2More(on = true) {
  if (on !== false && wide()) closeSheet(); // one thing in the panel at a time
  edit.classList.toggle('more', on !== false);
  if (on === false) {
    layerDrop();
    summary();
    e2Edit.focus();
  } else {
    e2Arch.innerHTML = svgi(cur.archived ? 'unarchive' : 'archive', 18) + (cur.archived ? 'Unarchive' : 'Archive');
    e2Arch.hidden = !!cur._new;
    if (!wide()) scrollTo(0, 0);
    layerOn();
    e2SetT.focus();
  }
}
/* Delete, with a moment to take it back (issue 151 review, point 2): the steps as they were, and an Undo at the bottom of the
   screen that has focus, so a wrong tap costs one more */
let UNDO = null,
  UNDO_T = 0;
function e2Del(id) {
  const b = findB(cur, id);
  if (!b) return;
  UNDO = { blocks: JSON.parse(JSON.stringify(cur.blocks)), id: b.id };
  OPENER = e2UndoB; // where focus goes once the sheet has closed
  closeSheet();
  rm(id);
  e2UndoT.textContent = `${b.type === 'set' ? 'Sets' : SH.isRest(b) ? 'Rest' : 'Step'} deleted`;
  e2Undo.hidden = false;
  clearTimeout(UNDO_T);
  UNDO_T = setTimeout(undoHide, 10000);
  if (!edSheet.open) e2UndoB.focus();
}
function e2UndoIt() {
  if (!UNDO) return;
  cur.blocks = UNDO.blocks;
  const id = UNDO.id;
  undoHide();
  renderBlocks();
  shown(e2List.querySelector(`[data-k="b:${id}"]`)).focus();
}
function undoHide() {
  clearTimeout(UNDO_T);
  UNDO = null;
  e2Undo.hidden = true;
}

/* the step sheets' own controls (ui/sheets.js): change the step, draw the sheet again, put focus where it belongs */
const blk = (id) => findB(cur, id);
function again(focusId) {
  refreshSheet();
  const f = focusId && document.getElementById(focusId);
  if (f) f.focus();
}
const SHEET_ACTS = {
  /* a row's words, as you type; an emptied row stays until focus leaves it (removing it while typing would move the
     rows under the cursor), then it goes */
  itemSet: (el, e, id, field, i) => {
    if (el.value.trim()) setB(id, field, SH.itemSet(blk(id), field, i, el.value));
  },
  itemBlur: (el, e, id, field, i) => {
    if (el.value.trim()) return;
    if (i < SH.items(blk(id), field).length) setB(id, field, SH.itemDel(blk(id), field, i));
    else SH.itemDrop();
    refreshSheet();
  },
  // Enter: the next row, empty
  itemKey: (el, e, id, field) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (el.value.trim()) again(SH.itemAdd(blk(id), field));
  },
  itemDel: (el, e, id, field, i) => {
    setB(id, field, SH.itemDel(blk(id), field, i));
    again(`${id}-${field}-add`);
  },
  itemAdd: (el, e, id, field) => again(SH.itemAdd(blk(id), field)),
  // List or Type for this kind of list, from now on on this device
  listAs: (el, e, id, field, v) => {
    SH.setTyped(field, v === 'type');
    SH.resetSheets();
    again(`${id}-${field}-as-${v}`);
  },
  moreToggle: (el, e, id) => SH.moreToggle(el, id),
  combosToggle: (el, e, id) => SH.combosToggle(el, id),
  hearOne: (el, e, id) => playCombo(id, Math.floor(Math.random() * SH.items(blk(id), 'combos').length)),
  seqOpen: (el, e, id, i) => {
    SH.seqOpen(i);
    again(`${id}-sq${i}c`);
  },
  seqKind: (el, e, id, i, kind) => {
    const each = +blk(id).work > 0 ? +blk(id).work : 3;
    setB(
      id,
      'steps',
      SH.seqEdit(blk(id), (L) => {
        // a time carries over between Own time and the estimate of a wait for a tap
        if (kind === 'tap') L[i].est = L[i].kind === 'own' ? L[i].dur : 0;
        if (kind === 'own') L[i].dur = L[i].kind === 'tap' && L[i].est ? L[i].est : L[i].dur || each;
        L[i].kind = kind;
      }),
    );
    again(`${id}-sq${i}-${kind}`);
  },
  // an emptied move stays until focus leaves it (removing it while typing would move the rows under the cursor)
  seqText: (el, e, id, i) => {
    const L = SH.seqLines(blk(id));
    if (!el.value.trim() && L[i] && L[i].kind !== 'own') return;
    setB(
      id,
      'steps',
      SH.seqEdit(blk(id), (L) => (L[i].t = el.value.trim())),
    );
  },
  seqBlur: (el, e, id, i) => {
    if (el.value.trim() || (SH.seqLines(blk(id))[i] || {}).kind === 'own') return;
    setB(
      id,
      'steps',
      SH.seqEdit(blk(id), (L) => L.splice(i, 1)),
    );
    SH.seqOpen(null);
    refreshSheet();
  },
  seqDur: (el, e, id, i) =>
    durIn(el, (s) =>
      setB(
        id,
        'steps',
        SH.seqEdit(blk(id), (L) => (L[i].dur = s)),
      ),
    ),
  // a wait for a tap's estimate: empty (or 0) gives none, so the line counts as the default
  seqEst: (el, e, id, i) => {
    durIn(el, (s) =>
      setB(
        id,
        'steps',
        SH.seqEdit(blk(id), (L) => (L[i].est = s)),
      ),
    );
    optional(el);
  },
  seqEstOut: (el) => {
    if (+el.dataset.v > 0) durOut(el);
    else el.value = '';
  },
  // Continue's estimate for each wait (issue 249): empty (or 0) gives none, so each wait counts as TAP_EST
  holdEst: (el) => {
    durIn(el, (s) => {
      if (s > 0) cur.holdEst = s;
      else delete cur.holdEst;
      summary();
    });
    optional(el);
  },
  // reps counted by tapping: their estimate (issue 249); empty gives none, so they count as long as guided
  repsEst: (el, e, id) => {
    durIn(el, (s) => setB(id, 'est', s > 0 ? s : undefined));
    optional(el);
  },
  seqMove: (el, e, id, i) => {
    setB(
      id,
      'steps',
      SH.seqEdit(blk(id), (L) => L.splice(i - 1, 0, L.splice(i, 1)[0])),
    );
    SH.seqOpen(null);
    SH.seqOpen(i - 1);
    again(`${id}-sq${i - 1}c`);
  },
  seqDel: (el, e, id, i) => {
    setB(
      id,
      'steps',
      SH.seqEdit(blk(id), (L) => L.splice(i, 1)),
    );
    SH.seqOpen(null);
    again(`${id}-sq-add`);
  },
  seqAdd: (el, e, id) => {
    const n = SH.seqLines(blk(id)).length;
    setB(
      id,
      'steps',
      SH.seqEdit(blk(id), (L) => L.push({ t: `Move ${n + 1}`, kind: 'same' })),
    );
    again(`${id}-sq${n}t`);
    const f = document.getElementById(`${id}-sq${n}t`);
    if (f) f.select();
  },
  // a choice: the sheet is drawn again with the new choice, which keeps focus
  e2Set: (el, e, id, k, v) => {
    setB(id, k, v);
    again(`${id}-${k}-${v}`);
  },
  e2Runs: (el, e, id, v) => {
    setRun(id, v);
    again(`${id}-runs-${v}`);
  },
  // a set's count (issue 158): − and + keep focus, or go to + when − can't go lower
  e2SetCount: (el, e, id, d) => {
    const b = blk(id);
    if (!b) return;
    setB(id, 'count', Math.max(1, (b.count | 0) + d));
    renderBlocks();
    again(d < 0 && b.count > 1 ? `${id}-cntM` : `${id}-cntP`);
  },
  e2SetCountIn: (el, e, id) => {
    const n = Math.floor(+el.value);
    if (!(n >= 1)) return;
    setB(id, 'count', n);
    renderBlocks();
    document.getElementById(`${id}-cntM`).disabled = n <= 1;
  },
  // a set's steps back as steps of their own, the first of them opened
  e2Ungroup: (el, e, id) => {
    const b = blk(id);
    if (!b || b.type !== 'set') return;
    const first = b.blocks[0];
    cur.blocks = ungroup(cur, id);
    renderBlocks();
    closeSheet();
    shown(e2List.querySelector(`[data-k="b:${first.id}"]`)).focus();
  },
};
export {
  tlZoom,
  tlScale,
  SHEET_ACTS,
  edReset,
  renderOutline,
  nameCount,
  refreshSheet,
  openSheet,
  closeSheet,
  layerPop,
  layerOff,
  tlPick,
  tlKey,
  tlScrub,
  tlHover,
  tlLeave,
  copyTo,
  e2Rounds,
  e2RoundsIn,
  e2Add,
  e2More,
  e2AllNotes,
  e2HoldSet,
  e2Del,
  e2UndoIt,
  e2MoveBy,
  e2MoveDone,
  e2Pick,
  e2PickTog,
  e2PickEnd,
  e2AddIn,
  e2AddTo,
  e2Fold,
};
