// ─────────────────────────────────────────────────────────────
// Seed records were written from paper registers, not spoken. To give
// the data operator real per-field probabilities for them, we write the
// register values out as a field-report sentence and run it through the
// same Stage 2 RuleEngine a voice visit uses.
// ─────────────────────────────────────────────────────────────

import type { MedicalRecord } from '../domain/types';
import { HBNC_VISIT_QUESTIONS, MATERNAL_QUESTIONS } from '../engine/schema';
import { RuleEngine } from '../engine/ruleEngine';
import type { ExtractionResult } from '../engine/contract';

const CORD_TEXT = { dry: 'Umbilical cord is dry', moist: 'Umbilical cord is moist', red_or_pus: 'Umbilical cord is red with pus' };
const BF_TEXT = { well: 'Breastfeeding is well', poor: 'Breastfeeding is poor', not_feeding: 'Baby is not feeding' };

export function recordToTranscript(r: MedicalRecord): string {
  const alias = r.rchId.slice(-4);
  const s: string[] = [`I visited ${r.motherName}'s house, which is RCH ${alias}, in ${r.village}.`];
  const m = r.mother;
  if (r.visitType === 'HBNC' && r.infant) {
    const i = r.infant;
    s.push(`Today is baby's Day ${r.visitDay} HBNC visit.`);
    if (i.weightKg != null) s.push(`Weight is ${i.weightKg} kg.`);
    if (i.tempF != null) s.push(`Temperature is ${i.tempF} °F.`);
    if (i.respRatePerMin != null) s.push(`Breathing rate is ${i.respRatePerMin} per minute.`);
    if (i.cord) s.push(`${CORD_TEXT[i.cord]}.`);
    if (i.breastfeeding) s.push(`${BF_TEXT[i.breastfeeding]}.`);
    if (i.jaundice) s.push(i.jaundice === 'none' ? 'Eyes and palms are normal, no yellow.' : 'Eyes and palms look yellow.');
    if (r.careGiven.some((c) => /kangaroo/i.test(c))) s.push('I demonstrated Kangaroo Mother Care.');
    s.push(`Mother ${r.motherName} has ${m.fever ? 'fever' : 'no fever'}, ${m.bleeding ? 'bleeding' : 'no bleeding'}.`);
  } else {
    if (m.age != null) s.push(`Age ${m.age}.`);
    if (m.pregnant) s.push('She is pregnant.');
    if (m.symptoms.length) s.push(`She reported ${m.symptoms.join(', ')}.`);
    if (m.tempF != null) s.push(`Temperature is ${m.tempF} °F.`);
  }
  if (m.hbGdl != null) s.push(`Her Hb is ${m.hbGdl}.`);
  if (r.familyAnnualIncomeInr != null) s.push(`Family annual income is INR ${r.familyAnnualIncomeInr}.`);
  const kit: string[] = [];
  if (r.kit.orsPackets) kit.push(`${r.kit.orsPackets} ORS packets`);
  if (r.kit.ifaTablets) kit.push(`${r.kit.ifaTablets} IFA tablets`);
  if (kit.length) s.push(`I gave ${kit.join(' and ')} from my kit.`);
  return s.join(' ');
}

const engine = new RuleEngine();

export async function extractFromRecord(r: MedicalRecord): Promise<{ transcript: string; result: ExtractionResult }> {
  const transcript = recordToTranscript(r);
  const result = await engine.extract({
    state: { transcript, language: 'en-IN', visitDate: r.visitDate },
    questions: r.visitType === 'HBNC' ? HBNC_VISIT_QUESTIONS : MATERNAL_QUESTIONS,
  });
  return { transcript, result };
}
