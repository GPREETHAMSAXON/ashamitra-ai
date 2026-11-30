// Sub-view 3A: Government Official dashboard. Reads categorized_records
// only; one-click region filters; no SQL anywhere.

import { useMemo, useState } from 'react';
import { useApp } from '../../store/useApp';
import { districtStats, recommendSchemes, regionStats, type RegionStats } from '../../officials/aggregate';
import { TriageBadge } from '../../components/TriageBadge';
import { rchAlias } from '../../domain/types';
import { IndexCalculator } from './IndexCalculator';
import { StockpileDrawer } from './StockpileDrawer';
import { downloadText } from '../../lib/csv';
import { indexSummaryCsv, localDate } from '../../exports/exports';

const pct = (x: number | null) => (x == null ? '—' : `${Math.round(x * 100)}%`);

function IndexBar({ value }: { value: number | null }) {
  if (value == null) return <span>—</span>;
  const tone = value >= 7.5 ? 'bg-stable' : value >= 5.5 ? 'bg-watch' : 'bg-critical';
  return (
    <div className="flex items-center gap-2">
      <span className="w-8 font-mono font-semibold">{value.toFixed(1)}</span>
      <div className="h-2 w-24 rounded bg-surface-sunk" aria-hidden>
        <div className={`h-full rounded ${tone}`} style={{ width: `${value * 10}%` }} />
      </div>
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-surface-sunk bg-surface-raised p-3">
      <p className="text-xs uppercase text-ink-muted">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function OfficialDashboard() {
  const { medical, categorized, log } = useApp();
  const regions = useMemo(() => regionStats(medical, categorized), [medical, categorized]);
  const district = useMemo(() => districtStats(regions), [regions]);
  const [selected, setSelected] = useState<string | null>(null);
  const [stockpile, setStockpile] = useState(false);
  const s: RegionStats = regions.find((r) => r.region.village === selected) ?? district;
  const schemes = recommendSchemes(s);
  const regionRecords = medical.filter((m) => selected == null || m.village === selected);

  return (
    <div className="space-y-5">
      <aside className="rounded-lg border-l-4 border-teal bg-surface-raised p-4 text-sm text-ink-soft">
        <strong className="text-ink">Zero-SQL view:</strong> everything here comes from the bucketed <code>categorized_records</code> table (latest
        visit per mother). Tap a region to filter. No queries to write.
      </aside>

      <nav className="flex flex-wrap gap-1.5" aria-label="Region filter">
        {[null, ...regions.map((r) => r.region.village)].map((v) => (
          <button
            key={v ?? 'all'}
            type="button"
            aria-pressed={selected === v}
            onClick={() => setSelected(v)}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${selected === v ? 'border-ink bg-ink text-surface' : 'border-ink/20 bg-surface-raised hover:bg-surface'}`}
          >
            {v ?? 'All regions'}
          </button>
        ))}
      </nav>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-lg border-2 border-teal bg-surface-raised p-3 lg:col-span-2">
          <p className="text-xs uppercase text-ink-muted">Universal Index · {s.region.village}</p>
          <p className="text-5xl font-bold text-teal-dark">
            {s.avgIndex?.toFixed(1) ?? '—'}
            <span className="text-lg text-ink-muted"> / 10</span>
          </p>
          <p className="text-xs text-ink-muted">Mean across {s.mothers} mothers</p>
        </div>
        <Tile label="Any anemia (Hb < 11)" value={pct(s.anemiaShare)} hint={`${s.severeAnemia} severe`} />
        <Tile label="Low birth weight" value={pct(s.lbwShare)} hint={`of ${s.infants} infants weighed`} />
        <Tile label="Infants at risk" value={String(s.infantsAtRisk)} hint="LBW or danger sign (not a mortality rate)" />
        <Tile label="Low-income families" value={pct(s.lowIncomeShare)} />
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <TriageBadge level="CRITICAL PRIORITY" /> {s.triage.critical}
        <TriageBadge level="HIGH RISK WATCH" /> {s.triage.high}
        <TriageBadge level="NORMAL STABLE" /> {s.triage.normal}
        <button
          type="button"
          onClick={() => {
            downloadText(`ashamitra_universal_index_summary_${localDate()}.csv`, indexSummaryCsv(regions, district));
            log(`Export: Government Universal Index Summary CSV (${regions.length} regions + district total)`);
          }}
          className="ml-auto rounded border border-ink/20 bg-surface-raised px-4 py-2 text-sm font-semibold hover:bg-surface"
        >
          ⬇ Universal Index summary CSV
        </button>
        <button
          type="button"
          onClick={() => setStockpile(true)}
          className="rounded bg-ink px-4 py-2 text-sm font-semibold text-surface hover:bg-ink-soft"
        >
          View Stockpiled Medical Records and Safe Digital Lock Proofs
        </button>
      </div>

      <section className="overflow-x-auto rounded-lg border border-surface-sunk bg-surface-raised" aria-label="Region comparison">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-sunk text-xs uppercase text-ink-soft">
            <tr>
              <th className="p-3">Region</th>
              <th className="p-3">Density*</th>
              <th className="p-3">Mothers</th>
              <th className="p-3">Universal Index</th>
              <th className="p-3">Anemia</th>
              <th className="p-3">LBW</th>
              <th className="p-3">Low income</th>
              <th className="p-3">Critical</th>
              <th className="p-3">Food habits*</th>
            </tr>
          </thead>
          <tbody>
            {[...regions]
              .sort((a, b) => (a.avgIndex ?? 0) - (b.avgIndex ?? 0))
              .map((r) => (
                <tr
                  key={r.region.village}
                  onClick={() => setSelected(r.region.village)}
                  className={`cursor-pointer border-t border-surface-sunk hover:bg-surface ${selected === r.region.village ? 'bg-teal-light/30' : ''}`}
                >
                  <td className="p-3">
                    <p className="font-semibold">{r.region.village}</p>
                    <p className="text-xs text-ink-muted">{r.region.mandal} mandal</p>
                  </td>
                  <td className="p-3 font-mono text-xs">{r.region.densityPerKm2}/km²</td>
                  <td className="p-3">{r.mothers}</td>
                  <td className="p-3">
                    <IndexBar value={r.avgIndex} />
                  </td>
                  <td className="p-3">{pct(r.anemiaShare)}</td>
                  <td className="p-3">{pct(r.lbwShare)}</td>
                  <td className="p-3">{pct(r.lowIncomeShare)}</td>
                  <td className="p-3">{r.triage.critical}</td>
                  <td className="max-w-xs p-3 text-xs text-ink-soft">{r.region.foodHabits}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="p-3 text-xs text-ink-muted">
          Sorted lowest index first. *Density and food-habit notes are demo figures. Five neighbouring villages use synthetic cohorts.
        </p>
      </section>

      <section className="rounded-lg border border-surface-sunk bg-surface-raised p-4" aria-label="Targeted schemes">
        <h2 className="font-semibold">Schemes to prioritise · {s.region.village}</h2>
        {schemes.length === 0 ? (
          <p className="mt-1 text-sm text-ink-muted">No indicator crosses a prioritisation threshold.</p>
        ) : (
          <ul className="mt-2 grid gap-2 md:grid-cols-2">
            {schemes.map((x) => (
              <li key={x.scheme} className="rounded border border-surface-sunk p-3 text-sm">
                <p className="font-semibold">{x.scheme}</p>
                <p>{x.action}</p>
                <p className="mt-1 text-xs text-ink-muted">Why: {x.why}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-muted">Suggestions only. Each scheme’s own rules decide eligibility.</p>
      </section>

      <IndexCalculator records={regionRecords} />

      <section className="overflow-x-auto rounded-lg border border-surface-sunk bg-surface-raised" aria-label="Categorized records">
        <h2 className="p-3 font-semibold">Categorized records · {s.region.village} ({s.rows.length})</h2>
        <table className="w-full text-left text-xs">
          <thead className="bg-surface-sunk uppercase text-ink-soft">
            <tr>
              <th className="p-2">RCH</th>
              <th className="p-2">Area</th>
              <th className="p-2">Visit</th>
              <th className="p-2">Birth weight</th>
              <th className="p-2">Anemia</th>
              <th className="p-2">Income</th>
              <th className="p-2">Mother NV</th>
              <th className="p-2">Infant NV</th>
              <th className="p-2">Index</th>
              <th className="p-2">Triage</th>
            </tr>
          </thead>
          <tbody>
            {[...s.rows]
              .sort((a, b) => (a.universalIndex ?? 0) - (b.universalIndex ?? 0))
              .map((c) => (
                <tr key={c.recordId} className="border-t border-surface-sunk">
                  <td className="p-2 font-mono">…{rchAlias(c.rchId)}</td>
                  <td className="p-2">{c.village}</td>
                  <td className="p-2">{c.visitDate}</td>
                  <td className="p-2">{c.birthWeightTier ?? '—'}</td>
                  <td className="p-2">{c.anemiaTier ?? '—'}</td>
                  <td className="p-2">{c.incomeTier?.replaceAll('_', ' ') ?? '—'}</td>
                  <td className="p-2">{c.motherNutritionValue ?? '—'}</td>
                  <td className="p-2">{c.infantNutritionValue ?? '—'}</td>
                  <td className="p-2 font-semibold">{c.universalIndex?.toFixed(1) ?? '—'}</td>
                  <td className="p-2">
                    <TriageBadge level={c.triage} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      {stockpile && <StockpileDrawer village={selected} onClose={() => setStockpile(false)} />}
    </div>
  );
}
