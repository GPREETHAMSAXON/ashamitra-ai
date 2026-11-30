// ─────────────────────────────────────────────────────────────
// Research analytics computed ONLY from the published anonymized
// dataset (never from raw records).
// The person-level rows are already published under k-anonymity, so
// hiding small counts inside a distribution would protect nothing
// (anyone can count the rows). Protection here is at group level:
// any zone or week with fewer than k people is withheld entirely.
// ─────────────────────────────────────────────────────────────

import { HB_BANDS, K_ANON, type Person } from './anonymize';

export interface GroupStats {
  label: string;
  n: number;
  /** Group too small to publish any statistic. */
  withheld: boolean;
  meanHb: number | null;
  anemia: Record<string, number>;
  hbBands: Record<string, number>;
  birthWeight: Record<string, number>;
  infantsWeighed: number;
  meanMotherNV: number | null;
  meanInfantNV: number | null;
  orsTotal: number;
  ifaTotal: number;
  orsPerMother: number;
  ifaPerMother: number;
}

const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

function count(rows: Person[], key: (p: Person) => string | null, categories: string[]): Record<string, number> {
  const out = Object.fromEntries(categories.map((c) => [c, 0])) as Record<string, number>;
  for (const r of rows) {
    const k = key(r);
    if (k != null && k in out) out[k]++;
  }
  return out;
}

export function groupStats(label: string, rows: Person[], k = K_ANON): GroupStats {
  const n = rows.length;
  const withheld = n < k;
  const infants = rows.filter((r) => r.birthWeightTier != null);
  const ors = rows.reduce((a, r) => a + r.orsPackets, 0);
  const ifa = rows.reduce((a, r) => a + r.ifaTablets, 0);
  const empty: Record<string, number> = {};
  return {
    label,
    n,
    withheld,
    meanHb: withheld ? null : mean(rows.map((r) => r.hb)),
    anemia: withheld ? empty : count(rows, (r) => r.anemiaTier, ['NORMAL', 'MILD', 'MODERATE', 'SEVERE']),
    hbBands: withheld ? empty : count(rows, (r) => r.hbBand, HB_BANDS),
    birthWeight: withheld || infants.length < k ? empty : count(infants, (r) => r.birthWeightTier, ['LOW', 'NORMAL', 'HIGH']),
    infantsWeighed: infants.length,
    meanMotherNV: withheld ? null : mean(rows.map((r) => r.motherNV)),
    meanInfantNV: withheld || infants.length < k ? null : mean(infants.map((r) => r.infantNV)),
    orsTotal: withheld ? 0 : ors,
    ifaTotal: withheld ? 0 : ifa,
    orsPerMother: withheld ? 0 : Math.round((ors / n) * 10) / 10,
    ifaPerMother: withheld ? 0 : Math.round((ifa / n) * 10) / 10,
  };
}

/** One group per published zone plus the overall dataset. */
export function zoneBreakdown(persons: Person[], k = K_ANON): GroupStats[] {
  const zones = [...new Set(persons.map((p) => p.zone))].sort();
  return [groupStats('All zones', persons, k), ...zones.map((z) => groupStats(z === '*' ? 'Zone suppressed (*)' : z, persons.filter((p) => p.zone === z), k))];
}

export interface KitWeek {
  /** One ISO week, or a merged range like "2026-W47–W48". */
  week: string;
  mothers: number;
  ors: number;
  ifa: number;
}

/**
 * ORS / IFA handed out per ISO week. Consecutive weeks are merged until each
 * bucket has at least k mothers, so nothing has to be hidden and the overall
 * total cannot be used to back out a small week. Returns [] if fewer than k
 * mothers in total.
 */
export function kitTrend(persons: Person[], k = K_ANON): KitWeek[] {
  if (persons.length < k) return [];
  const weeks = [...new Set(persons.map((p) => p.week))].sort();
  const buckets: { weeks: string[]; rows: Person[] }[] = [];
  let current: { weeks: string[]; rows: Person[] } = { weeks: [], rows: [] };
  for (const w of weeks) {
    current.weeks.push(w);
    current.rows.push(...persons.filter((p) => p.week === w));
    if (current.rows.length >= k) {
      buckets.push(current);
      current = { weeks: [], rows: [] };
    }
  }
  if (current.rows.length) {
    // Leftover tail is too small: fold it into the previous bucket.
    const last = buckets[buckets.length - 1];
    last.weeks.push(...current.weeks);
    last.rows.push(...current.rows);
  }
  return buckets.map((b) => ({
    week: b.weeks.length === 1 ? b.weeks[0] : `${b.weeks[0]}–${b.weeks[b.weeks.length - 1].split('-')[1]}`,
    mothers: b.rows.length,
    ors: b.rows.reduce((a, r) => a + r.orsPackets, 0),
    ifa: b.rows.reduce((a, r) => a + r.ifaTablets, 0),
  }));
}
