/* A routine's notes as typed, read as parts to show (issue 136): a small piece of Markdown (headings, bulleted and
   numbered lists, bold, italics, links). It only says what each part is and never makes HTML: ui/notes.js shows every
   text as text, so nothing in a note can run. Whatever isn't a finished mark stays as typed. */

/**
 * A piece of a line. `text`: as it is; `b`, `i`: bold or italic pieces; `a`: a link to `href`.
 * @typedef {{ t: 'text', s: string } | { t: 'b' | 'i', c: Inline[] } | { t: 'a', href: string, c: Inline[] }} Inline
 */
/**
 * A heading (`h`), a paragraph (`p`, its own line breaks kept) or a list (`ul`, or `ol` counting from `start`).
 * @typedef {{ t: 'h' | 'p', c: Inline[] } | { t: 'ul', items: Inline[][] } | { t: 'ol', start: number, items: Inline[][] }} Part
 */

// only web addresses, so a javascript: link stays text; one pair of ( ) may be part of the address
const LINK = /\[([^[\]\n]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)/y;
const WORD = /[\p{L}\p{N}]/u;
const HEAD = /^\s*#{1,6}\s+(\S.*)$/;
const BULLET = /^\s*[-*+]\s+(\S.*)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(\S.*)$/;

const word = (c) => !!c && WORD.test(c);
const blank = (c) => !c || /\s/.test(c);
// how many of the same mark stand in a row at i
function runAt(s, i) {
  let n = 1;
  while (s[i + n] === s[i]) n++;
  return n;
}
/* where the text a mark opens ends, or -1: the same number of marks, right after the text and not inside a word, so
   3*4*5 and file_name_two stay as typed. Three marks also close one or two, as in **bold and *both*** */
function closing(s, from, mark, n) {
  for (let i = from; i < s.length; i++) {
    if (s[i] !== mark) continue;
    const run = runAt(s, i);
    if ((run === n || run === 3) && !blank(s[i - 1]) && !word(s[i + run])) return i + run - n;
    i += run - 1;
  }
  return -1;
}

/**
 * The bold, italic and linked pieces of a text.
 * @param {string} s
 * @returns {Inline[]}
 */
function inline(s) {
  /** @type {Inline[]} */
  const out = [];
  let text = '',
    i = 0;
  const flush = () => {
    if (text) out.push({ t: 'text', s: text });
    text = '';
  };
  while (i < s.length) {
    const ch = s[i];
    if (ch === '[') {
      LINK.lastIndex = i;
      const m = LINK.exec(s);
      if (m) {
        flush();
        out.push({ t: 'a', href: m[2], c: inline(m[1]) });
        i += m[0].length;
        continue;
      }
    }
    if (ch === '*' || ch === '_') {
      const n = runAt(s, i);
      const from = i + n;
      const end = n <= 3 && !word(s[i - 1]) && !blank(s[from]) ? closing(s, from, ch, n) : -1;
      if (end > 0) {
        flush();
        const c = inline(s.slice(from, end));
        out.push(n === 1 ? { t: 'i', c } : { t: 'b', c: n === 3 ? [{ t: 'i', c }] : c });
        i = end + n;
      } else {
        text += s.slice(i, from);
        i = from;
      }
      continue;
    }
    text += ch;
    i++;
  }
  flush();
  return out;
}

/**
 * The parts of a routine's notes, in order; none for empty notes. An empty line ends a paragraph; a list goes on over
 * empty lines, and an indented line belongs to the item above it.
 * @param {string} [notes]
 * @returns {Part[]}
 */
function noteParts(notes) {
  /** @type {({ t: 'h' | 'p' | 'ul' | 'ol', start?: number, lines: string[] })[]} */
  const parts = [];
  let gap = false; // an empty line came before this one
  for (const line of (notes || '').trim().split(/\r?\n/)) {
    const last = parts[parts.length - 1];
    if (!line.trim()) {
      gap = true;
      continue;
    }
    const head = line.match(HEAD),
      bullet = line.match(BULLET),
      number = line.match(NUMBER);
    if (head) parts.push({ t: 'h', lines: [head[1].replace(/\s+#+\s*$/, '')] });
    else if (bullet || number) {
      const t = bullet ? 'ul' : 'ol';
      const item = bullet ? bullet[1] : number[2];
      if (last && last.t === t) last.lines.push(item);
      else parts.push({ t, start: number ? +number[1] : 1, lines: [item] });
    } else if (last && !gap && (last.t === 'p' || (last.t !== 'h' && /^\s/.test(line))))
      last.lines[last.lines.length - 1] += '\n' + line.trim();
    else parts.push({ t: 'p', lines: [line.trim()] });
    gap = false;
  }
  return parts.map((p) => {
    if (p.t === 'ul') return { t: p.t, items: p.lines.map(inline) };
    if (p.t === 'ol') return { t: p.t, start: p.start, items: p.lines.map(inline) };
    return { t: p.t, c: inline(p.lines[0]) };
  });
}

export { noteParts };
