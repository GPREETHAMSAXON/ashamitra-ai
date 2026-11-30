import { useApp, type Role } from '../store/useApp';
import { LANGUAGES, languageByCode } from '../i18n/languages';
import { useT } from '../i18n/useT';
import { coverage, LOW_CONFIDENCE, type StringKey } from '../i18n/strings';
import { formatBytes } from '../lib/format';

const ROLES: { id: Role; label: string; key: StringKey; sub: string }[] = [
  { id: 'asha', key: 'role.asha', label: 'ASHA Worker', sub: 'Field voice capture' },
  { id: 'doctor', key: 'role.doctor', label: 'Government Doctor', sub: 'Untampered records' },
  { id: 'officials', key: 'role.officials', label: 'Officials & Operators', sub: 'Universal Index' },
  { id: 'pharma', key: 'role.pharma', label: 'Pharma Research', sub: 'Anonymized data' },
];

export function Header() {
  const { role, setRole, languageCode, setLanguage, dialectId, setDialect, online, setOnline, dbStatus, toggleTelemetry, setInspectorOpen } =
    useApp();
  const lang = languageByCode(languageCode);
  const t = useT();
  const cov = Math.round(coverage(languageCode) * 100);

  return (
    <header className="sticky top-0 z-20 border-b border-ink/10 bg-ink text-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
        <div className="mr-auto">
          <h1 className="text-lg font-bold leading-tight">
            ASHAMitra <span className="text-teal-light">AI</span>
          </h1>
          <p className="text-xs text-surface/60">Voice-first offline public health records</p>
        </div>

        <label className="flex flex-col text-xs">
          <span className="mb-1 text-surface/60">{t('lang.label')}</span>
          <select
            className="rounded bg-ink-soft px-2 py-1.5 text-sm text-surface"
            value={languageCode}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Language"
          >
            <optgroup label="Currency-note panel languages">
              {LANGUAGES.filter((l) => l.onCurrencyPanel).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} · {l.native}
                </option>
              ))}
            </optgroup>
            <optgroup label="Also supported">
              {LANGUAGES.filter((l) => !l.onCurrencyPanel).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} · {l.native}
                </option>
              ))}
            </optgroup>
          </select>
          <span className="mt-0.5 text-[10px] text-surface/60">
            {languageCode === 'en-IN'
              ? 'Base language'
              : `${cov}% translated · machine draft${LOW_CONFIDENCE.has(languageCode) ? ' (low confidence)' : ''}, needs native review`}
          </span>
        </label>

        <label className="flex flex-col text-xs">
          <span className="mb-1 text-surface/60">{t('dialect.label')}</span>
          <select
            className="rounded bg-ink-soft px-2 py-1.5 text-sm text-surface"
            value={dialectId}
            onChange={(e) => setDialect(e.target.value)}
            aria-label="Regional accent or dialect"
          >
            {lang.dialects.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          role="switch"
          aria-checked={online}
          onClick={() => setOnline(!online)}
          className={`flex items-center gap-2 rounded px-3 py-2 text-left text-xs font-semibold ${
            online ? 'bg-teal text-white' : 'bg-ink-soft text-surface'
          }`}
        >
          <span
            aria-hidden
            className={`h-2.5 w-2.5 rounded-full ${online ? 'bg-teal-light' : 'bg-watch-bg'}`}
          />
          <span>
            {online ? t('mode.online') : t('mode.offline')}
            <span className={`block font-normal ${online ? 'text-white' : 'text-surface/80'}`}>
              {online
                ? 'Syncing to Doctor, Government & masked Pharma portals'
                : `Local DuckDB + LanceDB · ${formatBytes(dbStatus?.bytesUsed)} used`}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => setInspectorOpen(true)}
          className="rounded bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-teal-light"
        >
          🗄 {t('btn.inspector')}
        </button>

        <button
          type="button"
          onClick={toggleTelemetry}
          className="rounded border border-surface/30 px-3 py-2 text-xs font-semibold hover:bg-ink-soft"
        >
          {t('btn.telemetry')}
        </button>
      </div>

      <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4" aria-label="Stakeholder portals">
        {ROLES.map((r, i) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRole(r.id)}
            aria-current={role === r.id ? 'page' : undefined}
            className={`min-w-[180px] rounded-t px-4 py-2 text-left text-sm ${
              role === r.id ? 'bg-surface text-ink' : 'text-surface/80 hover:bg-ink-soft'
            }`}
          >
            <span className="font-semibold">
              {i + 1}. {t(r.key)}
            </span>
            <span className={`block text-xs ${role === r.id ? 'text-ink-muted' : 'text-surface/50'}`}>{r.sub}</span>
          </button>
        ))}
      </nav>
    </header>
  );
}
