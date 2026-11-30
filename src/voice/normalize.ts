// ─────────────────────────────────────────────────────────────
// Stage 1 — clarify raw speech-to-text output.
//   1. Ambient noise gate: drop [noise] tags and filler words
//   2. Code-mix normaliser: regional words → canonical clinical English
//   3. Number words → digits ("two point one five" → 2.15, "four zero
//      nine two" → 4092, "rendu point okati aidu" → 2.15)
//   4. Units (kilolu/kilograms → kg, "98.2 degrees" → 98.2 °F)
//   5. Medical term casing (RCH, HBNC, ORS, IFA, Hb)
//   6. Pause-and-stress punctuation (<sp> → comma, <lp> → full stop)
//   7. Dialect / accent detection from lexicon hits + place gazetteer
// Every change is logged so the UI can show what Stage 1 did.
// ─────────────────────────────────────────────────────────────

import { dialectFor, languageByCode } from '../i18n/languages';

export type ReplacementKind = 'noise' | 'code-mix' | 'number' | 'unit' | 'term';

export interface Replacement {
  from: string;
  to: string;
  kind: ReplacementKind;
}

export interface DetectedSpeech {
  languageCode: string;
  dialectId: string;
  label: string;
  codeMixed: boolean;
  evidence: string[];
}

export interface Stage1Result {
  raw: string;
  clean: string;
  replacements: Replacement[];
  detected: DetectedSpeech;
  latencyMs: number;
}

// ── Lexicons ─────────────────────────────────────────────────

type Lang = 'te' | 'hi' | 'or';

/** Longer phrases first; matched case-insensitively on word boundaries. */
const CODE_MIX: { from: string; to: string; lang: Lang }[] = [
  // Telugu
  { from: 'paalu baga taaguthundi', to: 'breastfeeding well', lang: 'te' },
  { from: 'paalu taagatledu', to: 'not feeding', lang: 'te' },
  { from: 'boddu endipoyindi', to: 'umbilical cord is dry', lang: 'te' },
  { from: 'boddu tadiga undi', to: 'umbilical cord is moist', lang: 'te' },
  { from: 'kallu pacchaga levu', to: 'no yellow eyes', lang: 'te' },
  { from: 'kallu pacchaga unnayi', to: 'yellow eyes', lang: 'te' },
  { from: 'raktasravam ledu', to: 'no bleeding', lang: 'te' },
  { from: 'jwaram ledu', to: 'no fever', lang: 'te' },
  { from: 'intiki vellanu', to: 'house visited', lang: 'te' },
  { from: 'samvatsaraniki', to: 'per year', lang: 'te' },
  { from: 'raktasravam', to: 'bleeding', lang: 'te' },
  { from: 'jwaram', to: 'fever', lang: 'te' },
  { from: 'baruvu', to: 'weight', lang: 'te' },
  { from: 'swasa', to: 'breathing', lang: 'te' },
  { from: 'boddu', to: 'umbilical cord', lang: 'te' },
  { from: 'ivvala', to: 'today', lang: 'te' },
  { from: 'icchanu', to: 'given', lang: 'te' },
  { from: 'garbhini', to: 'pregnant', lang: 'te' },
  { from: 'amma ki', to: 'mother', lang: 'te' },
  { from: 'baby ki', to: 'baby', lang: 'te' },
  // Hindi
  { from: 'bukhar nahi', to: 'no fever', lang: 'hi' },
  { from: 'khoon nahi beh raha', to: 'no bleeding', lang: 'hi' },
  { from: 'doodh theek pi raha', to: 'breastfeeding well', lang: 'hi' },
  { from: 'bachche ka', to: 'baby', lang: 'hi' },
  { from: 'bukhar', to: 'fever', lang: 'hi' },
  { from: 'vajan', to: 'weight', lang: 'hi' },
  { from: 'saans', to: 'breathing', lang: 'hi' },
  { from: 'garbhvati', to: 'pregnant', lang: 'hi' },
  { from: 'khoon ki ulti', to: 'vomiting blood', lang: 'hi' },
  // Odia
  { from: 'jwara nahin', to: 'no fever', lang: 'or' },
  { from: 'ojana', to: 'weight', lang: 'or' },
  { from: 'jwara', to: 'fever', lang: 'or' },
];

const FILLERS = /\b(?:u+m+|u+h+|h+m+|a+h+|e+r+m*)\b/gi;
const NOISE_TAG = /\[[^\]]*\]/g;

const NUM_WORDS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  // Telugu
  sunna: 0, okati: 1, rendu: 2, moodu: 3, naalugu: 4, aidu: 5, aaru: 6, edu: 7, enimidi: 8, tommidi: 9, padi: 10,
};
const MULTIPLIERS: Record<string, number> = { hundred: 100, thousand: 1000, lakh: 100_000 };

/** Places → accent region (Telugu states). */
const GAZETTEER: { place: string; dialectId: string }[] = [
  { place: 'yellapalem', dialectId: 'coastal-andhra' },
  { place: 'guntur', dialectId: 'coastal-andhra' },
  { place: 'vijayawada', dialectId: 'coastal-andhra' },
  { place: 'visakhapatnam', dialectId: 'coastal-andhra' },
  { place: 'kadapa', dialectId: 'rayalaseema' },
  { place: 'kurnool', dialectId: 'rayalaseema' },
  { place: 'anantapur', dialectId: 'rayalaseema' },
  { place: 'warangal', dialectId: 'telangana' },
  { place: 'hyderabad', dialectId: 'telangana' },
  { place: 'nizamabad', dialectId: 'telangana' },
];

const TERMS: [RegExp, string][] = [
  [/\brch\b/gi, 'RCH'],
  [/\bhbnc\b/gi, 'HBNC'],
  [/\bors\b/gi, 'ORS'],
  [/\bifa\b/gi, 'IFA'],
  [/\bhb\b/gi, 'Hb'],
  [/\bkmc\b/gi, 'KMC'],
  [/\binr\b/gi, 'INR'],
  [/\bkangaroo mother care\b/gi, 'Kangaroo Mother Care'],
  [/\bday (\d{1,2})\b/gi, 'Day $1'],
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── Number words ─────────────────────────────────────────────

const NUM_ALT = [...Object.keys(NUM_WORDS), ...Object.keys(MULTIPLIERS)].sort((a, b) => b.length - a.length).join('|');
/** A run of number words, optionally with "point" followed by more number words. */
const NUM_RUN = new RegExp(`\\b(?:${NUM_ALT})(?:\\s+(?:point\\s+)?(?:${NUM_ALT}))*\\b`, 'gi');

function integerFromWords(tokens: string[]): number {
  if (tokens.length >= 2 && tokens.every((t) => (NUM_WORDS[t] ?? 99) <= 9)) {
    return Number(tokens.map((t) => NUM_WORDS[t]).join('')); // spelled digits: "four zero nine two"
  }
  let total = 0;
  let current = 0;
  for (const t of tokens) {
    if (t in NUM_WORDS) current += NUM_WORDS[t];
    else if (t === 'hundred') current = (current || 1) * 100;
    else if (t in MULTIPLIERS) {
      total += (current || 1) * MULTIPLIERS[t];
      current = 0;
    }
  }
  return total + current;
}

/** "two point one five" → "2.15"; "forty eight thousand" → "48000". */
export function wordsToNumber(phrase: string): string {
  const tokens = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  const p = tokens.indexOf('point');
  const intPart = p === -1 ? tokens : tokens.slice(0, p);
  const fracPart = p === -1 ? [] : tokens.slice(p + 1);
  const intValue = intPart.length ? integerFromWords(intPart) : 0;
  if (!fracPart.length) return String(intValue);
  const frac = fracPart.map((t) => String(NUM_WORDS[t] ?? '')).join('');
  return `${intValue}.${frac}`;
}

// ── Pipeline ─────────────────────────────────────────────────

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function clarify(raw: string, selectedLanguage: string, selectedDialect: string): Stage1Result {
  const t0 = now();
  const replacements: Replacement[] = [];
  let text = ` ${raw} `;

  // 1. Noise gate
  text = text.replace(NOISE_TAG, (m) => {
    replacements.push({ from: m, to: '', kind: 'noise' });
    return ' ';
  });
  text = text.replace(FILLERS, (m) => {
    replacements.push({ from: m, to: '', kind: 'noise' });
    return ' ';
  });

  // 2. Code-mix lexicon
  const hits: Record<Lang, number> = { te: 0, hi: 0, or: 0 };
  for (const entry of CODE_MIX) {
    const re = new RegExp(`\\b${escapeRe(entry.from)}\\b`, 'gi');
    text = text.replace(re, (m) => {
      hits[entry.lang]++;
      replacements.push({ from: m, to: entry.to, kind: 'code-mix' });
      return entry.to;
    });
  }
  // Telugu postposition "<Place> lo" → "in <Place>"
  text = text.replace(/\b([A-Z][a-z]+) lo\b/g, (m, place: string) => {
    hits.te++;
    replacements.push({ from: m, to: `in ${place}`, kind: 'code-mix' });
    return `in ${place}`;
  });

  // 3. Number words
  text = text.replace(NUM_RUN, (m) => {
    const n = wordsToNumber(m);
    replacements.push({ from: m, to: n, kind: 'number' });
    return n;
  });

  // 4. Units
  text = text.replace(/(\d+(?:\.\d+)?)\s*(kilograms?|kilos?|kilolu|kgs)\b/gi, (m, n: string) => {
    replacements.push({ from: m, to: `${n} kg`, kind: 'unit' });
    return `${n} kg`;
  });
  text = text.replace(/(\d{2,3}(?:\.\d+)?)\s*degrees?(?:\s+fahrenheit)?\b/gi, (m, n: string) => {
    const v = Number(n);
    if (v < 90 || v > 110) return m;
    replacements.push({ from: m, to: `${n} °F`, kind: 'unit' });
    return `${n} °F`;
  });

  // 5. Medical terms
  for (const [re, to] of TERMS) {
    text = text.replace(re, (m, ...groups) => {
      const out = to.replace('$1', String(groups[0]));
      if (out !== m) replacements.push({ from: m, to: out, kind: 'term' });
      return out;
    });
  }

  // 6. Pause-and-stress punctuation
  text = text
    .replace(/<sp>/gi, ',')
    .replace(/<lp>/gi, '.')
    .replace(/\s+([,.])/g, '$1')
    .replace(/([,.])(?=[^\s\d])/g, '$1 ')
    .replace(/,\s*\./g, '.')
    .replace(/\.\s*,/g, '.')
    .replace(/([,.])\1+/g, '$1')
    .replace(/^[\s,.]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  text = text.replace(/(^|[.!?]\s+)([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
  if (text && !/[.!?]$/.test(text)) text += '.';

  // 7. Detection
  const detected = detect(raw, hits, selectedLanguage, selectedDialect);

  return { raw, clean: text, replacements, detected, latencyMs: now() - t0 };
}

// Unicode blocks of Indian scripts → the language the app assumes for that script.
// Devanagari is shared (Hindi, Marathi, Nepali…); the ASHA's selected language wins
// when it uses the same script.
const SCRIPTS: { name: string; from: number; to: number; code: string }[] = [
  { name: 'Devanagari', from: 0x0900, to: 0x097f, code: 'hi-IN' },
  { name: 'Bengali-Assamese', from: 0x0980, to: 0x09ff, code: 'bn-IN' },
  { name: 'Gurmukhi', from: 0x0a00, to: 0x0a7f, code: 'pa-IN' },
  { name: 'Gujarati', from: 0x0a80, to: 0x0aff, code: 'gu-IN' },
  { name: 'Odia', from: 0x0b00, to: 0x0b7f, code: 'or-IN' },
  { name: 'Tamil', from: 0x0b80, to: 0x0bff, code: 'ta-IN' },
  { name: 'Telugu', from: 0x0c00, to: 0x0c7f, code: 'te-IN' },
  { name: 'Kannada', from: 0x0c80, to: 0x0cff, code: 'kn-IN' },
  { name: 'Malayalam', from: 0x0d00, to: 0x0d7f, code: 'ml-IN' },
  { name: 'Perso-Arabic', from: 0x0600, to: 0x06ff, code: 'ur-IN' },
];

/**
 * Main Indian script of the text, counted by words, for on-device ASR output.
 * Any script with ≥ 15 % of the words wins over English: an ASHA speaking Telugu
 * with English medical terms is a Telugu speaker. `share` is that script's word share.
 */
export function dominantScript(text: string): { name: string; code: string; share: number } | null {
  const counts = new Map<string, number>();
  let words = 0;
  for (const w of text.split(/\s+/)) {
    let script: string | null = null;
    let latin = false;
    for (const ch of w) {
      const cp = ch.codePointAt(0)!;
      const s = SCRIPTS.find((x) => cp >= x.from && cp <= x.to);
      if (s) {
        script = s.name;
        break;
      }
      if (/[a-zA-Z]/.test(ch)) latin = true;
    }
    if (script) counts.set(script, (counts.get(script) ?? 0) + 1);
    if (script || latin) words++;
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] / words < 0.15) return null;
  const s = SCRIPTS.find((x) => x.name === best[0])!;
  return { name: s.name, code: s.code, share: best[1] / words };
}

function detect(raw: string, hits: Record<Lang, number>, selectedLanguage: string, selectedDialect: string): DetectedSpeech {
  const evidence: string[] = [];
  const lower = raw.toLowerCase();
  const place = GAZETTEER.find((g) => lower.includes(g.place));

  let languageCode = selectedLanguage;
  let codeMixed = false;
  const top = (Object.entries(hits) as [Lang, number][]).sort((a, b) => b[1] - a[1])[0];
  const script = dominantScript(raw);
  if (script) {
    const selected = languageByCode(selectedLanguage);
    languageCode = selected.script === script.name ? selected.code : script.code;
    codeMixed = script.share < 0.85;
    evidence.push(`${Math.round(script.share * 100)}% of words in ${script.name} script`);
  } else if (top[1] >= 2) {
    languageCode = { te: 'te-IN', hi: 'hi-IN', or: 'or-IN' }[top[0]];
    codeMixed = true;
    evidence.push(`${top[1]} ${languageByCode(languageCode).name} words mixed with English terms`);
  } else if (/^[\x00-\x7F]*$/.test(raw.replace(/<[a-z]+>|\[[^\]]*\]/g, ''))) {
    languageCode = 'en-IN';
    evidence.push('English vocabulary throughout');
  }

  let dialectId = selectedDialect;
  if (place) {
    evidence.push(`Place name "${place.place}" → ${place.dialectId.replace('-', ' ')} region`);
    dialectId = place.dialectId;
  }

  const lang = languageByCode(languageCode);
  const accentLabel = place ? dialectFor('te-IN', place.dialectId).label : dialectFor(languageCode, dialectId).label;
  const label = codeMixed
    ? `${lang.name}–English code-mixed · ${accentLabel}`
    : place && languageCode === 'en-IN'
      ? `Indian English · ${accentLabel} accent`
      : `${lang.name} · ${accentLabel}`;

  return {
    languageCode,
    dialectId: lang.dialects.some((d) => d.id === dialectId) ? dialectId : lang.dialects[0].id,
    label,
    codeMixed,
    evidence,
  };
}
