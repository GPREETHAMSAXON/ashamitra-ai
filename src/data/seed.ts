// ─────────────────────────────────────────────────────────────
// Initial local dataset — Yellapalem weekly cohort (fictional people).
// Centered on Sujatha (RCH …4092). Loaded into local DuckDB on first launch.
// RCH IDs are 12 digits: district/facility prefix + 4-digit alias.
// ─────────────────────────────────────────────────────────────

import type { InfantVitals, MedicalRecord, MotherVitals } from '../domain/types';

const RCH_PREFIX = '12800472';
const ASHA_ID = 'ASHA-YLP-017';

const rch = (alias: string) => `${RCH_PREFIX}${alias}`;

function mother(p: Partial<MotherVitals>): MotherVitals {
  return { age: null, hbGdl: null, tempF: null, fever: false, bleeding: false, symptoms: [], pregnant: false, ...p };
}

function infant(p: Partial<InfantVitals>): InfantVitals {
  return { weightKg: null, tempF: null, respRatePerMin: null, cord: null, breastfeeding: null, jaundice: null, ...p };
}

interface SeedInput {
  alias: string;
  name: string;
  date: string;
  type: MedicalRecord['visitType'];
  day?: number;
  m: Partial<MotherVitals>;
  i?: Partial<InfantVitals>;
  income: number;
  care?: string[];
  ors?: number;
  ifa?: number;
  consent?: boolean;
  village?: string;
}

function rec(s: SeedInput, n: number): MedicalRecord {
  return {
    recordId: `seed-${String(n).padStart(3, '0')}`,
    rchId: rch(s.alias),
    motherName: s.name,
    village: s.village ?? 'Yellapalem',
    visitType: s.type,
    visitDay: s.day ?? null,
    visitDate: s.date,
    mother: mother(s.m),
    infant: s.i ? infant(s.i) : null,
    familyAnnualIncomeInr: s.income,
    careGiven: s.care ?? [],
    kit: { orsPackets: s.ors ?? 0, ifaTablets: s.ifa ?? 0 },
    researchConsent: s.consent ?? true,
    ashaWorkerId: ASHA_ID,
    createdAt: `${s.date}T10:00:00+05:30`,
    source: 'seed',
  };
}

const INPUTS: SeedInput[] = [
  // Sujatha — Day 3 HBNC (Day 7 arrives via Voice Sample 1)
  { alias: '4092', name: 'Sujatha', date: '2026-11-25', type: 'HBNC', day: 3,
    m: { age: 26, hbGdl: 9.0 },
    i: { weightKg: 2.1, tempF: 97.9, respRatePerMin: 50, cord: 'moist', breastfeeding: 'well', jaundice: 'none' },
    income: 48_000, care: ['Kangaroo Mother Care demonstrated'], ifa: 10 },

  // RCH 4098 — critical pregnancy complication (CRITICAL PRIORITY)
  { alias: '4098', name: 'Lakshmi Devi', date: '2026-11-28', type: 'EMERGENCY',
    m: { age: 24, pregnant: true, hbGdl: 8.1, tempF: 101.2, fever: true, symptoms: ['vomiting blood', 'severe weakness'] },
    income: 36_000, care: ['Escalated to Government Hospital doctor', 'Advised to call 108'] },

  { alias: '4093', name: 'Padmavathi', date: '2026-11-24', type: 'HBNC', day: 7,
    m: { age: 29, hbGdl: 11.4 },
    i: { weightKg: 3.05, tempF: 98.4, respRatePerMin: 44, cord: 'dry', breastfeeding: 'well', jaundice: 'none' },
    income: 120_000, ifa: 30 },

  { alias: '4094', name: 'Ramadevi', date: '2026-11-26', type: 'HBNC', day: 14,
    m: { age: 31, hbGdl: 10.6 },
    i: { weightKg: 3.4, tempF: 98.1, respRatePerMin: 46, cord: 'dry', breastfeeding: 'well', jaundice: 'none' },
    income: 85_000, ors: 2, ifa: 30 },

  { alias: '4095', name: 'Anitha', date: '2026-11-27', type: 'HBNC', day: 3,
    m: { age: 22, hbGdl: 9.6 },
    i: { weightKg: 2.6, tempF: 98.6, respRatePerMin: 52, cord: 'moist', breastfeeding: 'poor', jaundice: 'yellow_observed' },
    income: 40_000, care: ['Breastfeeding positioning demonstrated'], ifa: 30 },

  { alias: '4096', name: 'Kavitha', date: '2026-11-23', type: 'ANC',
    m: { age: 27, pregnant: true, hbGdl: 10.2 },
    income: 150_000, ifa: 30 },

  { alias: '4097', name: 'Swapna', date: '2026-11-26', type: 'ANC',
    m: { age: 20, pregnant: true, hbGdl: 6.8, symptoms: ['dizziness', 'breathlessness'] },
    income: 24_000, care: ['Referred to PHC for severe anemia'], ifa: 30 },

  { alias: '4099', name: 'Bhavani', date: '2026-11-25', type: 'HBNC', day: 21,
    m: { age: 25, hbGdl: 11.8 },
    i: { weightKg: 3.9, tempF: 98.2, respRatePerMin: 40, cord: 'dry', breastfeeding: 'well', jaundice: 'none' },
    income: 260_000 },

  { alias: '4100', name: 'Mounika', date: '2026-11-27', type: 'HBNC', day: 1,
    m: { age: 23, hbGdl: 10.9 },
    i: { weightKg: 2.35, tempF: 96.8, respRatePerMin: 56, cord: 'moist', breastfeeding: 'well', jaundice: 'none' },
    income: 60_000, care: ['Kangaroo Mother Care demonstrated'], ifa: 30, consent: false },

  { alias: '4101', name: 'Saraswathi', date: '2026-11-24', type: 'ANC',
    m: { age: 33, pregnant: true, hbGdl: 11.2 },
    income: 400_000, ifa: 30 },

  { alias: '4102', name: 'Durga', date: '2026-11-28', type: 'HBNC', day: 7,
    m: { age: 28, hbGdl: 10.1, fever: true, tempF: 100.6 },
    i: { weightKg: 2.9, tempF: 98.8, respRatePerMin: 48, cord: 'red_or_pus', breastfeeding: 'well', jaundice: 'none' },
    income: 72_000, ors: 4 },

  { alias: '4103', name: 'Haritha', date: '2026-11-22', type: 'HBNC', day: 28,
    m: { age: 30, hbGdl: 12.1 },
    i: { weightKg: 3.6, tempF: 98.3, respRatePerMin: 38, cord: 'dry', breastfeeding: 'well', jaundice: 'none' },
    income: 180_000 },
];

export const SEED_MEDICAL_RECORDS: MedicalRecord[] = INPUTS.map(rec);
