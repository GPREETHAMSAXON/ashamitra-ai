// ─────────────────────────────────────────────────────────────
// Table DDL + pure row mappers between domain objects and the two
// flat DuckDB tables. Pure functions → unit-tested in Node.
// ─────────────────────────────────────────────────────────────

import type {
  Breastfeeding,
  CategorizedRecord,
  CordStatus,
  JaundiceStatus,
  MedicalRecord,
  TriageLevel,
} from '../domain/types';
import type { LockProofRow } from '../lock/types';
import type { Guidance } from '../doctor/types';
import type { FieldAnswer } from '../engine/contract';

export const DB_FILE = 'asha_mitra.duckdb';
export const DB_DISPLAY_PATH = `local_storage://app_folder/duckdb/${DB_FILE}`;
export const VECTOR_DISPLAY_PATH = 'local_storage://app_folder/lancedb/digital_lock_vectors';

export const DDL = [
  `CREATE TABLE IF NOT EXISTS medical_records (
    record_id VARCHAR PRIMARY KEY,
    rch_id VARCHAR NOT NULL,
    mother_name VARCHAR NOT NULL,
    village VARCHAR NOT NULL,
    visit_type VARCHAR NOT NULL,
    visit_day INTEGER,
    visit_date VARCHAR NOT NULL,
    mother_age INTEGER,
    mother_pregnant BOOLEAN NOT NULL,
    mother_hb_gdl DOUBLE,
    mother_temp_f DOUBLE,
    mother_fever BOOLEAN,
    mother_bleeding BOOLEAN,
    mother_symptoms VARCHAR NOT NULL,
    has_infant BOOLEAN NOT NULL,
    infant_weight_kg DOUBLE,
    infant_temp_f DOUBLE,
    infant_resp_rate INTEGER,
    infant_cord VARCHAR,
    infant_breastfeeding VARCHAR,
    infant_jaundice VARCHAR,
    family_annual_income_inr INTEGER,
    care_given VARCHAR NOT NULL,
    ors_packets INTEGER NOT NULL,
    ifa_tablets INTEGER NOT NULL,
    research_consent BOOLEAN NOT NULL,
    asha_worker_id VARCHAR NOT NULL,
    created_at VARCHAR NOT NULL,
    source VARCHAR NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS categorized_records (
    record_id VARCHAR PRIMARY KEY,
    rch_id VARCHAR NOT NULL,
    village VARCHAR NOT NULL,
    visit_date VARCHAR NOT NULL,
    birth_weight_tier VARCHAR,
    anemia_tier VARCHAR,
    income_tier VARCHAR,
    mother_nutrition_value DOUBLE,
    infant_nutrition_value DOUBLE,
    score_infant_weight DOUBLE,
    score_mother_hemoglobin DOUBLE,
    score_temp_breathing DOUBLE,
    score_cord_breastfeeding DOUBLE,
    score_nutrition DOUBLE,
    score_income_resilience DOUBLE,
    universal_index DOUBLE,
    triage VARCHAR NOT NULL,
    triage_reasons VARCHAR NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS app_meta (key VARCHAR PRIMARY KEY, value VARCHAR)`,
  `CREATE TABLE IF NOT EXISTS lock_proofs (
    record_id VARCHAR NOT NULL,
    rch_id VARCHAR NOT NULL,
    slot INTEGER NOT NULL,
    form_type VARCHAR NOT NULL,
    sha256 VARCHAR NOT NULL,
    boxes VARCHAR NOT NULL,
    locked_at VARCHAR NOT NULL,
    PRIMARY KEY (record_id, slot)
  )`,
  `CREATE TABLE IF NOT EXISTS doctor_guidance (
    id VARCHAR PRIMARY KEY,
    record_id VARCHAR NOT NULL,
    rch_id VARCHAR NOT NULL,
    mother_name VARCHAR NOT NULL,
    priority VARCHAR NOT NULL,
    template_id VARCHAR,
    instructions VARCHAR NOT NULL,
    medications VARCHAR NOT NULL,
    acknowledged_warnings VARCHAR NOT NULL,
    context VARCHAR NOT NULL,
    doctor VARCHAR NOT NULL,
    digest VARCHAR NOT NULL,
    created_at VARCHAR NOT NULL,
    status VARCHAR NOT NULL,
    delivered_at VARCHAR,
    read_at VARCHAR,
    done_at VARCHAR
  )`,
  `CREATE TABLE IF NOT EXISTS extractions (
    record_id VARCHAR PRIMARY KEY,
    engine VARCHAR NOT NULL,
    engine_version VARCHAR NOT NULL,
    latency_ms DOUBLE NOT NULL,
    transcript VARCHAR NOT NULL,
    answers VARCHAR NOT NULL,
    origin VARCHAR NOT NULL,
    created_at VARCHAR NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS operator_verifications (
    record_id VARCHAR PRIMARY KEY,
    status VARCHAR NOT NULL,
    note VARCHAR,
    operator_id VARCHAR NOT NULL,
    verified_at VARCHAR NOT NULL,
    synced_at VARCHAR
  )`,
];

/** Stage 2 output kept beside each visit so operators can see per-field probabilities. */
export interface ExtractionRow {
  recordId: string;
  engine: string;
  engineVersion: string;
  latencyMs: number;
  transcript: string;
  answers: FieldAnswer[];
  /** 'voice' = live capture; 'register' = seed register value replayed through the engine. */
  origin: 'voice' | 'register';
  createdAt: string;
}

export interface VerificationRow {
  recordId: string;
  status: 'VERIFIED' | 'MISMATCH';
  note: string | null;
  operatorId: string;
  verifiedAt: string;
  syncedAt: string | null;
}

export const EXTRACTION_COLUMNS = ['record_id', 'engine', 'engine_version', 'latency_ms', 'transcript', 'answers', 'origin', 'created_at'] as const;
export const VERIFICATION_COLUMNS = ['record_id', 'status', 'note', 'operator_id', 'verified_at', 'synced_at'] as const;

export const extractionToRow = (e: ExtractionRow): Scalar[] => [
  e.recordId, e.engine, e.engineVersion, e.latencyMs, e.transcript, JSON.stringify(e.answers), e.origin, e.createdAt,
];
export const rowToExtraction = (row: Row): ExtractionRow => ({
  recordId: String(row.record_id),
  engine: String(row.engine),
  engineVersion: String(row.engine_version),
  latencyMs: Number(row.latency_ms),
  transcript: String(row.transcript),
  answers: parseJson(row.answers, []),
  origin: String(row.origin) as ExtractionRow['origin'],
  createdAt: String(row.created_at),
});
export const verificationToRow = (v: VerificationRow): Scalar[] => [v.recordId, v.status, v.note, v.operatorId, v.verifiedAt, v.syncedAt];
export const rowToVerification = (row: Row): VerificationRow => ({
  recordId: String(row.record_id),
  status: String(row.status) as VerificationRow['status'],
  note: row.note == null ? null : String(row.note),
  operatorId: String(row.operator_id),
  verifiedAt: String(row.verified_at),
  syncedAt: row.synced_at == null ? null : String(row.synced_at),
});

export const GUIDANCE_COLUMNS = [
  'id', 'record_id', 'rch_id', 'mother_name', 'priority', 'template_id', 'instructions', 'medications',
  'acknowledged_warnings', 'context', 'doctor', 'digest', 'created_at', 'status', 'delivered_at', 'read_at', 'done_at',
] as const;

export function guidanceToRow(g: Guidance): Scalar[] {
  return [
    g.id, g.recordId, g.rchId, g.motherName, g.priority, g.templateId, g.instructions, JSON.stringify(g.medications),
    JSON.stringify(g.acknowledgedWarnings), JSON.stringify(g.context), JSON.stringify(g.doctor), g.digest, g.createdAt,
    g.status, g.deliveredAt, g.readAt, g.doneAt,
  ];
}

function parseJson<T>(v: unknown, fallback: T): T {
  try {
    return v == null ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
}

export function rowToGuidance(row: Row): Guidance {
  const opt = (v: unknown) => (v == null ? null : String(v));
  return {
    id: String(row.id),
    recordId: String(row.record_id),
    rchId: String(row.rch_id),
    motherName: String(row.mother_name),
    priority: String(row.priority) as Guidance['priority'],
    templateId: opt(row.template_id),
    instructions: String(row.instructions),
    medications: parseJson(row.medications, []),
    acknowledgedWarnings: parseJson(row.acknowledged_warnings, []),
    context: parseJson(row.context, { pregnant: false, gestationWeeks: null, breastfeeding: false }),
    doctor: parseJson(row.doctor, { name: '', registration: '', facility: '' }),
    digest: String(row.digest),
    createdAt: String(row.created_at),
    status: String(row.status) as Guidance['status'],
    deliveredAt: opt(row.delivered_at),
    readAt: opt(row.read_at),
    doneAt: opt(row.done_at),
  };
}

export const LOCK_COLUMNS = ['record_id', 'rch_id', 'slot', 'form_type', 'sha256', 'boxes', 'locked_at'] as const;

export function lockToRow(p: LockProofRow): Scalar[] {
  return [p.recordId, p.rchId, p.slot, p.formType, p.sha256, JSON.stringify(p.boxes), p.lockedAt];
}

export function rowToLock(row: Row): LockProofRow {
  let boxes: LockProofRow['boxes'] = [];
  try {
    boxes = JSON.parse(String(row.boxes ?? '[]'));
  } catch {
    boxes = [];
  }
  return {
    recordId: String(row.record_id),
    rchId: String(row.rch_id),
    slot: Number(row.slot),
    formType: String(row.form_type) as LockProofRow['formType'],
    sha256: String(row.sha256),
    boxes,
    lockedAt: String(row.locked_at),
  };
}

export const MEDICAL_COLUMNS = [
  'record_id', 'rch_id', 'mother_name', 'village', 'visit_type', 'visit_day', 'visit_date',
  'mother_age', 'mother_pregnant', 'mother_hb_gdl', 'mother_temp_f', 'mother_fever', 'mother_bleeding',
  'mother_symptoms', 'has_infant', 'infant_weight_kg', 'infant_temp_f', 'infant_resp_rate', 'infant_cord',
  'infant_breastfeeding', 'infant_jaundice', 'family_annual_income_inr', 'care_given', 'ors_packets',
  'ifa_tablets', 'research_consent', 'asha_worker_id', 'created_at', 'source',
] as const;

export const CATEGORIZED_COLUMNS = [
  'record_id', 'rch_id', 'village', 'visit_date', 'birth_weight_tier', 'anemia_tier', 'income_tier',
  'mother_nutrition_value', 'infant_nutrition_value', 'score_infant_weight', 'score_mother_hemoglobin',
  'score_temp_breathing', 'score_cord_breastfeeding', 'score_nutrition', 'score_income_resilience',
  'universal_index', 'triage', 'triage_reasons',
] as const;

export type Row = Record<string, unknown>;
type Scalar = string | number | boolean | null;

/** INSERT OR REPLACE with one `?` per column. */
export function upsertSql(table: string, columns: readonly string[]): string {
  return `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
}

export function medicalToRow(r: MedicalRecord): Scalar[] {
  const i = r.infant;
  const m = r.mother;
  const row: Record<(typeof MEDICAL_COLUMNS)[number], Scalar> = {
    record_id: r.recordId,
    rch_id: r.rchId,
    mother_name: r.motherName,
    village: r.village,
    visit_type: r.visitType,
    visit_day: r.visitDay,
    visit_date: r.visitDate,
    mother_age: m.age,
    mother_pregnant: m.pregnant,
    mother_hb_gdl: m.hbGdl,
    mother_temp_f: m.tempF,
    mother_fever: m.fever,
    mother_bleeding: m.bleeding,
    mother_symptoms: JSON.stringify(m.symptoms),
    has_infant: i != null,
    infant_weight_kg: i?.weightKg ?? null,
    infant_temp_f: i?.tempF ?? null,
    infant_resp_rate: i?.respRatePerMin ?? null,
    infant_cord: i?.cord ?? null,
    infant_breastfeeding: i?.breastfeeding ?? null,
    infant_jaundice: i?.jaundice ?? null,
    family_annual_income_inr: r.familyAnnualIncomeInr,
    care_given: JSON.stringify(r.careGiven),
    ors_packets: r.kit.orsPackets,
    ifa_tablets: r.kit.ifaTablets,
    research_consent: r.researchConsent,
    asha_worker_id: r.ashaWorkerId,
    created_at: r.createdAt,
    source: r.source,
  };
  return MEDICAL_COLUMNS.map((c) => row[c]);
}

const num = (v: unknown): number | null => (v == null ? null : Number(v));
const bool = (v: unknown): boolean | null => (v == null ? null : Boolean(v));
const str = <T extends string>(v: unknown): T | null => (v == null ? null : (String(v) as T));
const json = (v: unknown): string[] => {
  try {
    const parsed = JSON.parse(String(v ?? '[]'));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

export function rowToMedical(row: Row): MedicalRecord {
  return {
    recordId: String(row.record_id),
    rchId: String(row.rch_id),
    motherName: String(row.mother_name),
    village: String(row.village),
    visitType: String(row.visit_type) as MedicalRecord['visitType'],
    visitDay: num(row.visit_day),
    visitDate: String(row.visit_date),
    mother: {
      age: num(row.mother_age),
      pregnant: Boolean(row.mother_pregnant),
      hbGdl: num(row.mother_hb_gdl),
      tempF: num(row.mother_temp_f),
      fever: bool(row.mother_fever),
      bleeding: bool(row.mother_bleeding),
      symptoms: json(row.mother_symptoms),
    },
    infant: row.has_infant
      ? {
          weightKg: num(row.infant_weight_kg),
          tempF: num(row.infant_temp_f),
          respRatePerMin: num(row.infant_resp_rate),
          cord: str<CordStatus>(row.infant_cord),
          breastfeeding: str<Breastfeeding>(row.infant_breastfeeding),
          jaundice: str<JaundiceStatus>(row.infant_jaundice),
        }
      : null,
    familyAnnualIncomeInr: num(row.family_annual_income_inr),
    careGiven: json(row.care_given),
    kit: { orsPackets: Number(row.ors_packets ?? 0), ifaTablets: Number(row.ifa_tablets ?? 0) },
    researchConsent: Boolean(row.research_consent),
    ashaWorkerId: String(row.asha_worker_id),
    createdAt: String(row.created_at),
    source: String(row.source) as MedicalRecord['source'],
  };
}

export function categorizedToRow(c: CategorizedRecord): Scalar[] {
  const s = c.subScores;
  const row: Record<(typeof CATEGORIZED_COLUMNS)[number], Scalar> = {
    record_id: c.recordId,
    rch_id: c.rchId,
    village: c.village,
    visit_date: c.visitDate,
    birth_weight_tier: c.birthWeightTier,
    anemia_tier: c.anemiaTier,
    income_tier: c.incomeTier,
    mother_nutrition_value: c.motherNutritionValue,
    infant_nutrition_value: c.infantNutritionValue,
    score_infant_weight: s.infantWeight,
    score_mother_hemoglobin: s.motherHemoglobin,
    score_temp_breathing: s.tempAndBreathing,
    score_cord_breastfeeding: s.cordAndBreastfeeding,
    score_nutrition: s.maternalAndInfantNutrition,
    score_income_resilience: s.familyIncomeResilience,
    universal_index: c.universalIndex,
    triage: c.triage,
    triage_reasons: JSON.stringify(c.triageReasons),
  };
  return CATEGORIZED_COLUMNS.map((col) => row[col]);
}

export function rowToCategorized(row: Row): CategorizedRecord {
  return {
    recordId: String(row.record_id),
    rchId: String(row.rch_id),
    village: String(row.village),
    visitDate: String(row.visit_date),
    birthWeightTier: str(row.birth_weight_tier),
    anemiaTier: str(row.anemia_tier),
    incomeTier: str(row.income_tier),
    motherNutritionValue: num(row.mother_nutrition_value),
    infantNutritionValue: num(row.infant_nutrition_value),
    subScores: {
      infantWeight: num(row.score_infant_weight),
      motherHemoglobin: num(row.score_mother_hemoglobin),
      tempAndBreathing: num(row.score_temp_breathing),
      cordAndBreastfeeding: num(row.score_cord_breastfeeding),
      maternalAndInfantNutrition: num(row.score_nutrition),
      familyIncomeResilience: num(row.score_income_resilience),
    },
    universalIndex: num(row.universal_index),
    triage: String(row.triage) as TriageLevel,
    triageReasons: json(row.triage_reasons),
  };
}
