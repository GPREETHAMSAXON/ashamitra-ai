import { describe, expect, it } from 'vitest';
import { clarify } from '../voice/normalize';
import { VOICE_SAMPLES } from '../voice/samples';
import { classifyVisit, RuleEngine } from './ruleEngine';
import { HBNC_VISIT_QUESTIONS, MATERNAL_QUESTIONS } from './schema';
import { questionsNeedingFollowUp, type FieldAnswer } from './contract';
import { buildRecord, resolveRch } from './toRecord';
import { categorize } from '../domain/categorize';
import { SEED_MEDICAL_RECORDS } from '../data/seed';

const engine = new RuleEngine();

async function run(sampleId: string) {
  const s = VOICE_SAMPLES.find((x) => x.id === sampleId)!;
  const st1 = clarify(s.rawAsr, s.languageCode, s.dialectId);
  const visitType = classifyVisit(st1.clean);
  const questions = visitType === 'HBNC' ? HBNC_VISIT_QUESTIONS : MATERNAL_QUESTIONS;
  const result = await engine.extract({
    state: { transcript: st1.clean, language: st1.detected.languageCode, visitDate: '2026-11-29' },
    questions,
  });
  const byId = Object.fromEntries(result.answers.map((a) => [a.id, a]));
  return { st1, visitType, questions, result, byId };
}

describe.each(['sujatha-hbnc-day7', 'sujatha-telugu-codemix'])('Stage 2 on %s', (id) => {
  it('extracts every spoken field and flags only jaundice', async () => {
    const { visitType, questions, result, byId } = await run(id);
    expect(visitType).toBe('HBNC');
    expect(byId.rch_id.value).toBe('4092');
    expect(byId.mother_name.value).toBe('Sujatha');
    expect(byId.village.value).toBe('Yellapalem');
    expect(byId.visit_day.value).toBe(7);
    expect(byId.infant_weight_kg.value).toBe(2.15);
    expect(byId.infant_temp_f.value).toBe(98.2);
    expect(byId.infant_resp_rate.value).toBe(48);
    expect(byId.cord_status.value).toBe('dry');
    expect(byId.breastfeeding.value).toBe('well');
    expect(byId.mother_hb.value).toBe(9.2);
    expect(byId.mother_fever.value).toBe(false);
    expect(byId.mother_bleeding.value).toBe(false);
    expect(byId.family_income_inr.value).toBe(48000);
    expect(byId.ors_packets.value).toBe(2);
    expect(byId.ifa_tablets.value).toBe(10);
    expect(byId.jaundice.value).toBeNull();
    expect(byId.jaundice.confidence).toBe(0);
    for (const a of result.answers) expect(a.confidence).toBeLessThanOrEqual(0.98);
    expect(questionsNeedingFollowUp(questions, result).map((q) => q.id)).toEqual(['jaundice']);
  });
});

describe('Sujatha end to end', () => {
  it('after the jaundice follow-up, builds a HIGH RISK record with index 6.7', async () => {
    const { result } = await run('sujatha-hbnc-day7');
    const answers: FieldAnswer[] = result.answers.map((a) =>
      a.id === 'jaundice' ? { ...a, value: 'none', confidence: 0.98, source: 'asha' } : a,
    );
    const { record, notes } = buildRecord(answers, {
      visitType: 'HBNC',
      cohort: SEED_MEDICAL_RECORDS,
      visitDate: '2026-11-29',
      recordId: 'test',
      now: '2026-11-29T10:00:00Z',
    });
    expect(record.rchId).toBe('128004724092');
    expect(record.careGiven).toContain('Kangaroo Mother Care demonstrated');
    expect(record.researchConsent).toBe(true);
    expect(notes[0]).toMatch(/matched in the local cohort register/);
    const c = categorize(record);
    expect(c.universalIndex).toBe(6.7);
    expect(c.triage).toBe('HIGH RISK WATCH');
    expect(c.birthWeightTier).toBe('LOW');
  });
});

describe('RCH 4098 emergency end to end', () => {
  it('is classified EMERGENCY and triaged CRITICAL', async () => {
    const { visitType, result, byId } = await run('rch4098-emergency');
    expect(visitType).toBe('EMERGENCY');
    expect(byId.mother_age.value).toBe(24);
    expect(byId.pregnant.value).toBe(true);
    expect(String(byId.symptoms.value)).toMatch(/vomiting blood/);
    expect(String(byId.symptoms.value)).toMatch(/severe weakness/);
    expect(byId.mother_temp_f.value).toBe(101.2);
    const { record } = buildRecord(result.answers, { visitType, cohort: SEED_MEDICAL_RECORDS, visitDate: '2026-11-29' });
    expect(record.motherName).toBe('Lakshmi Devi');
    expect(record.mother.fever).toBe(true);
    expect(record.mother.bleeding).toBe(false); // vomiting blood is not reported as bleeding
    expect(record.careGiven).toContain('Advised to call 108');
    expect(categorize(record).triage).toBe('CRITICAL PRIORITY');
  });
});

describe('resolveRch', () => {
  it('registers unknown aliases under the district prefix and never borrows consent', () => {
    expect(resolveRch('7777', SEED_MEDICAL_RECORDS)).toEqual({ rchId: '128004727777', known: null });
  });
});
