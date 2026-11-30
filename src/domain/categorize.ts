// ─────────────────────────────────────────────────────────────
// MedicalRecord (raw) → CategorizedRecord (tiers + scores + index)
// Pure function: the raw record is never modified.
// ─────────────────────────────────────────────────────────────

import {
  anemiaTier,
  birthWeightTier,
  cordAndBreastfeedingScore,
  familyIncomeResilienceScore,
  incomeTier,
  infantNutritionValue,
  infantWeightScore,
  motherHemoglobinScore,
  motherNutritionValue,
  round1,
  tempAndBreathingScore,
  universalIndex,
} from './scoring';
import { triage } from './triage';
import type { CategorizedRecord, MedicalRecord, SubScores } from './types';

const r1 = (x: number | null) => (x == null ? null : round1(x));

export function categorize(rec: MedicalRecord): CategorizedRecord {
  const m = rec.mother;
  const i = rec.infant;

  const motherNV = motherNutritionValue(m.hbGdl, m.fever, m.bleeding);
  const infantNV = i ? infantNutritionValue(i.weightKg, i.breastfeeding) : null;
  const nutritionParts = [motherNV, infantNV].filter((v): v is number => v != null);

  const subScores: SubScores = {
    infantWeight: r1(i?.weightKg != null ? infantWeightScore(i.weightKg) : null),
    motherHemoglobin: r1(m.hbGdl != null ? motherHemoglobinScore(m.hbGdl) : null),
    tempAndBreathing: r1(i ? tempAndBreathingScore(i.tempF, i.respRatePerMin) : null),
    cordAndBreastfeeding: r1(i ? cordAndBreastfeedingScore(i.cord, i.breastfeeding) : null),
    maternalAndInfantNutrition: r1(
      nutritionParts.length ? nutritionParts.reduce((a, b) => a + b, 0) / nutritionParts.length : null,
    ),
    familyIncomeResilience: r1(
      rec.familyAnnualIncomeInr != null ? familyIncomeResilienceScore(rec.familyAnnualIncomeInr) : null,
    ),
  };

  const t = triage(rec);

  return {
    recordId: rec.recordId,
    rchId: rec.rchId,
    village: rec.village,
    visitDate: rec.visitDate,
    birthWeightTier: i?.weightKg != null ? birthWeightTier(i.weightKg) : null,
    anemiaTier: m.hbGdl != null ? anemiaTier(m.hbGdl) : null,
    incomeTier: rec.familyAnnualIncomeInr != null ? incomeTier(rec.familyAnnualIncomeInr) : null,
    motherNutritionValue: r1(motherNV),
    infantNutritionValue: r1(infantNV),
    subScores,
    universalIndex: universalIndex(subScores).index,
    triage: t.level,
    triageReasons: t.reasons,
  };
}
