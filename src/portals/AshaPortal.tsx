import { useApp } from '../store/useApp';
import { latestPerPatient, nextVisitDate } from '../lib/selectors';
import { rchAlias } from '../domain/types';
import { TriageBadge } from '../components/TriageBadge';
import { VoiceCapture } from './asha/VoiceCapture';
import { DigitalLock } from './asha/DigitalLock';
import { GuidanceInbox } from './asha/GuidanceInbox';
import { ASHA_HOME_AREA } from '../data/regions';
import { useT } from '../i18n/useT';

export function AshaPortal() {
  const { medical, categorized } = useApp();
  const t = useT();
  const cohort = latestPerPatient(medical, categorized)
    .filter((v) => v.medical.village === ASHA_HOME_AREA)
    .sort((a, b) =>
    nextVisitDate(a.medical.visitDate).localeCompare(nextVisitDate(b.medical.visitDate)),
  );

  return (
    <div className="space-y-6">
      <aside className="rounded-lg border-l-4 border-teal bg-surface-raised p-4 text-sm text-ink-soft">
        <strong className="text-ink">Role scope:</strong> ASHA (Accredited Social Health Activist) Workers visit 10 to
        15 pregnant and postnatal mothers per assigned area (such as Yellapalem) on a weekly 7-day cycle. They do not
        clinically diagnose diseases; they screen symptoms, record mother's nutritional value, record infant's
        nutritional value, log family annual income, assign and track 12-digit RCH IDs, distribute ORS and IFA from
        their kit, demonstrate care, and lock physical proof forms into the local database.
      </aside>

      <GuidanceInbox />

      <VoiceCapture />

      <DigitalLock />

      <section>
        <h2 className="mb-2 text-lg font-semibold">{t('cohort.title', { area: ASHA_HOME_AREA, n: cohort.length })}</h2>
        <div className="overflow-x-auto rounded-lg border border-surface-sunk bg-surface-raised">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-sunk text-xs uppercase text-ink-soft">
              <tr>
                <th className="p-3">RCH</th>
                <th className="p-3">Mother</th>
                <th className="p-3">Last visit</th>
                <th className="p-3">Next visit due</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {cohort.map(({ medical: m, categorized: c }) => (
                <tr key={m.rchId} className="border-t border-surface-sunk">
                  <td className="p-3 font-mono" title={m.rchId}>
                    {rchAlias(m.rchId)}
                  </td>
                  <td className="p-3">{m.motherName}</td>
                  <td className="p-3">
                    {m.visitDate} · {m.visitType}
                    {m.visitDay != null && ` Day ${m.visitDay}`}
                  </td>
                  <td className="p-3">{nextVisitDate(m.visitDate)}</td>
                  <td className="p-3">
                    <TriageBadge level={c.triage} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
