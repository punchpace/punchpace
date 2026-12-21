/* The user guides' example routines (docs/guides/examples, #85): each is a valid routine people can import, plays as
   steps, and is linked from a guide, so a format change can't leave a broken example behind. */
import { readFileSync, readdirSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { CV } from '../core/routine.js';
import { build } from '../core/steps.js';

const dir = new URL('../docs/guides/', import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), 'utf8');
const schema = JSON.parse(readFileSync(new URL('../schema/routine.schema.json', import.meta.url), 'utf8'));
const validate = new Ajv2020({ strict: true, allErrors: true }).compile(schema);
const examples = readdirSync(new URL('examples/', dir)).filter((f) => f.endsWith('.json'));
const guides = readdirSync(dir).filter((f) => f.endsWith('.md'));

describe('guide examples', () => {
  it('has one per step type, and one for sets', () => {
    expect(examples.sort()).toEqual([
      'boxing.json',
      'reps.json',
      'rest.json',
      'sequence.json',
      'sets.json',
      'timed.json',
    ]);
  });
  describe.each(examples)('%s', (f) => {
    const data = JSON.parse(read('examples/' + f));
    it('holds routines in the format Export JSON writes, and nothing else', () => {
      expect(Object.keys(data)).toEqual(['routines']);
      expect(data.routines.length).toBeGreaterThan(0);
    });
    it.each(data.routines.map((r) => [r.name, r]))('%s is a valid routine of the current version', (_, r) => {
      validate(r);
      expect(validate.errors || []).toEqual([]);
      expect(r.cv).toBe(CV);
    });
    it('uses the step type it is named after', () => {
      // since v5 a rest of its own is a timed step that rests (issue 158)
      const is =
        {
          sequence: (b) => b.type === 'seq',
          sets: (b) => b.type === 'set',
          rest: (b) => b.type === 'timed' && b.kind === 'rest',
        }[f.slice(0, -5)] || ((b) => b.type === f.slice(0, -5));
      expect(data.routines.some((r) => r.blocks.some(is))).toBe(true);
    });
    it.each(data.routines.map((r) => [r.name, r]))('%s plays as steps with work in them', (_, r) => {
      expect(build(r).some((s) => s.kind === 'work')).toBe(true);
    });
    it('is linked from a guide', () => {
      expect(guides.some((g) => read(g).includes(`(examples/${f})`))).toBe(true);
    });
  });
});

describe('guide links', () => {
  // every relative link in a guide points at a file that exists
  it.each(guides)('%s', (g) => {
    const links = [...read(g).matchAll(/\]\(((?!https?:|#|mailto:)[^)#\s]+)/g)].map((m) => m[1]);
    for (const l of links) expect(() => readFileSync(new URL(l, dir)), `${g} → ${l}`).not.toThrow();
  });
});
