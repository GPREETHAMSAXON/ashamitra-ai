// Safe Digital Lock section of the ASHA portal: why it exists,
// lock status per mother, and the viewer for the chosen visit.

import { useEffect, useRef } from 'react';
import { useApp } from '../../store/useApp';
import { latestPerPatient } from '../../lib/selectors';
import { rchAlias } from '../../domain/types';
import { LockViewer } from './LockViewer';
import { ASHA_HOME_AREA } from '../../data/regions';
import { useT } from '../../i18n/useT';

export function DigitalLock() {
  const { medical, categorized, lockProofs, lockTarget, setLockTarget } = useApp();
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const target = medical.find((m) => m.recordId === lockTarget) ?? null;
  const visits = latestPerPatient(medical, categorized)
    .filter((v) => v.medical.village === ASHA_HOME_AREA)
    .sort((a, b) => b.medical.visitDate.localeCompare(a.medical.visitDate));

  useEffect(() => {
    if (lockTarget) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [lockTarget]);

  return (
    <section id="safe-digital-lock" ref={ref} className="space-y-3 scroll-mt-32">
      <div>
        <h2 className="text-lg font-semibold">{t('lock.title')}</h2>
        <p className="text-sm text-ink-soft">
          Families fill and sign physical CBAC (Community Based Assessment Checklist) and Birth Care forms as proof that
          the ASHA worker actually visited the house and did not record voice entries from home. Up to 4 form photos per
          visit are locked on this device with the family signature or thumbprint, the 12-digit RCH ID box and the ASHA
          stamp located on each.
        </p>
      </div>

      {target && <LockViewer key={target.recordId} record={target} />}

      <div className="overflow-x-auto rounded-lg border border-surface-sunk bg-surface-raised">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-sunk text-xs uppercase text-ink-soft">
            <tr>
              <th className="p-3">RCH</th>
              <th className="p-3">Mother</th>
              <th className="p-3">Latest visit</th>
              <th className="p-3">Proof forms</th>
              <th className="p-3">
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visits.map(({ medical: m }) => {
              const n = lockProofs.filter((p) => p.recordId === m.recordId).length;
              return (
                <tr key={m.recordId} className={`border-t border-surface-sunk ${lockTarget === m.recordId ? 'bg-teal-light/30' : ''}`}>
                  <td className="p-3 font-mono" title={m.rchId}>
                    {rchAlias(m.rchId)}
                  </td>
                  <td className="p-3">{m.motherName}</td>
                  <td className="p-3">
                    {m.visitDate} · {m.visitType}
                    {m.visitDay != null && ` Day ${m.visitDay}`}
                  </td>
                  <td className="p-3">
                    {n ? <span className="badge-stable">LOCKED · {n} form{n > 1 ? 's' : ''}</span> : <span className="badge-critical">NO PROOF</span>}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      type="button"
                      onClick={() => setLockTarget(m.recordId)}
                      className="rounded border border-ink/20 px-3 py-1 text-xs font-semibold hover:bg-surface"
                    >
                      {n ? 'View proofs' : 'Lock forms'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
