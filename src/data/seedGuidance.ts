// Two example doctor messages so the ASHA inbox and the doctor's
// "guidance sent" badges are populated on first launch.

import type { MedicalRecord } from '../domain/types';
import { DEMO_DOCTOR, signGuidance } from '../doctor/guidance';
import { GUIDANCE_TEMPLATES } from '../doctor/templates';
import type { Guidance } from '../doctor/types';

const text = (id: string) => GUIDANCE_TEMPLATES.find((t) => t.id === id)!.text;

export async function buildSeedGuidance(records: MedicalRecord[]): Promise<Guidance[]> {
  const byAlias = (a: string) => records.find((r) => r.source === 'seed' && r.rchId.endsWith(a));
  const out: Guidance[] = [];

  const swapna = byAlias('4097');
  if (swapna) {
    const g = await signGuidance(
      {
        priority: 'URGENT',
        templateId: 'anaemia-followup',
        instructions: `${text('anaemia-followup')} Hb 6.8 is severe: make sure she attended the PHC referral.`,
        medications: [],
        gestationWeeks: 24,
        acknowledged: false,
        doctor: DEMO_DOCTOR,
      },
      swapna,
      { online: true, now: '2026-11-26T15:30:00+05:30', id: 'seed-gd-4097' },
    );
    out.push({ ...g, status: 'DONE', readAt: '2026-11-26T17:05:00+05:30', doneAt: '2026-11-27T09:40:00+05:30' });
  }

  const lakshmi = byAlias('4098');
  if (lakshmi) {
    out.push(
      await signGuidance(
        {
          priority: 'URGENT',
          templateId: 'urgent-referral',
          instructions: text('urgent-referral'),
          medications: [],
          gestationWeeks: null,
          acknowledged: false,
          doctor: DEMO_DOCTOR,
        },
        lakshmi,
        { online: true, now: '2026-11-28T11:15:00+05:30', id: 'seed-gd-4098' },
      ),
    );
  }
  return out;
}
