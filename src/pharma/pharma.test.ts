import { describe, expect, it } from 'vitest';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import { generateRegionalRecords } from '../data/regions';
import { ageBand, buildDataset, hbBand, isoWeek, kAnonymise, K_ANON, personLabel, type Person } from './anonymize';
import { groupStats, kitTrend, zoneBreakdown } from './analytics';

const records = [...SEED_MEDICAL_RECORDS, ...generateRegionalRecords()];
const SALT = 'test-salt';

describe('helpers', () => {
  it('labels persons A..Z, AA..', () => {
    expect([0, 1, 25, 26, 27].map(personLabel)).toEqual(['Person A', 'Person B', 'Person Z', 'Person AA', 'Person AB']);
  });
  it('bands values', () => {
    expect(ageBand(24)).toBe('20–24');
    expect(ageBand(36)).toBe('35+');
    expect(hbBand(9.2)).toBe('9.0–9.9');
    expect(hbBand(6.8)).toBe('< 7.0');
  });
  it('computes ISO weeks', () => {
    expect(isoWeek('2026-11-29')).toBe('2026-W48'); // Sunday
    expect(isoWeek('2026-11-30')).toBe('2026-W49'); // Monday
    expect(isoWeek('2026-01-01')).toBe('2026-W01');
  });
});

describe('dataset', () => {
  const ds = buildDataset(records, SALT);

  it('only includes consenting mothers, one row each', () => {
    const latest = new Map<string, (typeof records)[number]>();
    for (const r of records) latest.set(r.rchId, r);
    const consenting = [...latest.values()].filter((r) => r.researchConsent).length;
    expect(ds.persons).toHaveLength(consenting);
    expect(ds.excludedNoConsent).toBe(latest.size - consenting);
    expect(ds.excludedNoConsent).toBeGreaterThan(0);
  });

  it('leaks no names, RCH IDs, villages, ASHA IDs or exact dates', () => {
    const json = JSON.stringify(ds);
    for (const r of records) {
      expect(json).not.toContain(r.rchId);
      expect(json).not.toContain(r.rchId.slice(-4) + '"');
      expect(json).not.toContain(r.motherName);
      expect(json).not.toContain(r.village);
      expect(json).not.toContain(r.ashaWorkerId);
      expect(json).not.toContain(r.visitDate);
    }
  });

  it('meets k = 5 on zone × age band × stage', () => {
    const sizes = new Map<string, number>();
    for (const p of ds.persons) {
      const k = `${p.zone}|${p.ageBand}|${p.stage}`;
      sizes.set(k, (sizes.get(k) ?? 0) + 1);
    }
    for (const n of sizes.values()) expect(n).toBeGreaterThanOrEqual(K_ANON);
  });

  it('person order depends on the device salt, not on RCH order', () => {
    const other = buildDataset(records, 'another-salt');
    const sig = (d: typeof ds) => d.persons.map((p) => `${p.hb}|${p.zone}|${p.month}`).join(',');
    expect(sig(other)).not.toBe(sig(ds));
    expect(buildDataset(records, SALT)).toEqual(ds);
  });

  it('withholds everything when fewer than 5 consenting mothers exist', () => {
    const tiny = buildDataset(SEED_MEDICAL_RECORDS.slice(0, 3), SALT);
    expect(tiny.withheld).toBe(true);
    expect(tiny.persons).toEqual([]);
  });
});

describe('k-anonymise', () => {
  const base: Omit<Person, 'person' | 'zone' | 'ageBand' | 'stage'> = {
    month: '2026-11', hbBand: null, hb: null, anemiaTier: null, birthWeightBand: null, birthWeightTier: null,
    motherNV: null, infantNV: null, incomeTier: null, orsPackets: 0, ifaTablets: 0, week: '2026-W48',
  };
  const p = (zone: string, age: string, stage: 'Antenatal' | 'Postnatal'): Person => ({ ...base, person: 'x', zone, ageBand: age, stage });
  it('generalises age band first, then zone', () => {
    const rows = [...Array(5)].map(() => p('Z1', '20–24', 'Postnatal')).concat([p('Z1', '30–34', 'Postnatal'), p('Z2', '25–29', 'Postnatal')]);
    const { rows: out } = kAnonymise(rows, 5);
    expect(out.slice(0, 5).every((r) => r.ageBand === '20–24')).toBe(true);
    expect(out[5].ageBand).toBe('*');
    expect(out[6].zone).toBe('*');
  });
});

describe('group-level withholding', () => {
  it('aggregates agree with the published rows (no hidden-but-countable cells)', () => {
    const ds = buildDataset(records, SALT);
    const all = zoneBreakdown(ds.persons)[0];
    expect(Object.values(all.anemia).reduce((a, b) => a + b, 0)).toBe(ds.persons.filter((p) => p.anemiaTier != null).length);
  });
  it('withholds groups under 5 and small kit weeks', () => {
    const ds = buildDataset(records, SALT);
    expect(groupStats('tiny', ds.persons.slice(0, 4)).withheld).toBe(true);
    const trend = kitTrend(ds.persons);
    for (const w of trend) expect(w.mothers).toBeGreaterThanOrEqual(5);
    // buckets add up to the published totals, so no week can be backed out
    expect(trend.reduce((a, w) => a + w.ifa, 0)).toBe(ds.persons.reduce((a, p) => a + p.ifaTablets, 0));
    expect(trend.reduce((a, w) => a + w.mothers, 0)).toBe(ds.persons.length);
  });
});

describe('kit trend merging', () => {
  it('merges a 1-mother week into the next one', async () => {
    const { kitTrend } = await import('./analytics');
    const mk = (week: string, ifa: number) => ({ person: 'x', zone: 'Z', ageBand: '*', stage: 'Postnatal' as const, month: '2026-11', hbBand: null, hb: null, anemiaTier: null, birthWeightBand: null, birthWeightTier: null, motherNV: null, infantNV: null, incomeTier: null, orsPackets: 0, ifaTablets: ifa, week });
    const rows = [mk('2026-W47', 30), ...Array.from({ length: 6 }, () => mk('2026-W48', 30))];
    expect(kitTrend(rows)).toEqual([{ week: '2026-W47–W48', mothers: 7, ors: 0, ifa: 210 }]);
  });
});
