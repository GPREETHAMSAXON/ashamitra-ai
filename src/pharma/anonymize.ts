// ─────────────────────────────────────────────────────────────
// Anonymized research dataset for pharmaceutical and consumer-
// welfare researchers.
//   1. consent filter      only mothers with researchConsent
//   2. drop identifiers    name, RCH ID, village, ASHA ID, exact
//                          dates, symptoms text, voice audio
//   3. generalise          village → zone; age, Hb, birth weight
//                          → bands; date → month
//   4. pseudonymise        Person A, B, … ordered by a salted hash
//                          (salt never leaves the device)
//   5. k-anonymity (k=5)   on quasi-identifiers zone × age band ×
//                          stage; small classes are generalised to *
// ─────────────────────────────────────────────────────────────

import { categorize } from '../domain/categorize';
import type { AnemiaTier, BirthWeightTier, IncomeTier, MedicalRecord } from '../domain/types';
import { seeded } from '../lock/forms';

export const K_ANON = 5;

/** Two villages per zone so no published zone maps to a single village. */
export const ZONES: Record<string, string> = {
  Yellapalem: 'Zone North',
  Tenali: 'Zone North',
  Ponnur: 'Zone Coastal',
  Bapatla: 'Zone Coastal',
  Chebrolu: 'Zone Inland',
  Vatticherukuru: 'Zone Inland',
};
export const zoneOf = (village: string) => ZONES[village] ?? 'Zone Other';

export type Stage = 'Antenatal' | 'Postnatal';

export interface Person {
  person: string;
  zone: string;
  ageBand: string;
  stage: Stage | '*';
  month: string;
  hbBand: string | null;
  /** Hb rounded to the nearest 0.5 g/dL (sensitive attribute, not a quasi-identifier). */
  hb: number | null;
  anemiaTier: AnemiaTier | null;
  birthWeightBand: string | null;
  birthWeightTier: BirthWeightTier | null;
  motherNV: number | null;
  infantNV: number | null;
  incomeTier: IncomeTier | null;
  orsPackets: number;
  ifaTablets: number;
  /** ISO week of the visit, for trend charts only (week, not date). */
  week: string;
}

export interface Dataset {
  persons: Person[];
  /** Mothers left out for lack of research consent. */
  excludedNoConsent: number;
  /** Quasi-identifier cells replaced with * to reach k = 5. */
  generalisedCells: number;
  /** Whole dataset withheld because fewer than k consented mothers exist. */
  withheld: boolean;
}

// ── Bands ────────────────────────────────────────────────────

export function ageBand(age: number | null): string {
  if (age == null) return 'Unknown';
  if (age < 20) return '15–19';
  if (age < 25) return '20–24';
  if (age < 30) return '25–29';
  if (age < 35) return '30–34';
  return '35+';
}

export function hbBand(hb: number | null): string | null {
  if (hb == null) return null;
  if (hb < 7) return '< 7.0';
  if (hb < 9) return '7.0–8.9';
  if (hb < 10) return '9.0–9.9';
  if (hb < 11) return '10.0–10.9';
  if (hb < 12) return '11.0–11.9';
  return '≥ 12.0';
}
export const HB_BANDS = ['< 7.0', '7.0–8.9', '9.0–9.9', '10.0–10.9', '11.0–11.9', '≥ 12.0'];

export function weightBand(kg: number | null): string | null {
  if (kg == null) return null;
  if (kg < 1.5) return '< 1.50 kg';
  if (kg < 2.0) return '1.50–1.99 kg';
  if (kg < 2.5) return '2.00–2.49 kg';
  if (kg < 3.0) return '2.50–2.99 kg';
  if (kg < 3.5) return '3.00–3.49 kg';
  return '≥ 3.50 kg';
}

/** ISO-8601 week label, e.g. 2026-W48. */
export function isoWeek(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // Thursday of this week decides the year
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

const half = (x: number | null) => (x == null ? null : Math.round(x * 2) / 2);

/** A, B, …, Z, AA, AB, … */
export function personLabel(i: number): string {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return `Person ${s}`;
}

// ── k-anonymity ──────────────────────────────────────────────

type QI = 'zone' | 'ageBand' | 'stage';

function classSizes(rows: Person[], keys: QI[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = keys.map((q) => r[q]).join('|');
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/**
 * Generalise quasi-identifiers until every published (zone, ageBand, stage)
 * combination holds at least k people: first age band, then zone, then stage.
 */
export function kAnonymise(rows: Person[], k = K_ANON): { rows: Person[]; generalised: number } {
  let out = rows.map((r) => ({ ...r }));
  let generalised = 0;
  const steps: QI[] = ['ageBand', 'zone', 'stage'];
  for (const field of steps) {
    const sizes = classSizes(out, ['zone', 'ageBand', 'stage']);
    const small = (r: Person) => (sizes.get(`${r.zone}|${r.ageBand}|${r.stage}`) ?? 0) < k;
    if (!out.some(small)) break;
    out = out.map((r) => {
      if (!small(r) || r[field] === '*') return r;
      generalised++;
      return { ...r, [field]: '*' } as Person;
    });
  }
  return { rows: out, generalised };
}

// ── Build ────────────────────────────────────────────────────

function latestPerMother(records: MedicalRecord[]): MedicalRecord[] {
  const m = new Map<string, MedicalRecord>();
  for (const r of records) {
    const prev = m.get(r.rchId);
    if (!prev || `${r.visitDate}${r.createdAt}` > `${prev.visitDate}${prev.createdAt}`) m.set(r.rchId, r);
  }
  return [...m.values()];
}

/** Salted ordering key: unrelated to RCH order without the device salt. */
function orderKey(rchId: string, salt: string): number {
  return seeded(`${salt}:${rchId}`)();
}

export function buildDataset(records: MedicalRecord[], salt: string, k = K_ANON): Dataset {
  const latest = latestPerMother(records);
  const consented = latest.filter((r) => r.researchConsent);
  const excludedNoConsent = latest.length - consented.length;
  if (consented.length < k) return { persons: [], excludedNoConsent, generalisedCells: 0, withheld: true };

  const ordered = [...consented].sort((a, b) => orderKey(a.rchId, salt) - orderKey(b.rchId, salt));
  const rows: Person[] = ordered.map((r, i) => {
    const c = categorize(r);
    return {
      person: personLabel(i),
      zone: zoneOf(r.village),
      ageBand: ageBand(r.mother.age),
      stage: r.infant ? 'Postnatal' : 'Antenatal',
      month: r.visitDate.slice(0, 7),
      hbBand: hbBand(r.mother.hbGdl),
      hb: half(r.mother.hbGdl),
      anemiaTier: c.anemiaTier,
      birthWeightBand: weightBand(r.infant?.weightKg ?? null),
      birthWeightTier: c.birthWeightTier,
      motherNV: half(c.motherNutritionValue),
      infantNV: half(c.infantNutritionValue),
      incomeTier: c.incomeTier,
      orsPackets: r.kit.orsPackets,
      ifaTablets: r.kit.ifaTablets,
      week: isoWeek(r.visitDate),
    };
  });
  const { rows: safe, generalised } = kAnonymise(rows, k);
  return { persons: safe, excludedNoConsent, generalisedCells: generalised, withheld: false };
}
