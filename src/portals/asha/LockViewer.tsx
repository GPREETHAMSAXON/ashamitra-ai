// ─────────────────────────────────────────────────────────────
// Safe Digital Lock viewer for one visit record: 4 form slots,
// bounding-box overlay, coordinate table, checks, and lock receipt.
// ─────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from 'react';
import type { MedicalRecord } from '../../domain/types';
import { rchAlias } from '../../domain/types';
import { useApp } from '../../store/useApp';
import { proofsForRecord } from '../../db/vectorStore';
import { VECTOR_DISPLAY_PATH } from '../../db/rows';
import { generateForm } from '../../lock/forms';
import { locateTemplateBoxes } from '../../lock/detector';
import { readPhoto, VECTOR_DIM } from '../../lock/fingerprint';
import { canLock, lockChecks } from '../../lock/validate';
import {
  BOX_LABELS,
  FORM_TYPE_LABEL,
  MAX_SLOTS,
  type BoxLabel,
  type DetectedBox,
  type DraftSlot,
  type FormType,
  type LockedProof,
} from '../../lock/types';
import { BoxOverlay } from './BoxOverlay';
import { useT } from '../../i18n/useT';

const pace = (ms: number) => new Promise((r) => setTimeout(r, ms));

function BoxTable({ boxes, onRedraw, drawLabel }: { boxes: DetectedBox[]; onRedraw?: (l: BoxLabel) => void; drawLabel?: BoxLabel | null }) {
  return (
    <table className="w-full text-left text-xs">
      <thead className="text-ink-muted">
        <tr>
          <th className="py-1">Region</th>
          <th className="py-1">[x, y, width, height]</th>
          <th className="py-1">Conf.</th>
          {onRedraw && <th className="py-1" />}
        </tr>
      </thead>
      <tbody>
        {BOX_LABELS.map(({ id, name, colour }) => {
          const b = boxes.find((x) => x.label === id);
          return (
            <tr key={id} className="border-t border-surface-sunk">
              <td className="py-1.5 pr-2">
                <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colour }} aria-hidden />
                {name}
              </td>
              <td className="py-1.5 pr-2 font-mono">{b ? `[${b.bbox.join(', ')}]` : '—'}</td>
              <td className="py-1.5 pr-2 font-mono">{b ? b.confidence.toFixed(2) : '—'}</td>
              {onRedraw && (
                <td className="py-1.5 text-right">
                  <button
                    type="button"
                    onClick={() => onRedraw(id)}
                    className={`rounded px-2 py-1 font-semibold ${drawLabel === id ? 'bg-teal text-white' : 'border border-ink/20 hover:bg-surface'}`}
                  >
                    {drawLabel === id ? 'Drag on photo…' : b ? 'Redraw' : 'Draw'}
                  </button>
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function LockViewer({ record }: { record: MedicalRecord }) {
  const { lockForm, setLockTarget } = useApp();
  const t = useT();
  const [locked, setLocked] = useState<LockedProof[]>([]);
  const [drafts, setDrafts] = useState<Record<number, DraftSlot>>({});
  const [selected, setSelected] = useState(0);
  const [drawLabel, setDrawLabel] = useState<BoxLabel | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    setDrafts({});
    setWarnings([]);
    setError(null);
    void proofsForRecord(record.recordId).then((p) => {
      if (!alive) return;
      setLocked(p);
      const firstEmpty = Array.from({ length: MAX_SLOTS }, (_, i) => i).find((i) => !p.some((x) => x.slot === i));
      setSelected(p.length ? p[0].slot : (firstEmpty ?? 0));
    });
    return () => {
      alive = false;
    };
  }, [record.recordId]);

  const lockedSlot = locked.find((p) => p.slot === selected) ?? null;
  const draft = drafts[selected] ?? null;
  const checks = useMemo(() => (draft ? lockChecks(draft, record) : []), [draft, record]);

  const setDraft = (d: DraftSlot | null) =>
    setDrafts((prev) => {
      const next = { ...prev };
      if (d) next[d.slot] = d;
      else delete next[selected];
      return next;
    });

  async function addSample(type: Exclude<FormType, 'OTHER'>) {
    setError(null);
    setBusy('Locating signature, RCH box and stamp…');
    const form = generateForm(record, type);
    await pace(400);
    setDraft({
      slot: selected,
      formType: type,
      source: 'sample',
      dataUrl: form.dataUrl,
      width: form.width,
      height: form.height,
      boxes: locateTemplateBoxes(form, `${record.recordId}:${selected}:${Date.now()}`),
      rchOnForm: form.rchOnForm,
      rchConfirmed: false,
    });
    setBusy(null);
  }

  async function onUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy('Reading photo…');
    try {
      const photo = await readPhoto(file);
      setDraft({ slot: selected, formType: 'OTHER', source: 'upload', ...photo, boxes: [], rchOnForm: null, rchConfirmed: false });
      setDrawLabel('signature_or_thumbprint');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function onDraw(box: DetectedBox) {
    if (!draft) return;
    const boxes = [...draft.boxes.filter((b) => b.label !== box.label), box];
    setDraft({ ...draft, boxes });
    const nextMissing = BOX_LABELS.find((l) => !boxes.some((b) => b.label === l.id));
    setDrawLabel(nextMissing?.id ?? null);
  }

  async function onLock() {
    if (!draft) return;
    setError(null);
    setBusy('Hashing image and writing to the local vector store…');
    try {
      const { proof, warnings: w } = await lockForm(draft, record);
      setLocked((prev) => [...prev, proof].sort((a, b) => a.slot - b.slot));
      setDraft(null);
      setWarnings(w);
      setDrawLabel(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const lockedCount = locked.length;

  return (
    <section id="lock-viewer" className="rounded-lg border-2 border-ink/10 bg-surface-raised p-4" aria-label="Safe Digital Lock viewer">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">
            Safe Digital Lock · {record.motherName} · RCH {record.rchId}
          </h3>
          <p className="text-xs text-ink-muted">
            {record.visitDate} · {record.visitType}
            {record.visitDay != null && ` Day ${record.visitDay}`} · {lockedCount} of {MAX_SLOTS} slots locked
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={lockedCount ? 'badge-stable' : 'badge-critical'}>{lockedCount ? 'PROOF LOCKED' : 'NO PROOF YET'}</span>
          <button type="button" onClick={() => setLockTarget(null)} className="rounded border border-ink/20 px-3 py-1 text-xs font-semibold hover:bg-surface">
            Close
          </button>
        </div>
      </header>

      {/* Slots */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist" aria-label="Form slots">
        {Array.from({ length: MAX_SLOTS }, (_, i) => {
          const l = locked.find((p) => p.slot === i);
          const d = drafts[i];
          const img = l?.dataUrl ?? d?.dataUrl;
          const state = l ? 'LOCKED' : d ? 'DRAFT' : 'EMPTY';
          return (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={selected === i}
              onClick={() => {
                setSelected(i);
                setDrawLabel(null);
                setError(null);
              }}
              className={`flex items-center gap-2 rounded border p-2 text-left text-xs ${selected === i ? 'border-teal ring-2 ring-teal/30' : 'border-surface-sunk hover:bg-surface'}`}
            >
              <div className="h-14 w-10 flex-none overflow-hidden rounded bg-surface-sunk">
                {img && <img src={img} alt="" className="h-full w-full object-cover" />}
              </div>
              <div>
                <p className="font-semibold">Slot {i + 1}</p>
                <p className={state === 'LOCKED' ? 'text-stable' : state === 'DRAFT' ? 'text-watch' : 'text-ink-muted'}>{state}</p>
                {(l ?? d) && <p className="text-ink-muted">{FORM_TYPE_LABEL[(l ?? d)!.formType]}</p>}
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="mb-3 rounded border border-critical bg-critical-bg p-2 text-sm text-critical" role="alert">
          {error}
        </p>
      )}
      {warnings.map((w) => (
        <p key={w} className="mb-3 rounded border border-watch bg-watch-bg p-2 text-sm text-watch" role="status">
          {w}
        </p>
      ))}

      {/* Selected slot */}
      {lockedSlot ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr),minmax(0,2fr)]">
          <div className="max-h-[75vh] overflow-auto rounded border border-surface-sunk" tabIndex={0} role="region" aria-label="Form photo">
            <BoxOverlay dataUrl={lockedSlot.dataUrl} width={lockedSlot.width} height={lockedSlot.height} boxes={lockedSlot.boxes} />
          </div>
          <div className="space-y-3">
            <BoxTable boxes={lockedSlot.boxes} />
            <div className="rounded bg-stable-bg p-3 text-xs text-ink-soft">
              <p className="mb-1 font-semibold text-stable">🔒 Locked · read-only</p>
              <dl className="space-y-1">
                <div>
                  <dt className="inline text-ink-muted">Form: </dt>
                  <dd className="inline">{FORM_TYPE_LABEL[lockedSlot.formType]} ({lockedSlot.source === 'sample' ? 'sample form' : 'uploaded photo'})</dd>
                </div>
                <div>
                  <dt className="inline text-ink-muted">Locked: </dt>
                  <dd className="inline">{new Date(lockedSlot.lockedAt).toLocaleString('en-IN')}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">SHA-256:</dt>
                  <dd className="break-all font-mono">{lockedSlot.sha256}</dd>
                </div>
                <div>
                  <dt className="inline text-ink-muted">Vector: </dt>
                  <dd className="inline">{VECTOR_DIM}-d perceptual fingerprint</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Stored in:</dt>
                  <dd className="break-all font-mono">{VECTOR_DISPLAY_PATH}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Linked to:</dt>
                  <dd className="font-mono">DuckDB medical_records.record_id = {lockedSlot.recordId}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      ) : draft ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr),minmax(0,2fr)]">
          <div className="max-h-[75vh] overflow-auto rounded border border-surface-sunk" tabIndex={0} role="region" aria-label="Form photo">
            <BoxOverlay
              dataUrl={draft.dataUrl}
              width={draft.width}
              height={draft.height}
              boxes={draft.boxes}
              drawLabel={drawLabel}
              onDraw={onDraw}
            />
          </div>
          <div className="space-y-3">
            <p className="text-xs text-ink-muted">
              {draft.source === 'sample'
                ? 'Regions found by the template locator. Redraw any box that looks wrong.'
                : 'Uploaded photo: drag on the image to draw each region.'}
              {drawLabel && (
                <strong className="ml-1 text-teal-dark">Now drawing: {BOX_LABELS.find((l) => l.id === drawLabel)!.name}</strong>
              )}
            </p>
            <BoxTable boxes={draft.boxes} onRedraw={(l) => setDrawLabel(drawLabel === l ? null : l)} drawLabel={drawLabel} />

            {draft.rchOnForm == null && (
              <label className="flex items-start gap-2 rounded border border-surface-sunk p-2 text-xs">
                <input
                  type="checkbox"
                  checked={draft.rchConfirmed}
                  onChange={(e) => setDraft({ ...draft, rchConfirmed: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  I checked: the RCH number written on this form is <strong className="font-mono">{record.rchId}</strong> (…
                  {rchAlias(record.rchId)}).
                </span>
              </label>
            )}

            <ul className="space-y-1 text-xs" aria-label="Lock checks">
              {checks.map((c) => (
                <li key={c.id} className={c.ok ? 'text-stable' : 'text-critical'}>
                  {c.ok ? '✓' : '✗'} <strong>{c.label}</strong> · <span className="text-ink-soft">{c.detail}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void onLock()}
                disabled={!canLock(checks) || busy != null}
                className="rounded bg-ink px-4 py-2.5 text-sm font-semibold text-surface hover:bg-ink-soft disabled:opacity-50"
              >
                🔒 {t('lock.lockBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setDrawLabel(null);
                }}
                className="rounded border border-ink/20 px-4 py-2.5 text-sm font-semibold hover:bg-surface"
              >
                Discard
              </button>
            </div>
            <p className="text-xs text-ink-muted">Once locked, a form cannot be edited or removed.</p>
          </div>
        </div>
      ) : (
        <div className="rounded border border-dashed border-ink/20 p-6 text-center">
          <p className="mb-3 text-sm text-ink-soft">Slot {selected + 1} is empty. Add a family-signed form for this visit:</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" disabled={busy != null} onClick={() => void addSample('CBAC')} className="rounded bg-teal px-4 py-2 text-sm font-semibold text-white hover:bg-teal-dark disabled:opacity-50">
              Use sample CBAC form
            </button>
            <button type="button" disabled={busy != null} onClick={() => void addSample('BIRTH_CARE')} className="rounded bg-teal px-4 py-2 text-sm font-semibold text-white hover:bg-teal-dark disabled:opacity-50">
              Use sample Birth Care form
            </button>
            <label className="cursor-pointer rounded border border-ink/20 px-4 py-2 text-sm font-semibold hover:bg-surface">
              📷 Upload form photo
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => {
                  void onUpload(e.target.files?.[0]);
                  e.target.value = ''; // allow choosing the same file again
                }} />
            </label>
          </div>
          <p className="mt-3 text-xs text-ink-muted">Sample forms are synthetic and watermarked SPECIMEN. Uploaded photos stay on this device.</p>
        </div>
      )}

      {busy && (
        <p className="mt-3 text-sm text-teal-dark" role="status">
          {busy}
        </p>
      )}
    </section>
  );
}
