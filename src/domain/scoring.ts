// ─────────────────────────────────────────────────────────────
// Categorization + Single Multi-Attribute Universal Index (1–10)
//
// Universal_Index = round(
//   0.20 * Infant_Weight_Score +
//   0.20 * Mother_Hemoglobin_Score +
//   0.15 * Temp_and_Breathing_Stability_Score +
//   0.15 * Umbilical_Cord_and_Breastfeeding_Score +
//   0.15 * Maternal_and_Infant_Nutrition_Score +
//   0.15 * Family_Income_Resilience_Score, 1)
//
// Every sub-score is a documented piecewise-linear mapping onto 1–10,
// so any number shown on screen can be reproduced by hand.
// If a sub-score is missing (e.g. ANC visit, no infant), the remaining
// weights are renormalised so the index stays on the 1–10 scale.
// ─────────────────────────────────────────────────────────────

import {
  BIRTH_WEIGHT_KG,
  HB_GDL,
  INCOME_INR,
  INFANT_RESP,
  INFANT_TEMP_F,
} from './thresholds';
import type {
  AnemiaTier,
  BirthWeightTier,
  Breastfeeding,
  CordStatus,
  IncomeTier,
  SubScores,
} from './types';

export const INDEX_WEIGHTS: Record<keyof SubScores, number> = {
  infantWeight: 0.2,
  motherHemoglobin: 0.2,
  tempAndBreathing: 0.15,
  cordAndBreastfeeding: 0.15,
  maternalAndInfantNutrition: 0.15,
  familyIncomeResilience: 0.15,
};

export const round1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number, lo = 1, hi = 10) => Math.min(hi, Math.max(lo, x));

/** Piecewise-linear interpolation over sorted [x, y] points; flat beyond the ends. */
export function piecewise(x: number, points: ReadonlyArray<readonly [number, number]>): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return points[points.length - 1][1];
}

// ── Tiers ────────────────────────────────────────────────────

export function birthWeightTier(kg: number): BirthWeightTier {
  if (kg < BIRTH_WEIGHT_KG.lowBelow) return 'LOW';
  if (kg > BIRTH_WEIGHT_KG.highAbove) return 'HIGH';
  return 'NORMAL';
}

export function anemiaTier(hb: number): AnemiaTier {
  if (hb >= HB_GDL.normalFrom) return 'NORMAL';
  if (hb >= HB_GDL.mildFrom) return 'MILD';
  if (hb >= HB_GDL.moderateFrom) return 'MODERATE';
  return 'SEVERE';
}

export function incomeTier(inr: number): IncomeTier {
  if (inr < INCOME_INR.lowBelow) return 'LOW_INCOME_WELFARE_ELIGIBLE';
  if (inr < INCOME_INR.middleBelow) return 'MIDDLE_INCOME';
  return 'HIGHER_INCOME';
}

// ── Sub-scores (each 1–10) ───────────────────────────────────

/** 1.5 kg → 1, 2.5 kg → 7, 3.0–3.8 kg → 10, 4.5 kg → 7. */
export function infantWeightScore(kg: number): number {
  return clamp(piecewise(kg, [[1.5, 1], [2.5, 7], [3.0, 10], [3.8, 10], [4.5, 7]]));
}

/** Hb 6 → 1, 7 → 3, 10 → 7, 11 → 8.5, ≥12 → 10. */
export function motherHemoglobinScore(hb: number): number {
  return clamp(piecewise(hb, [[6, 1], [7, 3], [10, 7], [11, 8.5], [12, 10]]));
}

function infantTempScore(f: number): number {
  return clamp(
    piecewise(f, [
      [INFANT_TEMP_F.hypothermiaBelow - 1, 1],
      [INFANT_TEMP_F.hypothermiaBelow, 3],
      [INFANT_TEMP_F.normalLow, 10],
      [INFANT_TEMP_F.normalHigh, 10],
      [INFANT_TEMP_F.feverFrom, 3],
      [INFANT_TEMP_F.feverFrom + 1.5, 1],
    ]),
  );
}

function infantRespScore(rpm: number): number {
  if (rpm >= INFANT_RESP.fastFrom) return 2; // danger sign
  if (rpm < INFANT_RESP.slowBelow) return 3;
  return 10;
}

/** Mean of temperature and breathing scores; the worse one caps the result at +3. */
export function tempAndBreathingScore(tempF: number | null, rpm: number | null): number | null {
  const parts = [tempF != null ? infantTempScore(tempF) : null, rpm != null ? infantRespScore(rpm) : null].filter(
    (v): v is number => v != null,
  );
  if (parts.length === 0) return null;
  const mean = parts.reduce((a, b) => a + b, 0) / parts.length;
  return clamp(Math.min(mean, Math.min(...parts) + 3));
}

const CORD_SCORE: Record<CordStatus, number> = { dry: 10, moist: 6, red_or_pus: 2 };
const BF_SCORE: Record<Breastfeeding, number> = { well: 10, poor: 5, not_feeding: 1 };

export function cordAndBreastfeedingScore(cord: CordStatus | null, bf: Breastfeeding | null): number | null {
  const parts = [cord ? CORD_SCORE[cord] : null, bf ? BF_SCORE[bf] : null].filter((v): v is number => v != null);
  if (parts.length === 0) return null;
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}

/** Mother nutritional value: Hb score, minus 1 per reported danger finding (fever, bleeding). */
export function motherNutritionValue(hb: number | null, fever: boolean | null, bleeding: boolean | null): number | null {
  if (hb == null) return null;
  const penalty = (fever ? 1 : 0) + (bleeding ? 1 : 0);
  return clamp(motherHemoglobinScore(hb) - penalty);
}

/** Infant nutritional value: 60% weight score + 40% breastfeeding score. */
export function infantNutritionValue(kg: number | null, bf: Breastfeeding | null): number | null {
  if (kg == null && bf == null) return null;
  if (kg == null) return BF_SCORE[bf!];
  if (bf == null) return infantWeightScore(kg);
  return clamp(0.6 * infantWeightScore(kg) + 0.4 * BF_SCORE[bf]);
}

/** ≤ ₹24k → 2, ₹48k → 4, ₹1L → 6, ₹2.5L → 8, ≥ ₹5L → 10. */
export function familyIncomeResilienceScore(inr: number): number {
  return clamp(piecewise(inr, [[24_000, 2], [48_000, 4], [100_000, 6], [250_000, 8], [500_000, 10]]));
}

// ── Universal Index ──────────────────────────────────────────

export interface IndexBreakdown {
  index: number | null;
  /** Weighted contribution of each available sub-score after renormalisation. */
  contributions: Partial<Record<keyof SubScores, number>>;
  usedWeight: number;
}

export function universalIndex(s: SubScores): IndexBreakdown {
  let usedWeight = 0;
  let total = 0;
  const raw: Partial<Record<keyof SubScores, number>> = {};
  for (const key of Object.keys(INDEX_WEIGHTS) as (keyof SubScores)[]) {
    const v = s[key];
    if (v == null) continue;
    usedWeight += INDEX_WEIGHTS[key];
    raw[key] = INDEX_WEIGHTS[key] * v;
    total += INDEX_WEIGHTS[key] * v;
  }
  if (usedWeight === 0) return { index: null, contributions: {}, usedWeight: 0 };
  const contributions: Partial<Record<keyof SubScores, number>> = {};
  for (const [k, v] of Object.entries(raw)) contributions[k as keyof SubScores] = v! / usedWeight;
  return { index: round1(clamp(total / usedWeight)), contributions, usedWeight: round1(usedWeight * 100) / 100 };
}
