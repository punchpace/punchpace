/* A routine's notes on screen (issue 136): the parts core/notes.js reads, as elements. Built with textContent and never
   as HTML, since notes can come from someone else's file: a script or a tag in them shows as text. */
import { noteParts } from '../core/notes.js';

const TAG = { h: 'h4', p: 'p', b: 'strong', i: 'em' };
function pieces(el, list) {
  for (const x of list) {
    if (x.t === 'text') {
      el.append(x.s);
      continue;
    }
    const e = document.createElement(x.t === 'a' ? 'a' : TAG[x.t]);
    if (x.t === 'a') {
      e.href = x.href;
      e.target = '_blank';
      e.rel = 'noopener noreferrer';
    }
    el.append(pieces(e, x.c));
  }
  return el;
}
/* fills el with the notes; empty notes leave it empty */
function showNotes(el, notes) {
  el.replaceChildren(
    ...noteParts(notes).map((p) => {
      if (p.t === 'h' || p.t === 'p') return pieces(document.createElement(TAG[p.t]), p.c);
      const l = document.createElement(p.t);
      if (p.t === 'ol') l.start = p.start;
      l.append(...p.items.map((it) => pieces(document.createElement('li'), it)));
      return l;
    }),
  );
}

export { showNotes };
