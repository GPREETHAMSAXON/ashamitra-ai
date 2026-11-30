import { describe, expect, it } from 'vitest';
import { clarify, dominantScript, wordsToNumber } from './normalize';
import { VOICE_SAMPLES } from './samples';

const sample = (id: string) => VOICE_SAMPLES.find((s) => s.id === id)!;

describe('wordsToNumber', () => {
  it.each([
    ['two point one five', '2.15'],
    ['ninety eight point two', '98.2'],
    ['four zero nine two', '4092'],
    ['forty eight thousand', '48000'],
    ['one hundred one point two', '101.2'],
    ['twenty four', '24'],
    ['rendu point okati aidu', '2.15'],
    ['padi', '10'],
  ])('%s → %s', (words, n) => expect(wordsToNumber(words)).toBe(n));
});

describe('Stage 1 on Voice Sample 1 (English, Yellapalem)', () => {
  const r = clarify(sample('sujatha-hbnc-day7').rawAsr, 'te-IN', 'coastal-andhra');

  it('removes background noise and fillers', () => {
    expect(r.clean).not.toMatch(/motorbike|goat|umm/i);
    expect(r.replacements.filter((x) => x.kind === 'noise').length).toBeGreaterThanOrEqual(3);
  });

  it('produces a punctuated clinical transcript', () => {
    expect(r.clean).toContain("I visited Sujatha's house, which is RCH 4092, in Yellapalem.");
    expect(r.clean).toContain("Today is baby's Day 7 HBNC visit.");
    expect(r.clean).toContain('Weight is about 2.15 kg.');
    expect(r.clean).toContain('Temperature is 98.2 °F.');
    expect(r.clean).toContain('Breathing rate is 48 per minute.');
    expect(r.clean).toContain('her Hb hemoglobin is 9.2.');
    expect(r.clean).toContain('Family annual income is INR 48000.');
    expect(r.clean).toContain('I gave 2 ORS packets and 10 IFA tablets from my kit.');
  });

  it('detects Indian English with a Coastal Andhra accent', () => {
    expect(r.detected.languageCode).toBe('en-IN');
    expect(r.detected.label).toMatch(/Coastal Andhra/);
    expect(r.detected.codeMixed).toBe(false);
  });
});

describe('Stage 1 on Voice Sample 3 (Telugu code-mix)', () => {
  const r = clarify(sample('sujatha-telugu-codemix').rawAsr, 'en-IN', 'standard');

  it('normalises Telugu words into clinical English', () => {
    expect(r.clean).toContain('Weight 2.15 kg.');
    expect(r.clean).toContain('Umbilical cord is dry.');
    expect(r.clean).toContain('Breastfeeding well.');
    expect(r.clean).toMatch(/Mother no fever, no bleeding, Hb 9\.2\./);
    expect(r.clean).toContain('2 ORS packets, 10 IFA tablets given.');
    expect(r.clean).toContain('in Yellapalem');
  });

  it('detects Telugu code-mixing and the Coastal Andhra dialect', () => {
    expect(r.detected.languageCode).toBe('te-IN');
    expect(r.detected.dialectId).toBe('coastal-andhra');
    expect(r.detected.codeMixed).toBe(true);
  });
});

describe('Stage 1 on Voice Sample 2 (emergency)', () => {
  const r = clarify(sample('rch4098-emergency').rawAsr, 'en-IN', 'standard');
  it('keeps the danger symptom and converts numbers', () => {
    expect(r.clean).toContain('vomiting blood');
    expect(r.clean).toContain('RCH 4098');
    expect(r.clean).toContain('age 24');
    expect(r.clean).toContain('Temperature is 101.2 °F.');
  });
});

describe('script detection for on-device ASR output', () => {
  it('detects Telugu, Devanagari and Odia script', () => {
    expect(dominantScript('అమ్మ బరువు రెండు కిలోలు')?.code).toBe('te-IN');
    expect(dominantScript('बच्चे का वजन दो किलो')?.code).toBe('hi-IN');
    expect(dominantScript('ପିଲାର ଓଜନ ଦୁଇ କିଲୋ')?.code).toBe('or-IN');
    expect(dominantScript('baby weight two kilo')).toBeNull();
  });
  it('keeps the selected language when it shares the script, and flags code-mix', () => {
    const r = clarify('बाळाचे वजन दोन किलो', 'mr-IN', 'standard');
    expect(r.detected.languageCode).toBe('mr-IN');
    const mixed = clarify('బాబు weight two point five kg ఉంది', 'en-IN', 'standard');
    expect(mixed.detected.languageCode).toBe('te-IN');
    expect(mixed.detected.codeMixed).toBe(true);
  });
});
