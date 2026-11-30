// ─────────────────────────────────────────────────────────────
// Typed question schemas sent to the extraction engine.
// Atomic questions (one value each) — the UI groups them into the
// 10-row Jeb extraction grid. Atomic fields keep OS1 heads simple.
// ─────────────────────────────────────────────────────────────

import type { TypedQuestion } from './contract';

export const HBNC_VISIT_QUESTIONS: TypedQuestion[] = [
  { id: 'rch_id', type: 'text', prompt: 'RCH ID of the mother (digits only)', mandatory: true,
    followUp: 'What is the RCH number for this mother?' },
  { id: 'mother_name', type: 'text', prompt: "Mother's name", mandatory: true },
  { id: 'village', type: 'text', prompt: 'Village or area visited', mandatory: true },
  { id: 'visit_day', type: 'number', prompt: 'HBNC visit day number', range: [1, 42], mandatory: true,
    followUp: 'Which HBNC visit day is this?' },
  { id: 'infant_weight_kg', type: 'number', prompt: 'Baby weight', unit: 'kg', range: [0.8, 6], mandatory: true,
    followUp: "What is the baby's weight in kilograms?" },
  { id: 'infant_temp_f', type: 'number', prompt: 'Baby temperature', unit: '°F', range: [92, 106], mandatory: true,
    followUp: "What is the baby's temperature?" },
  { id: 'infant_resp_rate', type: 'number', prompt: 'Baby breathing rate', unit: '/min', range: [10, 120], mandatory: true,
    followUp: 'How many breaths per minute is the baby taking?' },
  { id: 'cord_status', type: 'enum', prompt: 'Umbilical cord condition', options: ['dry', 'moist', 'red_or_pus'], mandatory: true,
    followUp: 'Is the umbilical cord dry, moist, or red with pus?' },
  { id: 'breastfeeding', type: 'enum', prompt: 'Breastfeeding status', options: ['well', 'poor', 'not_feeding'], mandatory: true,
    followUp: 'Is the baby breastfeeding well?' },
  { id: 'jaundice', type: 'enum', prompt: 'Are the baby\'s eyes or palms yellow?', options: ['none', 'yellow_observed'], mandatory: true,
    followUp: "Wait, one question arises, Amma: Are the baby's eyes or palms yellow, or is it just normal looking?" },
  { id: 'kmc_demonstrated', type: 'boolean', prompt: 'Was Kangaroo Mother Care demonstrated?', options: ['yes', 'no'], mandatory: false },
  { id: 'mother_hb', type: 'number', prompt: 'Mother hemoglobin', unit: 'g/dL', range: [3, 18], mandatory: false },
  { id: 'mother_fever', type: 'boolean', prompt: 'Does the mother have fever?', options: ['yes', 'no'], mandatory: true,
    followUp: 'Does the mother have any fever?' },
  { id: 'mother_bleeding', type: 'boolean', prompt: 'Does the mother have bleeding?', options: ['yes', 'no'], mandatory: true,
    followUp: 'Is the mother having any bleeding?' },
  { id: 'family_income_inr', type: 'number', prompt: 'Family annual income', unit: 'INR/year', range: [0, 5_000_000], mandatory: false },
  { id: 'ors_packets', type: 'number', prompt: 'ORS packets given from kit', range: [0, 50], mandatory: false },
  { id: 'ifa_tablets', type: 'number', prompt: 'IFA tablets given from kit', range: [0, 200], mandatory: false },
];

/** ANC and emergency visits: mother only, no infant. */
export const MATERNAL_QUESTIONS: TypedQuestion[] = [
  { id: 'rch_id', type: 'text', prompt: 'RCH ID of the mother (digits only)', mandatory: true,
    followUp: 'What is the RCH number for this mother?' },
  { id: 'mother_name', type: 'text', prompt: "Mother's name", mandatory: false },
  { id: 'village', type: 'text', prompt: 'Village or area visited', mandatory: true,
    followUp: 'Which village is this visit in?' },
  { id: 'mother_age', type: 'number', prompt: 'Mother age', unit: 'years', range: [14, 55], mandatory: false },
  { id: 'pregnant', type: 'boolean', prompt: 'Is the mother pregnant?', options: ['yes', 'no'], mandatory: true,
    followUp: 'Is the mother currently pregnant?' },
  { id: 'symptoms', type: 'text', prompt: 'Symptoms reported, comma-separated, exactly as said', mandatory: true,
    followUp: 'What symptoms is the mother reporting?' },
  { id: 'mother_temp_f', type: 'number', prompt: 'Mother temperature', unit: '°F', range: [92, 108], mandatory: false },
  { id: 'mother_hb', type: 'number', prompt: 'Mother hemoglobin', unit: 'g/dL', range: [3, 18], mandatory: false },
  { id: 'family_income_inr', type: 'number', prompt: 'Family annual income', unit: 'INR/year', range: [0, 5_000_000], mandatory: false },
  { id: 'ifa_tablets', type: 'number', prompt: 'IFA tablets given from kit', range: [0, 200], mandatory: false },
];

export const MATERNAL_GRID_ROWS: { label: string; fields: string[] }[] = [
  { label: 'RCH_ID', fields: ['rch_id'] },
  { label: 'Mother_Name_and_Area', fields: ['mother_name', 'village'] },
  { label: 'Mother_Age_and_Pregnancy', fields: ['mother_age', 'pregnant'] },
  { label: 'Reported_Symptoms', fields: ['symptoms'] },
  { label: 'Mother_Temperature', fields: ['mother_temp_f'] },
  { label: 'Mother_Hemoglobin', fields: ['mother_hb'] },
  { label: 'Family_Annual_Income', fields: ['family_income_inr'] },
  { label: 'Kit_Items_Given', fields: ['ifa_tablets'] },
];

/** UI grouping for the 10-row extraction grid (spec order). */
export const HBNC_GRID_ROWS: { label: string; fields: string[] }[] = [
  { label: 'RCH_ID', fields: ['rch_id'] },
  { label: 'Mother_Name_and_Area', fields: ['mother_name', 'village'] },
  { label: 'Visit_Cycle', fields: ['visit_day'] },
  { label: 'Family_Annual_Income', fields: ['family_income_inr'] },
  { label: 'Mother_Health_and_Nutrition', fields: ['mother_hb', 'mother_fever', 'mother_bleeding'] },
  { label: 'Infant_Weight_Category', fields: ['infant_weight_kg'] },
  { label: 'Infant_Temp_and_Breathing', fields: ['infant_temp_f', 'infant_resp_rate'] },
  { label: 'Umbilical_Cord_and_Breastfeeding', fields: ['cord_status', 'breastfeeding'] },
  { label: 'Care_and_Kit_Items_Given', fields: ['kmc_demonstrated', 'ors_packets', 'ifa_tablets'] },
  { label: 'Jaundice_Check_Eyes_and_Palms', fields: ['jaundice'] },
];
