import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VOICE_LINES, voiceText } from '../../src/i18n';
import en from '../../src/i18n/en.json';
import mn from '../../src/i18n/mn.json';

const flat = (o: unknown, path = ''): Record<string, string> =>
  typeof o === 'string' ? { [path]: o } : Object.assign({}, ...Object.entries(o as object).map(([k, v]) => flat(v, path ? `${path}.${k}` : k)));
const E = flat(en);
const M = flat(mn);
const vars = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));

describe('localization', () => {
  it('has the same keys in both languages', () => {
    expect(Object.keys(M).sort()).toEqual(Object.keys(E).sort());
  });

  it('uses only known placeholders and has no empty text', () => {
    for (const k of Object.keys(E)) {
      // Mongolian may drop a variable where grammar says it another way, never invent one.
      expect(vars(E[k]!), k).toEqual(expect.arrayContaining(vars(M[k]!)));
      expect(M[k]!.trim().length, k).toBeGreaterThan(0);
    }
  });

  it('writes Mongolian in Cyrillic', () => {
    const latin = Object.entries(M).filter(([k, v]) => !/[Ѐ-ӿ]/.test(v.replace(/\{\w+\}/g, '')) && k !== 'command.ai');
    expect(latin).toEqual([]);
  });

  it('resolves every literal key used in the source', () => {
    const used = files('src').filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\bt\(\s*'([a-zA-Z0-9.]+)'/g)].map((m) => m[1]!));
    expect(used.length).toBeGreaterThan(40);
    expect(used.filter((k) => !(k in E))).toEqual([]);
  });

  it('speaks sheep counts in words', () => {
    expect(voiceText('en', 'missing', 3)).toBe('Three sheep are still missing.');
    expect(voiceText('en', 'missing', 1)).toBe('One sheep is still missing.');
    for (const l of VOICE_LINES) for (const lang of ['en', 'mn'] as const) expect(voiceText(lang, l, 4)).not.toMatch(/[{}]/);
  });
});
