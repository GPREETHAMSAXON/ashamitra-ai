import { describe, expect, it } from 'vitest';
import { categorize } from './categorize';
import {
  anemiaTier,
  birthWeightTier,
  familyIncomeResilienceScore,
  INDEX_WEIGHTS,
  incomeTier,
  infantWeightScore,
  motherHemoglobinScore,
  universalIndex,
} from './scoring';
import { triage } from './triage';
import type { MedicalRecord } from './types';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import { capConfidence, questionsNeedingFollowUp } from '../engine/contract';
import { HBNC_VISIT_QUESTIONS } from '../engine/schema';

/** Sujatha, Day 7 HBNC — Voice Sample 1 values. */
const sujathaDay7: MedicalRecord = {
  ...SEED_MEDICAL_RECORDS[0],
  recordId: 'test-sujatha-d7',
  visitDay: 7,
  visitDate: '2026-11-29',
  mother: { ...SEED_MEDICAL_RECORDS[0].mother, hbGdl: 9.2, fever: false, bleeding: false },
  infant: { weightKg: 2.15, tempF: 98.2, respRatePerMin: 48, cord: 'dry', breastfeeding: 'well', jaundice: null },
  familyAnnualIncomeInr: 48_000,
  source: 'voice',
};

describe('weights', () => {
  it('sum to 1.0', () => {
    const sum = Object.values(INDEX_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });
});

describe('tiers', () => {
  it('birth weight (WHO)', () => {
    expect(birthWeightTier(2.15)).toBe('LOW');
    expect(birthWeightTier(2.5)).toBe('NORMAL');
    expect(birthWeightTier(4.2)).toBe('HIGH');
  });
  it('anemia in pregnancy (WHO)', () => {
    expect(anemiaTier(9.2)).toBe('MODERATE');
    expect(anemiaTier(6.9)).toBe('SEVERE');
    expect(anemiaTier(10.5)).toBe('MILD');
    expect(anemiaTier(11)).toBe('NORMAL');
  });
  it('income', () => {
    expect(incomeTier(48_000)).toBe('LOW_INCOME_WELFARE_ELIGIBLE');
    expect(incomeTier(250_000)).toBe('MIDDLE_INCOME');
    expect(incomeTier(600_000)).toBe('HIGHER_INCOME');
  });
});

describe('sub-scores stay within 1–10', () => {
  it.each([0.5, 1.5, 2.15, 2.5, 3.2, 4.0, 5.5])('infant weight %s kg', (kg) => {
    const s = infantWeightScore(kg);
    expect(s).toBeGreaterThanOrEqual(1);
    expect(s).toBeLessThanOrEqual(10);
  });
  it('known anchor points', () => {
    expect(infantWeightScore(2.5)).toBe(7);
    expect(motherHemoglobinScore(10)).toBe(7);
    expect(familyIncomeResilienceScore(48_000)).toBe(4);
  });
});

describe('Sujatha RCH 4092, Day 7', () => {
  const c = categorize(sujathaDay7);
  it('categorizes as LOW birth weight + moderate anemia + low income', () => {
    expect(c.birthWeightTier).toBe('LOW');
    expect(c.anemiaTier).toBe('MODERATE');
    expect(c.incomeTier).toBe('LOW_INCOME_WELFARE_ELIGIBLE');
  });
  it('has reproducible scores', () => {
    expect(c.subScores).toEqual({
      infantWeight: 4.9,
      motherHemoglobin: 5.9,
      tempAndBreathing: 10,
      cordAndBreastfeeding: 10,
      maternalAndInfantNutrition: 6.4,
      familyIncomeResilience: 4,
    });
    expect(c.motherNutritionValue).toBe(5.9);
    expect(c.infantNutritionValue).toBe(6.9);
    expect(c.universalIndex).toBe(6.7);
  });
  it('is HIGH RISK WATCH (LBW + moderate anemia), not critical', () => {
    expect(c.triage).toBe('HIGH RISK WATCH');
  });
});

describe('Universal Index', () => {
  it('renormalises when infant scores are missing (ANC visit)', () => {
    const r = universalIndex({
      infantWeight: null, motherHemoglobin: 7, tempAndBreathing: null,
      cordAndBreastfeeding: null, maternalAndInfantNutrition: 7, familyIncomeResilience: 7,
    });
    expect(r.index).toBe(7);
    expect(r.usedWeight).toBe(0.5);
  });
  it('is null with no data', () => {
    expect(universalIndex({
      infantWeight: null, motherHemoglobin: null, tempAndBreathing: null,
      cordAndBreastfeeding: null, maternalAndInfantNutrition: null, familyIncomeResilience: null,
    }).index).toBeNull();
  });
});

describe('triage on seed data', () => {
  const byAlias = (a: string) => SEED_MEDICAL_RECORDS.find((r) => r.rchId.endsWith(a))!;
  it('RCH 4098 vomiting blood is CRITICAL', () => {
    const t = triage(byAlias('4098'));
    expect(t.level).toBe('CRITICAL PRIORITY');
    expect(t.reasons.join(' ')).toMatch(/vomiting blood/);
  });
  it('severe anemia Hb 6.8 is CRITICAL', () => {
    expect(triage(byAlias('4097')).level).toBe('CRITICAL PRIORITY');
  });
  it('healthy record is NORMAL STABLE', () => {
    expect(triage(byAlias('4103')).level).toBe('NORMAL STABLE');
  });
  it('seed has all three queues populated', () => {
    const levels = new Set(SEED_MEDICAL_RECORDS.map((r) => triage(r).level));
    expect(levels.size).toBe(3);
  });
  it('all RCH IDs are 12 digits and unique', () => {
    const ids = SEED_MEDICAL_RECORDS.map((r) => r.rchId);
    ids.forEach((id) => expect(id).toMatch(/^\d{12}$/));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('extraction contract', () => {
  it('caps confidence at 0.98', () => {
    expect(capConfidence(1)).toBe(0.98);
    expect(capConfidence(0.913)).toBe(0.91);
    expect(capConfidence(-1)).toBe(0);
  });
  it('flags missing mandatory jaundice for follow-up', () => {
    const answers = HBNC_VISIT_QUESTIONS.map((q) => ({
      id: q.id,
      value: q.id === 'jaundice' ? null : 'x',
      confidence: q.id === 'jaundice' ? 0 : 0.95,
    }));
    const need = questionsNeedingFollowUp(HBNC_VISIT_QUESTIONS, {
      answers, latencyMs: 70, engine: { name: 'test', version: '0' },
    });
    expect(need.map((q) => q.id)).toEqual(['jaundice']);
  });
});
