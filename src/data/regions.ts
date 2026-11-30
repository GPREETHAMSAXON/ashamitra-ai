// ─────────────────────────────────────────────────────────────
// Regions for the Government Officials dashboard.
// Yellapalem is the demo ASHA's own area (hand-written seed).
// Five neighbouring villages get deterministic synthetic cohorts so
// officials can compare areas. All people are fictional; density
// and food-habit notes are demo figures, labelled as such in the UI.
// ─────────────────────────────────────────────────────────────

import type { CordStatus, MedicalRecord } from '../domain/types';
import { seeded } from '../lock/forms';

export const ASHA_HOME_AREA = 'Yellapalem';

export interface RegionInfo {
  village: string;
  mandal: string;
  /** Demo figure, persons per km². */
  densityPerKm2: number;
  foodHabits: string;
  /** Profile used only to generate the synthetic cohort. */
  profile?: { hbMean: number; lbwRate: number; incomeMedian: number; ancShare: number; feverRate: number };
}

export const REGIONS: RegionInfo[] = [
  { village: 'Yellapalem', mandal: 'Guntur rural', densityPerKm2: 410, foodHabits: 'Rice and pulses daily; leafy greens seasonal; low dairy intake' },
  { village: 'Ponnur', mandal: 'Ponnur', densityPerKm2: 620, foodHabits: 'Rice staple; fish twice a week; tamarind-based curries',
    profile: { hbMean: 10.8, lbwRate: 0.2, incomeMedian: 110_000, ancShare: 0.375, feverRate: 0.1 } },
  { village: 'Tenali', mandal: 'Tenali', densityPerKm2: 1180, foodHabits: 'Rice staple; milk and curd common; vegetables daily',
    profile: { hbMean: 11.9, lbwRate: 0, incomeMedian: 260_000, ancShare: 0.375, feverRate: 0 } },
  { village: 'Bapatla', mandal: 'Bapatla', densityPerKm2: 540, foodHabits: 'Rice and fish; coconut-based dishes; seasonal fruit',
    profile: { hbMean: 10.4, lbwRate: 0.2, incomeMedian: 80_000, ancShare: 0.375, feverRate: 0.1 } },
  { village: 'Chebrolu', mandal: 'Chebrolu', densityPerKm2: 380, foodHabits: 'Rice and millets (jowar); pulses; limited fruit',
    profile: { hbMean: 9.0, lbwRate: 0.6, incomeMedian: 42_000, ancShare: 0.375, feverRate: 0.25 } },
  { village: 'Vatticherukuru', mandal: 'Vatticherukuru', densityPerKm2: 290, foodHabits: 'Rice and ragi; groundnut; leafy greens from home gardens',
    profile: { hbMean: 9.6, lbwRate: 0.4, incomeMedian: 55_000, ancShare: 0.375, feverRate: 0.15 } },
];

export const regionInfo = (village: string) => REGIONS.find((r) => r.village === village) ?? null;

const NAMES = [
  'Lavanya', 'Sravani', 'Bhargavi', 'Keerthi', 'Pavani', 'Sirisha', 'Ramya', 'Divya', 'Hemalatha', 'Madhavi',
  'Nagamani', 'Revathi', 'Sandhya', 'Tulasi', 'Vasantha', 'Yamuna', 'Aruna', 'Chandrika', 'Gayathri', 'Jyothi',
  'Kalyani', 'Lalitha', 'Manjula', 'Neelima', 'Prasanna', 'Radhika', 'Sailaja', 'Uma', 'Vani', 'Sunitha',
  'Deepika', 'Haritha', 'Indira', 'Kamala', 'Leela', 'Mamatha', 'Nirmala', 'Padma', 'Rajeswari', 'Swathi',
];

const PER_VILLAGE = 8;

/** Box–Muller normal sample from a seeded uniform source. */
function normal(rand: () => number, mean: number, sd: number): number {
  const u = Math.max(1e-9, rand());
  const v = rand();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function generateRegionalRecords(): MedicalRecord[] {
  const out: MedicalRecord[] = [];
  let nameIdx = 0;
  REGIONS.forEach((region, ri) => {
    const p = region.profile;
    if (!p) return;
    const rand = seeded(`region:${region.village}`);
    // Quotas (not independent draws) so 8 mothers still reflect the village profile.
    const ancCount = Math.round(p.ancShare * PER_VILLAGE);
    const infantCount = PER_VILLAGE - ancCount;
    const lbwCount = Math.round(p.lbwRate * infantCount);
    const feverCount = Math.round(p.feverRate * PER_VILLAGE);
    for (let i = 0; i < PER_VILLAGE; i++) {
      const anc = i < ancCount;
      const hb = r1(Math.min(13.5, Math.max(6.2, normal(rand, p.hbMean, 0.8))));
      const lbw = !anc && i - ancCount < lbwCount;
      const weight = r2(lbw ? 1.8 + rand() * 0.65 : 2.55 + rand() * 1.2);
      const fever = (i * 3) % PER_VILLAGE < feverCount; // spread across ANC and HBNC
      const cordRoll = rand();
      const cord: CordStatus = cordRoll < 0.8 ? 'dry' : cordRoll < 0.93 ? 'moist' : 'red_or_pus';
      const bfRoll = rand();
      const income = Math.round(Math.max(18_000, normal(rand, p.incomeMedian, p.incomeMedian * 0.25)) / 1000) * 1000;
      const day = [1, 3, 7, 14, 21, 28][Math.floor(rand() * 6)];
      const date = `2026-11-${String(20 + Math.floor(rand() * 9)).padStart(2, '0')}`;
      const alias = String(5000 + ri * 100 + i);
      out.push({
        recordId: `reg-${region.village.toLowerCase()}-${i}`,
        rchId: `1280047${ri + 3}${alias.padStart(4, '0')}`.slice(0, 12),
        motherName: NAMES[nameIdx++ % NAMES.length],
        village: region.village,
        visitType: anc ? 'ANC' : 'HBNC',
        visitDay: anc ? null : day,
        visitDate: date,
        mother: {
          age: 19 + Math.floor(rand() * 16),
          hbGdl: hb,
          tempF: fever ? r1(100.5 + rand() * 1.2) : null,
          fever,
          bleeding: false,
          symptoms: [],
          pregnant: anc,
        },
        infant: anc
          ? null
          : {
              weightKg: weight,
              tempF: r1(97.6 + rand() * 1.6),
              respRatePerMin: 38 + Math.floor(rand() * 18),
              cord,
              breastfeeding: bfRoll < 0.85 ? 'well' : 'poor',
              jaundice: rand() < 0.08 ? 'yellow_observed' : 'none',
            },
        familyAnnualIncomeInr: income,
        careGiven: lbw && !anc ? ['Kangaroo Mother Care demonstrated'] : [],
        kit: { orsPackets: rand() < 0.3 ? 2 : 0, ifaTablets: 30 },
        researchConsent: rand() < 0.85,
        ashaWorkerId: `ASHA-${region.village.slice(0, 3).toUpperCase()}-0${10 + ri}`,
        createdAt: `${date}T10:00:00+05:30`,
        source: 'seed',
      });
    }
  });
  return out;
}
