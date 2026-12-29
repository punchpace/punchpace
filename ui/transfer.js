/* Export and import (issue 330): a screen each, opened from Settings → Data, and a routine's own Export in its settings.
   Export picks what goes in the file; Import shows what a file holds and adds only what is picked. What a file is and how
   it is matched with what's here is in core/transfer.js. */
import { does } from './actions.js';
import { isNewer } from '../core/routine.js';
import { partTimes } from '../core/schedule.js';
import { dk } from '../core/time.js';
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
import { cur, readHead } from './editor.js';
import { updHistBtn } from './history.js';
import { esc, plural, rc, svgi, toast } from './html.js';
import { markChoice, openSettings, switchRow } from './settings.js';
import { statsSwitched } from './stats.js';
import { H, HDEL, META, R, S, persist, saveH, setH, setR, setS } from './storage.js';
import { scheduleSync } from './sync.js';
import { applyMode } from './theme.js';
import { show } from './views.js';

const SETTINGS_ARE = 'Sound and voice, light or dark, parts of the day';
const section = (title, body, id = '') =>
  `<section class="sset"${id ? ` id="${id}"` : ''}><h3 class="sech">${title}</h3>${body}</section>`;
const dot = (r) => `<span class="xname ${rc(r.color, 'orange')}"><i class="dot" aria-hidden="true"></i>`;
const nameOf = (r) => `${dot(r)}<span>${esc(r.name)}</span></span>`;
const routineRow = (r, hint, on, act) => switchRow(nameOf(r), hint, on, act);
// all switches of a list on or off at once: the button says which it will do
const allBtn = (id, act, cls = '') => `<button type="button" class="ghost ${cls}" id="${id}" ${does(act)}></button>`;
const allText = (el, on, total) => (el.textContent = on === total ? 'Pick none' : 'Pick all');

// one of a few (.seg), as in Settings: opts by key, act gives what a tap does; markChoice moves the mark
const radios = (id, opts, on, act, name) =>
  `<div class="seg" role="radiogroup" ${name}>${Object.entries(opts)
    .map(
      ([k, l]) =>
        `<button type="button" role="radio" id="${id}-${k}" aria-checked="${k === on}" class="${k === on ? 'on' : ''}" ${act(k)}>${l}</button>`,
    )
    .join('')}</div>`;

/* ---- Export ---- */
let EX = null; // what's picked: { ids: the routines, hist, set, fmt }
function openExport() {
  EX = { ids: new Set(R.map((r) => r.id)), hist: H.length > 0, set: true, fmt: 'json' };
  expBody.innerHTML =
    section(
      'What to export',
      `<div class="srows">${
        R.length
          ? switchRow('Routines', plural(R.length, 'routine'), true, `id="exR" ${does('change:exWhat', 'r')}`)
          : ''
      }${
        H.length
          ? switchRow('History', plural(H.length, 'workout'), true, `id="exH" ${does('change:exWhat', 'h')}`)
          : ''
      }${switchRow('Settings', SETTINGS_ARE, true, `id="exS" ${does('change:exWhat', 's')}`)}</div>`,
    ) +
    (R.length > 1
      ? section(
          'Which routines',
          `<div class="row"><button type="button" class="ghost edge-start xopen" id="exOpen" ${does('click:exOpen')} aria-expanded="false"><span id="exN"></span><span class="chev">${svgi('right', 16)}</span></button>${allBtn('exAll', 'click:exAll')}</div><div class="srows" id="exList" hidden>${R.map(
            (r) =>
              routineRow(r, r.archived ? 'Archived' : '', true, `data-id="${esc(r.id)}" ${does('change:exOne', r.id)}`),
          ).join('')}</div>`,
          'exWhich',
        )
      : '') +
    section(
      'Format',
      radios('exF', { json: 'JSON', csv: 'CSV' }, 'json', (k) => does('click:exFmt', k), 'aria-label="Format"') +
        '<p class="fhint" id="exFH"></p>',
      'exFmt',
    ) +
    `<div class="row xgo"><button type="button" class="primary ib" id="exGo" ${does('click:exportNow')}>${svgi('download', 18)}Export</button></div>`;
  exShow();
  show('exp');
}
// only the history picked: the one export a spreadsheet can open
const csvOk = () => EX.hist && !EX.set && !EX.ids.size;
function exShow() {
  const n = EX.ids.size,
    byId = (id) => document.getElementById(id);
  if (byId('exR')) byId('exR').checked = n > 0;
  if (byId('exWhich')) {
    byId('exN').textContent = n === R.length ? `All ${n} routines` : `${n} of ${R.length} routines`;
    byId('exAll').hidden = byId('exList').hidden;
    allText(byId('exAll'), n, R.length);
    byId('exList')
      .querySelectorAll('input')
      .forEach((i) => (i.checked = EX.ids.has(i.dataset.id)));
  }
  byId('exFmt').hidden = !csvOk();
  if (!csvOk()) EX.fmt = 'json';
  markChoice('exF', [['json'], ['csv']], EX.fmt);
  byId('exFH').textContent =
    EX.fmt === 'csv' ? 'For a spreadsheet. PunchPace can’t import it.' : 'To import in PunchPace again.';
  byId('exGo').disabled = !n && !EX.hist && !EX.set;
}
function exWhat(what, on) {
  if (what === 'r') EX.ids = new Set(on ? R.map((r) => r.id) : []);
  else if (what === 'h') EX.hist = on;
  else EX.set = on;
  exShow();
}
function exOne(id, on) {
  if (on) EX.ids.add(id);
  else EX.ids.delete(id);
  exShow();
}
function exAll() {
  exWhat('r', EX.ids.size !== R.length);
}
function exOpenList(btn) {
  const list = document.getElementById('exList');
  list.hidden = !list.hidden;
  btn.setAttribute('aria-expanded', String(!list.hidden));
  exShow();
}
function exFmt(v) {
  EX.fmt = v;
  exShow();
}
function save(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // the download may still be reading it
}
const saveJson = (doc, name) => save(JSON.stringify(doc, null, 2), `punchpace-${name}.json`, 'application/json');
function exportNow() {
  const day = dk(Date.now());
  if (EX.fmt === 'csv') return save(historyCsv(H), `punchpace-history-${day}.csv`, 'text/csv');
  const doc = exportDoc(
    { routines: R, history: H, settings: S, parts: META.parts },
    { routines: [...EX.ids], history: EX.hist, settings: EX.set },
  );
  const one = Object.keys(doc).length === 1 && doc.routines && doc.routines.length === 1;
  saveJson(doc, one ? slug(doc.routines[0].name) : day);
}
// Routine settings → Export: the routine as it is on screen now
function exportCur() {
  readHead();
  const { _new, ...r } = cur;
  saveJson({ routines: [r] }, slug(r.name));
}

/* ---- Import ---- */
let IM = null; // the file: { name, found, match, hist, picks: per routine, on: { hist, set } }
function pickFile() {
  impFile.click();
}
function openImport() {
  if (!IM) renderNoFile('Choose a file you exported from PunchPace. You see what’s in it before anything is added.');
  else renderImport();
  show('imp');
}
function renderNoFile(text, bad) {
  impName.textContent = '';
  impBody.innerHTML = `<p class="xnone"${bad ? ' role="alert"' : ''}>${text}</p><div class="row"><button type="button" ${does('click:pickFile')}>Choose a file</button></div>`;
}
async function fileIn(input) {
  const file = input.files[0];
  if (!file) return;
  let found = null;
  try {
    found = readFile(await file.text());
  } catch (e) {}
  input.value = ''; // the same file can be picked again
  IM = null;
  if (!found) {
    renderNoFile(`${esc(file.name)} isn’t a PunchPace export. Choose a .json file that PunchPace saved.`, true);
    return show('imp');
  }
  const match = matchRoutines(found.routines, R);
  IM = {
    name: file.name,
    found,
    match,
    hist: sortHistory(found.history, H, HDEL),
    picks: match.map((m) => (m.have ? 'skip' : 'add')),
    on: { hist: true, set: false },
  };
  openImport();
}
const HAVE = { skip: 'Skip', replace: 'Replace', copy: 'Add a copy' };
function haveRow(r, i) {
  const { have, same } = IM.match[i],
    // nothing to replace when they're the same; an older copy can't replace one from a newer version
    opts = Object.entries(HAVE).filter(([k]) => k !== 'replace' || (!same && (isNewer(r) || !isNewer(have))));
  const hint =
    (same ? 'The same as yours' : 'Different from yours') + (have.name !== r.name ? `, ${esc(have.name)}` : '');
  return `<div class="srow xhave"><span class="srt"><span id="imN${i}">${nameOf(r)}</span><span class="muted">${hint}${isNewer(r) ? ' · from a newer version' : ''}</span></span>${radios(
    'im' + i,
    Object.fromEntries(opts),
    IM.picks[i],
    (k) => does('click:imHow', i, k),
    `aria-labelledby="imN${i}"`,
  )}</div>`;
}
function renderImport() {
  const { found, match, hist } = IM,
    all = found.routines.map((r, i) => ({ r, i })),
    fresh = all.filter(({ i }) => !match[i].have),
    have = all.filter(({ i }) => match[i].have);
  impName.textContent = IM.name;
  let html = '';
  if (all.length)
    html += section(
      'Routines',
      (fresh.length
        ? `<div class="sgrp"><h4 class="ssub">New</h4>${fresh.length > 1 ? `<div class="row">${allBtn('imAll', 'click:imAll', 'edge-start')}</div>` : ''}<div class="srows">${fresh
            .map(({ r, i }) =>
              routineRow(
                r,
                isNewer(r) ? 'From a newer version of PunchPace' : r.archived ? 'Archived' : '',
                IM.picks[i] === 'add',
                `data-i="${i}" ${does('change:imOne', i)}`,
              ),
            )
            .join('')}</div></div>`
        : '') +
        (have.length
          ? `<div class="sgrp"><h4 class="ssub">You already have</h4><div class="srows">${have.map(({ r, i }) => haveRow(r, i)).join('')}</div></div>`
          : ''),
    );
  if (found.history.length) {
    const rest = [
      hist.here ? `${hist.here} already here` : '',
      hist.removed ? `${hist.removed} you removed before, not added` : '',
    ].filter(Boolean);
    html += section(
      'History',
      hist.fresh.length
        ? `<div class="srows">${switchRow(`Add ${plural(hist.fresh.length, 'workout')}`, rest.join(' · '), IM.on.hist, does('change:imWhat', 'hist'))}</div>`
        : `<p class="muted">Nothing new: ${rest.join(' · ')}.</p>`,
    );
  }
  if (found.settings || found.parts)
    html += section(
      'Settings',
      `<div class="srows">${switchRow('Use the settings in this file', `Replaces this device’s: ${SETTINGS_ARE[0].toLowerCase()}${SETTINGS_ARE.slice(1)}`, IM.on.set, does('change:imWhat', 'set'))}</div>`,
    );
  if (found.bad)
    html += `<p class="muted xbad">${found.bad === 1 ? '1 item in this file can’t be read and is' : `${found.bad} items in this file can’t be read and are`} left out.</p>`;
  html += `<div class="row xgo"><button type="button" class="primary ib" id="imGo" ${does('click:importNow')}>${svgi('upload', 18)}Import</button><button type="button" class="ghost" ${does('click:pickFile')}>Choose another file</button></div>`;
  impBody.innerHTML = html;
  imShow();
}
const markHow = (i) => {
  markChoice(
    'im' + i,
    Object.keys(HAVE).map((k) => [k]),
    IM.picks[i],
  );
};
const histOn = () => IM.on.hist && IM.hist.fresh.length > 0;
function imShow() {
  const boxes = [...impBody.querySelectorAll('input[data-i]')];
  boxes.forEach((b) => (b.checked = IM.picks[+b.dataset.i] === 'add'));
  const all = document.getElementById('imAll');
  if (all) allText(all, boxes.filter((b) => b.checked).length, boxes.length);
  document.getElementById('imGo').disabled = !(IM.picks.some((p) => p !== 'skip') || histOn() || IM.on.set);
}
function imOne(i, on) {
  IM.picks[i] = on ? 'add' : 'skip';
  imShow();
}
function imAll() {
  const mine = IM.picks.map((p, i) => i).filter((i) => !IM.match[i].have),
    on = !mine.every((i) => IM.picks[i] === 'add');
  mine.forEach((i) => (IM.picks[i] = on ? 'add' : 'skip'));
  imShow();
}
function imHow(i, how) {
  IM.picks[i] = how;
  markHow(i);
  imShow();
}
function imWhat(what, on) {
  IM.on[what] = on;
  imShow();
}
function importNow() {
  const { found, picks, on } = IM,
    out = addRoutines(R, found.routines, picks),
    // sorted out again: a sync may have brought some of them since the file was opened
    fresh = on.hist ? sortHistory(found.history, H, HDEL).fresh : [],
    done = [];
  setR(out.list);
  if (on.set) {
    if (found.settings) setS({ ...S, ...found.settings });
    if (found.parts) META.parts = { ...partTimes(META.parts), ...found.parts, ts: Date.now() };
  }
  if (fresh.length) {
    setH(addHistory(H, fresh, out.rids));
    saveH();
  }
  persist();
  scheduleSync(); // persist plans it for routines only
  if (on.set) {
    applyMode();
    statsSwitched(S.stats !== false);
  }
  updHistBtn();
  if (out.added) done.push(`${plural(out.added, 'routine')} added`);
  if (out.replaced) done.push(`${plural(out.replaced, 'routine')} replaced`);
  if (fresh.length) done.push(`${plural(fresh.length, 'workout')} added`);
  if (on.set) done.push('settings changed');
  IM = null;
  openSettings();
  const later = out.newer;
  toast(
    `Import done: ${done.join(' · ') || 'nothing new'}.` +
      (later
        ? ` ${later} routine${later > 1 ? 's come' : ' comes'} from a newer version of PunchPace: kept as ${later > 1 ? 'they are' : 'it is'}. Update the app to change or start ${later > 1 ? 'them' : 'it'}.`
        : ''),
    true,
  );
}
export {
  openExport,
  exWhat,
  exOne,
  exAll,
  exOpenList,
  exFmt,
  exportNow,
  exportCur,
  pickFile,
  openImport,
  fileIn,
  imOne,
  imAll,
  imHow,
  imWhat,
  importNow,
};
