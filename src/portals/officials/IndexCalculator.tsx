// Transparent, interactive Universal Index formula box.

import { useMemo, useState } from 'react';
import type { MedicalRecord } from '../../domain/types';
import { rchAlias } from '../../domain/types';
import { label } from '../../lib/format';
import { DEFAULT_INPUTS, FORMULA_TERMS, INDEX_WEIGHTS, inputsFromRecord, simulate, type SimInputs } from '../../officials/indexSim';

function Slider(props: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; disabled?: boolean; format?: (v: number) => string }) {
  const id = `sl-${props.label.replace(/\W+/g, '-')}`;
  return (
    <div className={props.disabled ? 'opacity-40' : ''}>
      <label htmlFor={id} className="flex justify-between text-xs">
        <span className="font-semibold">{props.label}</span>
        <span className="font-mono">
          {props.format ? props.format(props.value) : props.value} {props.unit}
        </span>
      </label>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="w-full accent-teal"
      />
    </div>
  );
}

export function IndexCalculator({ records }: { records: MedicalRecord[] }) {
  const [x, setX] = useState<SimInputs>(DEFAULT_INPUTS);
  const [preset, setPreset] = useState('default');
  const r = useMemo(() => simulate(x), [x]);
  const set = (patch: Partial<SimInputs>) => {
    setX((prev) => ({ ...prev, ...patch }));
    setPreset('custom');
  };

  return (
    <section className="rounded-lg border-2 border-teal bg-surface-raised p-4" aria-label="Universal Index formula calculator">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Universal Index formula · try it live</h2>
        <select
          value={preset}
          onChange={(e) => {
            const v = e.target.value;
            setPreset(v);
            if (v === 'default') setX(DEFAULT_INPUTS);
            const rec = records.find((m) => m.recordId === v);
            if (rec) setX(inputsFromRecord(rec));
          }}
          className="rounded border border-ink/20 px-2 py-1 text-xs"
          aria-label="Load values"
        >
          <option value="default">Sujatha, RCH 4092 · Day 7 (voice sample)</option>
          {preset === 'custom' && <option value="custom">Custom values</option>}
          {records.slice(0, 40).map((m) => (
            <option key={m.recordId} value={m.recordId}>
              RCH …{rchAlias(m.rchId)} · {m.village} · {m.visitType}
            </option>
          ))}
        </select>
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={x.includeInfant} onChange={(e) => set({ includeInfant: e.target.checked })} />
            Include infant (postnatal visit). Untick for a pregnancy (ANC) visit.
          </label>
          <Slider label="Baby weight" unit="kg" min={1} max={4.8} step={0.05} value={x.infantWeightKg} onChange={(v) => set({ infantWeightKg: v })} disabled={!x.includeInfant} format={(v) => v.toFixed(2)} />
          <Slider label="Infant temperature" unit="°F" min={94} max={103} step={0.1} value={x.infantTempF} onChange={(v) => set({ infantTempF: v })} disabled={!x.includeInfant} format={(v) => v.toFixed(1)} />
          <Slider label="Infant breathing" unit="/min" min={20} max={80} step={1} value={x.respRatePerMin} onChange={(v) => set({ respRatePerMin: v })} disabled={!x.includeInfant} />
          <div className={`grid grid-cols-2 gap-2 text-xs ${x.includeInfant ? '' : 'opacity-40'}`}>
            <label>
              <span className="font-semibold">Umbilical cord</span>
              <select disabled={!x.includeInfant} value={x.cord} onChange={(e) => set({ cord: e.target.value as SimInputs['cord'] })} className="mt-1 w-full rounded border border-ink/20 px-2 py-1">
                {(['dry', 'moist', 'red_or_pus'] as const).map((o) => (
                  <option key={o} value={o}>{label(o)}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="font-semibold">Breastfeeding</span>
              <select disabled={!x.includeInfant} value={x.breastfeeding} onChange={(e) => set({ breastfeeding: e.target.value as SimInputs['breastfeeding'] })} className="mt-1 w-full rounded border border-ink/20 px-2 py-1">
                {(['well', 'poor', 'not_feeding'] as const).map((o) => (
                  <option key={o} value={o}>{label(o)}</option>
                ))}
              </select>
            </label>
          </div>
          <Slider label="Mother hemoglobin" unit="g/dL" min={5} max={14} step={0.1} value={x.motherHb} onChange={(v) => set({ motherHb: v })} format={(v) => v.toFixed(1)} />
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={x.fever} onChange={(e) => set({ fever: e.target.checked })} /> Mother fever
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={x.bleeding} onChange={(e) => set({ bleeding: e.target.checked })} /> Mother bleeding
            </label>
          </div>
          <Slider label="Family annual income" unit="" min={0} max={600_000} step={2_000} value={x.incomeInr} onChange={(v) => set({ incomeInr: v })} format={(v) => `INR ${v.toLocaleString('en-IN')}`} />
        </div>

        <div>
          <pre className="overflow-x-auto rounded bg-ink p-3 font-mono text-xs leading-relaxed text-surface" aria-label="Formula with current values">
            {'Universal_Index (1 to 10) = round(\n'}
            {FORMULA_TERMS.map((t, i) => {
              const s = r.subScores[t.key];
              const w = INDEX_WEIGHTS[t.key].toFixed(2);
              return `  ${w} × ${t.label.padEnd(38)} ${s == null ? '   n/a' : s.toFixed(1).padStart(6)}${i < FORMULA_TERMS.length - 1 ? ' +' : ','}\n`;
            })}
            {'  1)'}
          </pre>
          <div className="mt-3 flex items-end gap-3">
            <p className="text-5xl font-bold text-teal-dark" aria-live="polite">
              {r.index?.toFixed(1) ?? '—'}
            </p>
            <p className="pb-1 text-sm text-ink-muted">/ 10</p>
          </div>
          {r.usedWeight < 1 && (
            <p className="mt-1 text-xs text-watch">
              No infant on this visit: the available weights ({Math.round(r.usedWeight * 100)}%) are rescaled so the index stays on 1–10.
            </p>
          )}
          <div className="mt-3 space-y-1" aria-label="Contribution of each score">
            {FORMULA_TERMS.map((t) => {
              const c = r.contributions[t.key];
              if (c == null) return null;
              return (
                <div key={t.key} className="flex items-center gap-2 text-xs">
                  <span className="w-48 truncate text-ink-soft">{t.label.replaceAll('_', ' ')}</span>
                  <div className="h-2 flex-1 rounded bg-surface-sunk">
                    <div className="h-full rounded bg-teal" style={{ width: `${Math.min(100, (c / 2) * 100)}%` /* one term contributes at most 0.20 × 10 = 2 */ }} />
                  </div>
                  <span className="w-10 text-right font-mono">{c.toFixed(2)}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            Tiers: birth weight {r.birthWeightTier ?? '—'} · anemia {r.anemiaTier ?? '—'} · income {r.incomeTier?.replaceAll('_', ' ') ?? '—'}. Same scoring
            code as the stored categorized_records.
          </p>
        </div>
      </div>
    </section>
  );
}
