import type { FieldAnswer, TypedQuestion } from '../../engine/contract';
import type { CategorizedRecord, MedicalRecord } from '../../domain/types';
import { CONFIDENCE } from '../../domain/thresholds';
import { categorizedValue, rawValue } from './gridFormat';

interface Props {
  rows: { label: string; fields: string[] }[];
  questions: TypedQuestion[];
  answers: FieldAnswer[];
  record: MedicalRecord;
  categorized: CategorizedRecord;
  latencyMs: number;
  engine: string;
  fallbackReason?: string;
}

function ConfidenceBar({ p }: { p: number }) {
  const level = p === 0 ? 'missing' : p < CONFIDENCE.followUpBelow ? 'low' : 'ok';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded bg-surface-sunk" aria-hidden>
        <div
          className={`h-full ${level === 'ok' ? 'bg-teal' : level === 'low' ? 'bg-watch' : 'bg-critical'}`}
          style={{ width: `${Math.round(p * 100)}%` }}
        />
      </div>
      <span className="font-mono text-xs">{p.toFixed(2)}</span>
    </div>
  );
}

export function ExtractionGrid({ rows, questions, answers, record, categorized, latencyMs, engine, fallbackReason }: Props) {
  const byId = new Map(answers.map((a) => [a.id, a]));
  const qById = new Map(questions.map((q) => [q.id, q]));

  return (
    <section className="rounded-lg border border-surface-sunk bg-surface-raised p-4" aria-label="Stage 2 parallel extraction grid">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Stage 2 · Parallel extraction grid</h3>
        <span className="text-xs text-ink-muted">
          {questions.length} typed questions in parallel · {latencyMs.toFixed(1)} ms · {engine}
        </span>
      </header>
      {fallbackReason && (
        <p className="mb-2 rounded bg-watch-bg p-2 text-xs text-watch">
          OS1 unavailable ({fallbackReason}); RuleEngine answered instead.
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-sunk text-xs uppercase text-ink-soft">
            <tr>
              <th className="p-2">Field</th>
              <th className="p-2">Medical record (raw)</th>
              <th className="p-2">Categorized record</th>
              <th className="p-2">Probability</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const fieldAnswers = row.fields.map((f) => ({ q: qById.get(f), a: byId.get(f) })).filter((x) => x.q);
              const missingMandatory = fieldAnswers.some(({ q, a }) => q!.mandatory && (a?.value == null));
              const present = fieldAnswers.filter(({ a }) => a?.value != null);
              const p = missingMandatory ? 0 : present.length ? Math.min(...present.map(({ a }) => a!.confidence)) : 0;
              const confirmed = fieldAnswers.some(({ a }) => a?.source === 'asha');
              const raw = present.map(({ q, a }) => rawValue(q!.id, a!.value)).join(' · ');

              return (
                <tr key={row.label} className={`border-t border-surface-sunk align-top ${missingMandatory ? 'bg-critical-bg/50' : ''}`}>
                  <td className="p-2 font-mono text-xs">{row.label}</td>
                  <td className="p-2">
                    {missingMandatory ? (
                      <span className="font-semibold text-critical">MISSING MANDATORY FIELD → Stage 3 follow-up</span>
                    ) : raw ? (
                      raw
                    ) : (
                      <span className="text-ink-muted">Not stated (optional)</span>
                    )}
                    {confirmed && <span className="badge ml-2 bg-teal-light text-teal-dark">Confirmed by ASHA</span>}
                  </td>
                  <td className="p-2 text-ink-soft">{missingMandatory ? '—' : categorizedValue(row.label, categorized, record)}</td>
                  <td className="p-2">
                    <ConfidenceBar p={p} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Probabilities are capped at {CONFIDENCE.max.toFixed(2)}; anything missing or below{' '}
        {CONFIDENCE.followUpBelow.toFixed(2)} on a mandatory field triggers a spoken follow-up.
      </p>
    </section>
  );
}
