import { describe, expect, it } from 'vitest';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import { FORM_H, FORM_W, generateForm } from './forms';
import { iou, locateTemplateBoxes, manualBox } from './detector';
import { cosine, sha256Hex, vectorFromRgba, VECTOR_DIM } from './fingerprint';
import { canLock, lockChecks } from './validate';
import type { DraftSlot } from './types';

const sujatha = SEED_MEDICAL_RECORDS[0];

function draftFrom(formType: 'CBAC' | 'BIRTH_CARE', recordId = sujatha.recordId): DraftSlot {
  const f = generateForm({ ...sujatha, recordId }, formType);
  return {
    slot: 0,
    formType,
    source: 'sample',
    dataUrl: f.dataUrl,
    width: f.width,
    height: f.height,
    boxes: locateTemplateBoxes(f, recordId),
    rchOnForm: f.rchOnForm,
    rchConfirmed: false,
  };
}

describe('synthetic forms', () => {
  it.each(['CBAC', 'BIRTH_CARE'] as const)('%s: truth boxes lie inside the page and do not overlap', (t) => {
    const f = generateForm(sujatha, t);
    expect(f.svg).toContain('SPECIMEN');
    expect(f.svg).toContain(sujatha.rchId.slice(0, 1));
    for (const { bbox } of f.truth) {
      const [x, y, w, h] = bbox;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(FORM_W);
      expect(y + h).toBeLessThanOrEqual(FORM_H);
    }
    const [a, b, c] = f.truth.map((x) => x.bbox);
    expect(iou(a, b) + iou(a, c) + iou(b, c)).toBe(0);
  });

  it('is deterministic per record', () => {
    expect(generateForm(sujatha, 'CBAC').svg).toBe(generateForm(sujatha, 'CBAC').svg);
  });

  it('escapes names safely', () => {
    const f = generateForm({ ...sujatha, motherName: 'A <b> & "C"' }, 'CBAC');
    expect(f.svg).toContain('A &lt;b&gt; &amp; &quot;C&quot;');
  });
});

describe('template locator', () => {
  it('finds all three regions with IoU > 0.85 and confidence ≤ 0.98', () => {
    const f = generateForm(sujatha, 'BIRTH_CARE');
    const found = locateTemplateBoxes(f, 'x');
    expect(found).toHaveLength(3);
    for (const box of found) {
      const truth = f.truth.find((t) => t.label === box.label)!;
      expect(iou(box.bbox, truth.bbox)).toBeGreaterThan(0.85);
      expect(box.confidence).toBeLessThanOrEqual(0.98);
      expect(box.method).toBe('template-locator');
    }
  });

  it('normalises manual boxes drawn in any direction and clamps them', () => {
    expect(manualBox('asha_stamp', 300, 200, 100, 50, 250, 1000).bbox).toEqual([100, 50, 150, 150]);
  });
});

describe('lock checks', () => {
  it('passes for a complete sample form of the same mother', () => {
    expect(canLock(lockChecks(draftFrom('CBAC'), sujatha))).toBe(true);
  });

  it('fails when a region is missing', () => {
    const d = draftFrom('CBAC');
    d.boxes = d.boxes.filter((b) => b.label !== 'asha_stamp');
    const checks = lockChecks(d, sujatha);
    expect(canLock(checks)).toBe(false);
    expect(checks.find((c) => c.id === 'asha_stamp')!.ok).toBe(false);
  });

  it('fails when the RCH on the form belongs to another mother', () => {
    const other = SEED_MEDICAL_RECORDS[2];
    expect(canLock(lockChecks(draftFrom('CBAC'), other))).toBe(false);
  });

  it('requires ASHA confirmation of the RCH number on uploaded photos', () => {
    const d: DraftSlot = { ...draftFrom('CBAC'), source: 'upload', rchOnForm: null };
    expect(canLock(lockChecks(d, sujatha))).toBe(false);
    expect(canLock(lockChecks({ ...d, rchConfirmed: true }, sujatha))).toBe(true);
  });
});

describe('fingerprints', () => {
  it('sha256 is stable and differs between forms', async () => {
    const a = await sha256Hex(draftFrom('CBAC').dataUrl);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256Hex(draftFrom('CBAC').dataUrl)).toBe(a);
    expect(await sha256Hex(draftFrom('BIRTH_CARE').dataUrl)).not.toBe(a);
  });

  it('perceptual vector is 256-d, unit length, and identical images score 1', () => {
    const px = Array.from({ length: VECTOR_DIM * 4 }, (_, i) => (i * 37) % 256);
    const v = vectorFromRgba(px);
    expect(v).toHaveLength(VECTOR_DIM);
    expect(Math.sqrt(v.reduce((s, x) => s + x * x, 0))).toBeCloseTo(1, 2);
    expect(cosine(v, v)).toBeCloseTo(1, 5);
    const inverted = vectorFromRgba(px.map((x, i) => (i % 4 === 3 ? x : 255 - x)));
    expect(cosine(v, inverted)).toBeLessThan(0);
  });
});
