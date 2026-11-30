// ─────────────────────────────────────────────────────────────
// ASHAMitra AI — core domain types
// Two-Part Record Split:
//   MedicalRecord      → untampered raw clinical values (Doctors)
//   CategorizedRecord  → tiers + 1–10 scores + Universal Index (Officials)
// ─────────────────────────────────────────────────────────────

export type VisitType = 'ANC' | 'HBNC' | 'EMERGENCY';

export type CordStatus = 'dry' | 'moist' | 'red_or_pus';
export type Breastfeeding = 'well' | 'poor' | 'not_feeding';
export type JaundiceStatus = 'none' | 'yellow_observed';

export type BirthWeightTier = 'LOW' | 'NORMAL' | 'HIGH';
export type AnemiaTier = 'NORMAL' | 'MILD' | 'MODERATE' | 'SEVERE';
export type IncomeTier = 'LOW_INCOME_WELFARE_ELIGIBLE' | 'MIDDLE_INCOME' | 'HIGHER_INCOME';
export type TriageLevel = 'CRITICAL PRIORITY' | 'HIGH RISK WATCH' | 'NORMAL STABLE';

/** Infant measurements (HBNC visits only). */
export interface InfantVitals {
  weightKg: number | null;
  tempF: number | null;
  respRatePerMin: number | null;
  cord: CordStatus | null;
  breastfeeding: Breastfeeding | null;
  jaundice: JaundiceStatus | null;
}

/** Mother measurements. */
export interface MotherVitals {
  age: number | null;
  hbGdl: number | null;
  tempF: number | null;
  fever: boolean | null;
  bleeding: boolean | null;
  /** Free-text symptoms exactly as reported (e.g. "vomiting blood", "severe weakness"). */
  symptoms: string[];
  pregnant: boolean;
}

/** Row of the untampered `medical_records` table. Never compressed or rescored. */
export interface MedicalRecord {
  recordId: string;
  /** Full 12-digit RCH ID, stored as a string to keep leading zeros. */
  rchId: string;
  motherName: string;
  village: string;
  visitType: VisitType;
  /** Day number in the HBNC schedule (1,3,7,14,21,28,42); null for ANC. */
  visitDay: number | null;
  visitDate: string; // ISO date
  mother: MotherVitals;
  infant: InfantVitals | null;
  familyAnnualIncomeInr: number | null;
  careGiven: string[];
  kit: { orsPackets: number; ifaTablets: number };
  /** DPDP Act consent for anonymized research sharing. */
  researchConsent: boolean;
  ashaWorkerId: string;
  createdAt: string; // ISO timestamp
  source: 'seed' | 'voice' | 'manual';
}

/** The six 1–10 sub-scores feeding the Universal Index. */
export interface SubScores {
  infantWeight: number | null;
  motherHemoglobin: number | null;
  tempAndBreathing: number | null;
  cordAndBreastfeeding: number | null;
  maternalAndInfantNutrition: number | null;
  familyIncomeResilience: number | null;
}

/** Row of the bucketed `categorized_records` table. */
export interface CategorizedRecord {
  recordId: string;
  rchId: string;
  village: string;
  visitDate: string;
  birthWeightTier: BirthWeightTier | null;
  anemiaTier: AnemiaTier | null;
  incomeTier: IncomeTier | null;
  motherNutritionValue: number | null;
  infantNutritionValue: number | null;
  subScores: SubScores;
  /** 1.0–10.0, rounded to 1 decimal. Null if no sub-score is available. */
  universalIndex: number | null;
  triage: TriageLevel;
  triageReasons: string[];
}

/** Short display alias for a 12-digit RCH ID, e.g. "128004724092" → "4092". */
export function rchAlias(rchId: string): string {
  return rchId.slice(-4);
}
