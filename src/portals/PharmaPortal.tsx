// ─────────────────────────────────────────────────────────────
// Portal 4: Pharmaceutical and consumer-welfare research.
// Reads ONLY the published anonymized snapshot (shared while Online).
// ─────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useApp } from '../store/useApp';
import { K_ANON } from '../pharma/anonymize';
import { groupStats, kitTrend, zoneBreakdown } from '../pharma/analytics';
import { pendingSince } from '../pharma/publish';
import { downloadText } from '../lib/csv';
import { localDate, pharmaCsv } from '../exports/exports';

function Distribution({ title, data, note }: { title: string; data: Record<string, number>; note?: string }) {
  const entries = Object.entries(data);
  const max = Math.max(1, ...entries.map(([, v]) => v));
  return (
    <section className="rounded-lg border border-surface-sunk bg-surface-raised p-3" aria-label={title}>
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-xs text-ink-muted">{note ?? 'Withheld: group smaller than 5.'}</p>
      ) : (
        <ul className="space-y-1">
          {entries.map(([k, v]) => (
            <li key={k} className="flex items-center gap-2 text-xs">
              <span className="w-24 shrink-0 text-ink-soft">{k.replaceAll('_', ' ')}</span>
              <div className="h-3 flex-1 rounded bg-surface-sunk">
                <div className="h-full rounded bg-teal" style={{ width: `${(v / max) * 100}%` }} />
              </div>
              <span className="w-6 text-right font-mono">{v}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-surface-sunk bg-surface-raised p-3">
      <p className="text-xs uppercase text-ink-muted">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

const fmt = (x: number | null, digits = 1) => (x == null ? '—' : x.toFixed(digits));

export function PharmaPortal() {
  const { pharma, online, medical, setOnline } = useApp();
  const [zone, setZone] = useState<string>('All zones');
  const persons = pharma?.dataset.persons ?? [];
  const groups = useMemo(() => zoneBreakdown(persons), [persons]);
  const shown = zone === 'All zones' ? persons : persons.filter((p) => p.zone === zone);
  const g = useMemo(() => groupStats(zone, shown), [zone, shown]);
  const trend = useMemo(() => kitTrend(shown), [shown]);
  const pending = pendingSince(medical, pharma);
  const anemiaTotal = Object.values(g.anemia).reduce((a, b) => a + b, 0);
  const anemic = anemiaTotal ? (anemiaTotal - (g.anemia.NORMAL ?? 0)) / anemiaTotal : null;

  return (
    <div className="space-y-5">
      <aside className="rounded-lg border-l-4 border-ink bg-surface-raised p-4 text-sm text-ink-soft">
        <p className="mb-2">
          <span className="badge mr-2 bg-ink text-surface">Anonymized Masked Dataset</span>
          For researchers studying regional nutritional deficiencies to design safer supplements and medicines for mothers and infants.
        </p>
        <ul className="grid gap-x-6 gap-y-1 text-xs md:grid-cols-2">
          <li>✓ Removed: mother’s name, 12-digit RCH ID, village, ASHA ID, exact dates, symptom text, voice audio</li>
          <li>✓ Generalised: village → zone of two villages; age, Hb and birth weight → bands; date → month</li>
          <li>✓ Person A, B, C… order set by a salt that never leaves the device</li>
          <li>✓ k = {K_ANON}: every published zone × age band × stage group has at least {K_ANON} people</li>
          <li>✓ Only mothers who gave research consent{pharma ? ` (${pharma.dataset.excludedNoConsent} without consent excluded)` : ''}</li>
          <li>✓ Any zone or week with fewer than {K_ANON} people is withheld from the analytics</li>
        </ul>
      </aside>

      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-raised p-3 text-sm">
        {pharma ? (
          <span>
            Published <strong>{new Date(pharma.publishedAt).toLocaleString('en-IN')}</strong> · {persons.length} persons
            {pharma.dataset.generalisedCells > 0 && ` · ${pharma.dataset.generalisedCells} quasi-identifier cells generalised to *`}
          </span>
        ) : (
          <span className="font-semibold">Nothing has been shared with the research portal yet.</span>
        )}
        {!online && (
          <span className="badge bg-watch-bg text-watch">
            OFFLINE{pending > 0 ? ` · ${pending} consenting visit${pending > 1 ? 's' : ''} waiting to sync` : ''}
          </span>
        )}
        {!online && (
          <button type="button" onClick={() => setOnline(true)} className="rounded bg-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-dark">
            Go Online and publish
          </button>
        )}
        {pharma && !pharma.dataset.withheld && (
          <button
            type="button"
            onClick={() => downloadText(`ashamitra_anonymized_research_${localDate(new Date(pharma.publishedAt))}.csv`, pharmaCsv(persons))}
            className="ml-auto rounded bg-ink px-4 py-2 text-xs font-semibold text-surface hover:bg-ink-soft"
          >
            ⬇ Anonymized dataset CSV (Person A–{persons.length ? persons[persons.length - 1].person.replace('Person ', '') : ''})
          </button>
        )}
      </div>

      {pharma?.dataset.withheld && (
        <p className="rounded bg-watch-bg p-3 text-sm text-watch">Withheld: fewer than {K_ANON} consenting mothers, so no data can be published safely.</p>
      )}

      {pharma && !pharma.dataset.withheld && (
        <>
          <nav className="flex flex-wrap gap-1.5" aria-label="Zone filter">
            {groups.map((x) => (
              <button
                key={x.label}
                type="button"
                aria-pressed={zone === x.label}
                onClick={() => setZone(x.label === 'Zone suppressed (*)' ? '*' : x.label)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${zone === x.label || (zone === '*' && x.label.startsWith('Zone suppressed')) ? 'border-ink bg-ink text-surface' : 'border-ink/20 hover:bg-surface'}`}
              >
                {x.label} ({x.n})
              </button>
            ))}
          </nav>

          {g.withheld ? (
            <p className="rounded bg-watch-bg p-3 text-sm text-watch">This group has fewer than {K_ANON} people: statistics withheld.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <Tile label="Persons" value={String(g.n)} />
                <Tile label="Mean Hb (g/dL)" value={fmt(g.meanHb)} />
                <Tile label="Any anemia (Hb < 11)" value={anemic == null ? '—' : `${Math.round(anemic * 100)}%`} />
                <Tile label="Mother nutrition" value={`${fmt(g.meanMotherNV)} / 10`} />
                <Tile label="Infant nutrition" value={g.meanInfantNV == null ? 'withheld' : `${fmt(g.meanInfantNV)} / 10`} />
                <Tile label="IFA per mother" value={fmt(g.ifaPerMother)} />
              </div>

              <div className="grid gap-3 lg:grid-cols-3">
                <Distribution title="Hemoglobin bands (g/dL)" data={g.hbBands} />
                <Distribution title="Anemia tiers (WHO, pregnancy)" data={g.anemia} />
                <Distribution
                  title={`Birth weight tiers (${g.infantsWeighed} infants)`}
                  data={g.birthWeight}
                  note={`Withheld: fewer than ${K_ANON} infants weighed in this group.`}
                />
              </div>

              <section className="rounded-lg border border-surface-sunk bg-surface-raised p-3" aria-label="ORS and IFA trend">
                <h2 className="mb-2 text-sm font-semibold">ORS and IFA handed out, by ISO week</h2>
                <table className="w-full text-left text-xs">
                  <thead className="text-ink-muted">
                    <tr>
                      <th className="py-1">Week</th>
                      <th className="py-1">Mothers</th>
                      <th className="py-1">ORS packets</th>
                      <th className="py-1">IFA tablets</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trend.map((w) => (
                      <tr key={w.week} className="border-t border-surface-sunk">
                        <td className="py-1 font-mono">{w.week}</td>
                        <td className="py-1">{w.mothers}</td>
                        <td className="py-1">{w.ors}</td>
                        <td className="py-1">{w.ifa}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-1 text-xs text-ink-muted">
                  Totals: {g.orsTotal} ORS packets ({fmt(g.orsPerMother)} per mother) · {g.ifaTotal} IFA tablets ({fmt(g.ifaPerMother)} per mother).
                  Weeks with fewer than {K_ANON} mothers are merged with the next week.
                </p>
              </section>
            </>
          )}

          <section className="overflow-x-auto rounded-lg border border-surface-sunk bg-surface-raised" aria-label="Anonymized persons">
            <h2 className="p-3 text-sm font-semibold">Anonymized persons ({shown.length})</h2>
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-sunk uppercase text-ink-soft">
                <tr>
                  <th className="p-2">Person</th>
                  <th className="p-2">Zone</th>
                  <th className="p-2">Age band</th>
                  <th className="p-2">Stage</th>
                  <th className="p-2">Month</th>
                  <th className="p-2">Hb</th>
                  <th className="p-2">Anemia</th>
                  <th className="p-2">Birth weight</th>
                  <th className="p-2">Mother NV</th>
                  <th className="p-2">Infant NV</th>
                  <th className="p-2">Income tier</th>
                  <th className="p-2">ORS</th>
                  <th className="p-2">IFA</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.person} className="border-t border-surface-sunk">
                    <td className="p-2 font-semibold">{p.person}</td>
                    <td className="p-2">{p.zone}</td>
                    <td className="p-2">{p.ageBand}</td>
                    <td className="p-2">{p.stage}</td>
                    <td className="p-2">{p.month}</td>
                    <td className="p-2">{p.hbBand ?? '—'}</td>
                    <td className="p-2">{p.anemiaTier ?? '—'}</td>
                    <td className="p-2">{p.birthWeightBand ? `${p.birthWeightBand} · ${p.birthWeightTier}` : '—'}</td>
                    <td className="p-2">{p.motherNV ?? '—'}</td>
                    <td className="p-2">{p.infantNV ?? '—'}</td>
                    <td className="p-2">{p.incomeTier?.replaceAll('_', ' ') ?? '—'}</td>
                    <td className="p-2">{p.orsPackets}</td>
                    <td className="p-2">{p.ifaTablets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
