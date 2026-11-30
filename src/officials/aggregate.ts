// ─────────────────────────────────────────────────────────────
// Region aggregates for Government Officials — computed only from
// categorized_records (tiers + scores), latest visit per mother.
// No names; officials see RCH IDs and tiers, not raw measurements.
// ─────────────────────────────────────────────────────────────

import type { CategorizedRecord, MedicalRecord } from '../domain/types';
import { latestPerPatient } from '../lib/selectors';
import { REGIONS, type RegionInfo } from '../data/regions';

export interface RegionStats {
  region: RegionInfo;
  mothers: number;
  avgIndex: number | null;
  /** Share of mothers with a Hb reading who have any anemia (Hb < 11 g/dL: MILD, MODERATE or SEVERE). */
  anemiaShare: number | null;
  severeAnemia: number;
  /** Share of infants weighed who are LOW birth weight. */
  lbwShare: number | null;
  infants: number;
  /** Infants with a danger sign or LOW birth weight (public-health risk indicator, not a mortality rate). */
  infantsAtRisk: number;
  lowIncomeShare: number | null;
  avgMotherNV: number | null;
  avgInfantNV: number | null;
  triage: { critical: number; high: number; normal: number };
  rows: CategorizedRecord[];
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const share = (n: number, d: number) => (d ? n / d : null);
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);

function stats(region: RegionInfo, rows: CategorizedRecord[]): RegionStats {
  const withHb = rows.filter((r) => r.anemiaTier != null);
  const infants = rows.filter((r) => r.birthWeightTier != null);
  const withIncome = rows.filter((r) => r.incomeTier != null);
  const infantDanger = rows.filter(
    (r) => r.birthWeightTier === 'LOW' || r.triageReasons.some((x) => x.startsWith('Infant:') && /fast breathing|hypothermia|fever|not feeding|very low/.test(x)),
  );
  return {
    region,
    mothers: rows.length,
    avgIndex: r1(mean(rows.map((r) => r.universalIndex).filter((x): x is number => x != null))),
    anemiaShare: share(withHb.filter((r) => r.anemiaTier !== 'NORMAL').length, withHb.length),
    severeAnemia: withHb.filter((r) => r.anemiaTier === 'SEVERE').length,
    lbwShare: share(infants.filter((r) => r.birthWeightTier === 'LOW').length, infants.length),
    infants: infants.length,
    infantsAtRisk: infantDanger.filter((r) => r.birthWeightTier != null).length,
    lowIncomeShare: share(withIncome.filter((r) => r.incomeTier === 'LOW_INCOME_WELFARE_ELIGIBLE').length, withIncome.length),
    avgMotherNV: r1(mean(rows.map((r) => r.motherNutritionValue).filter((x): x is number => x != null))),
    avgInfantNV: r1(mean(rows.map((r) => r.infantNutritionValue).filter((x): x is number => x != null))),
    triage: {
      critical: rows.filter((r) => r.triage === 'CRITICAL PRIORITY').length,
      high: rows.filter((r) => r.triage === 'HIGH RISK WATCH').length,
      normal: rows.filter((r) => r.triage === 'NORMAL STABLE').length,
    },
    rows,
  };
}

/** One entry per known region that has at least one mother. */
export function regionStats(medical: MedicalRecord[], categorized: CategorizedRecord[]): RegionStats[] {
  const latest = latestPerPatient(medical, categorized).map((v) => v.categorized);
  return REGIONS.map((region) => stats(region, latest.filter((r) => r.village === region.village))).filter((s) => s.mothers > 0);
}

/** District-level roll-up across the given regions (mother-weighted). */
export function districtStats(all: RegionStats[]): RegionStats {
  const rows = all.flatMap((s) => s.rows);
  return stats({ village: 'All regions', mandal: 'Guntur district (demo)', densityPerKm2: 0, foodHabits: '' }, rows);
}

// ── Scheme prioritisation ────────────────────────────────────

export interface SchemeSuggestion {
  scheme: string;
  action: string;
  why: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Rule-based suggestions of which existing government programmes to
 * prioritise in a region. Eligibility is decided by each scheme's own rules.
 */
export function recommendSchemes(s: RegionStats): SchemeSuggestion[] {
  const out: SchemeSuggestion[] = [];
  // WHO: anemia prevalence ≥ 40% among pregnant women is a severe public-health problem; 20–39.9% moderate.
  if (s.anemiaShare != null && s.anemiaShare >= 0.2) {
    out.push({
      scheme: 'Anemia Mukt Bharat',
      action: 'IFA supplementation adherence drive and Hb testing camp',
      why: `${pct(s.anemiaShare)} of mothers anemic (Hb < 11), a ${s.anemiaShare >= 0.4 ? 'severe' : 'moderate'} public-health level by WHO criteria${s.severeAnemia ? `; ${s.severeAnemia} severe case${s.severeAnemia > 1 ? 's' : ''}` : ''}`,
    });
  }
  if (s.lbwShare != null && s.lbwShare >= 0.15) {
    out.push({
      scheme: 'POSHAN Abhiyaan / ICDS Take Home Ration',
      action: 'Prioritise supplementary nutrition for pregnant and lactating women',
      why: `${pct(s.lbwShare)} of weighed infants are low birth weight`,
    });
    out.push({
      scheme: 'Home Based Newborn Care (HBNC)',
      action: 'Extra HBNC visits and Kangaroo Mother Care follow-up for LBW infants',
      why: `${s.infantsAtRisk} infant${s.infantsAtRisk === 1 ? '' : 's'} with low weight or danger signs`,
    });
  }
  if (s.lowIncomeShare != null && s.lowIncomeShare >= 0.5) {
    out.push({
      scheme: 'PMMVY and Janani Suraksha Yojana',
      action: 'Check enrolment of eligible mothers for maternity cash benefits',
      why: `${pct(s.lowIncomeShare)} of families in the low-income tier`,
    });
  }
  if (s.triage.critical > 0) {
    out.push({
      scheme: 'PMSMA (Pradhan Mantri Surakshit Matritva Abhiyan)',
      action: 'Specialist antenatal check-ups for high-risk mothers on the monthly PMSMA day',
      why: `${s.triage.critical} mother${s.triage.critical === 1 ? '' : 's'} in the critical queue`,
    });
  }
  return out;
}
