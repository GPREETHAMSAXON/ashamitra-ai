import { describe, expect, it } from 'vitest';
import { categorize } from '../domain/categorize';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import { generateRegionalRecords } from '../data/regions';
import { districtStats, regionStats } from '../officials/aggregate';
import { indexSummaryCsv, medicalCategorizedCsv } from './exports';
import { guardSql, maskSecrets, ReadOnlyError } from '../db/sqlGuard';

const medical = [...SEED_MEDICAL_RECORDS, ...generateRegionalRecords()];
const categorized = medical.map(categorize);

/** Tiny CSV reader for tests (handles quotes). */
function parse(csv: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (q) {
      if (ch === '"' && csv[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r') continue;
    else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  return out;
}

describe('medical + categorized CSV', () => {
  const rows = parse(medicalCategorizedCsv(medical, categorized));
  const head = rows[0];
  const get = (r: string[], col: string) => r[head.indexOf(col)];
  it('has one row per visit and the joined columns', () => {
    expect(rows.length - 1).toBe(medical.length);
    expect(head).toContain('mother_hb_g_dl');
    expect(head).toContain('universal_index');
    expect(head).toContain('triage_reasons');
  });
  it('keeps raw values untampered and joins the right score', () => {
    const s = rows.find((r) => get(r, 'rch_id') === '128004724092')!;
    expect(get(s, 'mother_name')).toBe('Sujatha');
    expect(get(s, 'infant_weight_kg')).toBe('2.1');
    expect(get(s, 'universal_index')).toBe(String(categorize(SEED_MEDICAL_RECORDS[0]).universalIndex));
  });
  it('keeps multi-value fields in one cell', () => {
    const l = rows.find((r) => get(r, 'rch_id') === '128004724098')!;
    expect(get(l, 'mother_symptoms')).toBe('vomiting blood; severe weakness');
  });
});

describe('Universal Index summary CSV', () => {
  const regions = regionStats(medical, categorized);
  const rows = parse(indexSummaryCsv(regions, districtStats(regions), new Date('2026-11-30T00:00:00Z')));
  const head = rows[0];
  it('has one row per region plus the district total', () => {
    expect(rows.length - 1).toBe(regions.length + 1);
    expect(rows[rows.length - 1][0]).toBe('All regions');
  });
  it('matches the dashboard aggregates and contains no identities', () => {
    const t = rows.find((r) => r[0] === 'Tenali')!;
    expect(Number(t[head.indexOf('universal_index_mean_1_to_10')])).toBe(regions.find((r) => r.region.village === 'Tenali')!.avgIndex);
    const csv = rows.flat().join('|');
    for (const m of medical) {
      expect(csv).not.toContain(m.rchId);
      expect(csv).not.toContain(m.motherName);
    }
  });
});

describe('inspector SQL guard', () => {
  it.each(['SELECT * FROM medical_records', 'with x as (select 1) select * from x', 'DESCRIBE lock_proofs', 'select count(*) from extractions;'])(
    'allows %s',
    (q) => expect(() => guardSql(q)).not.toThrow(),
  );
  it.each([
    'DELETE FROM medical_records',
    'select 1; drop table medical_records',
    "SELECT * FROM read_csv('x.csv')",
    "select * from 'https://example.com/a.parquet'",
    'PRAGMA database_size',
    "COPY medical_records TO 'x.csv'",
    "ATTACH 'opfs://other.duckdb'",
    "select * from parquet_scan('a')",
  ])('blocks %s', (q) => expect(() => guardSql(q)).toThrow(ReadOnlyError));
  it('masks device secrets in results', () => {
    expect(maskSecrets([{ key: 'pharma_salt', value: 'abc123' }], ['abc123'])[0].value).toMatch(/device secret/);
  });
});
