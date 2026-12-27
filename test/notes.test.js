import { describe, expect, it } from 'vitest';
import { noteParts } from '../core/notes.js';

const text = (s) => ({ t: 'text', s });
const p = (...c) => ({ t: 'p', c });
const b = (...c) => ({ t: 'b', c });
const i = (...c) => ({ t: 'i', c });

describe('noteParts: a routine’s notes, read as styled parts', () => {
  it('has no parts for empty notes', () => {
    expect(noteParts(undefined)).toEqual([]);
    expect(noteParts(' \n ')).toEqual([]);
  });
  it('keeps the lines of plain notes, and an empty line starts a paragraph', () => {
    expect(noteParts('Warm up first\nThen go\n\nRest')).toEqual([p(text('Warm up first\nThen go')), p(text('Rest'))]);
  });
  it('reads bold and italics, with either mark and together', () => {
    expect(noteParts('**Left:** go *slow*')).toEqual([p(b(text('Left:')), text(' go '), i(text('slow')))]);
    expect(noteParts('__a__ _b_')).toEqual([p(b(text('a')), text(' '), i(text('b')))]);
    expect(noteParts('***both***')).toEqual([p(b(i(text('both'))))]);
    expect(noteParts('**bold *both***')).toEqual([p(b(text('bold '), i(text('both'))))]);
    expect(noteParts('*slow **bold** slow*')).toEqual([p(i(text('slow '), b(text('bold')), text(' slow')))]);
  });
  it('leaves unfinished marks, sums and names with underscores as typed', () => {
    for (const s of [
      'a * b',
      '**open',
      '*open',
      '3*4*5',
      '2 * 3 * 4',
      'file_name_two',
      '****',
      '#1 move',
      '-5 kg',
      '[a](b)',
    ])
      expect(noteParts(s), s).toEqual([p(text(s))]);
  });
  it('reads headings of any level the same', () => {
    expect(noteParts('## Dead bug\nSlowly\n# Rest #')).toEqual([
      { t: 'h', c: [text('Dead bug')] },
      p(text('Slowly')),
      { t: 'h', c: [text('Rest')] },
    ]);
  });
  it('reads lists: over empty lines, with indented lines, and counting on after another list', () => {
    expect(noteParts('- a\n\n- *b*\n  more\nDone')).toEqual([
      { t: 'ul', items: [[text('a')], [i(text('b')), text('\nmore')]] },
      p(text('Done')),
    ]);
    expect(noteParts('1. a\n   - x\n2. b\n3) c')).toEqual([
      { t: 'ol', start: 1, items: [[text('a')]] },
      { t: 'ul', items: [[text('x')]] },
      { t: 'ol', start: 2, items: [[text('b')], [text('c')]] },
    ]);
  });
  it('links only to web addresses', () => {
    expect(noteParts('See [the *video*](https://example.com/a_(b)).')).toEqual([
      p(text('See '), { t: 'a', href: 'https://example.com/a_(b)', c: [text('the '), i(text('video'))] }, text('.')),
    ]);
    for (const s of ['[x](javascript:alert(1))', '[x](data:text/html,hi)', '[x](//example.com)', '[x](JavaScript://a)'])
      expect(noteParts(s), s).toEqual([p(text(s))]);
  });
  it('gives script and HTML as text', () => {
    const s = '<script>alert(1)</script> <img src=x onerror="alert(1)">';
    expect(noteParts(s)).toEqual([p(text(s))]);
  });
  it('stays quick on long notes full of open marks', () => {
    const at = performance.now();
    for (const s of ['*a ', '[', '**a _b ', '[a](https://x(']) noteParts(s.repeat(3000));
    expect(performance.now() - at).toBeLessThan(2000);
  });
});
