// ─────────────────────────────────────────────────────────────
// Stage 2 answers → MedicalRecord draft.
// Fills identity from the local cohort register when the RCH alias
// matches (full 12-digit ID, name, consent), never from guesses.
// ─────────────────────────────────────────────────────────────

import type { MedicalRecord, VisitType } from '../domain/types';
import { MATERNAL_DANGER_SYMPTOMS, MATERNAL_FEVER_F } from '../domain/thresholds';
import type { FieldAnswer } from './contract';

export const RCH_PREFIX = '12800472';
export const ASHA_ID = 'ASHA-YLP-017';

export interface BuildContext {
  visitType: VisitType;
  cohort: MedicalRecord[];
  visitDate: string;
  now?: string;
  recordId?: string;
}

export interface BuildResult {
  record: MedicalRecord;
  /** Where values came from that the transcript did not contain. */
  notes: string[];
}

type AnswerMap = Record<string, FieldAnswer | undefined>;

const val = (a: AnswerMap, id: string) => a[id]?.value ?? null;
const num = (a: AnswerMap, id: string): number | null => {
  const v = val(a, id);
  return v == null || v === '' ? null : Number(v);
};
const bool = (a: AnswerMap, id: string): boolean | null => {
  const v = val(a, id);
  if (v == null) return null;
  if (typeof v === 'boolean') return v;
  return /^(yes|true)$/i.test(String(v));
};
const str = <T extends string>(a: AnswerMap, id: string): T | null => {
  const v = val(a, id);
  return v == null ? null : (String(v) as T);
};

export function toAnswerMap(answers: FieldAnswer[]): AnswerMap {
  return Object.fromEntries(answers.map((x) => [x.id, x]));
}

/** Resolve a 4-digit alias or full ID against the cohort register. */
export function resolveRch(raw: string | null, cohort: MedicalRecord[]): { rchId: string; known: MedicalRecord | null } {
  const digits = (raw ?? '').replace(/\D/g, '');
  const known =
    [...cohort]
      .filter((m) => (digits.length === 12 ? m.rchId === digits : digits.length > 0 && m.rchId.endsWith(digits)))
      .sort((x, y) => y.visitDate.localeCompare(x.visitDate))[0] ?? null;
  if (known) return { rchId: known.rchId, known };
  if (digits.length === 12) return { rchId: digits, known: null };
  return { rchId: `${RCH_PREFIX}${digits.padStart(4, '0').slice(-4)}`, known: null };
}

export function buildRecord(answers: FieldAnswer[], ctx: BuildContext): BuildResult {
  const a = toAnswerMap(answers);
  const notes: string[] = [];
  const { rchId, known } = resolveRch(str(a, 'rch_id'), ctx.cohort);
  if (known) notes.push(`RCH …${rchId.slice(-4)} matched in the local cohort register (${known.motherName})`);
  else notes.push(`RCH …${rchId.slice(-4)} is new to this device; registered under ${rchId}`);

  let motherName = str(a, 'mother_name');
  if (!motherName && known) {
    motherName = known.motherName;
    notes.push('Mother name taken from the cohort register');
  }

  const symptoms = (str(a, 'symptoms') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const motherTemp = num(a, 'mother_temp_f');
  const isHbnc = ctx.visitType === 'HBNC';
  const fever = isHbnc ? bool(a, 'mother_fever') : motherTemp != null ? motherTemp >= MATERNAL_FEVER_F : symptoms.includes('fever');
  // Only an explicit bleeding report sets the flag; vomiting blood stays a separate symptom.
  const bleeding = isHbnc ? bool(a, 'mother_bleeding') : symptoms.some((s) => s.includes('bleeding'));

  const careGiven: string[] = [];
  if (bool(a, 'kmc_demonstrated')) careGiven.push('Kangaroo Mother Care demonstrated');
  const danger = symptoms.some((s) => MATERNAL_DANGER_SYMPTOMS.some((d) => s.includes(d)));
  if (ctx.visitType === 'EMERGENCY' || danger) {
    careGiven.push('Escalated to Government Hospital doctor', 'Advised to call 108');
  }

  const income = num(a, 'family_income_inr') ?? known?.familyAnnualIncomeInr ?? null;
  if (num(a, 'family_income_inr') == null && known?.familyAnnualIncomeInr != null) {
    notes.push('Family income carried forward from the last visit');
  }

  const record: MedicalRecord = {
    recordId: ctx.recordId ?? `voice-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    rchId,
    motherName: motherName ?? `Unnamed (RCH …${rchId.slice(-4)})`,
    village: str(a, 'village') ?? known?.village ?? 'Unknown',
    visitType: ctx.visitType,
    visitDay: isHbnc ? num(a, 'visit_day') : null,
    visitDate: ctx.visitDate,
    mother: {
      age: num(a, 'mother_age') ?? known?.mother.age ?? null,
      hbGdl: num(a, 'mother_hb'),
      tempF: motherTemp,
      fever,
      bleeding,
      symptoms,
      pregnant: isHbnc ? false : (bool(a, 'pregnant') ?? known?.mother.pregnant ?? false),
    },
    infant: isHbnc
      ? {
          weightKg: num(a, 'infant_weight_kg'),
          tempF: num(a, 'infant_temp_f'),
          respRatePerMin: num(a, 'infant_resp_rate'),
          cord: str(a, 'cord_status'),
          breastfeeding: str(a, 'breastfeeding'),
          jaundice: str(a, 'jaundice'),
        }
      : null,
    familyAnnualIncomeInr: income,
    careGiven,
    kit: { orsPackets: num(a, 'ors_packets') ?? 0, ifaTablets: num(a, 'ifa_tablets') ?? 0 },
    // Consent is never assumed for a new mother; carried over only if recorded before.
    researchConsent: known?.researchConsent ?? false,
    ashaWorkerId: ASHA_ID,
    createdAt: ctx.now ?? new Date().toISOString(),
    source: 'voice',
  };
  return { record, notes };
}
