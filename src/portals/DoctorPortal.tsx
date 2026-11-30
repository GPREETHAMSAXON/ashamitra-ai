import { useState } from 'react';
import { useApp } from '../store/useApp';
import { latestPerPatient, type PatientView } from '../lib/selectors';
import type { TriageLevel } from '../domain/types';
import { TriageBadge } from '../components/TriageBadge';
import { GuidanceStatusBadge } from '../components/GuidanceStatusBadge';
import { GuidancePanel } from './doctor/GuidancePanel';
import type { Guidance } from '../doctor/types';
import { REGIONS } from '../data/regions';
import { formatInr, label } from '../lib/format';

const QUEUES: { level: TriageLevel; title: string; hint: string }[] = [
  { level: 'CRITICAL PRIORITY', title: 'Critical priority queue', hint: 'Intervene now. ASHA advised referral / 108.' },
  { level: 'HIGH RISK WATCH', title: 'High risk watch queue', hint: 'Review and send guidance this week.' },
  { level: 'NORMAL STABLE', title: 'Normal stable queue', hint: 'Routine 7-day visit cycle.' },
];

function Measure({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="font-medium">{value ?? '—'}</dd>
    </div>
  );
}

function PatientCard({ v, proofs, latest, onGuide }: { v: PatientView; proofs: number; latest: Guidance | null; onGuide: () => void }) {
  const m = v.medical;
  const i = m.infant;
  return (
    <article className="rounded-lg border border-surface-sunk bg-surface-raised p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">
            {m.motherName}
            {m.mother.age != null && <span className="font-normal text-ink-muted">, {m.mother.age} y</span>}
          </h3>
          <p className="font-mono text-xs text-ink-soft">
            RCH {m.rchId} · {m.village}
          </p>
          <p className="text-xs text-ink-muted">
            {m.visitDate} · {m.visitType}
            {m.visitDay != null && ` Day ${m.visitDay}`}
            {m.mother.pregnant && ' · Pregnant'}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <TriageBadge level={v.categorized.triage} />
          {proofs > 0 ? (
            <span className="badge bg-surface-sunk text-ink-soft">Visit proof: {proofs} form{proofs > 1 ? 's' : ''} locked</span>
          ) : (
            <span className="badge bg-watch-bg text-watch">No visit proof locked</span>
          )}
        </div>
      </header>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Measure label="Mother Hb" value={m.mother.hbGdl != null ? `${m.mother.hbGdl} g/dL` : null} />
        <Measure label="Mother temp" value={m.mother.tempF != null ? `${m.mother.tempF} °F` : null} />
        <Measure label="Fever / bleeding" value={`${m.mother.fever ? 'Fever' : 'No fever'} / ${m.mother.bleeding ? 'Bleeding' : 'No bleeding'}`} />
        <Measure label="Family income" value={formatInr(m.familyAnnualIncomeInr)} />
        {i && (
          <>
            <Measure label="Infant weight" value={i.weightKg != null ? `${i.weightKg} kg` : null} />
            <Measure label="Infant temp" value={i.tempF != null ? `${i.tempF} °F` : null} />
            <Measure label="Breathing" value={i.respRatePerMin != null ? `${i.respRatePerMin}/min` : null} />
            <Measure label="Cord / feeding" value={`${label(i.cord)} / ${label(i.breastfeeding)}`} />
          </>
        )}
      </dl>

      {m.mother.symptoms.length > 0 && (
        <p className="mt-2 text-sm">
          <span className="text-ink-muted">Reported symptoms: </span>
          {m.mother.symptoms.join(', ')}
        </p>
      )}
      <ul className="mt-2 list-disc pl-5 text-xs text-ink-soft">
        {v.categorized.triageReasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-surface-sunk pt-3">
        <span className="flex items-center gap-2 text-xs text-ink-muted">
          {latest ? (
            <>
              Last guidance {new Date(latest.createdAt).toLocaleDateString('en-IN')} <GuidanceStatusBadge g={latest} />
            </>
          ) : (
            'No guidance sent yet'
          )}
        </span>
        <button type="button" onClick={onGuide} className="rounded bg-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-dark">
          ✉ Medication &amp; guidance
        </button>
      </footer>
    </article>
  );
}

export function DoctorPortal() {
  const { medical, categorized, lockProofs, guidance } = useApp();
  const [village, setVillage] = useState<string>('All');
  const everyone = latestPerPatient(medical, categorized);
  const villages = ['All', ...REGIONS.map((r) => r.village).filter((v) => everyone.some((p) => p.medical.village === v))];
  const patients = village === 'All' ? everyone : everyone.filter((p) => p.medical.village === village);
  const [guiding, setGuiding] = useState<string | null>(null);
  const target = patients.find((p) => p.medical.recordId === guiding) ?? null;

  return (
    <div className="space-y-6">
      <aside className="rounded-lg border-l-4 border-teal bg-surface-raised p-4 text-sm text-ink-soft">
        <strong className="text-ink">Data rule:</strong> this portal reads the untampered <code>medical_records</code>{' '}
        table: exact measurements with full patient credentials, never compressed into scores.
      </aside>

      <nav className="flex flex-wrap gap-1.5" aria-label="Filter by village">
        {villages.map((v) => {
          const n = v === 'All' ? everyone.length : everyone.filter((p) => p.medical.village === v).length;
          const crit = (v === 'All' ? everyone : everyone.filter((p) => p.medical.village === v)).filter((p) => p.categorized.triage === 'CRITICAL PRIORITY').length;
          return (
            <button
              key={v}
              type="button"
              onClick={() => setVillage(v)}
              aria-pressed={village === v}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${village === v ? 'border-ink bg-ink text-surface' : 'border-ink/20 hover:bg-surface'}`}
            >
              {v} ({n}){crit > 0 && <span className={`ml-1 ${village === v ? 'text-critical-bg' : 'text-critical'}`}>· {crit} critical</span>}
            </button>
          );
        })}
      </nav>

      {QUEUES.map((q) => {
        const list = patients.filter((p) => p.categorized.triage === q.level);
        return (
          <section key={q.level}>
            <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
              {q.title} <span className="text-sm font-normal text-ink-muted">({list.length})</span>
            </h2>
            <p className="mb-2 text-xs text-ink-muted">{q.hint}</p>
            <div className="grid gap-3 lg:grid-cols-2">
              {list.length === 0 && <p className="text-sm text-ink-muted">No patients in this queue.</p>}
              {list.map((v) => (
                <PatientCard
                  key={v.medical.rchId}
                  v={v}
                  proofs={lockProofs.filter((p) => p.recordId === v.medical.recordId).length}
                  latest={guidance.find((g) => g.rchId === v.medical.rchId) ?? null}
                  onGuide={() => setGuiding(v.medical.recordId)}
                />
              ))}
            </div>
          </section>
        );
      })}

      {target && <GuidancePanel key={target.medical.recordId} record={target.medical} categorized={target.categorized} onClose={() => setGuiding(null)} />}
    </div>
  );
}
