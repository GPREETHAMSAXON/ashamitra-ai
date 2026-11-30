// One click from aggregates to the underlying untampered records and
// Safe Digital Lock proofs for a region. Every opening is logged.

import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../store/useApp';
import type { MedicalRecord } from '../../domain/types';
import { proofsForRecord } from '../../db/vectorStore';
import type { LockedProof } from '../../lock/types';
import { FORM_TYPE_LABEL } from '../../lock/types';
import { BoxOverlay } from '../asha/BoxOverlay';
import { formatInr, label } from '../../lib/format';
import { ASHA_HOME_AREA } from '../../data/regions';

function RecordRow({ m, onOpen }: { m: MedicalRecord; onOpen: (p: LockedProof) => void }) {
  const [proofs, setProofs] = useState<LockedProof[] | null>(null);
  useEffect(() => {
    let alive = true;
    void proofsForRecord(m.recordId).then((p) => alive && setProofs(p));
    return () => {
      alive = false;
    };
  }, [m.recordId]);
  const i = m.infant;
  return (
    <tr className="border-t border-surface-sunk align-top">
      <td className="p-2">
        <p className="font-semibold">{m.motherName}</p>
        <p className="font-mono text-xs text-ink-muted">{m.rchId}</p>
      </td>
      <td className="p-2 text-xs">
        {m.visitDate}
        <br />
        {m.visitType}
        {m.visitDay != null && ` Day ${m.visitDay}`}
      </td>
      <td className="p-2 text-xs">
        Hb {m.mother.hbGdl ?? '—'} · {m.mother.fever ? 'Fever' : 'No fever'}
        {m.mother.symptoms.length > 0 && <span className="block">{m.mother.symptoms.join(', ')}</span>}
        <span className="block text-ink-muted">{formatInr(m.familyAnnualIncomeInr)}</span>
      </td>
      <td className="p-2 text-xs">
        {i ? (
          <>
            {i.weightKg} kg · {i.tempF} °F · {i.respRatePerMin}/min
            <span className="block text-ink-muted">
              {label(i.cord)} · {label(i.breastfeeding)}
            </span>
          </>
        ) : (
          '—'
        )}
      </td>
      <td className="p-2">
        {proofs == null ? (
          <span className="text-xs text-ink-muted">…</span>
        ) : proofs.length === 0 ? (
          <span className="text-xs text-ink-muted">{m.village === ASHA_HOME_AREA ? 'No proof locked' : 'Held on that area’s ASHA phone'}</span>
        ) : (
          <div className="flex gap-1">
            {proofs.map((p) => (
              <button key={p.id} type="button" onClick={() => onOpen(p)} className="h-14 w-10 overflow-hidden rounded border border-ink/20 hover:ring-2 hover:ring-teal" title={FORM_TYPE_LABEL[p.formType]}>
                <img src={p.dataUrl} alt={`${FORM_TYPE_LABEL[p.formType]} proof`} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </td>
    </tr>
  );
}

export function StockpileDrawer({ village, onClose }: { village: string | null; onClose: () => void }) {
  const { medical, log } = useApp();
  const [open, setOpen] = useState<LockedProof | null>(null);
  const rows = medical
    .filter((m) => village == null || m.village === village)
    .sort((a, b) => b.visitDate.localeCompare(a.visitDate));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const logged = useRef(false); // StrictMode runs effects twice in dev; log each opening once
  useEffect(() => {
    if (logged.current) return;
    logged.current = true;
    log(`Audit: official opened raw medical records and proofs for ${village ?? 'all regions'} (${rows.length} visits)`);
  }, [village, rows.length, log]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/50" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Stockpiled medical records and Safe Digital Lock proofs"
        className="h-full w-full max-w-5xl overflow-y-auto bg-surface-raised p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold">Stockpiled medical records and Safe Digital Lock proofs</h3>
            <p className="text-xs text-ink-muted">
              {village ?? 'All regions'} · {rows.length} visits · untampered values from medical_records. This access is recorded in the audit log.
            </p>
          </div>
          <button type="button" onClick={onClose} autoFocus className="rounded border border-ink/20 px-3 py-1 text-xs font-semibold hover:bg-surface">
            Close
          </button>
        </div>

        {open && (
          <div className="mb-4 rounded border border-surface-sunk p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span>
                {FORM_TYPE_LABEL[open.formType]} · RCH {open.rchId} · locked {new Date(open.lockedAt).toLocaleString('en-IN')} · sha256 {open.sha256.slice(0, 16)}…
              </span>
              <button type="button" onClick={() => setOpen(null)} className="font-semibold text-teal-dark">
                Hide
              </button>
            </div>
            <div className="mx-auto max-w-md">
              <BoxOverlay dataUrl={open.dataUrl} width={open.width} height={open.height} boxes={open.boxes} />
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-sunk text-xs uppercase text-ink-soft">
              <tr>
                <th className="p-2">Mother · RCH</th>
                <th className="p-2">Visit</th>
                <th className="p-2">Mother (raw)</th>
                <th className="p-2">Infant (raw)</th>
                <th className="p-2">Proof forms</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <RecordRow key={m.recordId} m={m} onOpen={setOpen} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
