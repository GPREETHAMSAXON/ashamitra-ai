// ─────────────────────────────────────────────────────────────
// Sub-view 3B: Data Entry Operator workspace.
// Operators no longer retype paper registers. They compare the
// family-signed Manual Record (Safe Digital Lock) with the
// AI-extracted Digital Record and verify the visit row.
// ─────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../store/useApp';
import { getExtraction } from '../../db/repo';
import type { ExtractionRow } from '../../db/rows';
import { proofsForRecord } from '../../db/vectorStore';
import { BOX_LABELS, FORM_TYPE_LABEL, type LockedProof } from '../../lock/types';
import { HBNC_VISIT_QUESTIONS, MATERNAL_QUESTIONS } from '../../engine/schema';
import { CONFIDENCE } from '../../domain/thresholds';
import { rchAlias, type MedicalRecord } from '../../domain/types';
import { rawValue } from '../asha/gridFormat';
import { BoxOverlay } from '../asha/BoxOverlay';
import { ASHA_HOME_AREA } from '../../data/regions';

type Filter = 'AWAITING' | 'VERIFIED' | 'MISMATCH' | 'ALL';

/** Crop of one detected region, rendered by pointing an SVG viewBox at it. */
function Crop({ proof, labelId }: { proof: LockedProof; labelId: string }) {
  const box = proof.boxes.find((b) => b.label === labelId);
  const meta = BOX_LABELS.find((l) => l.id === labelId)!;
  if (!box) return <div className="flex h-24 items-center justify-center rounded border border-dashed text-xs text-critical">{meta.short}: missing</div>;
  const [x, y, w, h] = box.bbox;
  const pad = 8;
  return (
    <figure className="rounded border border-surface-sunk p-1">
      <svg viewBox={`${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2 * pad}`} className="h-24 w-full bg-white" role="img" aria-label={`${meta.name} crop`}>
        <image href={proof.dataUrl} x={0} y={0} width={proof.width} height={proof.height} />
        <rect x={x} y={y} width={w} height={h} fill="none" stroke={meta.colour} strokeWidth={Math.max(2, w / 80)} />
      </svg>
      <figcaption className="mt-1 text-center text-[11px] text-ink-soft">
        {meta.short} · {box.confidence.toFixed(2)}
      </figcaption>
    </figure>
  );
}

export function OperatorWorkspace() {
  const { medical, verifications, verifyRow, lockProofs, online } = useApp();
  const [filter, setFilter] = useState<Filter>('AWAITING');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [proofs, setProofs] = useState<LockedProof[]>([]);
  const [slot, setSlot] = useState(0);
  const [extraction, setExtraction] = useState<ExtractionRow | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const vById = useMemo(() => new Map(verifications.map((v) => [v.recordId, v])), [verifications]);
  const proofCount = (id: string) => lockProofs.filter((p) => p.recordId === id).length;

  // This operator handles the demo sub-centre: every visit row from Yellapalem.
  const queue = useMemo(
    () =>
      medical
        .filter((m) => m.village === ASHA_HOME_AREA)
        .filter((m) => {
          const v = vById.get(m.recordId);
          if (filter === 'AWAITING') return !v;
          if (filter === 'VERIFIED') return v?.status === 'VERIFIED';
          if (filter === 'MISMATCH') return v?.status === 'MISMATCH';
          return true;
        })
        .sort((a, b) => proofCount(b.recordId) - proofCount(a.recordId) || b.visitDate.localeCompare(a.visitDate)),
    [medical, vById, filter, lockProofs], // proofCount reads lockProofs
  );

  const record: MedicalRecord | null = medical.find((m) => m.recordId === selectedId) ?? queue[0] ?? null;

  useEffect(() => {
    if (!record) return;
    let alive = true;
    setSlot(0);
    setNote('');
    void Promise.all([proofsForRecord(record.recordId), getExtraction(record.recordId)]).then(([p, e]) => {
      if (!alive) return;
      setProofs(p);
      setExtraction(e);
    });
    return () => {
      alive = false;
    };
  }, [record?.recordId]); // reload only when the selected row changes

  const proof = proofs[slot] ?? null;
  const questions = record?.visitType === 'HBNC' ? HBNC_VISIT_QUESTIONS : MATERNAL_QUESTIONS;
  const answers = new Map((extraction?.answers ?? []).map((a) => [a.id, a]));
  const lowConf = (extraction?.answers ?? []).filter((a) => a.value != null && a.confidence < CONFIDENCE.followUpBelow && a.source !== 'asha');
  const flags = proofs.flatMap((p) => p.flags ?? []);
  const verification = record ? vById.get(record.recordId) : undefined;

  const checks = record
    ? [
        { label: 'Signed proof form locked', ok: proofs.length > 0 },
        { label: 'RCH on form matches digital record', ok: proofs.length > 0 && proofs.every((p) => (p.rchOnForm ? p.rchOnForm === record.rchId : p.rchConfirmed)) },
        { label: 'Signature, RCH box and stamp found on every form', ok: proofs.length > 0 && proofs.every((p) => BOX_LABELS.every((l) => p.boxes.some((b) => b.label === l.id))) },
        { label: 'Proof locked by the same ASHA worker', ok: proofs.length > 0 && proofs.every((p) => p.ashaWorkerId === record.ashaWorkerId) },
        { label: 'No integrity flags (reused or near-duplicate photo)', ok: flags.length === 0 },
        { label: 'No low-confidence extracted fields', ok: lowConf.length === 0 },
      ]
    : [];

  async function act(status: 'VERIFIED' | 'MISMATCH') {
    if (!record) return;
    setBusy(true);
    try {
      await verifyRow(record.recordId, status, note);
      const next = queue.find((m) => m.recordId !== record.recordId);
      if (filter === 'AWAITING' && next) setSelectedId(next.recordId);
    } finally {
      setBusy(false);
    }
  }

  const counts = {
    AWAITING: medical.filter((m) => m.village === ASHA_HOME_AREA && !vById.has(m.recordId)).length,
    VERIFIED: verifications.filter((v) => v.status === 'VERIFIED').length,
    MISMATCH: verifications.filter((v) => v.status === 'MISMATCH').length,
  };

  return (
    <div className="space-y-4">
      <aside className="rounded-lg border-l-4 border-teal bg-surface-raised p-4 text-sm text-ink-soft">
        <strong className="text-ink">No more retyping registers:</strong> compare the family-signed Manual Record locked in the Safe Digital Lock
        (left) with the AI-extracted Digital Record (right), then verify and sync the row. Sub-centre: {ASHA_HOME_AREA}.
      </aside>

      <nav className="flex flex-wrap gap-1.5" aria-label="Verification filter">
        {(['AWAITING', 'VERIFIED', 'MISMATCH', 'ALL'] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
              setSelectedId(null);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${filter === f ? 'border-ink bg-ink text-surface' : 'border-ink/20 hover:bg-surface'}`}
          >
            {f === 'AWAITING' ? `Awaiting verification (${counts.AWAITING})` : f === 'VERIFIED' ? `Verified (${counts.VERIFIED})` : f === 'MISMATCH' ? `Mismatch (${counts.MISMATCH})` : 'All rows'}
          </button>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-[16rem,minmax(0,1fr)]">
        <ol className="max-h-[70vh] space-y-1 overflow-y-auto" aria-label="Verification queue" tabIndex={0}>
          {queue.length === 0 && <li className="text-sm text-ink-muted">Nothing here.</li>}
          {queue.map((m) => {
            const v = vById.get(m.recordId);
            const n = proofCount(m.recordId);
            return (
              <li key={m.recordId}>
                <button
                  type="button"
                  onClick={() => setSelectedId(m.recordId)}
                  className={`w-full rounded border p-2 text-left text-xs ${record?.recordId === m.recordId ? 'border-teal bg-teal-light/30' : 'border-surface-sunk bg-surface-raised hover:bg-surface'}`}
                >
                  <span className="font-semibold">{m.motherName}</span> · …{rchAlias(m.rchId)}
                  <span className="block text-ink-muted">
                    {m.visitDate} · {m.visitType}
                    {m.visitDay != null && ` D${m.visitDay}`} · {n ? `${n} form${n > 1 ? 's' : ''}` : 'no proof'}
                  </span>
                  {v && (
                    <span className={`mt-1 inline-block ${v.status === 'VERIFIED' ? 'badge-stable' : 'badge-critical'}`}>
                      {v.status}
                      {v.syncedAt ? ' · SYNCED' : ' · SYNC PENDING'}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>

        {record && (
          <div className="grid gap-4 xl:grid-cols-2">
            {/* Left: manual record */}
            <section className="rounded-lg border border-surface-sunk bg-surface-raised p-3" aria-label="Manual record from Safe Digital Lock">
              <h2 className="mb-2 text-sm font-semibold">Manual record · family-signed form</h2>
              {proofs.length === 0 ? (
                <p className="rounded bg-watch-bg p-3 text-sm text-watch">No proof form is locked for this visit, so it cannot be verified. Ask the ASHA worker to lock the signed form.</p>
              ) : (
                <>
                  <div className="mb-2 flex gap-1" role="tablist">
                    {proofs.map((p, i) => (
                      <button key={p.id} type="button" role="tab" aria-selected={slot === i} onClick={() => setSlot(i)} className={`rounded px-2 py-1 text-xs font-semibold ${slot === i ? 'bg-ink text-surface' : 'border border-ink/20'}`}>
                        Slot {p.slot + 1}: {FORM_TYPE_LABEL[p.formType]}
                      </button>
                    ))}
                  </div>
                  {proof && (
                    <>
                      <div className="mb-2 grid grid-cols-3 gap-2">
                        {BOX_LABELS.map((l) => (
                          <Crop key={l.id} proof={proof} labelId={l.id} />
                        ))}
                      </div>
                      <div className="max-h-[50vh] overflow-auto rounded border border-surface-sunk" tabIndex={0} role="region" aria-label="Full form">
                        <BoxOverlay dataUrl={proof.dataUrl} width={proof.width} height={proof.height} boxes={proof.boxes} showLabels={false} />
                      </div>
                      <p className="mt-1 text-[11px] text-ink-muted">
                        RCH on form: <span className="font-mono">{proof.rchOnForm ?? 'confirmed by ASHA'}</span> · locked by {proof.ashaWorkerId} ·{' '}
                        {new Date(proof.lockedAt).toLocaleString('en-IN')}
                      </p>
                    </>
                  )}
                  {flags.map((f) => (
                    <p key={f} className="mt-2 rounded bg-watch-bg p-2 text-xs text-watch">
                      ⚑ {f}
                    </p>
                  ))}
                </>
              )}
            </section>

            {/* Right: digital record */}
            <section className="rounded-lg border border-surface-sunk bg-surface-raised p-3" aria-label="Digital record from extraction">
              <h2 className="text-sm font-semibold">
                Digital record · {record.motherName} · RCH {record.rchId}
              </h2>
              <p className="mb-2 text-[11px] text-ink-muted">
                {extraction
                  ? `${extraction.origin === 'voice' ? 'Voice capture' : 'Register replay'} · ${extraction.engine} v${extraction.engineVersion} · ${extraction.latencyMs.toFixed(1)} ms`
                  : 'No extraction stored for this visit'}
              </p>
              <table className="w-full text-left text-xs">
                <thead className="text-ink-muted">
                  <tr>
                    <th className="py-1">Field</th>
                    <th className="py-1">Extracted value</th>
                    <th className="py-1 text-right">Prob.</th>
                  </tr>
                </thead>
                <tbody>
                  {questions.map((q) => {
                    const a = answers.get(q.id);
                    const low = a && a.value != null && a.confidence < CONFIDENCE.followUpBelow && a.source !== 'asha';
                    return (
                      <tr key={q.id} className={`border-t border-surface-sunk ${low ? 'bg-watch-bg' : ''}`}>
                        <td className="py-1 pr-2 font-mono text-[11px]">{q.id}</td>
                        <td className="py-1 pr-2">
                          {a?.value != null ? rawValue(q.id, a.value) : <span className="text-ink-muted">not stated</span>}
                          {a?.source === 'asha' && <span className="badge ml-1 bg-teal-light text-teal-dark">ASHA</span>}
                        </td>
                        <td className="py-1 text-right font-mono">{a ? a.confidence.toFixed(2) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <ul className="mt-3 space-y-1 text-xs" aria-label="Verification checks">
                {checks.map((c) => (
                  <li key={c.label} className={c.ok ? 'text-stable' : 'text-critical'}>
                    {c.ok ? '✓' : '✗'} {c.label}
                  </li>
                ))}
              </ul>

              {verification ? (
                <p className={`mt-3 rounded p-2 text-sm ${verification.status === 'VERIFIED' ? 'bg-stable-bg text-stable' : 'bg-critical-bg text-critical'}`}>
                  {verification.status === 'VERIFIED' ? '✓ Verified' : '✗ Mismatch flagged'} by {verification.operatorId} on{' '}
                  {new Date(verification.verifiedAt).toLocaleString('en-IN')} ·{' '}
                  {verification.syncedAt ? 'synced to the government portal' : 'sync pending: switch Online'}
                  {verification.note && <span className="block text-xs">Note: {verification.note}</span>}
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Note (required to flag a mismatch)"
                    className="w-full rounded border border-ink/20 px-2 py-1.5 text-sm"
                    aria-label="Operator note"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || proofs.length === 0}
                      onClick={() => void act('VERIFIED')}
                      className="rounded bg-ink px-4 py-2 text-sm font-semibold text-surface hover:bg-ink-soft disabled:opacity-50"
                    >
                      ✓ Verify and Sync Row
                    </button>
                    <button
                      type="button"
                      disabled={busy || note.trim().length < 5}
                      onClick={() => void act('MISMATCH')}
                      className="rounded border-2 border-critical px-4 py-2 text-sm font-semibold text-critical hover:bg-critical-bg disabled:opacity-50"
                    >
                      Flag mismatch
                    </button>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {checks.some((c) => !c.ok) && proofs.length > 0 && 'Some checks failed: verify only after comparing the form yourself. '}
                    {online ? 'Online: verified rows sync immediately.' : 'Offline: verified rows sync when switched to Online.'}
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
