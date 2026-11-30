import { describe, expect, it } from 'vitest';
import { checkAll, checkMedication } from './pregnancySafety';
import { suggestTemplates, GUIDANCE_TEMPLATES } from './templates';
import { DEMO_DOCTOR, draftProblems, signGuidance, verifyGuidance, type GuidanceDraft } from './guidance';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import { categorize } from '../domain/categorize';

const pregnant = { pregnant: true, gestationWeeks: 28, breastfeeding: false };
const line = (drug: string) => ({ drug, dose: '1 tab', frequency: 'twice daily', duration: '3 days' });
const lakshmi = SEED_MEDICAL_RECORDS.find((r) => r.rchId.endsWith('4098'))!;
const sujatha = SEED_MEDICAL_RECORDS[0];

describe('pregnancy safety check', () => {
  it('flags NSAIDs from 20 weeks as AVOID, including brand names', () => {
    expect(checkMedication(line('Ibuprofen 400 mg'), pregnant)[0].severity).toBe('AVOID');
    expect(checkMedication(line('Combiflam'), pregnant)[0].matched).toBe('combiflam');
  });
  it('downgrades NSAIDs to CAUTION before 20 weeks', () => {
    const w = checkMedication(line('diclofenac'), { ...pregnant, gestationWeeks: 12 });
    expect(w[0].severity).toBe('CAUTION');
    expect(w[0].reason).toMatch(/12 weeks/);
  });
  it('treats unknown gestation conservatively', () => {
    expect(checkMedication(line('naproxen'), { ...pregnant, gestationWeeks: null })[0].severity).toBe('AVOID');
  });
  it.each(['Doxycycline 100mg', 'enalapril', 'Warfarin', 'Sodium valproate', 'misoprostol'])('flags %s', (d) => {
    expect(checkMedication(line(d), pregnant).length).toBeGreaterThan(0);
  });
  it('does not flag common pregnancy-compatible medicines', () => {
    expect(checkAll([line('Paracetamol 500 mg'), line('Ferrous sulphate + folic acid (IFA)'), line('Amoxicillin')], pregnant)).toEqual([]);
  });
  it('does not match substrings inside other words', () => {
    expect(checkMedication(line('Aspirinex-free tonic'), pregnant)).toEqual([]);
  });
  it('checks breastfeeding separately', () => {
    expect(checkMedication(line('codeine syrup'), { pregnant: false, gestationWeeks: null, breastfeeding: true })[0].reason).toMatch(/Breastfeeding/);
    expect(checkMedication(line('ibuprofen'), { pregnant: false, gestationWeeks: null, breastfeeding: true })).toEqual([]);
  });
});

describe('templates', () => {
  it('contain no medicine doses', () => {
    for (const t of GUIDANCE_TEMPLATES) expect(t.text).not.toMatch(/\d+\s*(mg|ml|tab)/i);
  });
  it('suggest urgent referral first for the vomiting-blood emergency', () => {
    expect(suggestTemplates(categorize(lakshmi).triageReasons)[0].id).toBe('urgent-referral');
  });
  it('suggest LBW care for Sujatha', () => {
    expect(suggestTemplates(categorize(sujatha).triageReasons).map((t) => t.id)).toContain('lbw-newborn');
  });
});

const draft = (over: Partial<GuidanceDraft> = {}): GuidanceDraft => ({
  priority: 'URGENT',
  templateId: 'urgent-referral',
  instructions: GUIDANCE_TEMPLATES[0].text,
  medications: [],
  gestationWeeks: 28,
  acknowledged: false,
  doctor: DEMO_DOCTOR,
  ...over,
});

describe('signing', () => {
  it('blocks a flagged medicine until acknowledged', async () => {
    const d = draft({ medications: [line('Ibuprofen')] });
    await expect(signGuidance(d, lakshmi, { online: true })).rejects.toThrow(/acknowledge/);
    const g = await signGuidance({ ...d, acknowledged: true }, lakshmi, { online: true });
    expect(g.acknowledgedWarnings[0].matched).toBe('ibuprofen');
  });
  it('requires dose, frequency and duration for every medicine', () => {
    expect(draftProblems(draft({ medications: [{ drug: 'Paracetamol', dose: '', frequency: '', duration: '' }] }), [])[0]).toMatch(/dose/);
  });
  it('queues when offline, delivers when online', async () => {
    expect((await signGuidance(draft(), lakshmi, { online: false })).status).toBe('QUEUED');
    const g = await signGuidance(draft(), lakshmi, { online: true });
    expect(g.status).toBe('DELIVERED');
    expect(g.deliveredAt).not.toBeNull();
  });
  it('digest detects tampering', async () => {
    const g = await signGuidance(draft({ medications: [line('Paracetamol 500 mg')] }), lakshmi, { online: true });
    expect(await verifyGuidance(g)).toBe(true);
    const tampered = { ...g, medications: [{ ...g.medications[0], dose: '4 tabs' }] };
    expect(await verifyGuidance(tampered)).toBe(false);
  });
  it('drops blank medicine rows and never stores gestation for postnatal mothers', async () => {
    const g = await signGuidance(draft({ medications: [line(''), line('Paracetamol')] }), sujatha, { online: true });
    expect(g.medications).toHaveLength(1);
    expect(g.context).toEqual({ pregnant: false, gestationWeeks: null, breastfeeding: true });
  });
});
