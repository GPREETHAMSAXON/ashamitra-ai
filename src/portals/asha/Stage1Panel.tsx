import type { Stage1Result, ReplacementKind } from '../../voice/normalize';

const KIND_LABEL: Record<ReplacementKind, string> = {
  noise: 'Noise removed',
  'code-mix': 'Code-mix normalised',
  number: 'Number',
  unit: 'Unit',
  term: 'Medical term',
};

/** Raw ASR with pause markers rendered visibly, noise tags struck through. */
function RawText({ raw }: { raw: string }) {
  const parts = raw.split(/(\[[^\]]*\]|<sp>|<lp>)/g).filter(Boolean);
  return (
    <p className="font-mono text-xs leading-relaxed text-ink-soft">
      {parts.map((p, i) =>
        p.startsWith('[') ? (
          <del key={i} className="text-critical" title="Background noise removed by Stage 1">
            {p}
          </del>
        ) : p === '<sp>' ? (
          <span key={i} className="mx-0.5 rounded bg-surface-sunk px-1 text-ink-muted" title="Short pause">
            ‖
          </span>
        ) : p === '<lp>' ? (
          <span key={i} className="mx-0.5 rounded bg-teal-light px-1 text-teal-dark" title="Long pause">
            ‖‖
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}

export function Stage1Panel({ r }: { r: Stage1Result }) {
  const counts = r.replacements.reduce<Record<string, number>>((acc, x) => {
    acc[x.kind] = (acc[x.kind] ?? 0) + 1;
    return acc;
  }, {});
  const shown = r.replacements.filter((x) => x.kind === 'code-mix' || x.kind === 'number' || x.kind === 'unit');

  return (
    <section className="rounded-lg border border-surface-sunk bg-surface-raised p-4" aria-label="Stage 1 clarified transcript">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Stage 1 · Clarified transcript</h3>
        <span className="text-xs text-ink-muted">{r.latencyMs.toFixed(1)} ms · on device</span>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-ink-muted">Raw speech-to-text</p>
          <RawText raw={r.raw} />
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-ink-muted">Clarified (pause-and-stress punctuated)</p>
          <p className="text-sm leading-relaxed">{r.clean}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="badge bg-ink text-surface">Detected: {r.detected.label}</span>
        {Object.entries(counts).map(([k, n]) => (
          <span key={k} className="badge bg-surface-sunk text-ink-soft">
            {KIND_LABEL[k as ReplacementKind]}: {n}
          </span>
        ))}
      </div>
      {r.detected.evidence.length > 0 && (
        <p className="mt-1 text-xs text-ink-muted">Why: {r.detected.evidence.join(' · ')}</p>
      )}

      {shown.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer font-semibold text-teal-dark">
            Show {shown.length} normalisations (code-mix, numbers, units)
          </summary>
          <table className="mt-2 w-full text-left">
            <thead className="text-ink-muted">
              <tr>
                <th className="py-1 pr-2">Heard</th>
                <th className="py-1 pr-2">Normalised to</th>
                <th className="py-1">Type</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((x, i) => (
                <tr key={i} className="border-t border-surface-sunk">
                  <td className="py-1 pr-2 font-mono">{x.from}</td>
                  <td className="py-1 pr-2 font-mono">{x.to}</td>
                  <td className="py-1">{KIND_LABEL[x.kind]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
