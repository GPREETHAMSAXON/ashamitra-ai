import { useEffect, useState } from 'react';
import type { FieldAnswer, TypedQuestion } from '../../engine/contract';
import type { CategorizedRecord, MedicalRecord } from '../../domain/types';
import { rchAlias } from '../../domain/types';
import { label } from '../../lib/format';
import { speakLocalized, stopSpeaking, ttsSupported } from '../../voice/tts';
import { useApp } from '../../store/useApp';
import { EN, translate, type StringKey } from '../../i18n/strings';
import { languageByCode } from '../../i18n/languages';

type T = (key: StringKey, vars?: Record<string, string | number>) => string;

interface Props {
  pending: TypedQuestion[];
  answers: FieldAnswer[];
  record: MedicalRecord;
  categorized: CategorizedRecord;
  speakAloud: boolean;
  saving: boolean;
  onAnswer: (id: string, value: string | number | boolean) => void;
  onCommit: () => void;
}

export function visitSummary(r: MedicalRecord, c: CategorizedRecord, t: T): string {
  const v = { name: r.motherName, rch: rchAlias(r.rchId), day: r.visitDay ?? '?' };
  if (r.visitType === 'HBNC') return `${t('say.hbnc', v)} ${t(c.subScores.tempAndBreathing === 10 ? 'say.vitalsOk' : 'say.vitalsAttention')}`;
  if (r.visitType === 'EMERGENCY') return t('say.emergency', v);
  return t('say.anc', v);
}

export function confirmationText(r: MedicalRecord, c: CategorizedRecord, t: T): string {
  const base = t('say.confirm', { name: r.motherName, rch: rchAlias(r.rchId), triage: c.triage });
  return c.triage === 'CRITICAL PRIORITY' ? `${t('say.refer')} ${base}` : base;
}

function questionKey(q: TypedQuestion): StringKey | null {
  const k = `q.${q.id}`;
  return k in EN ? (k as StringKey) : null;
}

function optionKey(q: TypedQuestion, opt: string): StringKey | null {
  const k = q.type === 'boolean' ? `opt.${opt}` : `opt.${q.id}.${opt}`;
  return k in EN ? (k as StringKey) : null;
}

function NumberOrTextAnswer({ q, onAnswer, saveLabel }: { q: TypedQuestion; onAnswer: Props['onAnswer']; saveLabel: string }) {
  const [v, setV] = useState('');
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAnswer(q.id, q.type === 'number' ? Number(v) : v.trim());
      }}
    >
      <input
        className="rounded border border-ink/20 px-3 py-2 text-sm"
        type={q.type === 'number' ? 'number' : 'text'}
        step="any"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={q.unit ? `Value in ${q.unit}` : 'Answer'}
        aria-label={q.prompt}
        autoFocus
      />
      <button className="rounded bg-teal px-4 py-2 text-sm font-semibold text-white" type="submit">
        {saveLabel}
      </button>
    </form>
  );
}

export function FollowUpPanel({ pending, record, categorized, speakAloud, saving, onAnswer, onCommit }: Props) {
  const code = useApp((s) => s.languageCode);
  const t: T = (key, vars) => translate(code, key, vars);
  const en: T = (key, vars) => translate('en-IN', key, vars);
  const current = pending[0];

  const build = (tr: T) => {
    if (!current) return confirmationText(record, categorized, tr);
    const k = questionKey(current);
    return `${visitSummary(record, categorized, tr)} ${k ? tr(k) : (current.followUp ?? current.prompt)}`;
  };
  const prompt = build(t);
  const promptEn = build(en);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const langName = languageByCode(code).name;

  const say = async () => {
    const r = await speakLocalized(prompt, promptEn, code);
    if (!r.voice) setVoiceNote(ttsSupported ? 'No speech voice installed on this device' : null);
    else if (r.fellBack) setVoiceNote(`No ${langName} voice on this device: spoken in English (${r.voice}). Text shown in ${langName}.`);
    else setVoiceNote(`Voice: ${r.voice} (${r.voiceLang})`);
  };

  useEffect(() => {
    if (speakAloud) void say();
    return () => stopSpeaking();
  }, [prompt, speakAloud]); // `say` reads `prompt`, so prompt is the real dependency

  return (
    <section className="rounded-lg border-2 border-teal bg-surface-raised p-4" aria-label="Stage 3 follow-up" aria-live="polite">
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t('followup.title')}</h3>
        <span className="text-xs text-ink-muted">
          {pending.length > 0 ? `${pending.length} question${pending.length > 1 ? 's' : ''} left` : 'All mandatory fields complete'}
        </span>
      </header>

      <blockquote className="rounded bg-teal-light/40 p-3 text-base leading-relaxed" lang={code}>
        “{prompt}”
      </blockquote>
      {prompt !== promptEn && <p className="mt-1 text-xs text-ink-muted">English: “{promptEn}”</p>}

      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        <button
          type="button"
          onClick={() => void say()}
          disabled={!ttsSupported}
          className="rounded border border-ink/20 px-3 py-1.5 font-semibold text-ink hover:bg-surface disabled:opacity-50"
        >
          🔊 {t('inbox.readAloud')}
        </button>
        <span>{voiceNote ?? 'Device speech synthesis (Piper TTS in the on-device build)'}</span>
      </div>

      <div className="mt-4">
        {current ? (
          current.type === 'enum' || current.type === 'boolean' ? (
            <div className="flex flex-wrap gap-2">
              {(current.type === 'boolean' ? ['yes', 'no'] : (current.options ?? [])).map((opt) => {
                const k = optionKey(current, opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    lang={code}
                    onClick={() => onAnswer(current.id, current.type === 'boolean' ? opt === 'yes' : opt)}
                    className={`rounded px-4 py-2.5 text-sm font-semibold ${
                      opt === 'yellow_observed' || opt === 'red_or_pus' || opt === 'not_feeding'
                        ? 'border-2 border-critical text-critical hover:bg-critical-bg'
                        : 'bg-teal text-white hover:bg-teal-dark'
                    }`}
                  >
                    {k ? t(k) : label(opt)}
                  </button>
                );
              })}
            </div>
          ) : (
            <NumberOrTextAnswer key={current.id} q={current} onAnswer={onAnswer} saveLabel={t('followup.saveAnswer')} />
          )
        ) : (
          <button
            type="button"
            onClick={onCommit}
            disabled={saving}
            className="rounded bg-ink px-5 py-3 text-sm font-semibold text-surface hover:bg-ink-soft disabled:opacity-60"
          >
            {saving ? 'Saving…' : t('followup.confirm')}
          </button>
        )}
      </div>
    </section>
  );
}
