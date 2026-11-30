// ─────────────────────────────────────────────────────────────
// Clinical triage — rule-based, every decision carries a reason.
// CRITICAL PRIORITY → refer now (call 108) + doctor queue top
// HIGH RISK WATCH   → doctor review, closer follow-up
// NORMAL STABLE     → routine 7-day cycle
// ─────────────────────────────────────────────────────────────

import {
  BIRTH_WEIGHT_KG,
  HB_GDL,
  INFANT_RESP,
  INFANT_TEMP_F,
  MATERNAL_DANGER_SYMPTOMS,
  MATERNAL_FEVER_F,
  MATERNAL_HIGH_FEVER_F,
} from './thresholds';
import type { MedicalRecord, TriageLevel } from './types';

export interface TriageResult {
  level: TriageLevel;
  reasons: string[];
}

export function triage(r: MedicalRecord): TriageResult {
  const critical: string[] = [];
  const high: string[] = [];
  const m = r.mother;
  const i = r.infant;

  // Mother
  const symptoms = m.symptoms.map((s) => s.toLowerCase());
  for (const danger of MATERNAL_DANGER_SYMPTOMS) {
    if (symptoms.some((s) => s.includes(danger))) critical.push(`Mother: ${danger}`);
  }
  if (m.bleeding) critical.push('Mother: bleeding reported');
  if (m.hbGdl != null && m.hbGdl < HB_GDL.moderateFrom) critical.push(`Mother: severe anemia (Hb ${m.hbGdl} g/dL)`);
  if (m.tempF != null && m.tempF >= MATERNAL_HIGH_FEVER_F) {
    (m.pregnant ? critical : high).push(`Mother: high fever ${m.tempF} °F`);
  } else if (m.fever || (m.tempF != null && m.tempF >= MATERNAL_FEVER_F)) {
    high.push('Mother: fever');
  }
  if (m.hbGdl != null && m.hbGdl >= HB_GDL.moderateFrom && m.hbGdl < HB_GDL.mildFrom) {
    high.push(`Mother: moderate anemia (Hb ${m.hbGdl} g/dL)`);
  }

  // Infant
  if (i) {
    if (i.respRatePerMin != null && i.respRatePerMin >= INFANT_RESP.fastFrom)
      critical.push(`Infant: fast breathing ${i.respRatePerMin}/min`);
    if (i.tempF != null && i.tempF < INFANT_TEMP_F.hypothermiaBelow) critical.push(`Infant: hypothermia ${i.tempF} °F`);
    if (i.tempF != null && i.tempF >= INFANT_TEMP_F.feverFrom) critical.push(`Infant: fever ${i.tempF} °F`);
    if (i.breastfeeding === 'not_feeding') critical.push('Infant: not feeding');
    if (i.weightKg != null && i.weightKg < BIRTH_WEIGHT_KG.veryLowBelow)
      critical.push(`Infant: very low weight ${i.weightKg} kg`);
    if (i.cord === 'red_or_pus') high.push('Infant: cord red or pus (possible infection)');
    if (i.jaundice === 'yellow_observed') high.push('Infant: yellow eyes or palms');
    if (i.weightKg != null && i.weightKg >= BIRTH_WEIGHT_KG.veryLowBelow && i.weightKg < BIRTH_WEIGHT_KG.lowBelow)
      high.push(`Infant: low birth weight ${i.weightKg} kg`);
    if (i.breastfeeding === 'poor') high.push('Infant: poor feeding');
  }

  if (critical.length) return { level: 'CRITICAL PRIORITY', reasons: [...critical, ...high] };
  if (high.length) return { level: 'HIGH RISK WATCH', reasons: high };
  return { level: 'NORMAL STABLE', reasons: ['No danger signs on this visit'] };
}

export const TRIAGE_ORDER: Record<TriageLevel, number> = {
  'CRITICAL PRIORITY': 0,
  'HIGH RISK WATCH': 1,
  'NORMAL STABLE': 2,
};
