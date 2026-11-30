import { describe, expect, it } from 'vitest';
import { categorize } from '../domain/categorize';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import {
  CATEGORIZED_COLUMNS,
  categorizedToRow,
  MEDICAL_COLUMNS,
  medicalToRow,
  rowToCategorized,
  rowToMedical,
  upsertSql,
} from './rows';

const toRow = (cols: readonly string[], values: unknown[]) =>
  Object.fromEntries(cols.map((c, i) => [c, values[i]]));

describe('row mappers', () => {
  it('medical record round-trips for every seed record', () => {
    for (const rec of SEED_MEDICAL_RECORDS) {
      const values = medicalToRow(rec);
      expect(values).toHaveLength(MEDICAL_COLUMNS.length);
      expect(rowToMedical(toRow(MEDICAL_COLUMNS, values))).toEqual(rec);
    }
  });

  it('categorized record round-trips', () => {
    for (const rec of SEED_MEDICAL_RECORDS) {
      const cat = categorize(rec);
      const values = categorizedToRow(cat);
      expect(values).toHaveLength(CATEGORIZED_COLUMNS.length);
      expect(rowToCategorized(toRow(CATEGORIZED_COLUMNS, values))).toEqual(cat);
    }
  });

  it('builds a parameterised upsert', () => {
    expect(upsertSql('t', ['a', 'b'])).toBe('INSERT OR REPLACE INTO t (a, b) VALUES (?, ?)');
  });
});
