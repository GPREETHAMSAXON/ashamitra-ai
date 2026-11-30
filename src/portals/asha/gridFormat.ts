// Display text for the Stage 2 extraction grid:
// raw medical value (Doctors) vs categorized tier (Officials).

import type { FieldAnswer } from '../../engine/contract';
import type { CategorizedRecord, MedicalRecord } from '../../domain/types';
import { formatInr, label } from '../../lib/format';
import { nextVisitDate } from '../../lib/selectors';

export function rawValue(id: string, v: FieldAnswer['value']): string {
  if (v == null) return '';
  switch (id) {
    case 'rch_id': return `RCH ${v}`;
    case 'visit_day': return `Day ${v} HBNC visit`;
    case 'infant_weight_kg': return `${v} kg`;
    case 'infant_temp_f':
    case 'mother_temp_f': return `${v} °F`;
    case 'infant_resp_rate': return `Breathing ${v}/min`;
    case 'cord_status': return `Cord: ${label(String(v))}`;
    case 'breastfeeding': return label(String(v));
    case 'jaundice': return label(String(v));
    case 'kmc_demonstrated': return v ? 'Kangaroo Mother Care demonstrated' : 'No KMC';
    case 'mother_hb': return `Hb ${v} g/dL`;
    case 'mother_fever': return v ? 'Fever' : 'No fever';
    case 'mother_bleeding': return v ? 'Bleeding' : 'No bleeding';
    case 'family_income_inr': return `${formatInr(Number(v))}/year`;
    case 'ors_packets': return `${v} ORS packets`;
    case 'ifa_tablets': return `${v} IFA tablets`;
    case 'mother_age': return `Age ${v}`;
    case 'pregnant': return v ? 'Pregnant' : 'Not pregnant';
    case 'mother_name': return String(v);
    case 'village': return `Area: ${v}`;
    default: return String(v);
  }
}

const tier = (s: string | null) => (s ? s.replaceAll('_', ' ') : '—');

/** Categorized-record text for one grid row. */
export function categorizedValue(rowLabel: string, c: CategorizedRecord, m: MedicalRecord): string {
  const s = c.subScores;
  switch (rowLabel) {
    case 'RCH_ID': return `12-digit RCH ${m.rchId}`;
    case 'Mother_Name_and_Area': return 'Weekly 7-day cohort of 10–15 mothers';
    case 'Visit_Cycle': return `7-day schedule · next visit ${nextVisitDate(m.visitDate)}`;
    case 'Family_Annual_Income': return `${tier(c.incomeTier)} · resilience ${s.familyIncomeResilience ?? '—'}/10`;
    case 'Mother_Health_and_Nutrition':
      return `Mother Nutritional Value ${c.motherNutritionValue ?? '—'}/10 · ${tier(c.anemiaTier)} anemia tier`;
    case 'Infant_Weight_Category': return `${c.birthWeightTier ?? '—'} birth weight (Low / Normal / High)`;
    case 'Infant_Temp_and_Breathing':
      return s.tempAndBreathing === 10
        ? 'Normal temperature and breathing'
        : `Needs attention · stability ${s.tempAndBreathing ?? '—'}/10`;
    case 'Umbilical_Cord_and_Breastfeeding':
      return `${m.infant?.cord === 'dry' ? 'Healthy cord' : 'Cord needs review'} · Infant Nutritional Value ${c.infantNutritionValue ?? '—'}/10`;
    case 'Care_and_Kit_Items_Given': return 'Logged against ASHA kit stock';
    case 'Jaundice_Check_Eyes_and_Palms':
      return m.infant?.jaundice === 'yellow_observed' ? 'Flagged for doctor' : m.infant?.jaundice === 'none' ? 'Normal' : '—';
    case 'Mother_Age_and_Pregnancy': return m.mother.pregnant ? 'Antenatal cohort' : 'Postnatal cohort';
    case 'Reported_Symptoms': return c.triage;
    case 'Mother_Temperature':
      return m.mother.tempF == null ? '—' : m.mother.tempF >= 100.4 ? 'Fever' : 'Normal';
    case 'Mother_Hemoglobin': return `${tier(c.anemiaTier)} anemia tier`;
    case 'Kit_Items_Given': return 'Logged against ASHA kit stock';
    default: return '—';
  }
}
