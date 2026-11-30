// ASHA worker's inbox of doctor guidance. Medicines are shown exactly
// as the doctor wrote them; the ASHA worker relays, never changes them.

import { useEffect, useState } from 'react';
import { useApp } from '../../store/useApp';
import { verifyGuidance } from '../../doctor/guidance';
import type { Guidance } from '../../doctor/types';
import { rchAlias } from '../../domain/types';
import { GuidanceStatusBadge } from '../../components/GuidanceStatusBadge';
import { speak, ttsSupported } from '../../voice/tts';
import { ASHA_HOME_AREA } from '../../data/regions';
import { useT } from '../../i18n/useT';

function spokenText(g: Guidance): string {
  const meds = g.medications.map((m) => `${m.drug}, ${m.dose}, ${m.frequency}, for ${m.duration}${m.notes ? `, ${m.notes}` : ''}.`).join(' ');
  return `${g.priority === 'URGENT' ? 'Urgent. ' : ''}Message from ${g.doctor.name} for ${g.motherName}, RCH ${rchAlias(g.rchId)}. ${g.instructions} ${
    meds ? `Medicines written by the doctor: ${meds}` : ''
  }`;
}

function Message({ g }: { g: Guidance }) {
  const { markGuidance } = useApp();
  const t = useT();
  const [verified, setVerified] = useState<boolean | null>(null);
  useEffect(() => {
    void verifyGuidance(g).then(setVerified);
  }, [g]);

  return (
    <article className={`rounded-lg border p-4 ${g.priority === 'URGENT' && g.status !== 'DONE' ? 'border-2 border-critical' : 'border-surface-sunk'} bg-surface-raised`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">
            {g.priority === 'URGENT' && <span className="badge-critical mr-2">URGENT</span>}
            {g.motherName} · RCH …{rchAlias(g.rchId)}
          </p>
          <p className="text-xs text-ink-muted">
            From {g.doctor.name}, {g.doctor.facility} · {new Date(g.createdAt).toLocaleString('en-IN')}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <GuidanceStatusBadge g={g} />
          <span className={`text-xs ${verified === false ? 'font-semibold text-critical' : 'text-ink-muted'}`}>
            {verified == null ? 'Checking signature…' : verified ? '✓ Signature digest verified' : '✗ Message altered after signing: do not act on it'}
          </span>
        </div>
      </header>

      <p className="mt-3 text-sm leading-relaxed">{g.instructions}</p>

      {g.medications.length > 0 && (
        <div className="mt-3 rounded border border-ink/20 bg-surface p-3">
          <p className="mb-2 text-xs font-semibold uppercase text-ink">Medicines prescribed by the doctor: give exactly as written. Do not change or add medicines.</p>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-ink-muted">
              <tr>
                <th className="py-1">Medicine</th>
                <th className="py-1">Dose</th>
                <th className="py-1">How often</th>
                <th className="py-1">For how long</th>
              </tr>
            </thead>
            <tbody>
              {g.medications.map((m, i) => (
                <tr key={i} className="border-t border-surface-sunk align-top">
                  <td className="py-1 pr-2 font-medium">
                    {m.drug}
                    {m.notes && <span className="block text-xs font-normal text-ink-muted">{m.notes}</span>}
                  </td>
                  <td className="py-1 pr-2">{m.dose}</td>
                  <td className="py-1 pr-2">{m.frequency}</td>
                  <td className="py-1">{m.duration}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!ttsSupported}
          onClick={() => void speak(spokenText(g), 'en-IN')}
          className="rounded border border-ink/20 px-3 py-1.5 text-xs font-semibold hover:bg-surface disabled:opacity-50"
        >
          🔊 {t('inbox.readAloud')}
        </button>
        {g.status === 'DELIVERED' && (
          <button type="button" onClick={() => void markGuidance(g.id, 'READ')} className="rounded bg-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-dark">
            {t('inbox.markRead')}
          </button>
        )}
        {(g.status === 'DELIVERED' || g.status === 'READ') && verified !== false && (
          <button type="button" onClick={() => void markGuidance(g.id, 'DONE')} className="rounded bg-ink px-3 py-1.5 text-xs font-semibold text-surface hover:bg-ink-soft">
            {t('inbox.done')}
          </button>
        )}
      </div>
    </article>
  );
}

export function GuidanceInbox() {
  const { guidance: all, online, medical } = useApp();
  const t = useT();
  // This ASHA worker only receives guidance for mothers in her own area.
  const mine = new Set(medical.filter((m) => m.village === ASHA_HOME_AREA).map((m) => m.rchId));
  const guidance = all.filter((g) => mine.has(g.rchId));
  const delivered = guidance.filter((g) => g.status !== 'QUEUED');
  const open = delivered.filter((g) => g.status !== 'DONE').sort((a, b) => (a.priority === b.priority ? b.createdAt.localeCompare(a.createdAt) : a.priority === 'URGENT' ? -1 : 1));
  const done = delivered.filter((g) => g.status === 'DONE');
  const unread = delivered.filter((g) => g.status === 'DELIVERED').length;
  const queued = guidance.length - delivered.length;

  return (
    <section aria-label="Doctor guidance inbox" className="space-y-3">
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
        {t('inbox.title')}
        {unread > 0 && <span className="badge-critical">{unread} NEW</span>}
      </h2>
      {queued > 0 && !online && (
        <p className="rounded bg-watch-bg p-2 text-xs text-watch">
          {queued} message{queued > 1 ? 's are' : ' is'} waiting to sync. Switch to Online to receive {queued > 1 ? 'them' : 'it'}.
        </p>
      )}
      {open.length === 0 && <p className="text-sm text-ink-muted">No open guidance from doctors.</p>}
      {open.map((g) => (
        <Message key={g.id} g={g} />
      ))}
      {done.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-teal-dark">Completed ({done.length})</summary>
          <div className="mt-2 space-y-2">
            {done.map((g) => (
              <Message key={g.id} g={g} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
