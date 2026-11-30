import { useState } from 'react';
import { useApp } from '../store/useApp';
import { DB_DISPLAY_PATH, VECTOR_DISPLAY_PATH } from '../db/rows';
import { dialectFor, languageByCode } from '../i18n/languages';
import { formatBytes, formatTime } from '../lib/format';

type StageStatus = 'LIVE' | 'SIMULATED' | 'PLANNED';

const STATUS_CLASS: Record<StageStatus, string> = {
  LIVE: 'badge-stable',
  SIMULATED: 'badge-watch',
  PLANNED: 'badge bg-surface-sunk text-ink-soft',
};

const PIPELINE: { stage: string; name: string; detail: string; status: StageStatus }[] = [
  {
    stage: 'Stage 1',
    name: 'On-device speech-to-text + clarify',
    detail: 'LIVE: noise gate, pause-and-stress punctuation, number words, units, Telugu/Hindi/Odia code-mix lexicon, dialect detection. LIVE: on-device speech recognition (Meta Omnilingual ASR 300M, int8, Apache-2.0) via onnxruntime-web in a Web Worker; audio never leaves the device. Language hint from the transcript’s script. PLANNED: dialect classifier (Vaani-trained) and punctuation model.',
    status: 'LIVE',
  },
  {
    stage: 'Stage 2',
    name: 'Parallel decision engine (OS1 / Jeb contract)',
    detail: 'LIVE: RuleEngine v0 answers every typed question in parallel with capped confidence (0.00–0.98). Set VITE_OS1_URL to route to OS1.',
    status: 'LIVE',
  },
  {
    stage: 'Stage 3',
    name: 'Piper TTS follow-up',
    detail: 'LIVE: spoken follow-up and confirmation read-back using this device’s speech voices. Piper TTS replaces it in Track B.',
    status: 'LIVE',
  },
  {
    stage: 'Orchestration',
    name: 'Pipecat (reference)',
    detail: 'Reference pipeline for the server/desktop build; on-device build uses a native pipeline.',
    status: 'PLANNED',
  },
];

export function TelemetryDrawer() {
  const { telemetryOpen, toggleTelemetry, dbStatus, dbState, syncLog, online, languageCode, dialectId, resetDemo, lockProofs, vectorBytes } =
    useApp();
  const [resetting, setResetting] = useState(false);
  const lang = languageByCode(languageCode);
  const dialect = dialectFor(languageCode, dialectId);

  const onReset = async () => {
    setResetting(true);
    try {
      await resetDemo();
    } finally {
      setResetting(false);
    }
  };

  return (
    <section
      className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/20 bg-surface-raised shadow-[0_-4px_16px_rgba(15,27,42,0.08)]"
      aria-label="System architecture and local engine telemetry"
    >
      <button
        type="button"
        onClick={toggleTelemetry}
        aria-expanded={telemetryOpen}
        className="flex w-full flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2 text-left text-xs text-ink-soft hover:bg-surface"
      >
        <span className="font-semibold text-ink">{telemetryOpen ? '▾' : '▸'} System architecture & local engine telemetry</span>
        <span>
          DuckDB: <strong>{dbState === 'ready' ? `${dbStatus?.medicalCount ?? 0} records` : dbState.toUpperCase()}</strong>
        </span>
        <span>
          Storage: <strong>{dbStatus?.mode === 'opfs-file' ? 'device file (OPFS)' : 'memory + snapshot'}</strong>
        </span>
        <span>
          Size: <strong>{formatBytes(dbStatus?.bytesUsed)}</strong> / 4.8 MB budget
        </span>
        <span>
          Lock proofs: <strong>{lockProofs.length}</strong> ({formatBytes(vectorBytes)})
        </span>
        <span>
          Network: <strong>{online ? 'ONLINE' : 'OFFLINE'}</strong>
        </span>
        <span>
          Voice: <strong>{lang.name} · {dialect.label}</strong>
        </span>
      </button>

      {telemetryOpen && (
        <div className="grid max-h-[55vh] gap-4 overflow-y-auto border-t border-surface-sunk p-4 text-sm md:grid-cols-3">
          <div>
            <h3 className="mb-2 font-semibold">A · Client layer</h3>
            <p className="text-ink-soft">
              Flutter mobile shell for 128 GB / 256 GB Android phones (Track B). This web workspace runs the same data
              layer in the browser: records stay in this device's storage.
            </p>
            <h3 className="mb-2 mt-4 font-semibold">Accent profile</h3>
            <p className="text-ink-soft">{dialect.note}</p>
          </div>

          <div>
            <h3 className="mb-2 font-semibold">B · Offline voice pipeline</h3>
            <ul className="space-y-2">
              {PIPELINE.map((p) => (
                <li key={p.stage} className="rounded border border-surface-sunk p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {p.stage}: {p.name}
                    </span>
                    <span className={STATUS_CLASS[p.status]}>{p.status}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{p.detail}</p>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-2 font-semibold">C · Embedded local database</h3>
            <dl className="space-y-1 text-xs">
              <div>
                <dt className="text-ink-muted">DuckDB file</dt>
                <dd className="break-all font-mono">{DB_DISPLAY_PATH}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Vector store (Safe Digital Lock)</dt>
                <dd className="break-all font-mono">{VECTOR_DISPLAY_PATH}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Engine</dt>
                <dd>DuckDB-WASM {dbStatus?.engineVersion ?? '…'} · {dbStatus?.mode ?? '…'}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Tables</dt>
                <dd>
                  medical_records: {dbStatus?.medicalCount ?? 0} · categorized_records: {dbStatus?.categorizedCount ?? 0} · lock_proofs:{' '}
                  {lockProofs.length}
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">Vector store</dt>
                <dd>
                  digital_lock_vectors: {lockProofs.length} proofs · 256-d vectors · {formatBytes(vectorBytes)} (IndexedDB)
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">External database servers</dt>
                <dd className="font-semibold">None (no Postgres, MySQL, MongoDB or Neon)</dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={onReset}
              disabled={resetting || dbState !== 'ready'}
              className="mt-3 rounded border border-ink/20 px-3 py-1.5 text-xs font-semibold hover:bg-surface disabled:opacity-50"
            >
              {resetting ? 'Resetting…' : 'Reset demo data'}
            </button>

            <h3 className="mb-1 mt-4 font-semibold">Sync log</h3>
            <ol className="max-h-32 space-y-0.5 overflow-y-auto font-mono text-xs text-ink-soft" tabIndex={0} aria-label="Sync and audit log">
              {syncLog.length === 0 && <li>No events yet</li>}
              {syncLog.map((e, i) => (
                <li key={`${e.at}-${i}`}>
                  {formatTime(e.at)} · {e.message}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
