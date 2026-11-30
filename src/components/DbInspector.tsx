// ─────────────────────────────────────────────────────────────
// Local Embedded Hybrid Database Inspector: file paths, the
// zero-external-servers notice, live DuckDB tables, the vector
// store, a read-only SQL box, and one-click exports.
// ─────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../store/useApp';
import * as repo from '../db/repo';
import type { InspectableTable, TableInfo } from '../db/repo';
import { DB_DISPLAY_PATH, DB_FILE, VECTOR_DISPLAY_PATH, type Row } from '../db/rows';
import { allProofs } from '../db/vectorStore';
import type { LockedProof } from '../lock/types';
import { BOX_LABELS, FORM_TYPE_LABEL } from '../lock/types';
import { formatBytes } from '../lib/format';
import { downloadText } from '../lib/csv';
import { indexSummaryCsv, localDate, medicalCategorizedCsv, pharmaCsv } from '../exports/exports';
import { districtStats, regionStats } from '../officials/aggregate';

type Tab = 'overview' | 'tables' | 'vectors' | 'sql' | 'exports';
const TABS: [Tab, string][] = [
  ['overview', 'Overview'],
  ['tables', 'DuckDB tables'],
  ['vectors', 'Vector store'],
  ['sql', 'Read-only SQL'],
  ['exports', 'Exports'],
];
const PAGE = 25;

function cell(v: unknown): string {
  if (v == null) return 'NULL';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
}

function Grid({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="p-3 text-xs text-ink-muted">No rows.</p>;
  const cols = Object.keys(rows[0]);
  return (
    <div className="max-h-[48vh] overflow-auto rounded border border-surface-sunk" tabIndex={0} role="region" aria-label="Query results">
      <table className="w-full text-left font-mono text-[11px]">
        <thead className="sticky top-0 bg-surface-sunk text-ink-soft">
          <tr>
            {cols.map((c) => (
              <th key={c} className="whitespace-nowrap px-2 py-1">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-surface-sunk align-top">
              {cols.map((c) => (
                <td key={c} className="whitespace-nowrap px-2 py-1" title={r[c] == null ? 'NULL' : String(typeof r[c] === 'object' ? JSON.stringify(r[c]) : r[c])}>
                  {cell(r[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DbInspector({ onClose }: { onClose: () => void }) {
  const { dbStatus, lockProofs, vectorBytes, medical, categorized, pharma, log } = useApp();
  const [tab, setTab] = useState<Tab>('overview');
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [table, setTable] = useState<InspectableTable>('medical_records');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [proofs, setProofs] = useState<LockedProof[] | null>(null);
  const [sql, setSql] = useState(
    'SELECT village, COUNT(*) AS visits, ROUND(AVG(universal_index), 1) AS avg_index\nFROM categorized_records\nGROUP BY village\nORDER BY avg_index',
  );
  const [sqlRows, setSqlRows] = useState<Row[] | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [sqlMs, setSqlMs] = useState<number | null>(null);

  const reloadOverview = useCallback(() => void repo.tableOverview().then(setTables), []);
  useEffect(reloadOverview, [reloadOverview, medical.length, lockProofs.length]);

  useEffect(() => {
    if (tab === 'tables') void repo.tableRows(table, PAGE, page * PAGE).then(setRows);
    if (tab === 'vectors' && proofs == null) void allProofs().then((p) => setProofs(p.sort((a, b) => a.lockedAt.localeCompare(b.lockedAt))));
  }, [tab, table, page, proofs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const info = tables.find((t) => t.name === table);
  const regions = useMemo(() => regionStats(medical, categorized), [medical, categorized]);

  async function runSql() {
    setSqlError(null);
    const t0 = performance.now();
    try {
      setSqlRows(await repo.inspect(sql));
      setSqlMs(performance.now() - t0);
    } catch (err) {
      setSqlRows(null);
      setSqlError(err instanceof Error ? err.message : String(err));
    }
  }

  function exportMedical() {
    downloadText(`ashamitra_medical_and_categorized_records_${localDate()}.csv`, medicalCategorizedCsv(medical, categorized));
    log(`Audit: exported Medical + Categorized Records CSV (${medical.length} identifiable visits)`);
  }
  function exportSummary() {
    downloadText(`ashamitra_universal_index_summary_${localDate()}.csv`, indexSummaryCsv(regions, districtStats(regions)));
    log(`Export: Government Universal Index Summary CSV (${regions.length} regions + district total)`);
  }
  function exportPharma() {
    if (!pharma || pharma.dataset.withheld) return;
    const p = pharma.dataset.persons;
    downloadText(`ashamitra_anonymized_research_${localDate(new Date(pharma.publishedAt))}.csv`, pharmaCsv(p));
    log(`Export: anonymized research CSV (${p.length} persons)`);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Local database inspector"
        className="my-4 w-full max-w-6xl rounded-lg bg-surface-raised p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">🗄 Local Embedded Hybrid Database Inspector</h2>
            <p className="text-xs text-ink-muted">Live view of what is stored on this device. Read-only.</p>
          </div>
          <button type="button" onClick={onClose} autoFocus className="rounded border border-ink/20 px-3 py-1 text-xs font-semibold hover:bg-surface">
            Close
          </button>
        </div>

        <div className="mb-4 flex flex-wrap gap-1 border-b border-surface-sunk" role="tablist">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`-mb-px rounded-t border px-3 py-1.5 text-sm font-semibold ${tab === id ? 'border-surface-sunk border-b-surface-raised text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="rounded-lg border-2 border-stable bg-stable-bg p-3 text-sm">
              <p className="font-semibold text-stable">Zero external database servers</p>
              <p className="text-ink-soft">
                No Postgres · No MySQL · No MongoDB · No Neon. Every table below is embedded and stored inside this app’s own storage on
                this device. Data leaves only through the Online sync to the portals.
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <section className="rounded border border-surface-sunk p-3 text-xs">
                <p className="mb-1 text-sm font-semibold">DuckDB · relational</p>
                <p className="break-all font-mono">{DB_DISPLAY_PATH}</p>
                <p className="mt-1 text-ink-muted">
                  Web build location: browser private file system (OPFS) · <span className="font-mono">opfs://{DB_FILE}</span>
                </p>
                <p className="mt-1">
                  Engine DuckDB-WASM {dbStatus?.engineVersion ?? '…'} · mode {dbStatus?.mode ?? '…'} · {formatBytes(dbStatus?.bytesUsed)} in use (4.8 MB budget)
                </p>
              </section>
              <section className="rounded border border-surface-sunk p-3 text-xs">
                <p className="mb-1 text-sm font-semibold">Vector store · Safe Digital Lock</p>
                <p className="break-all font-mono">{VECTOR_DISPLAY_PATH}</p>
                <p className="mt-1 text-ink-muted">
                  Web build location: IndexedDB <span className="font-mono">ashamitra-lancedb / digital_lock_vectors</span> (LanceDB row shape)
                </p>
                <p className="mt-1">
                  {lockProofs.length} proofs · 256-d vectors · {formatBytes(vectorBytes)}
                </p>
              </section>
            </div>
            <section>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-sm font-semibold">DuckDB tables</p>
                <button type="button" onClick={reloadOverview} className="text-xs font-semibold text-teal-dark">
                  ↻ Refresh
                </button>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-sunk text-xs uppercase text-ink-soft">
                  <tr>
                    <th className="p-2">Table</th>
                    <th className="p-2">Rows</th>
                    <th className="p-2">Columns</th>
                    <th className="p-2">Used by</th>
                  </tr>
                </thead>
                <tbody>
                  {tables.map((t) => (
                    <tr
                      key={t.name}
                      className="cursor-pointer border-t border-surface-sunk hover:bg-surface"
                      onClick={() => {
                        setTable(t.name);
                        setPage(0);
                        setTab('tables');
                      }}
                    >
                      <td className="p-2 font-mono">{t.name}</td>
                      <td className="p-2">{t.rows}</td>
                      <td className="p-2">{t.columns.length}</td>
                      <td className="p-2 text-xs text-ink-muted">
                        {
                          {
                            medical_records: 'Doctors (untampered raw values)',
                            categorized_records: 'Officials (tiers, scores, Universal Index)',
                            lock_proofs: 'Safe Digital Lock index (images in vector store)',
                            doctor_guidance: 'Doctor → ASHA guidance',
                            extractions: 'Stage 2 output per visit (operator view)',
                            operator_verifications: 'Data operator verify / mismatch',
                            app_meta: 'Seeding flags, device salt (masked), pharma snapshot',
                          }[t.name]
                        }
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {tab === 'tables' && (
          <div className="space-y-3">
            <nav className="flex flex-wrap gap-1.5" aria-label="Table">
              {tables.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  aria-pressed={table === t.name}
                  onClick={() => {
                    setTable(t.name);
                    setPage(0);
                  }}
                  className={`rounded-full border px-3 py-1 font-mono text-xs ${table === t.name ? 'border-ink bg-ink text-surface' : 'border-ink/20 hover:bg-surface'}`}
                >
                  {t.name} ({t.rows})
                </button>
              ))}
            </nav>
            {info && (
              <details className="text-xs">
                <summary className="cursor-pointer font-semibold text-teal-dark">Schema: {info.columns.length} columns</summary>
                <p className="mt-1 font-mono text-ink-soft">{info.columns.map((c) => `${c.name} ${c.type}`).join(' · ')}</p>
              </details>
            )}
            <Grid rows={rows} />
            {info && (
              <div className="flex items-center gap-2 text-xs">
                <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded border border-ink/20 px-2 py-1 disabled:opacity-40">
                  ← Prev
                </button>
                <span>
                  Rows {info.rows === 0 ? 0 : page * PAGE + 1}–{Math.min(info.rows, (page + 1) * PAGE)} of {info.rows}
                </span>
                <button type="button" disabled={(page + 1) * PAGE >= info.rows} onClick={() => setPage((p) => p + 1)} className="rounded border border-ink/20 px-2 py-1 disabled:opacity-40">
                  Next →
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'vectors' && (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto" tabIndex={0} role="region" aria-label="Vector store entries">
            {proofs == null && <p className="text-sm text-ink-muted">Loading…</p>}
            {proofs?.length === 0 && <p className="text-sm text-ink-muted">No proofs locked.</p>}
            {proofs?.map((p) => (
              <article key={p.id} className="flex gap-3 rounded border border-surface-sunk p-2 text-xs">
                <img src={p.dataUrl} alt="" className="h-20 w-14 flex-none rounded border border-surface-sunk object-cover" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p>
                    <span className="font-mono font-semibold">{p.id}</span> · RCH {p.rchId} · slot {p.slot + 1} · {FORM_TYPE_LABEL[p.formType]} · {p.source}
                  </p>
                  <p className="truncate font-mono text-ink-soft">sha256 {p.sha256}</p>
                  <p className="truncate font-mono text-ink-soft">
                    vector[{p.vector.length}] = [{p.vector.slice(0, 6).join(', ')}, …]
                  </p>
                  <p className="font-mono text-ink-soft">
                    {BOX_LABELS.map((l) => {
                      const b = p.boxes.find((x) => x.label === l.id);
                      return `${l.short} ${b ? `[${b.bbox.join(',')}] ${b.confidence.toFixed(2)}` : '—'}`;
                    }).join(' · ')}
                  </p>
                  <p className="text-ink-muted">
                    locked {new Date(p.lockedAt).toLocaleString('en-IN')} by {p.ashaWorkerId} · {formatBytes(p.dataUrl.length)}
                    {p.flags?.length ? <span className="ml-1 text-watch">· ⚑ {p.flags.length} flag</span> : null}
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}

        {tab === 'sql' && (
          <div className="space-y-2">
            <p className="text-xs text-ink-muted">
              For technical users. One SELECT, WITH, DESCRIBE or SHOW statement; results capped at 200 rows. Writes, settings, file and
              network functions are blocked. Officials never need this: their dashboard is zero-SQL.
            </p>
            <textarea value={sql} onChange={(e) => setSql(e.target.value)} rows={5} className="w-full rounded border border-ink/20 p-2 font-mono text-xs" aria-label="SQL query" spellCheck={false} />
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => void runSql()} className="rounded bg-ink px-4 py-2 text-xs font-semibold text-surface hover:bg-ink-soft">
                Run read-only query
              </button>
              {sqlRows && sqlMs != null && (
                <span className="text-xs text-ink-muted">
                  {sqlRows.length} rows · {sqlMs.toFixed(1)} ms
                </span>
              )}
            </div>
            {sqlError && (
              <p className="rounded bg-critical-bg p-2 text-xs text-critical" role="alert">
                {sqlError}
              </p>
            )}
            {sqlRows && <Grid rows={sqlRows} />}
          </div>
        )}

        {tab === 'exports' && (
          <div className="grid gap-3 md:grid-cols-3">
            <section className="flex flex-col rounded border border-surface-sunk p-3 text-sm">
              <p className="font-semibold">Medical and Categorized Records CSV</p>
              <p className="mt-1 flex-1 text-xs text-ink-soft">
                Every visit ({medical.length}): untampered raw values plus tiers, sub-scores, Universal Index and triage, joined on record_id.
              </p>
              <p className="mt-2 rounded bg-watch-bg p-2 text-xs text-watch">Contains names and RCH IDs. Each export is recorded in the audit log.</p>
              <button type="button" onClick={exportMedical} className="mt-2 rounded bg-ink px-3 py-2 text-xs font-semibold text-surface hover:bg-ink-soft">
                ⬇ Download CSV
              </button>
            </section>
            <section className="flex flex-col rounded border border-surface-sunk p-3 text-sm">
              <p className="font-semibold">Government Universal Index Summary CSV</p>
              <p className="mt-1 flex-1 text-xs text-ink-soft">
                One row per region ({regions.length}) plus the district total: index, anemia, LBW, income, triage counts and schemes to prioritise.
                Aggregates only.
              </p>
              <button type="button" onClick={exportSummary} className="mt-2 rounded bg-ink px-3 py-2 text-xs font-semibold text-surface hover:bg-ink-soft">
                ⬇ Download CSV
              </button>
            </section>
            <section className="flex flex-col rounded border border-surface-sunk p-3 text-sm">
              <p className="font-semibold">Anonymized Pharmaceutical Research CSV</p>
              <p className="mt-1 flex-1 text-xs text-ink-soft">
                {pharma && !pharma.dataset.withheld
                  ? `The last published snapshot: ${pharma.dataset.persons.length} persons (Person A–${pharma.dataset.persons[pharma.dataset.persons.length - 1]?.person.replace('Person ', '')}).`
                  : 'Not published yet: switch Online to share the anonymized dataset first.'}
              </p>
              <button
                type="button"
                onClick={exportPharma}
                disabled={!pharma || pharma.dataset.withheld}
                className="mt-2 rounded bg-ink px-3 py-2 text-xs font-semibold text-surface hover:bg-ink-soft disabled:opacity-40"
              >
                ⬇ Download CSV
              </button>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
