// ─────────────────────────────────────────────────────────────
// Clinical thresholds — single source of truth for tiers and triage.
// Based on WHO / MoHFW reference ranges. This is a screening aid for
// ASHA workers, not a diagnostic tool; doctors make clinical decisions.
// ─────────────────────────────────────────────────────────────

export const BIRTH_WEIGHT_KG = {
  /** WHO: low birth weight is < 2.5 kg. */
  lowBelow: 2.5,
  /** Macrosomia: > 4.0 kg. */
  highAbove: 4.0,
  /** Very low birth weight — escalate. */
  veryLowBelow: 1.5,
} as const;

/** Hemoglobin in pregnancy / postpartum (g/dL), WHO anemia cut-offs. */
export const HB_GDL = {
  normalFrom: 11.0, // ≥ 11.0 normal
  mildFrom: 10.0, //   10.0–10.9 mild
  moderateFrom: 7.0, // 7.0–9.9 moderate
  // < 7.0 severe
} as const;

/** Newborn axillary temperature (°F). */
export const INFANT_TEMP_F = {
  hypothermiaBelow: 95.9, // < 35.5 °C — danger sign
  normalLow: 97.5,
  normalHigh: 99.5,
  feverFrom: 100.4, // ≥ 38 °C — danger sign
} as const;

/** Newborn respiratory rate (breaths/min). */
export const INFANT_RESP = {
  slowBelow: 30,
  fastFrom: 60, // ≥ 60 is a danger sign (IMNCI)
} as const;

/** Maternal fever (°F). */
export const MATERNAL_FEVER_F = 100.4;
export const MATERNAL_HIGH_FEVER_F = 101.0;

/** Family annual income bands (INR). Real scheme eligibility varies by scheme and state. */
export const INCOME_INR = {
  lowBelow: 100_000,
  middleBelow: 500_000,
} as const;

/** Extraction confidence cap and follow-up trigger. */
export const CONFIDENCE = {
  max: 0.98,
  followUpBelow: 0.7,
} as const;

/** Symptoms that make any maternal record CRITICAL on their own. */
export const MATERNAL_DANGER_SYMPTOMS = [
  'vomiting blood',
  'bleeding',
  'convulsions',
  'fits',
  'unconscious',
  'severe headache with blurred vision',
  'severe abdominal pain',
  'water broke',
  'no fetal movement',
] as const;
