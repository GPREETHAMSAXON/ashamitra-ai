// Build, validate and sign a doctor's guidance message.

import type { MedicalRecord } from '../domain/types';
import { sha256Hex } from '../lock/fingerprint';
import { checkAll } from './pregnancySafety';
import type { DoctorIdentity, Guidance, GuidancePriority, MedicationLine, SafetyWarning } from './types';

export interface GuidanceDraft {
  priority: GuidancePriority;
  templateId: string | null;
  instructions: string;
  medications: MedicationLine[];
  gestationWeeks: number | null;
  acknowledged: boolean;
  doctor: DoctorIdentity;
}

export const DEMO_DOCTOR: DoctorIdentity = {
  name: 'Dr. A. Demo (Obstetrics)',
  registration: 'DEMO-REG-0001',
  facility: 'Government Hospital (demo)',
};

export function contextFor(record: MedicalRecord, gestationWeeks: number | null) {
  return {
    pregnant: record.mother.pregnant,
    gestationWeeks: record.mother.pregnant ? gestationWeeks : null,
    breastfeeding: record.visitType === 'HBNC',
  };
}

const filled = (m: MedicationLine) => m.drug.trim() !== '';

/** Problems that block sending; empty when the draft can be signed. */
export function draftProblems(d: GuidanceDraft, warnings: SafetyWarning[]): string[] {
  const p: string[] = [];
  if (d.instructions.trim().length < 20) p.push('Write care instructions for the ASHA worker (at least a sentence).');
  for (const [i, m] of d.medications.entries()) {
    if (!filled(m)) continue;
    if (!m.dose.trim() || !m.frequency.trim() || !m.duration.trim())
      p.push(`Medicine ${i + 1} (${m.drug}): dose, frequency and duration are all required.`);
  }
  if (warnings.length && !d.acknowledged) p.push('Review and acknowledge the pregnancy-safety flags before signing.');
  if (!d.doctor.name.trim() || !d.doctor.registration.trim()) p.push('Doctor name and registration number are required.');
  return p;
}

/** Canonical text that the digest covers. Changing any of it changes the digest. */
export function signedContent(g: Omit<Guidance, 'digest' | 'status' | 'deliveredAt' | 'readAt' | 'doneAt'>): string {
  return JSON.stringify({
    id: g.id,
    recordId: g.recordId,
    rchId: g.rchId,
    priority: g.priority,
    instructions: g.instructions,
    medications: g.medications,
    acknowledgedWarnings: g.acknowledgedWarnings.map((w) => `${w.matched}:${w.severity}`),
    doctor: g.doctor,
    createdAt: g.createdAt,
  });
}

export async function signGuidance(
  d: GuidanceDraft,
  record: MedicalRecord,
  opts: { online: boolean; now?: string; id?: string },
): Promise<Guidance> {
  const ctx = contextFor(record, d.gestationWeeks);
  const medications = d.medications.filter(filled).map((m) => ({ ...m, drug: m.drug.trim() }));
  const warnings = checkAll(medications, ctx);
  const problems = draftProblems({ ...d, medications }, warnings);
  if (problems.length) throw new Error(problems.join(' '));

  const createdAt = opts.now ?? new Date().toISOString();
  const base = {
    id: opts.id ?? `gd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    recordId: record.recordId,
    rchId: record.rchId,
    motherName: record.motherName,
    priority: d.priority,
    templateId: d.templateId,
    instructions: d.instructions.trim(),
    medications,
    acknowledgedWarnings: warnings,
    context: ctx,
    doctor: d.doctor,
    createdAt,
  };
  return {
    ...base,
    digest: await sha256Hex(signedContent(base)),
    status: opts.online ? 'DELIVERED' : 'QUEUED',
    deliveredAt: opts.online ? createdAt : null,
    readAt: null,
    doneAt: null,
  };
}

/** Recompute the digest to confirm the message was not altered after signing. */
export async function verifyGuidance(g: Guidance): Promise<boolean> {
  return (await sha256Hex(signedContent(g))) === g.digest;
}
