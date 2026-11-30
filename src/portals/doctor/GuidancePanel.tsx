// ─────────────────────────────────────────────────────────────
// Pregnancy Medication Safety panel: the doctor writes care
// instructions and (optionally) medicines, reviews pregnancy-safety
// flags, signs, and sends to the ASHA worker.
// ─────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../store/useApp';
import type { CategorizedRecord, MedicalRecord } from '../../domain/types';
import { TriageBadge } from '../../components/TriageBadge';
import { checkMedication, SAFETY_DISCLAIMER } from '../../doctor/pregnancySafety';
import { GUIDANCE_TEMPLATES, suggestTemplates } from '../../doctor/templates';
import { contextFor, DEMO_DOCTOR, draftProblems, type GuidanceDraft } from '../../doctor/guidance';
import type { Guidance, GuidancePriority, MedicationLine } from '../../doctor/types';
import { GuidanceStatusBadge } from '../../components/GuidanceStatusBadge';

const emptyLine = (): MedicationLine => ({ drug: '', dose: '', frequency: '', duration: '', notes: '' });

interface Props {
  record: MedicalRecord;
  categorized: CategorizedRecord;
  onClose: () => void;
}

export function GuidancePanel({ record, categorized, onClose }: Props) {
  const { sendGuidance, online, guidance } = useApp();
  const suggested = useMemo(() => suggestTemplates(categorized.triageReasons), [categorized.triageReasons]);
  const first = suggested[0] ?? null;

  const [templateId, setTemplateId] = useState<string | null>(first?.id ?? null);
  const [priority, setPriority] = useState<GuidancePriority>(first?.priority ?? (categorized.triage === 'CRITICAL PRIORITY' ? 'URGENT' : 'ROUTINE'));
  const [instructions, setInstructions] = useState(first?.text ?? '');
  const [meds, setMeds] = useState<MedicationLine[]>([]);
  const [gestation, setGestation] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [doctor, setDoctor] = useState(DEMO_DOCTOR);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Guidance | null>(null);

  const gestationWeeks = gestation.trim() === '' ? null : Number(gestation);
  const ctx = contextFor(record, gestationWeeks);
  const perLine = meds.map((m) => checkMedication(m, ctx));
  const warnings = perLine.flat();
  const draft: GuidanceDraft = { priority, templateId, instructions, medications: meds, gestationWeeks, acknowledged, doctor };
  const problems = draftProblems(draft, warnings);
  const history = guidance.filter((g) => g.rchId === record.rchId);

  // A changed prescription needs a fresh acknowledgement.
  const warningKey = warnings.map((w) => `${w.matched}:${w.severity}`).join('|');
  useEffect(() => setAcknowledged(false), [warningKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const applyTemplate = (id: string) => {
    const t = GUIDANCE_TEMPLATES.find((x) => x.id === id)!;
    setTemplateId(id);
    setInstructions(t.text);
    setPriority(t.priority);
  };

  const updateMed = (i: number, patch: Partial<MedicationLine>) => setMeds((prev) => prev.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  async function onSend() {
    setSending(true);
    setError(null);
    try {
      setSent(await sendGuidance(draft, record));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  }

  const input = 'w-full rounded border border-ink/20 px-2 py-1.5 text-sm';

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-ink/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pregnancy medication safety panel for ${record.motherName}`}
        className="my-6 w-full max-w-4xl rounded-lg bg-surface-raised p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-surface-sunk pb-3">
          <div>
            <p className="text-xs font-semibold uppercase text-teal-dark">Pregnancy medication safety panel</p>
            <h3 className="text-lg font-semibold">
              {record.motherName}
              {record.mother.age != null && <span className="font-normal text-ink-muted">, {record.mother.age} y</span>}
            </h3>
            <p className="font-mono text-xs text-ink-soft">
              RCH {record.rchId} · {record.village} · {record.visitDate} · {record.visitType}
              {record.visitDay != null && ` Day ${record.visitDay}`}
            </p>
            <ul className="mt-1 text-xs text-ink-muted">
              {categorized.triageReasons.map((r) => (
                <li key={r}>• {r}</li>
              ))}
            </ul>
          </div>
          <div className="flex items-center gap-2">
            <TriageBadge level={categorized.triage} />
            <button type="button" onClick={onClose} autoFocus className="rounded border border-ink/20 px-3 py-1 text-xs font-semibold hover:bg-surface">
              Close
            </button>
          </div>
        </div>

        {sent ? (
          <div className="space-y-3" role="status">
            <p className="text-lg font-semibold text-stable">✓ Guidance signed</p>
            <p className="text-sm">
              {sent.status === 'QUEUED'
                ? 'Offline: the message is saved on this device and queued. It is delivered to the ASHA inbox as soon as the app is switched to Online.'
                : 'Delivered to the ASHA worker’s inbox.'}
            </p>
            <p className="text-xs text-ink-soft">
              Signature digest (SHA-256): <span className="break-all font-mono">{sent.digest}</span>
            </p>
            <div className="flex gap-2">
              <GuidanceStatusBadge g={sent} />
              <button type="button" onClick={onClose} className="rounded bg-ink px-4 py-2 text-sm font-semibold text-surface">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr),minmax(0,2fr)]">
            <div className="space-y-4">
              {/* Context */}
              <section className="rounded bg-surface p-3 text-sm">
                {record.mother.pregnant ? (
                  <label className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">Pregnant · gestational age</span>
                    <input
                      type="number"
                      min={4}
                      max={42}
                      value={gestation}
                      onChange={(e) => setGestation(e.target.value)}
                      className="w-20 rounded border border-ink/20 px-2 py-1"
                      aria-label="Gestational age in weeks"
                    />
                    <span className="text-xs text-ink-muted">weeks (leave blank if unknown: checks assume the strictest case)</span>
                  </label>
                ) : (
                  <p>
                    <span className="font-semibold">Postnatal · breastfeeding.</span>{' '}
                    <span className="text-ink-muted">Lactation checks are applied to every medicine.</span>
                  </p>
                )}
              </section>

              {/* Templates */}
              <section>
                <p className="mb-1 text-xs font-semibold uppercase text-ink-muted">Care instruction templates</p>
                <div className="flex flex-wrap gap-1.5">
                  {[...suggested, ...GUIDANCE_TEMPLATES.filter((t) => !suggested.includes(t))].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => applyTemplate(t.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        templateId === t.id ? 'border-teal bg-teal text-white' : 'border-ink/20 hover:bg-surface'
                      }`}
                    >
                      {suggested.includes(t) && '★ '}
                      {t.title}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-ink-muted">★ suggested from this patient’s triage findings</p>
              </section>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase text-ink-muted">Instructions for the ASHA worker</span>
                <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={5} className={input} />
              </label>

              <label className="flex items-center gap-2 text-sm">
                <span className="font-semibold">Priority</span>
                <select value={priority} onChange={(e) => setPriority(e.target.value as GuidancePriority)} className="rounded border border-ink/20 px-2 py-1">
                  <option value="URGENT">URGENT</option>
                  <option value="ROUTINE">ROUTINE</option>
                </select>
              </label>

              {/* Medicines */}
              <section aria-label="Medicines">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase text-ink-muted">Medicines (prescribed by the doctor only)</p>
                  <button type="button" onClick={() => setMeds((m) => [...m, emptyLine()])} className="rounded border border-ink/20 px-2 py-1 text-xs font-semibold hover:bg-surface">
                    + Add medicine
                  </button>
                </div>
                {meds.length === 0 && <p className="text-xs text-ink-muted">No medicines. Care instructions only.</p>}
                <div className="space-y-2">
                  {meds.map((m, i) => (
                    <div key={i} className="rounded border border-surface-sunk p-2">
                      <div className="grid gap-2 sm:grid-cols-[2fr,1fr,1fr,1fr,auto]">
                        <input className={input} placeholder="Medicine (generic name)" value={m.drug} onChange={(e) => updateMed(i, { drug: e.target.value })} aria-label={`Medicine ${i + 1} name`} />
                        <input className={input} placeholder="Dose" value={m.dose} onChange={(e) => updateMed(i, { dose: e.target.value })} aria-label={`Medicine ${i + 1} dose`} />
                        <input className={input} placeholder="Frequency" value={m.frequency} onChange={(e) => updateMed(i, { frequency: e.target.value })} aria-label={`Medicine ${i + 1} frequency`} />
                        <input className={input} placeholder="Duration" value={m.duration} onChange={(e) => updateMed(i, { duration: e.target.value })} aria-label={`Medicine ${i + 1} duration`} />
                        <button type="button" onClick={() => setMeds((prev) => prev.filter((_, j) => j !== i))} className="rounded px-2 text-xs text-critical hover:bg-critical-bg" aria-label={`Remove medicine ${i + 1}`}>
                          Remove
                        </button>
                      </div>
                      <input className={`${input} mt-2`} placeholder="Notes for the family (optional, e.g. after food)" value={m.notes ?? ''} onChange={(e) => updateMed(i, { notes: e.target.value })} aria-label={`Medicine ${i + 1} notes`} />
                      {perLine[i].map((w) => (
                        <p key={w.matched + w.severity} className={`mt-2 rounded p-2 text-xs ${w.severity === 'AVOID' ? 'bg-critical-bg text-critical' : 'bg-watch-bg text-watch'}`} role="alert">
                          <strong>{w.severity === 'AVOID' ? 'AVOID' : 'CAUTION'}: {w.matched}.</strong> {w.reason}
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <aside className="space-y-3">
              <section className="rounded border border-surface-sunk p-3 text-sm">
                <p className="mb-2 text-xs font-semibold uppercase text-ink-muted">Safety review</p>
                {meds.every((m) => !m.drug.trim()) ? (
                  <p className="text-ink-soft">No medicines added: care instructions only.</p>
                ) : warnings.length === 0 ? (
                  <p className="text-stable">✓ No pregnancy or lactation flags for the medicines listed.</p>
                ) : (
                  <label className="flex items-start gap-2">
                    <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-1" />
                    <span>
                      I have reviewed {warnings.length} flag{warnings.length > 1 ? 's' : ''} and confirm this prescription for this
                      patient.
                    </span>
                  </label>
                )}
                <p className="mt-2 text-xs text-ink-muted">{SAFETY_DISCLAIMER}</p>
              </section>

              <section className="space-y-2 rounded border border-surface-sunk p-3 text-sm">
                <p className="text-xs font-semibold uppercase text-ink-muted">Signed by</p>
                <input className={input} value={doctor.name} onChange={(e) => setDoctor({ ...doctor, name: e.target.value })} aria-label="Doctor name" />
                <input className={input} value={doctor.registration} onChange={(e) => setDoctor({ ...doctor, registration: e.target.value })} aria-label="Registration number" />
                <input className={input} value={doctor.facility} onChange={(e) => setDoctor({ ...doctor, facility: e.target.value })} aria-label="Facility" />
              </section>

              {problems.length > 0 && (
                <ul className="space-y-1 text-xs text-critical">
                  {problems.map((p) => (
                    <li key={p}>✗ {p}</li>
                  ))}
                </ul>
              )}
              {error && <p className="rounded bg-critical-bg p-2 text-xs text-critical">{error}</p>}

              <button
                type="button"
                onClick={() => void onSend()}
                disabled={problems.length > 0 || sending}
                className="w-full rounded bg-ink px-4 py-3 text-sm font-semibold text-surface hover:bg-ink-soft disabled:opacity-50"
              >
                {sending ? 'Signing…' : online ? 'Sign and send to ASHA worker' : 'Sign and queue (offline)'}
              </button>
              <p className="text-xs text-ink-muted">
                {online ? 'Online: delivered to the ASHA inbox immediately.' : 'Offline: saved on this device and delivered when switched to Online.'}
              </p>

              {history.length > 0 && (
                <section className="rounded border border-surface-sunk p-3">
                  <p className="mb-2 text-xs font-semibold uppercase text-ink-muted">Earlier guidance for this mother</p>
                  <ul className="space-y-2 text-xs">
                    {history.map((g) => (
                      <li key={g.id} className="flex items-center justify-between gap-2">
                        <span>
                          {new Date(g.createdAt).toLocaleDateString('en-IN')} · {g.priority} · {g.medications.length} medicine{g.medications.length === 1 ? '' : 's'}
                        </span>
                        <GuidanceStatusBadge g={g} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
