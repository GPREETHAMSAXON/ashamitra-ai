// ─────────────────────────────────────────────────────────────
// Plain-language care instructions for the ASHA worker. They
// contain NO medicine doses: medicines are only ever written by the
// doctor in the medication lines. The doctor edits text freely.
// ─────────────────────────────────────────────────────────────

import type { GuidancePriority } from './types';

export interface GuidanceTemplate {
  id: string;
  title: string;
  priority: GuidancePriority;
  /** Suggested when any of these triage reasons appear. */
  suggestFor: RegExp;
  text: string;
}

export const GUIDANCE_TEMPLATES: GuidanceTemplate[] = [
  {
    id: 'urgent-referral',
    title: 'Urgent referral to hospital',
    priority: 'URGENT',
    suggestFor: /vomiting blood|bleeding|convulsion|fits|unconscious|severe anemia|high fever|fast breathing|hypothermia|not feeding/i,
    text:
      'Call 108 now and go with her to the Government Hospital today. Take her RCH card and this message. ' +
      'Do not give any medicine from a shop or at home unless it is written below by the doctor. ' +
      'If she becomes drowsy, has fits or bleeding increases on the way, tell the ambulance staff immediately.',
  },
  {
    id: 'anaemia-followup',
    title: 'Anaemia follow-up',
    priority: 'ROUTINE',
    suggestFor: /anemia|anaemia|Hb/i,
    text:
      'Check that she takes the iron tablets exactly as written below, after food and not with tea. ' +
      'Encourage green leafy vegetables, pulses and jaggery at every meal. ' +
      'Bring her to the PHC for a repeat Hb test at the next visit. Call 108 if she is breathless at rest or faints.',
  },
  {
    id: 'fever-pregnancy',
    title: 'Fever in pregnancy',
    priority: 'URGENT',
    suggestFor: /fever/i,
    text:
      'Do not give any painkiller or fever medicine from a shop. Give only the medicines written below by the doctor. ' +
      'Bring her to the PHC today if the fever continues, she has chills, burning urine or reduced baby movements.',
  },
  {
    id: 'lbw-newborn',
    title: 'Low birth weight newborn care',
    priority: 'ROUTINE',
    suggestFor: /low birth weight|low weight/i,
    text:
      'Continue Kangaroo Mother Care for as many hours a day as possible and keep the baby warm and covered. ' +
      'Only breast milk, fed often, including at night. Weigh the baby at every visit and visit again within 2 days. ' +
      'Call 108 if the baby feeds poorly, breathes fast, feels cold or is unusually sleepy.',
  },
  {
    id: 'jaundice-watch',
    title: 'Newborn jaundice watch',
    priority: 'ROUTINE',
    suggestFor: /yellow|jaundice/i,
    text:
      'Check the baby’s eyes, palms and soles every day in daylight. Keep breastfeeding often. ' +
      'Bring the baby to the hospital the same day if the palms or soles turn yellow, the baby feeds poorly or is very sleepy.',
  },
  {
    id: 'cord-infection',
    title: 'Cord care',
    priority: 'ROUTINE',
    suggestFor: /cord/i,
    text:
      'Keep the cord clean and dry; do not apply anything on it. ' +
      'Bring the baby to the PHC today if redness spreads around the cord, there is pus, or the baby has fever.',
  },
];

/** Templates whose trigger matches this patient's triage reasons, most urgent first. */
export function suggestTemplates(triageReasons: string[]): GuidanceTemplate[] {
  const text = triageReasons.join(' ');
  return GUIDANCE_TEMPLATES.filter((t) => t.suggestFor.test(text)).sort((a, b) =>
    a.priority === b.priority ? 0 : a.priority === 'URGENT' ? -1 : 1,
  );
}
