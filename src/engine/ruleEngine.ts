// ─────────────────────────────────────────────────────────────
// RuleEngine v0 — deterministic stand-in for OS1.
// Same contract: clarified transcript + typed questions in, one
// answer per question out, all questions evaluated in parallel.
// Confidence comes from how the value was found (exact pattern,
// negation scope, gazetteer, fallback) and is capped at 0.98.
// Swap for OS1Engine without touching the UI.
// ─────────────────────────────────────────────────────────────

import type { VisitType } from '../domain/types';
import {
  capConfidence,
  type ExtractionEngine,
  type ExtractionRequest,
  type ExtractionResult,
  type FieldAnswer,
  type TypedQuestion,
} from './contract';

type Value = string | number | boolean | null;
interface Hit {
  value: Value;
  confidence: number;
  evidence?: string;
}
type Extractor = (text: string) => Hit | null;

const KNOWN_VILLAGES = ['Yellapalem', 'Guntur', 'Kadapa', 'Warangal', 'Nellore', 'Tenali', 'Ponnur', 'Bapatla'];
const NEGATION = /\b(no|not|without|denies|nil|ledu|nahi|nahin)\b/i;
const NAME_STOPWORDS = new Set(['The', 'Today', 'Mother', 'Baby', 'Her', 'His', 'She', 'He', 'Family', 'Emergency']);
const SYMPTOM_LEXICON = [
  'vomiting blood', 'severe weakness', 'severe headache', 'blurred vision', 'convulsions', 'fits',
  'severe abdominal pain', 'swelling of face', 'swelling', 'dizziness', 'breathlessness', 'bleeding',
  'fever', 'no fetal movement', 'water broke', 'unconscious', 'low hemoglobin',
];

/** Sentences/clauses (split on . ; and "but"), keeping decimals intact. */
function clauses(text: string): string[] {
  return text
    .split(/(?<!\d)\.(?!\d)|;|\bbut\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function numberNear(text: string, keyword: RegExp, unit = ''): Hit | null {
  const re = new RegExp(`${keyword.source}[^.\\d]{0,30}?(\\d+(?:\\.\\d+)?)\\s*${unit}`, 'i');
  const m = text.match(re);
  if (!m) return null;
  const hedged = /\b(about|around|approx(?:imately)?|maybe)\b/i.test(m[0]);
  return { value: Number(m[1]), confidence: hedged ? 0.96 : 0.97, evidence: m[0].trim() };
}

/** true/false for a finding, using negation in the same clause. */
function finding(text: string, term: RegExp): Hit | null {
  for (const c of clauses(text)) {
    if (!term.test(c)) continue;
    const negated = NEGATION.test(c);
    return { value: !negated, confidence: 0.9, evidence: c };
  }
  return null;
}

function enumFromClause(text: string, subject: RegExp, rules: [RegExp, string][], conf = 0.92): Hit | null {
  for (const c of clauses(text)) {
    if (!subject.test(c)) continue;
    for (const [re, label] of rules) if (re.test(c)) return { value: label, confidence: conf, evidence: c };
    return { value: null, confidence: 0.3, evidence: c };
  }
  return null;
}

const EXTRACTORS: Record<string, Extractor> = {
  rch_id: (t) => {
    const m = t.match(/\bRCH\b[^.\d]{0,15}(\d{4,12})/i);
    if (!m) return null;
    const ok = m[1].length === 4 || m[1].length === 12;
    return { value: m[1], confidence: ok ? 0.98 : 0.6, evidence: m[0] };
  },
  mother_name: (t) => {
    // Case-sensitive on the name itself: "mother Sujatha" yes, "mother nutritional" no.
    const patterns = [/\b([A-Z][a-z]{2,})(?:'s)?\s+(?:house|home)\b/, /\b[Mm]other\s+([A-Z][a-z]{2,})\b/];
    for (const re of patterns) {
      const m = t.match(re);
      if (m && !NAME_STOPWORDS.has(m[1])) return { value: m[1], confidence: 0.97, evidence: m[0] };
    }
    return null;
  },
  village: (t) => {
    const known = KNOWN_VILLAGES.find((v) => new RegExp(`\\b${v}\\b`, 'i').test(t));
    if (known) return { value: known, confidence: 0.97, evidence: known };
    const m = t.match(/\bin\s+([A-Z][a-z]{3,})\b/);
    return m ? { value: m[1], confidence: 0.7, evidence: m[0] } : null;
  },
  visit_day: (t) => {
    const m = t.match(/\bDay\s*(\d{1,2})\b/i);
    return m ? { value: Number(m[1]), confidence: 0.96, evidence: m[0] } : null;
  },
  infant_weight_kg: (t) => numberNear(t, /\bweight/, 'kg'),
  infant_temp_f: (t) => {
    const h = numberNear(t, /\b(?:temperature|temp)\b/);
    return h && { ...h, confidence: h.confidence - 0.02 };
  },
  mother_temp_f: (t) => numberNear(t, /\b(?:temperature|temp)\b/),
  infant_resp_rate: (t) => {
    const h = numberNear(t, /\b(?:breathing|respiratory|respiration)\b/);
    return h && { ...h, confidence: 0.95 };
  },
  cord_status: (t) =>
    enumFromClause(t, /\bcord\b/i, [
      [/\b(red|pus|smell|discharge|swollen)\b/i, 'red_or_pus'],
      [/\b(moist|wet|oozing)\b/i, 'moist'],
      [/\bdry\b/i, 'dry'],
    ]),
  breastfeeding: (t) =>
    enumFromClause(t, /\b(breastfeed\w*|feeding)\b/i, [
      [/\bnot (?:breast)?feeding\b|\brefus/i, 'not_feeding'],
      [/\b(poor|weak|less|difficult)\b/i, 'poor'],
      [/\b(well|good|properly|fine)\b/i, 'well'],
    ]),
  jaundice: (t) =>
    enumFromClause(
      t,
      /\b(yellow|jaundice)\b/i,
      [
        [/\b(no|not|normal)\b/i, 'none'],
        [/\byellow|jaundice\b/i, 'yellow_observed'],
      ],
      0.9,
    ),
  kmc_demonstrated: (t) => {
    const m = t.match(/\b(Kangaroo Mother Care|KMC)\b/i);
    return m ? { value: true, confidence: 0.97, evidence: m[0] } : null;
  },
  mother_hb: (t) => {
    const h = numberNear(t, /\b(?:Hb|hemoglobin|haemoglobin)\b/i);
    return h && { ...h, confidence: 0.94 };
  },
  mother_fever: (t) => finding(t, /\bfever\b/i),
  mother_bleeding: (t) => finding(t, /\bbleeding\b/i),
  family_income_inr: (t) => {
    const m = t.match(/\bincome\b[^.\d]{0,40}?([\d,]{3,})/i);
    return m ? { value: Number(m[1].replace(/,/g, '')), confidence: 0.93, evidence: m[0] } : null;
  },
  ors_packets: (t) => {
    const m = t.match(/\b(\d{1,2})\s+ORS\b/);
    return m ? { value: Number(m[1]), confidence: 0.97, evidence: m[0] } : null;
  },
  ifa_tablets: (t) => {
    const m = t.match(/\b(\d{1,3})\s+IFA\b/);
    return m ? { value: Number(m[1]), confidence: 0.97, evidence: m[0] } : null;
  },
  mother_age: (t) => {
    const m = t.match(/\bage\s*(\d{2})\b|\b(\d{2})\s*(?:years|yrs)\b/i);
    return m ? { value: Number(m[1] ?? m[2]), confidence: 0.95, evidence: m[0] } : null;
  },
  pregnant: (t) => {
    if (/\bpregnan\w*/i.test(t)) return { value: true, confidence: 0.95, evidence: t.match(/\b\w*\s?pregnan\w*/i)![0] };
    if (/\b(delivered|postnatal|post-natal|HBNC)\b/i.test(t)) return { value: false, confidence: 0.9 };
    return null;
  },
  symptoms: (t) => {
    const found: string[] = [];
    for (const c of clauses(t)) {
      if (NEGATION.test(c)) continue;
      for (const s of SYMPTOM_LEXICON) {
        if (new RegExp(`\\b${s}\\b`, 'i').test(c) && !found.some((f) => f.includes(s))) found.push(s);
      }
    }
    if (/\bhemoglobin (?:is |are )?low\b|\blow hemoglobin\b|\bhemoglobin are low\b/i.test(t) && !found.includes('low hemoglobin'))
      found.push('low hemoglobin (reported, not measured)');
    return found.length ? { value: found.join(', '), confidence: 0.9, evidence: found.join(', ') } : null;
  },
};

function inRange(q: TypedQuestion, v: Value): boolean {
  if (q.type !== 'number' || typeof v !== 'number' || !q.range) return true;
  return v >= q.range[0] && v <= q.range[1];
}

function answer(q: TypedQuestion, text: string): FieldAnswer {
  const hit = EXTRACTORS[q.id]?.(text) ?? null;
  if (!hit || hit.value == null) {
    return { id: q.id, value: null, confidence: 0, evidence: hit?.evidence, source: 'engine' };
  }
  const conf = inRange(q, hit.value) ? hit.confidence : 0.35;
  const out: FieldAnswer = { id: q.id, value: hit.value, confidence: capConfidence(conf), evidence: hit.evidence, source: 'engine' };
  if (q.type === 'enum' && q.options) {
    const rest = (1 - out.confidence) / Math.max(1, q.options.length - 1);
    out.distribution = q.options.map((label) => ({
      label,
      p: Math.round((label === hit.value ? out.confidence : rest) * 100) / 100,
    }));
  }
  return out;
}

/** Visit type from the clarified transcript. */
export function classifyVisit(text: string): VisitType {
  if (/\b(emergency|urgent|escalat\w*)\b/i.test(text)) return 'EMERGENCY';
  if (/\b(HBNC|baby|infant|newborn|umbilical|breastfeed\w*)\b/i.test(text)) return 'HBNC';
  return 'ANC';
}

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class RuleEngine implements ExtractionEngine {
  readonly name = 'RuleEngine';
  readonly version = '0.1.0';

  async extract(req: ExtractionRequest): Promise<ExtractionResult> {
    const t0 = nowMs();
    const answers = await Promise.all(req.questions.map(async (q) => answer(q, req.state.transcript)));
    return { answers, latencyMs: nowMs() - t0, engine: { name: this.name, version: this.version } };
  }
}
