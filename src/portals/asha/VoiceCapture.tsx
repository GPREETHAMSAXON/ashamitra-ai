// ─────────────────────────────────────────────────────────────
// Three-stage voice pipeline for the ASHA worker.
//   input (sample / on-device mic / audio file / typed) → Stage 1 clarify →
//   Stage 2 parallel extraction → Stage 3 follow-up → commit
// ─────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../store/useApp';
import { clarify, type Stage1Result } from '../../voice/normalize';
import { VOICE_SAMPLES } from '../../voice/samples';
import { speak, speakLocalized, stopSpeaking, ttsSupported } from '../../voice/tts';
import { useT } from '../../i18n/useT';
import { translate } from '../../i18n/strings';
import { asrStatus, decodeFile, loadAsr, onAsrStatus, startRecording, transcribe, type AsrStatus, type Recording, type Transcript } from '../../asr/localAsr';
import { classifyVisit } from '../../engine/ruleEngine';
import { engineLabel, runExtraction } from '../../engine/registry';
import { HBNC_GRID_ROWS, HBNC_VISIT_QUESTIONS, MATERNAL_GRID_ROWS, MATERNAL_QUESTIONS } from '../../engine/schema';
import { questionsNeedingFollowUp, type ExtractionResult, type FieldAnswer, type TypedQuestion } from '../../engine/contract';
import { buildRecord } from '../../engine/toRecord';
import { categorize } from '../../domain/categorize';
import type { CategorizedRecord, MedicalRecord, VisitType } from '../../domain/types';
import { rchAlias } from '../../domain/types';
import { TriageBadge } from '../../components/TriageBadge';
import { Stage1Panel } from './Stage1Panel';
import { ExtractionGrid } from './ExtractionGrid';
import { FollowUpPanel } from './FollowUpPanel';

type Phase = 'idle' | 'stage1' | 'stage2' | 'stage3' | 'saving' | 'saved';

const pace = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time

const STEPS: { id: Phase; label: string }[] = [
  { id: 'stage1', label: '1 · Clarify speech' },
  { id: 'stage2', label: '2 · Extract fields' },
  { id: 'stage3', label: '3 · Follow up' },
  { id: 'saved', label: 'Saved locally' },
];
const ORDER: Phase[] = ['idle', 'stage1', 'stage2', 'stage3', 'saving', 'saved'];

export function VoiceCapture() {
  const { languageCode, dialectId, medical, saveRecord, setRole, setLockTarget, log } = useApp();
  const t = useT();

  const [phase, setPhase] = useState<Phase>('idle');
  const [raw, setRaw] = useState('');
  const [st1, setSt1] = useState<Stage1Result | null>(null);
  const [visitType, setVisitType] = useState<VisitType>('HBNC');
  const [questions, setQuestions] = useState<TypedQuestion[]>([]);
  const [extraction, setExtraction] = useState<(ExtractionResult & { fallbackReason?: string }) | null>(null);
  const [answers, setAnswers] = useState<FieldAnswer[]>([]);
  const [saved, setSaved] = useState<{ record: MedicalRecord; cat: CategorizedRecord } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speakAloud, setSpeakAloud] = useState(true);
  const [listening, setListening] = useState(false);
  const [asr, setAsr] = useState<AsrStatus>(asrStatus());
  const [asrBusy, setAsrBusy] = useState(false);
  const [lastAsr, setLastAsr] = useState<Transcript | null>(null);
  const [meter, setMeter] = useState({ level: 0, sec: 0 });
  const recording = useRef<Recording | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => onAsrStatus(setAsr), []);
  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => {
      const r = recording.current;
      if (r) setMeter({ level: r.level(), sec: r.seconds() });
    }, 100);
    return () => clearInterval(id);
  }, [listening]);
  const captureId = useRef('');

  const draft = useMemo(() => {
    if (!answers.length) return null;
    const { record, notes } = buildRecord(answers, {
      visitType,
      cohort: medical,
      visitDate: today(),
      recordId: captureId.current,
    });
    return { record, notes, cat: categorize(record) };
  }, [answers, visitType, medical]);

  const pending = useMemo(
    () =>
      extraction
        ? questionsNeedingFollowUp(questions, { ...extraction, answers })
        : [],
    [extraction, questions, answers],
  );

  async function run(rawText: string) {
    if (!rawText.trim()) return;
    stopSpeaking();
    setError(null);
    setSaved(null);
    setExtraction(null);
    setAnswers([]);
    captureId.current = `voice-${Date.now().toString(36)}`;
    try {
      setPhase('stage1');
      await pace(250);
      const s1 = clarify(rawText, languageCode, dialectId);
      setSt1(s1);

      setPhase('stage2');
      await pace(250);
      const vt = classifyVisit(s1.clean);
      const qs = vt === 'HBNC' ? HBNC_VISIT_QUESTIONS : MATERNAL_QUESTIONS;
      const res = await runExtraction({
        state: { transcript: s1.clean, language: s1.detected.languageCode, dialect: s1.detected.dialectId, visitDate: today() },
        questions: qs,
      });
      setVisitType(vt);
      setQuestions(qs);
      setExtraction(res);
      setAnswers(res.answers);
      setPhase('stage3');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('idle');
    }
  }

  function onAnswer(id: string, value: string | number | boolean) {
    setAnswers((prev) => {
      const exists = prev.some((a) => a.id === id);
      const next: FieldAnswer = { id, value, confidence: 0.98, source: 'asha', evidence: 'Answered in Stage 3' };
      return exists ? prev.map((a) => (a.id === id ? next : a)) : [...prev, next];
    });
  }

  async function onCommit() {
    if (!draft) return;
    setPhase('saving');
    try {
      const cat = await saveRecord(
        draft.record,
        extraction && st1
          ? {
              recordId: draft.record.recordId,
              engine: extraction.engine.name,
              engineVersion: extraction.engine.version,
              latencyMs: extraction.latencyMs,
              transcript: st1.clean,
              answers, // includes ASHA's Stage 3 answers (source: 'asha')
              origin: 'voice',
              createdAt: new Date().toISOString(),
            }
          : undefined,
      );
      setSaved({ record: draft.record, cat });
      setPhase('saved');
      if (draft.cat.triage === 'CRITICAL PRIORITY') log(`CRITICAL: RCH …${rchAlias(draft.record.rchId)} queued for Government Hospital doctor`);
      if (speakAloud) void speakLocalized(t('say.saved'), translate('en-IN', 'say.saved'), languageCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('stage3');
    }
  }

  async function transcribeAndRun(samples: Float32Array) {
    setAsrBusy(true);
    setError(null);
    try {
      const tr = await transcribe(samples);
      setLastAsr(tr);
      log(`On-device ASR: ${tr.audioSec.toFixed(1)} s audio → text in ${(tr.ms / 1000).toFixed(1)} s (no network)`);
      setRaw(tr.text);
      if (tr.text.trim()) await run(tr.text);
      else setError('No speech was recognised. Try again closer to the microphone.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAsrBusy(false);
    }
  }

  async function toggleMic() {
    if (listening) {
      const r = recording.current;
      recording.current = null;
      setListening(false);
      if (r) await transcribeAndRun(await r.stop());
      return;
    }
    setError(null);
    setRaw('');
    setLastAsr(null);
    try {
      recording.current = await startRecording();
      setMeter({ level: 0, sec: 0 });
      setListening(true);
    } catch (err) {
      setError(`Microphone unavailable: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function onAudioFile(file: File | undefined) {
    if (!file) return;
    setRaw('');
    setLastAsr(null);
    try {
      await transcribeAndRun(await decodeFile(file));
    } catch (err) {
      setError(`Could not read that audio file: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function reset() {
    stopSpeaking();
    setPhase('idle');
    setRaw('');
    setSt1(null);
    setExtraction(null);
    setAnswers([]);
    setSaved(null);
    setError(null);
  }

  const phaseIndex = ORDER.indexOf(phase);
  const busy = phase === 'stage1' || phase === 'stage2' || phase === 'saving' || asrBusy;
  const asrReady = asr.state === 'ready';
  const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
  const critical = draft?.cat.triage === 'CRITICAL PRIORITY';

  return (
    <div className="space-y-4">
      {/* Input */}
      <section className="rounded-lg border border-surface-sunk bg-surface-raised p-4" aria-label="Voice capture input">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{t('voice.title')}</h3>
          <label className="flex items-center gap-2 text-xs text-ink-soft">
            <input type="checkbox" checked={speakAloud} onChange={(e) => setSpeakAloud(e.target.checked)} disabled={!ttsSupported} />
            {t('voice.speakToggle')}
          </label>
        </header>

        <p className="mb-2 text-xs font-semibold uppercase text-ink-muted">Pre-recorded field voice samples</p>
        <div className="grid gap-2 md:grid-cols-3">
          {VOICE_SAMPLES.map((s) => (
            <div key={s.id} className="flex flex-col rounded border border-surface-sunk p-3">
              <span className="text-sm font-semibold">{s.title}</span>
              <span className="mb-2 text-xs text-ink-muted">{s.subtitle}</span>
              <div className="mt-auto flex gap-2">
                <button
                  type="button"
                  disabled={busy || listening}
                  onClick={() => {
                    setRaw(s.rawAsr);
                    void run(s.rawAsr);
                  }}
                  className="rounded bg-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-dark disabled:opacity-50"
                >
                  {t('voice.run')}
                </button>
                <button
                  type="button"
                  disabled={!ttsSupported}
                  onClick={() => void speak(s.spoken, s.languageCode === 'te-IN' ? 'te-IN' : 'en-IN', 1.05)}
                  className="rounded border border-ink/20 px-3 py-1.5 text-xs font-semibold hover:bg-surface disabled:opacity-50"
                >
                  ▶ {t('voice.hear')}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-[auto,1fr]">
          <div className="flex max-w-[18rem] flex-col gap-2" aria-label="On-device speech recognition">
            {!asrReady ? (
              <>
                <button
                  type="button"
                  onClick={loadAsr}
                  disabled={asr.state === 'loading'}
                  className="rounded bg-ink px-4 py-3 text-sm font-semibold text-surface hover:bg-ink-soft disabled:opacity-60"
                >
                  {asr.state === 'loading'
                    ? asr.phase === 'init'
                      ? 'Starting speech model…'
                      : `Loading speech model… ${mb(asr.loaded)}${asr.total ? ` / ${mb(asr.total)}` : ''}`
                    : '⬇ Load on-device speech model'}
                </button>
                {asr.state === 'loading' && asr.total ? (
                  <progress className="w-full" max={asr.total} value={asr.loaded} aria-label="Speech model loading" />
                ) : null}
                <span className="text-xs text-ink-muted">
                  {asr.state === 'missing'
                    ? asr.message
                    : asr.state === 'error'
                      ? `Speech model failed: ${asr.message}`
                      : 'About 350 MB, downloaded once and kept in this browser’s cache (use Wi-Fi). Speech never leaves the device.'}
                </span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void toggleMic()}
                  disabled={busy}
                  aria-pressed={listening}
                  className={`rounded px-4 py-3 text-sm font-semibold ${
                    listening ? 'bg-critical text-white' : 'bg-ink text-surface hover:bg-ink-soft'
                  } disabled:opacity-50`}
                >
                  {asrBusy ? 'Transcribing on this device…' : listening ? `■ ${t('voice.stop')} (${meter.sec.toFixed(0)} s)` : `🎙 ${t('voice.mic')}`}
                </button>
                {listening && (
                  <meter className="w-full" min={0} max={1} value={Math.min(1, meter.level * 2)} aria-label="Microphone level" />
                )}
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  disabled={busy || listening}
                  className="rounded border border-ink/20 px-4 py-2 text-xs font-semibold hover:bg-surface disabled:opacity-50"
                >
                  Transcribe an audio file
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
                  className="hidden"
                  aria-label="Audio file to transcribe"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void onAudioFile(f);
                  }}
                />
                <span className="text-xs text-stable">
                  🔒 On-device: Omnilingual ASR 300M · {asr.threads} thread{asr.threads > 1 ? 's' : ''}. Audio never leaves this
                  device.
                </span>
                {lastAsr && (
                  <span className="text-xs text-ink-muted" data-testid="asr-timing">
                    {lastAsr.audioSec.toFixed(1)} s of audio → text in {(lastAsr.ms / 1000).toFixed(1)} s
                  </span>
                )}
              </>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(raw);
            }}
            className="flex flex-col gap-2"
          >
            <textarea
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              rows={3}
              className="w-full rounded border border-ink/20 p-2 font-mono text-xs"
              placeholder="Or type what the ASHA worker said, e.g. “Visited Kavitha's house, RCH 4096 in Yellapalem. Pregnant, Hb 10.2…”"
              aria-label="Transcript input"
              readOnly={listening || asrBusy}
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy || listening || !raw.trim()}
                className="rounded bg-teal px-4 py-2 text-xs font-semibold text-white hover:bg-teal-dark disabled:opacity-50"
              >
                Run pipeline on this text
              </button>
              {phase !== 'idle' && (
                <button type="button" onClick={reset} className="rounded border border-ink/20 px-4 py-2 text-xs font-semibold hover:bg-surface">
                  New capture
                </button>
              )}
            </div>
          </form>
        </div>
      </section>

      {/* Progress */}
      {phase !== 'idle' && (
        <ol className="flex flex-wrap gap-2 text-xs" aria-label="Pipeline progress">
          {STEPS.map((s) => {
            const idx = ORDER.indexOf(s.id);
            const state = phaseIndex > idx || phase === 'saved' ? 'done' : phaseIndex === idx ? 'active' : 'todo';
            return (
              <li
                key={s.id}
                className={`rounded-full px-3 py-1 font-semibold ${
                  state === 'done' ? 'bg-teal text-white' : state === 'active' ? 'bg-teal-light text-teal-dark' : 'bg-surface-sunk text-ink-muted'
                }`}
              >
                {state === 'done' ? '✓ ' : ''}
                {s.label}
              </li>
            );
          })}
        </ol>
      )}

      {error && (
        <p className="rounded border border-critical bg-critical-bg p-3 text-sm text-critical" role="alert">
          {error}
        </p>
      )}

      {critical && draft && (
        <div className="rounded-lg border-2 border-critical bg-critical-bg p-4 text-critical" role="alert">
          <p className="text-lg font-bold">CRITICAL PRIORITY: refer now, call 108</p>
          <p className="text-sm">
            {draft.record.motherName} (RCH …{rchAlias(draft.record.rchId)}): {draft.cat.triageReasons.join('; ')}. The
            untampered record goes to the top of the Government Hospital doctor's queue when saved.
          </p>
        </div>
      )}

      {st1 && <Stage1Panel r={st1} />}

      {extraction && draft && (
        <ExtractionGrid
          rows={visitType === 'HBNC' ? HBNC_GRID_ROWS : MATERNAL_GRID_ROWS}
          questions={questions}
          answers={answers}
          record={draft.record}
          categorized={draft.cat}
          latencyMs={extraction.latencyMs}
          engine={`${extraction.engine.name} v${extraction.engine.version}`}
          fallbackReason={extraction.fallbackReason}
        />
      )}

      {draft && draft.notes.length > 0 && phase !== 'saved' && (
        <ul className="list-disc pl-5 text-xs text-ink-muted">
          {draft.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {draft && (phase === 'stage3' || phase === 'saving') && (
        <FollowUpPanel
          pending={pending}
          answers={answers}
          record={draft.record}
          categorized={draft.cat}
          speakAloud={speakAloud}
          saving={phase === 'saving'}
          onAnswer={onAnswer}
          onCommit={() => void onCommit()}
        />
      )}

      {phase === 'saved' && saved && (
        <section className="rounded-lg border-2 border-stable bg-stable-bg p-4" aria-live="polite">
          <p className="font-semibold text-stable">✓ Saved to local DuckDB on this device</p>
          <p className="mt-1 text-sm">
            {saved.record.motherName} · RCH {saved.record.rchId} · written to <code>medical_records</code> and{' '}
            <code>categorized_records</code>.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <TriageBadge level={saved.cat.triage} />
            {saved.cat.universalIndex != null && <span>Universal Index {saved.cat.universalIndex.toFixed(1)} / 10</span>}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLockTarget(saved.record.recordId)}
              className="rounded bg-teal px-4 py-2 text-xs font-semibold text-white hover:bg-teal-dark"
            >
              🔒 Lock proof forms for this visit
            </button>
            <button type="button" onClick={() => setRole('doctor')} className="rounded bg-ink px-4 py-2 text-xs font-semibold text-surface">
              Open in Doctor portal
            </button>
            <button type="button" onClick={reset} className="rounded border border-ink/20 px-4 py-2 text-xs font-semibold">
              New capture
            </button>
          </div>
          <p className="mt-2 text-xs text-ink-muted">
            Next: lock the family-signed form as proof of this house visit.
          </p>
        </section>
      )}

      <p className="text-xs text-ink-muted">Stage 2 engine: {engineLabel}</p>
    </div>
  );
}
