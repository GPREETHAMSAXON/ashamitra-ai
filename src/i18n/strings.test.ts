import { describe, expect, it } from 'vitest';
import { coverage, DICTS, EN, hasOwn, translate } from './strings';
import { LANGUAGES } from './languages';
import { HBNC_VISIT_QUESTIONS, MATERNAL_QUESTIONS } from '../engine/schema';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n', () => {
  it('has a dictionary for every selectable language', () => {
    for (const l of LANGUAGES) expect(DICTS[l.code], l.code).toBeDefined();
  });
  it('Telugu, Hindi and Odia cover every key', () => {
    for (const code of ['te-IN', 'hi-IN', 'or-IN']) expect(coverage(code), code).toBe(1);
  });
  it('every other language translates at least the navigation', () => {
    for (const l of LANGUAGES) expect(coverage(l.code), l.code).toBeGreaterThanOrEqual(10 / Object.keys(EN).length);
  });
  it('translations keep exactly the same {placeholders} as English', () => {
    for (const [code, dict] of Object.entries(DICTS)) {
      for (const [k, v] of Object.entries(dict)) expect(placeholders(v!), `${code} ${k}`).toEqual(placeholders(EN[k as keyof typeof EN]));
    }
  });
  it('has no empty strings and keeps RCH / HBNC terms where English has them', () => {
    for (const [code, dict] of Object.entries(DICTS)) {
      for (const [k, v] of Object.entries(dict)) {
        expect(v!.trim().length, `${code} ${k}`).toBeGreaterThan(0);
        for (const term of ['RCH', 'HBNC', '108']) if (EN[k as keyof typeof EN].includes(term)) expect(v, `${code} ${k}`).toContain(term);
      }
    }
  });
  it('has a spoken question for every mandatory follow-up field', () => {
    for (const q of [...HBNC_VISIT_QUESTIONS, ...MATERNAL_QUESTIONS].filter((x) => x.mandatory)) {
      expect(`q.${q.id}` in EN, q.id).toBe(true);
    }
  });
  it('interpolates and falls back to English', () => {
    expect(translate('te-IN', 'say.hbnc', { name: 'Sujatha', rch: '4092', day: 7 })).toBe('Sujatha గారి (RCH 4092) 7వ రోజు HBNC సందర్శన నమోదైంది.');
    expect(translate('ta-IN', 'voice.run')).toBe('Run pipeline');
    expect(hasOwn('ta-IN', 'voice.run')).toBe(false);
    expect(hasOwn('ta-IN', 'voice.title')).toBe(true);
  });
});
