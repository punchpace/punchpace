/* Press and hold to move a row of a list: the Routines page in Your order (issue 207) and the editor's steps (issue
   162). A row held still for a moment lifts and follows the finger; a dashed slot shows where it will land, and the
   rows it passes make room. Moving before then scrolls as usual. A mouse or pen doesn't scroll by dragging, so with one
   a row lifts as soon as it moves (issue 271): people drag right away, without waiting. On drop the row settles into
   the slot. Dragged above or below the list: nothing moves. Near the top or bottom of what scrolls, it scrolls.
   Rows can differ in height (a step with its Rest after): positions are worked out from each row's own box. */
import { buzz } from './sound.js';

const HOLD = 400;
let busy = false,
  quiet = 0,
  hush = ''; // the rows whose taps don't count until quiet
// the release after a move is not a tap on a row (it would open); a tap elsewhere (the editor's move bar) still counts.
// On window, so it comes before the actions (ui/actions.js listens on document)
addEventListener(
  'click',
  (e) => {
    if (Date.now() < quiet && e.target instanceof Element && e.target.closest(hush))
      (e.stopPropagation(), e.preventDefault());
  },
  true,
);

// what scrolls the list: its nearest ancestor that scrolls, or the page
function scroller(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if ((y === 'auto' || y === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * Makes the rows (o.item, a selector) of list movable by press and hold, or a mouse drag.
 * o.ok(): whether they move now. o.skip(target): a press there never lifts the row (a button of its own).
 * o.lifted(row): it lifted. o.over(row, to): while dragged, the place it would land on changed.
 * o.drop(row, from, to): let go over another place. o.settled(row, moved): it settled, after the drop or sliding back.
 * o.still(row): held and let go without moving (the editor keeps it lifted, issue 162); without it, it slides back.
 * @param {HTMLElement} list
 * @param {{ item: string, ok: () => boolean, skip?: (t: Element) => boolean, lifted?: (row: HTMLElement) => void,
 *   over?: (row: HTMLElement, to: number) => void, drop: (row: HTMLElement, from: number, to: number) => void,
 *   settled: (row: HTMLElement, moved: boolean) => void, still?: (row: HTMLElement) => boolean }} o
 */
function sortable(list, o) {
  list.addEventListener('contextmenu', (e) => {
    if (o.ok()) e.preventDefault();
  }); // a long press on a phone would open the menu
  list.addEventListener('pointerdown', (e) => {
    const card = /** @type {HTMLElement} */ (e.target.closest(o.item));
    if (!card || !list.contains(card) || (o.skip && o.skip(e.target)) || busy || !o.ok() || e.button > 0) return;
    const pid = e.pointerId,
      sx0 = e.clientX,
      sy0 = e.clientY;
    let st = null,
      cy = e.clientY,
      raf = 0,
      moved = false;
    const timer = setTimeout(() => start(), HOLD);
    // while a row is held, the page doesn't scroll under the finger
    const noScroll = (ev) => st && ev.cancelable && ev.preventDefault();
    const top = () => list.getBoundingClientRect().top;
    const start = () => {
      try {
        list.setPointerCapture(pid);
      } catch (_) {}
      document.addEventListener('touchmove', noScroll, { passive: false });
      list.classList.add('sorting');
      buzz(15);
      const cards = /** @type {HTMLElement[]} */ ([...list.querySelectorAll(o.item)]),
        from = cards.indexOf(card),
        lt = top();
      // each row's box in the list's own coordinates, so scrolling (the page or a panel) doesn't move them
      const box = cards.map((c) => {
        const b = c.getBoundingClientRect();
        return { top: b.top - lt, h: b.height };
      });
      const gap = box[1] ? box[1].top - box[0].top - box[0].h : 0,
        sz = box[from].h + gap; // how far the rows it passes move to make room
      const slot = document.createElement('div');
      slot.className = 'dslot';
      list.prepend(slot);
      card.classList.add('drag', 'lift');
      setTimeout(() => card.classList.remove('lift'), 160);
      st = {
        cards,
        from,
        to: from,
        box,
        sz,
        slot,
        off: sy0 - lt - (box[from].top + box[from].h / 2),
        sc: scroller(list),
      };
      place();
      if (o.lifted) o.lifted(card);
    }; // keeps the spot where it was grabbed under the finger
    // where the dragged row lands at place `to`: its top, rows of other heights moving up or down past it
    const at = (to) => {
      const { box, from } = st;
      return to > from ? box[to].top + box[to].h - box[from].h : box[to].top;
    };
    const place = () => {
      const { cards, from, box, sz } = st,
        n = cards.length,
        lt = top(),
        c = cy - lt - st.off; // centre of the dragged row, in the list's coordinates
      card.style.transform = `translateY(${c - (box[from].top + box[from].h / 2)}px)`;
      const fy = cy - lt,
        out = fy < box[0].top - 24 || fy > box[n - 1].top + box[n - 1].h + 24;
      let to = from;
      if (!out) {
        for (let k = from + 1; k < n; k++) if (c > box[k].top + box[k].h / 2) to = k;
        for (let k = from - 1; k >= 0; k--) if (c < box[k].top + box[k].h / 2) to = k;
      }
      if (to !== st.to && o.over) o.over(card, to);
      st.to = to;
      card.classList.toggle('cancel', out);
      st.slot.classList.toggle('same', to === from);
      st.slot.style.top = at(to) + 'px';
      st.slot.style.height = box[from].h + 'px';
      cards.forEach((x, k) => {
        if (x === card) return;
        const sh = from < to && k > from && k <= to ? -sz : from > to && k >= to && k < from ? sz : 0;
        x.style.transform = sh ? `translateY(${sh}px)` : '';
      });
    };
    // held near the top or bottom of what scrolls: it scrolls, faster nearer the edge
    const edge = () => {
      raf = 0;
      if (!st) return;
      const r = st.sc ? st.sc.getBoundingClientRect() : { top: 0, bottom: innerHeight },
        v =
          cy < r.top + 70
            ? -Math.ceil((r.top + 70 - cy) / 6)
            : cy > r.bottom - 70
              ? Math.ceil((cy - r.bottom + 70) / 6)
              : 0;
      if (v) {
        const s = st.sc || document.scrollingElement,
          y = s.scrollTop;
        s.scrollTop += v;
        if (s.scrollTop !== y) place();
        raf = requestAnimationFrame(edge);
      }
    };
    const move = (ev) => {
      if (ev.pointerId !== pid) return;
      cy = ev.clientY;
      if (!moved && Math.hypot(ev.clientX - sx0, cy - sy0) <= 8) return;
      moved = true;
      if (!st) {
        if (e.pointerType === 'touch') return end(); // moved before the hold: a scroll, not a move
        clearTimeout(timer);
        start(); // a mouse or pen dragging: a move straight away
      }
      place();
      if (!raf) raf = requestAnimationFrame(edge);
    };
    const end = () => {
      clearTimeout(timer);
      list.removeEventListener('pointermove', move);
      list.removeEventListener('pointerup', up);
      list.removeEventListener('pointercancel', up);
      document.removeEventListener('touchmove', noScroll);
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const up = (ev) => {
      if (ev.pointerId !== pid) return;
      end();
      if (!st) return;
      quiet = Date.now() + 400; // the release is not a tap: the row would open
      hush = o.item;
      const { cards, from, to, slot } = st;
      const go = to !== from;
      // held still and let go: the list may keep it lifted
      if (!moved && o.still && o.still(card)) {
        st = null;
        slot.remove();
        list.classList.remove('sorting');
        card.classList.remove('drag', 'lift', 'cancel');
        card.style.transform = '';
        return;
      }
      const y = at(to) - st.box[from].top;
      st = null;
      if (go) o.drop(card, from, to);
      // settle into the slot so it is clear where it went; unchanged: it just slides back, no highlight
      busy = true;
      card.classList.remove('cancel');
      card.classList.add('lift');
      if (go) {
        card.classList.add('landed');
        buzz(10);
      }
      card.style.transform = `translateY(${y}px)`;
      setTimeout(() => {
        busy = false;
        list.classList.remove('sorting');
        slot.remove();
        cards.forEach((x) => (x.style.transform = ''));
        card.classList.remove('drag', 'lift', 'landed');
        o.settled(card, go);
      }, 550);
    };
    list.addEventListener('pointermove', move);
    list.addEventListener('pointerup', up);
    list.addEventListener('pointercancel', up);
  });
}

export { sortable };
