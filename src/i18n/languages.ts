// ─────────────────────────────────────────────────────────────
// 15 currency-note panel languages + Hindi + Indian English,
// with intra-state dialect / code-mixing profiles.
// ─────────────────────────────────────────────────────────────

export interface Dialect {
  id: string;
  label: string;
  /** Shown in the telemetry drawer and Stage 1 panel. */
  note: string;
}

export interface Language {
  code: string; // BCP-47
  name: string;
  native: string;
  script: string;
  onCurrencyPanel: boolean;
  dialects: Dialect[];
}

const standard = (name: string): Dialect => ({
  id: 'standard',
  label: `Standard ${name}`,
  note: 'Standard accent model; English medical terms and numbers kept as spoken.',
});

export const LANGUAGES: Language[] = [
  { code: 'as-IN', name: 'Assamese', native: 'অসমীয়া', script: 'Bengali-Assamese', onCurrencyPanel: true, dialects: [standard('Assamese')] },
  { code: 'bn-IN', name: 'Bengali', native: 'বাংলা', script: 'Bengali-Assamese', onCurrencyPanel: true, dialects: [standard('Bengali')] },
  { code: 'gu-IN', name: 'Gujarati', native: 'ગુજરાતી', script: 'Gujarati', onCurrencyPanel: true, dialects: [standard('Gujarati')] },
  { code: 'kn-IN', name: 'Kannada', native: 'ಕನ್ನಡ', script: 'Kannada', onCurrencyPanel: true, dialects: [standard('Kannada')] },
  { code: 'ks-IN', name: 'Kashmiri', native: 'کٲشُر', script: 'Perso-Arabic', onCurrencyPanel: true, dialects: [standard('Kashmiri')] },
  { code: 'kok-IN', name: 'Konkani', native: 'कोंकणी', script: 'Devanagari', onCurrencyPanel: true, dialects: [standard('Konkani')] },
  { code: 'ml-IN', name: 'Malayalam', native: 'മലയാളം', script: 'Malayalam', onCurrencyPanel: true, dialects: [standard('Malayalam')] },
  { code: 'mr-IN', name: 'Marathi', native: 'मराठी', script: 'Devanagari', onCurrencyPanel: true, dialects: [standard('Marathi')] },
  { code: 'ne-IN', name: 'Nepali', native: 'नेपाली', script: 'Devanagari', onCurrencyPanel: true, dialects: [standard('Nepali')] },
  {
    code: 'or-IN', name: 'Odia', native: 'ଓଡ଼ିଆ', script: 'Odia', onCurrencyPanel: true,
    dialects: [
      standard('Odia'),
      { id: 'rural-odia-codemix', label: 'Rural Odia (code-mixed)', note: 'Odia with English clinical terms: "baby weight 2.15 kilo", "ORS packet".' },
    ],
  },
  { code: 'pa-IN', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', script: 'Gurmukhi', onCurrencyPanel: true, dialects: [standard('Punjabi')] },
  { code: 'sa-IN', name: 'Sanskrit', native: 'संस्कृतम्', script: 'Devanagari', onCurrencyPanel: true, dialects: [standard('Sanskrit')] },
  { code: 'ta-IN', name: 'Tamil', native: 'தமிழ்', script: 'Tamil', onCurrencyPanel: true, dialects: [standard('Tamil')] },
  {
    code: 'te-IN', name: 'Telugu', native: 'తెలుగు', script: 'Telugu', onCurrencyPanel: true,
    dialects: [
      { id: 'coastal-andhra', label: 'Coastal Andhra (Guntur / Yellapalem)', note: 'Coastal accent; frequent English numbers ("rendu point one five kilos" → 2.15 kg).' },
      { id: 'telangana', label: 'Telangana', note: 'Telangana accent with Dakhni/Urdu loanwords; "jwaram" and "fever" both map to fever.' },
      { id: 'rayalaseema', label: 'Rayalaseema (Kadapa)', note: 'Rayalaseema accent; clipped vowel endings normalised before extraction.' },
    ],
  },
  { code: 'ur-IN', name: 'Urdu', native: 'اردو', script: 'Perso-Arabic', onCurrencyPanel: true, dialects: [standard('Urdu')] },
  {
    code: 'hi-IN', name: 'Hindi', native: 'हिन्दी', script: 'Devanagari', onCurrencyPanel: false,
    dialects: [
      standard('Hindi'),
      { id: 'rural-hindi-codemix', label: 'Rural Hindi (code-mixed)', note: 'Hinglish field speech: "bachche ka weight 2.15 kilo, saans 48 per minute".' },
    ],
  },
  { code: 'en-IN', name: 'Indian English', native: 'English', script: 'Latin', onCurrencyPanel: false, dialects: [standard('Indian English')] },
];

export const DEFAULT_LANGUAGE = 'te-IN';
export const DEFAULT_DIALECT = 'coastal-andhra';

export function languageByCode(code: string): Language {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES.find((l) => l.code === 'en-IN')!;
}

export function dialectFor(code: string, dialectId: string): Dialect {
  const lang = languageByCode(code);
  return lang.dialects.find((d) => d.id === dialectId) ?? lang.dialects[0];
}
