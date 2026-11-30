import type { CategorizedRecord, MedicalRecord } from '../domain/types';

export interface PatientView {
  medical: MedicalRecord;
  categorized: CategorizedRecord;
}

/** Latest visit per RCH ID, joined with its categorized row. */
export function latestPerPatient(medical: MedicalRecord[], categorized: CategorizedRecord[]): PatientView[] {
  const catById = new Map(categorized.map((c) => [c.recordId, c]));
  const latest = new Map<string, MedicalRecord>();
  for (const m of medical) {
    const prev = latest.get(m.rchId);
    if (!prev || `${m.visitDate}${m.createdAt}` > `${prev.visitDate}${prev.createdAt}`) latest.set(m.rchId, m);
  }
  return [...latest.values()]
    .map((m) => ({ medical: m, categorized: catById.get(m.recordId)! }))
    .filter((v) => v.categorized != null);
}

/** Next weekly visit (7-day cycle). */
export function nextVisitDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  d.setDate(d.getDate() + 7);
  return d.toISOString().slice(0, 10);
}
