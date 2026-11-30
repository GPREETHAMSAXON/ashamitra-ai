// Live Universal Index simulator: raw inputs → the same categorize()
// used for real records, so the calculator can never disagree with
// the stored categorized_records.

import { categorize } from '../domain/categorize';
import { INDEX_WEIGHTS, universalIndex } from '../domain/scoring';
import type { Breastfeeding, CordStatus, MedicalRecord, SubScores } from '../domain/types';

export interface SimInputs {
  includeInfant: boolean;
  infantWeightKg: number;
  infantTempF: number;
  respRatePerMin: number;
  cord: CordStatus;
  breastfeeding: Breastfeeding;
  motherHb: number;
  fever: boolean;
  bleeding: boolean;
  incomeInr: number;
}

export const DEFAULT_INPUTS: SimInputs = {
  includeInfant: true,
  infantWeightKg: 2.15,
  infantTempF: 98.2,
  respRatePerMin: 48,
  cord: 'dry',
  breastfeeding: 'well',
  motherHb: 9.2,
  fever: false,
  bleeding: false,
  incomeInr: 48_000,
};

export function inputsFromRecord(r: MedicalRecord): SimInputs {
  const i = r.infant;
  return {
    includeInfant: i != null,
    infantWeightKg: i?.weightKg ?? DEFAULT_INPUTS.infantWeightKg,
    infantTempF: i?.tempF ?? DEFAULT_INPUTS.infantTempF,
    respRatePerMin: i?.respRatePerMin ?? DEFAULT_INPUTS.respRatePerMin,
    cord: i?.cord ?? 'dry',
    breastfeeding: i?.breastfeeding ?? 'well',
    motherHb: r.mother.hbGdl ?? DEFAULT_INPUTS.motherHb,
    fever: Boolean(r.mother.fever),
    bleeding: Boolean(r.mother.bleeding),
    incomeInr: r.familyAnnualIncomeInr ?? DEFAULT_INPUTS.incomeInr,
  };
}

export interface SimResult {
  subScores: SubScores;
  index: number | null;
  contributions: Partial<Record<keyof SubScores, number>>;
  usedWeight: number;
  birthWeightTier: string | null;
  anemiaTier: string | null;
  incomeTier: string | null;
}

export function simulate(x: SimInputs): SimResult {
  const rec: MedicalRecord = {
    recordId: 'sim',
    rchId: '000000000000',
    motherName: 'Simulation',
    village: 'Simulation',
    visitType: x.includeInfant ? 'HBNC' : 'ANC',
    visitDay: x.includeInfant ? 7 : null,
    visitDate: '2026-01-01',
    mother: { age: null, hbGdl: x.motherHb, tempF: null, fever: x.fever, bleeding: x.bleeding, symptoms: [], pregnant: !x.includeInfant },
    infant: x.includeInfant
      ? { weightKg: x.infantWeightKg, tempF: x.infantTempF, respRatePerMin: x.respRatePerMin, cord: x.cord, breastfeeding: x.breastfeeding, jaundice: 'none' }
      : null,
    familyAnnualIncomeInr: x.incomeInr,
    careGiven: [],
    kit: { orsPackets: 0, ifaTablets: 0 },
    researchConsent: false,
    ashaWorkerId: 'sim',
    createdAt: '2026-01-01T00:00:00Z',
    source: 'manual',
  };
  const c = categorize(rec);
  const b = universalIndex(c.subScores);
  return {
    subScores: c.subScores,
    index: b.index,
    contributions: b.contributions,
    usedWeight: b.usedWeight,
    birthWeightTier: c.birthWeightTier,
    anemiaTier: c.anemiaTier,
    incomeTier: c.incomeTier,
  };
}

export const FORMULA_TERMS: { key: keyof SubScores; label: string }[] = [
  { key: 'infantWeight', label: 'Infant_Weight_Score' },
  { key: 'motherHemoglobin', label: 'Mother_Hemoglobin_Score' },
  { key: 'tempAndBreathing', label: 'Temp_and_Breathing_Stability_Score' },
  { key: 'cordAndBreastfeeding', label: 'Umbilical_Cord_and_Breastfeeding_Score' },
  { key: 'maternalAndInfantNutrition', label: 'Maternal_and_Infant_Nutrition_Score' },
  { key: 'familyIncomeResilience', label: 'Family_Income_Resilience_Score' },
];

export { INDEX_WEIGHTS };
