import { describe, expect, it } from 'vitest';
import { categorize } from '../domain/categorize';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import { generateRegionalRecords, REGIONS } from '../data/regions';
import { districtStats, recommendSchemes, regionStats } from './aggregate';
import { DEFAULT_INPUTS, inputsFromRecord, simulate } from './indexSim';
import { extractFromRecord, recordToTranscript } from '../data/seedTranscripts';

const medical = [...SEED_MEDICAL_RECORDS, ...generateRegionalRecords()];
const categorized = medical.map(categorize);

describe('regional seed', () => {
  it('is deterministic, fictional-ID safe and covers 5 extra villages', () => {
    const a = generateRegionalRecords();
    expect(a).toEqual(generateRegionalRecords());
    expect(new Set(a.map((r) => r.village)).size).toBe(5);
    const ids = medical.map((r) => r.rchId);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(/^\d{12}$/));
  });
});

describe('region stats', () => {
  const stats = regionStats(medical, categorized);
  it('has one row per region with mothers', () => {
    expect(stats.map((s) => s.region.village)).toEqual(REGIONS.map((r) => r.village));
    expect(stats.find((s) => s.region.village === 'Yellapalem')!.mothers).toBe(12);
  });
  it('produces indices on the 1–10 scale and shares within 0–1', () => {
    for (const s of stats) {
      expect(s.avgIndex!).toBeGreaterThanOrEqual(1);
      expect(s.avgIndex!).toBeLessThanOrEqual(10);
      for (const v of [s.anemiaShare, s.lbwShare, s.lowIncomeShare]) if (v != null) expect(v).toBeGreaterThanOrEqual(0);
    }
  });
  it('ranks the better-off village (Tenali) above the poorest profile (Chebrolu)', () => {
    const idx = (v: string) => stats.find((s) => s.region.village === v)!.avgIndex!;
    expect(idx('Tenali')).toBeGreaterThan(idx('Chebrolu'));
  });
  it('district roll-up counts every mother once', () => {
    expect(districtStats(stats).mothers).toBe(stats.reduce((a, s) => a + s.mothers, 0));
  });
  it('suggests anemia and maternity schemes where the data supports them', () => {
    const y = stats.find((s) => s.region.village === 'Yellapalem')!;
    const names = recommendSchemes(y).map((x) => x.scheme);
    expect(names).toContain('Anemia Mukt Bharat');
    expect(names.some((n) => n.startsWith('PMSMA'))).toBe(true);
    for (const s of recommendSchemes(y)) expect(s.why).toMatch(/\d/);
  });
});

describe('index simulator', () => {
  it('reproduces Sujatha Day 7 = 6.7 with the default inputs', () => {
    expect(simulate(DEFAULT_INPUTS).index).toBe(6.7);
  });
  it('matches categorize() for every seed record it can represent', () => {
    for (const r of SEED_MEDICAL_RECORDS.filter((x) => x.mother.symptoms.length === 0 && x.mother.tempF == null)) {
      expect(simulate(inputsFromRecord(r)).index).toBe(categorize(r).universalIndex);
    }
  });
  it('raising Hb raises the index; fast breathing lowers it', () => {
    const base = simulate(DEFAULT_INPUTS).index!;
    expect(simulate({ ...DEFAULT_INPUTS, motherHb: 12 }).index!).toBeGreaterThan(base);
    expect(simulate({ ...DEFAULT_INPUTS, respRatePerMin: 66 }).index!).toBeLessThan(base);
  });
  it('contributions add up to the index', () => {
    const r = simulate(DEFAULT_INPUTS);
    const sum = Object.values(r.contributions).reduce((a, b) => a + b!, 0);
    expect(Math.round(sum * 10) / 10).toBe(r.index);
  });
});

describe('register replay through Stage 2', () => {
  it('recovers every register value for a seed HBNC record', async () => {
    const sujatha = SEED_MEDICAL_RECORDS[0];
    expect(recordToTranscript(sujatha)).toContain('RCH 4092');
    const { result } = await extractFromRecord(sujatha);
    const v = Object.fromEntries(result.answers.map((a) => [a.id, a.value]));
    expect(v).toMatchObject({ rch_id: '4092', infant_weight_kg: 2.1, infant_temp_f: 97.9, infant_resp_rate: 50, cord_status: 'moist', breastfeeding: 'well', jaundice: 'none', mother_hb: 9, family_income_inr: 48000 });
  });
  it('works for every generated regional record without throwing and caps confidence', async () => {
    for (const r of generateRegionalRecords()) {
      const { result } = await extractFromRecord(r);
      expect(result.answers.every((a) => a.confidence <= 0.98)).toBe(true);
      expect(result.answers.find((a) => a.id === 'rch_id')!.value).toBe(r.rchId.slice(-4));
    }
  });
});

describe('village profiles show up in the data', () => {
  const stats = regionStats(medical, categorized);
  const get = (v: string) => stats.find((s) => s.region.village === v)!;
  it('Tenali (best profile) leads and Chebrolu (worst) trails by a clear margin', () => {
    const sorted = [...stats].sort((a, b) => b.avgIndex! - a.avgIndex!);
    expect(sorted[0].region.village).toBe('Tenali');
    expect(sorted[sorted.length - 1].region.village).toBe('Chebrolu');
    expect(get('Tenali').avgIndex! - get('Chebrolu').avgIndex!).toBeGreaterThanOrEqual(1.5);
  });
  it('LBW share follows the profile quota', () => {
    expect(get('Tenali').lbwShare).toBe(0);
    expect(get('Chebrolu').lbwShare!).toBeGreaterThan(0.5);
  });
});
