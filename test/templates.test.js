/* Templates (#303): each one adds a valid routine that plays, and the ones that are also guide examples stay the same. */
import { readFileSync, readdirSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { CV, PRESETS, canon, norm } from '../core/routine.js';
import { build } from '../core/steps.js';
import { TEMPLATES, fromTemplate } from '../core/templates.js';

const schema = JSON.parse(readFileSync(new URL('../schema/routine.schema.json', import.meta.url), 'utf8'));
const validate = new Ajv2020({ strict: true, allErrors: true }).compile(schema);
const exDir = new URL('../docs/guides/examples/', import.meta.url);
const examples = readdirSync(exDir)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => JSON.parse(readFileSync(new URL(f, exDir), 'utf8')).routines);

describe('templates', () => {
  it('have unique keys and names', () => {
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(TEMPLATES.length);
    expect(new Set(TEMPLATES.map((t) => t.r.name)).size).toBe(TEMPLATES.length);
  });
  it("never use a preset's name, so a copy keeps its own id", () => {
    const names = PRESETS().map((p) => p.name);
    TEMPLATES.forEach((t) => expect(names).not.toContain(t.r.name));
    const copies = TEMPLATES.map((t, i) => fromTemplate(t, 'x' + i));
    expect(canon(copies).map((r) => r.id)).toEqual(copies.map((r) => r.id));
  });
  it('fit the name limit and say what they are in a short line', () => {
    TEMPLATES.forEach((t) => {
      expect(t.r.name.length).toBeLessThanOrEqual(40);
      expect(t.desc.length).toBeGreaterThan(0);
      expect(t.desc.length).toBeLessThanOrEqual(60);
    });
  });
  describe.each(TEMPLATES.map((t) => [t.r.name, t]))('%s', (_, t) => {
    const r = fromTemplate(t, 'new-id');
    it('adds a valid routine of the current version', () => {
      validate(r);
      expect(validate.errors || []).toEqual([]);
      expect(r.cv).toBe(CV);
      expect(r.id).toBe('new-id');
    });
    it('keeps everything it sets when read (norm only fills in defaults it leaves out)', () => {
      expect(norm(structuredClone(r))).toMatchObject(r);
    });
    it('plays as steps with work in them', () => {
      expect(build(r).some((s) => s.kind === 'work')).toBe(true);
    });
    it('is a copy: changing it leaves the template as it was', () => {
      const c = fromTemplate(t, 'other');
      c.blocks[0].name = 'Changed';
      expect(t.r.blocks[0].name).not.toBe('Changed');
    });
  });
  it('that are also guide examples are the same as the example', () => {
    const both = TEMPLATES.filter((t) => examples.some((e) => e.name === t.r.name));
    expect(both.map((t) => t.r.name).sort()).toEqual(['Desk break', 'Morning stretch', 'Shadow boxing']);
    both.forEach((t) => {
      const { id, ...ex } = examples.find((e) => e.name === t.r.name);
      expect(fromTemplate(t, id)).toEqual({ id, ...ex });
    });
  });
});
