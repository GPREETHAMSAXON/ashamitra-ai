// ─────────────────────────────────────────────────────────────
// Stage 3 speech output. Web build: the browser's speech synthesis
// (voices installed on this device). Track B: Piper TTS on device.
// ─────────────────────────────────────────────────────────────

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    const v = speechSynthesis.getVoices();
    if (v.length) return resolve(v);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 800);
  });
}

/** Best installed voice for a BCP-47 code: exact, then same language, then en-IN, then any English. */
async function pickVoice(lang: string): Promise<SpeechSynthesisVoice | null> {
  const voices = await loadVoices();
  const base = lang.split('-')[0];
  return (
    voices.find((v) => v.lang.replace('_', '-') === lang) ??
    voices.find((v) => v.lang.startsWith(base)) ??
    voices.find((v) => v.lang.replace('_', '-') === 'en-IN') ??
    voices.find((v) => v.lang.startsWith('en')) ??
    null
  );
}

export interface SpeakResult {
  spoken: boolean;
  voice: string | null;
  voiceLang: string | null;
}

export async function speak(text: string, lang = 'en-IN', rate = 0.95): Promise<SpeakResult> {
  if (!ttsSupported) return { spoken: false, voice: null, voiceLang: null };
  speechSynthesis.cancel();
  const voice = await pickVoice(lang);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice?.lang ?? lang;
  if (voice) u.voice = voice;
  u.rate = rate;
  return new Promise((resolve) => {
    const finish = (spoken: boolean) => resolve({ spoken, voice: voice?.name ?? null, voiceLang: voice?.lang ?? null });
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking(): void {
  if (ttsSupported) speechSynthesis.cancel();
}

/** Does this device have a speech voice for the language (exact or same base language)? */
export async function hasVoice(lang: string): Promise<boolean> {
  if (!ttsSupported) return false;
  const voices = await loadVoices();
  const base = lang.split('-')[0];
  return voices.some((v) => v.lang.replace('_', '-') === lang || v.lang.split(/[-_]/)[0] === base);
}

export interface LocalizedSpeech extends SpeakResult {
  usedLang: string;
  /** True when the chosen language had no voice and English was spoken instead. */
  fellBack: boolean;
}

/**
 * Speak in the worker's language when this device has a voice for it;
 * otherwise speak the English text (never read regional script with an
 * English voice, which produces nonsense).
 */
export async function speakLocalized(local: string, english: string, lang: string): Promise<LocalizedSpeech> {
  if (lang !== 'en-IN' && local !== english && (await hasVoice(lang))) {
    return { ...(await speak(local, lang)), usedLang: lang, fellBack: false };
  }
  return { ...(await speak(english, 'en-IN')), usedLang: 'en-IN', fellBack: lang !== 'en-IN' && local !== english };
}

