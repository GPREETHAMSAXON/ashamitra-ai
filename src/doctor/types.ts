// ─────────────────────────────────────────────────────────────
// Doctor → ASHA guidance. Doctors prescribe; ASHA workers relay
// exactly what is written and never choose or change a medicine.
// ─────────────────────────────────────────────────────────────

export type GuidancePriority = 'URGENT' | 'ROUTINE';
export type GuidanceStatus = 'QUEUED' | 'DELIVERED' | 'READ' | 'DONE';

export interface MedicationLine {
  drug: string;
  dose: string;
  frequency: string;
  duration: string;
  notes?: string;
}

export interface SafetyWarning {
  drug: string;
  matched: string;
  severity: 'AVOID' | 'CAUTION';
  reason: string;
}

export interface DoctorIdentity {
  name: string;
  registration: string;
  facility: string;
}

export interface Guidance {
  id: string;
  recordId: string;
  rchId: string;
  motherName: string;
  priority: GuidancePriority;
  templateId: string | null;
  instructions: string;
  medications: MedicationLine[];
  /** Pregnancy-safety warnings the doctor reviewed and acknowledged before sending. */
  acknowledgedWarnings: SafetyWarning[];
  context: { pregnant: boolean; gestationWeeks: number | null; breastfeeding: boolean };
  doctor: DoctorIdentity;
  /** SHA-256 over the signed content: tamper evidence, not a legal e-signature. */
  digest: string;
  createdAt: string;
  status: GuidanceStatus;
  deliveredAt: string | null;
  readAt: string | null;
  doneAt: string | null;
}
