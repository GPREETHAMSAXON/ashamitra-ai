// ─────────────────────────────────────────────────────────────
// Pregnancy medication safety check — DECISION SUPPORT ONLY.
// A short reference list of medicines widely documented as unsafe
// or needing caution in pregnancy. It is not exhaustive and does
// not replace the prescriber's judgement or current national /
// manufacturer guidance. A flag never blocks the doctor; it must
// be acknowledged before the guidance is signed.
// ─────────────────────────────────────────────────────────────

import type { MedicationLine, SafetyWarning } from './types';

export interface SafetyContext {
  pregnant: boolean;
  /** Completed weeks of gestation if known. */
  gestationWeeks: number | null;
  breastfeeding: boolean;
}

interface Rule {
  names: string[];
  severity: 'AVOID' | 'CAUTION';
  reason: string;
  /** Only applies from this gestational week (if gestation is known). */
  fromWeek?: number;
}

const PREGNANCY_RULES: Rule[] = [
  {
    // Generic names first, then common Indian brand names of the same drugs.
    names: ['ibuprofen', 'diclofenac', 'naproxen', 'aceclofenac', 'mefenamic acid', 'ketorolac', 'indomethacin', 'piroxicam', 'nsaid', 'brufen', 'combiflam', 'voveran', 'meftal'],
    severity: 'AVOID',
    reason: 'NSAIDs from 20 weeks can reduce amniotic fluid and, late in pregnancy, close the fetal ductus arteriosus.',
    fromWeek: 20,
  },
  {
    names: ['aspirin', 'ecosprin', 'disprin'],
    severity: 'CAUTION',
    reason: 'Analgesic-dose aspirin is avoided in pregnancy; low-dose aspirin is used only on specific obstetric indication.',
  },
  {
    names: ['doxycycline', 'tetracycline', 'minocycline'],
    severity: 'AVOID',
    reason: 'Tetracyclines affect fetal teeth and bone development.',
  },
  {
    names: ['enalapril', 'lisinopril', 'ramipril', 'captopril', 'losartan', 'telmisartan', 'olmesartan', 'valsartan'],
    severity: 'AVOID',
    reason: 'ACE inhibitors and ARBs can cause fetal kidney damage; pregnancy-compatible antihypertensives are preferred.',
  },
  { names: ['warfarin'], severity: 'AVOID', reason: 'Warfarin can cause fetal embryopathy and bleeding.' },
  { names: ['isotretinoin', 'acitretin'], severity: 'AVOID', reason: 'Retinoids are strongly teratogenic.' },
  { names: ['valproate', 'sodium valproate', 'valproic acid'], severity: 'AVOID', reason: 'Valproate carries a high risk of neural tube and developmental defects.' },
  { names: ['methotrexate'], severity: 'AVOID', reason: 'Methotrexate is teratogenic and can cause pregnancy loss.' },
  { names: ['misoprostol'], severity: 'AVOID', reason: 'Misoprostol causes uterine contractions; use only for specific obstetric indications.' },
  { names: ['atorvastatin', 'rosuvastatin', 'simvastatin', 'statin'], severity: 'AVOID', reason: 'Statins are generally stopped during pregnancy.' },
  { names: ['ciprofloxacin', 'levofloxacin', 'ofloxacin', 'norfloxacin'], severity: 'CAUTION', reason: 'Fluoroquinolones are generally avoided when safer antibiotics are available.' },
  { names: ['tramadol', 'codeine'], severity: 'CAUTION', reason: 'Opioids carry neonatal withdrawal and respiratory risks, especially near term.' },
  { names: ['carbimazole', 'methimazole'], severity: 'CAUTION', reason: 'Associated with embryopathy in the first trimester; specialist choice of antithyroid drug needed.' },
];

const LACTATION_RULES: Rule[] = [
  { names: ['codeine', 'tramadol'], severity: 'AVOID', reason: 'Opioids can pass into breast milk and cause sedation or breathing problems in the baby.' },
  { names: ['methotrexate'], severity: 'AVOID', reason: 'Not compatible with breastfeeding.' },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();

function matchRule(drug: string, rule: Rule): string | null {
  const d = ` ${norm(drug)} `;
  return rule.names.find((n) => d.includes(` ${n} `)) ?? null;
}

export function checkMedication(line: MedicationLine, ctx: SafetyContext): SafetyWarning[] {
  if (!line.drug.trim()) return [];
  const out: SafetyWarning[] = [];
  if (ctx.pregnant) {
    for (const rule of PREGNANCY_RULES) {
      const matched = matchRule(line.drug, rule);
      if (!matched) continue;
      if (rule.fromWeek != null && ctx.gestationWeeks != null && ctx.gestationWeeks < rule.fromWeek) {
        out.push({ drug: line.drug, matched, severity: 'CAUTION', reason: `${rule.reason} Currently ${ctx.gestationWeeks} weeks; reassess before week ${rule.fromWeek}.` });
      } else {
        out.push({ drug: line.drug, matched, severity: rule.severity, reason: rule.reason });
      }
    }
  }
  if (ctx.breastfeeding) {
    for (const rule of LACTATION_RULES) {
      const matched = matchRule(line.drug, rule);
      if (matched) out.push({ drug: line.drug, matched, severity: rule.severity, reason: `Breastfeeding: ${rule.reason}` });
    }
  }
  return out;
}

export function checkAll(lines: MedicationLine[], ctx: SafetyContext): SafetyWarning[] {
  return lines.flatMap((l) => checkMedication(l, ctx));
}

export const SAFETY_DISCLAIMER =
  'Reference check for common medicines only. Not exhaustive; it does not replace clinical judgement or current national and manufacturer guidance.';
