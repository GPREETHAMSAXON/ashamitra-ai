// ─────────────────────────────────────────────────────────────
// One-click CSV exports.
//   1. Medical + Categorized Records  (identifiable: audit-logged)
//   2. Government Universal Index Summary (aggregates, no identities)
//   3. Anonymized Pharma dataset       (lives in pharma/ + PharmaPortal)
// ─────────────────────────────────────────────────────────────

import type { CategorizedRecord, MedicalRecord } from '../domain/types';
import { recommendSchemes, type RegionStats } from '../officials/aggregate';
import { toCsv } from '../lib/csv';
import type { Person } from '../pharma/anonymize';

export const localDate = (d = new Date()) => d.toLocaleDateString('en-CA');

const pct = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 10);
const list = (xs: string[]) => xs.join('; ');

type Joined = { m: MedicalRecord; c: CategorizedRecord | undefined };

/** Every visit: untampered medical values + categorized tiers/scores, joined on record_id. */
export function medicalCategorizedCsv(medical: MedicalRecord[], categorized: CategorizedRecord[]): string {
  const byId = new Map(categorized.map((c) => [c.recordId, c]));
  const rows: Joined[] = [...medical]
    .sort((a, b) => a.village.localeCompare(b.village) || a.rchId.localeCompare(b.rchId) || a.visitDate.localeCompare(b.visitDate))
    .map((m) => ({ m, c: byId.get(m.recordId) }));
  return toCsv(rows, [
    { header: 'record_id', value: ({ m }) => m.recordId },
    { header: 'rch_id', value: ({ m }) => m.rchId },
    { header: 'mother_name', value: ({ m }) => m.motherName },
    { header: 'village', value: ({ m }) => m.village },
    { header: 'visit_type', value: ({ m }) => m.visitType },
    { header: 'visit_day', value: ({ m }) => m.visitDay },
    { header: 'visit_date', value: ({ m }) => m.visitDate },
    { header: 'mother_age', value: ({ m }) => m.mother.age },
    { header: 'pregnant', value: ({ m }) => m.mother.pregnant },
    { header: 'mother_hb_g_dl', value: ({ m }) => m.mother.hbGdl },
    { header: 'mother_temp_f', value: ({ m }) => m.mother.tempF },
    { header: 'mother_fever', value: ({ m }) => m.mother.fever },
    { header: 'mother_bleeding', value: ({ m }) => m.mother.bleeding },
    { header: 'mother_symptoms', value: ({ m }) => list(m.mother.symptoms) },
    { header: 'infant_weight_kg', value: ({ m }) => m.infant?.weightKg ?? null },
    { header: 'infant_temp_f', value: ({ m }) => m.infant?.tempF ?? null },
    { header: 'infant_resp_rate_per_min', value: ({ m }) => m.infant?.respRatePerMin ?? null },
    { header: 'infant_cord', value: ({ m }) => m.infant?.cord ?? null },
    { header: 'infant_breastfeeding', value: ({ m }) => m.infant?.breastfeeding ?? null },
    { header: 'infant_jaundice', value: ({ m }) => m.infant?.jaundice ?? null },
    { header: 'family_annual_income_inr', value: ({ m }) => m.familyAnnualIncomeInr },
    { header: 'care_given', value: ({ m }) => list(m.careGiven) },
    { header: 'ors_packets', value: ({ m }) => m.kit.orsPackets },
    { header: 'ifa_tablets', value: ({ m }) => m.kit.ifaTablets },
    { header: 'research_consent', value: ({ m }) => m.researchConsent },
    { header: 'asha_worker_id', value: ({ m }) => m.ashaWorkerId },
    { header: 'source', value: ({ m }) => m.source },
    { header: 'birth_weight_tier', value: ({ c }) => c?.birthWeightTier ?? null },
    { header: 'anemia_tier', value: ({ c }) => c?.anemiaTier ?? null },
    { header: 'income_tier', value: ({ c }) => c?.incomeTier ?? null },
    { header: 'mother_nutrition_value', value: ({ c }) => c?.motherNutritionValue ?? null },
    { header: 'infant_nutrition_value', value: ({ c }) => c?.infantNutritionValue ?? null },
    { header: 'score_infant_weight', value: ({ c }) => c?.subScores.infantWeight ?? null },
    { header: 'score_mother_hemoglobin', value: ({ c }) => c?.subScores.motherHemoglobin ?? null },
    { header: 'score_temp_breathing', value: ({ c }) => c?.subScores.tempAndBreathing ?? null },
    { header: 'score_cord_breastfeeding', value: ({ c }) => c?.subScores.cordAndBreastfeeding ?? null },
    { header: 'score_nutrition', value: ({ c }) => c?.subScores.maternalAndInfantNutrition ?? null },
    { header: 'score_income_resilience', value: ({ c }) => c?.subScores.familyIncomeResilience ?? null },
    { header: 'universal_index', value: ({ c }) => c?.universalIndex ?? null },
    { header: 'triage', value: ({ c }) => c?.triage ?? null },
    { header: 'triage_reasons', value: ({ c }) => list(c?.triageReasons ?? []) },
  ]);
}

/** One row per region + a district total. Aggregates only, latest visit per mother. */
export function indexSummaryCsv(regions: RegionStats[], district: RegionStats, generatedAt = new Date()): string {
  const rows = [...regions, district];
  return toCsv(rows, [
    { header: 'region', value: (s) => s.region.village },
    { header: 'mandal', value: (s) => s.region.mandal },
    { header: 'mothers', value: (s) => s.mothers },
    { header: 'universal_index_mean_1_to_10', value: (s) => s.avgIndex },
    { header: 'any_anemia_pct', value: (s) => pct(s.anemiaShare) },
    { header: 'severe_anemia_count', value: (s) => s.severeAnemia },
    { header: 'low_birth_weight_pct', value: (s) => pct(s.lbwShare) },
    { header: 'infants_weighed', value: (s) => s.infants },
    { header: 'infants_at_risk', value: (s) => s.infantsAtRisk },
    { header: 'low_income_pct', value: (s) => pct(s.lowIncomeShare) },
    { header: 'mother_nutrition_mean', value: (s) => s.avgMotherNV },
    { header: 'infant_nutrition_mean', value: (s) => s.avgInfantNV },
    { header: 'triage_critical', value: (s) => s.triage.critical },
    { header: 'triage_high_risk', value: (s) => s.triage.high },
    { header: 'triage_normal', value: (s) => s.triage.normal },
    { header: 'population_density_per_km2_demo', value: (s) => s.region.densityPerKm2 || null },
    { header: 'food_habits_demo', value: (s) => s.region.foodHabits || null },
    { header: 'schemes_to_prioritise', value: (s) => list(recommendSchemes(s).map((x) => x.scheme)) },
    { header: 'generated_at', value: () => generatedAt.toISOString() },
  ]);
}

/** Anonymized research dataset (published snapshot only). */
export function pharmaCsv(persons: Person[]): string {
  return toCsv(persons, [
    { header: 'person', value: (x) => x.person },
    { header: 'zone', value: (x) => x.zone },
    { header: 'age_band', value: (x) => x.ageBand },
    { header: 'stage', value: (x) => x.stage },
    { header: 'month', value: (x) => x.month },
    { header: 'hb_g_dl_rounded_0_5', value: (x) => x.hb },
    { header: 'hb_band', value: (x) => x.hbBand },
    { header: 'anemia_tier', value: (x) => x.anemiaTier },
    { header: 'birth_weight_band', value: (x) => x.birthWeightBand },
    { header: 'birth_weight_tier', value: (x) => x.birthWeightTier },
    { header: 'mother_nutrition_value', value: (x) => x.motherNV },
    { header: 'infant_nutrition_value', value: (x) => x.infantNV },
    { header: 'income_tier', value: (x) => x.incomeTier },
    { header: 'ors_packets', value: (x) => x.orsPackets },
    { header: 'ifa_tablets', value: (x) => x.ifaTablets },
  ]);
}
