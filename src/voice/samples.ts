// ─────────────────────────────────────────────────────────────
// Pre-recorded field voice samples, as a noisy speech-to-text
// engine would emit them: lower-case, number words, background
// noise tags, and pause markers.
//   <sp> = short pause (→ comma)   <lp> = long pause (→ full stop)
// ─────────────────────────────────────────────────────────────

export interface VoiceSample {
  id: string;
  title: string;
  subtitle: string;
  languageCode: string;
  dialectId: string;
  /** What the speaker said, for read-aloud playback. */
  spoken: string;
  /** Raw speech-to-text output fed to Stage 1. */
  rawAsr: string;
}

export const VOICE_SAMPLES: VoiceSample[] = [
  {
    id: 'sujatha-hbnc-day7',
    title: 'Voice Sample 1',
    subtitle: 'Sujatha · RCH 4092 · Day 7 HBNC (English)',
    languageCode: 'en-IN',
    dialectId: 'standard',
    spoken:
      "I visited Sujatha's house, which is RCH 4092, in Yellapalem. Today is baby's Day 7 HBNC visit. Weight is about 2.15 kilograms. Temperature is 98.2 degrees Fahrenheit. Breathing rate is 48 per minute. Umbilical cord is dry. Breastfeeding is well. Since he is low birth weight, I demonstrated Kangaroo Mother Care wrapping with a cotton sari. Mother Sujatha has no bleeding or fever, her Hb hemoglobin is 9.2. Family annual income is INR 48,000. I gave 2 ORS packets and 10 IFA tablets from my kit.",
    rawAsr:
      "[motorbike passing] umm I visited Sujatha's house <sp> which is rch four zero nine two <sp> in Yellapalem <lp> today is baby's day seven hbnc visit <lp> weight is about two point one five kilograms <lp> temperature is ninety eight point two degrees fahrenheit <lp> breathing rate is forty eight per minute <lp> umbilical cord is dry <lp> breastfeeding is well <lp> since he is low birth weight <sp> I demonstrated kangaroo mother care wrapping with a cotton sari <lp> [goat bleating] mother Sujatha has no bleeding or fever <sp> her hb hemoglobin is nine point two <lp> family annual income is inr forty eight thousand <lp> I gave two ors packets and ten ifa tablets from my kit",
  },
  {
    id: 'rch4098-emergency',
    title: 'Voice Sample 2',
    subtitle: 'RCH 4098 · vomiting blood · critical escalation',
    languageCode: 'en-IN',
    dialectId: 'standard',
    spoken:
      'Emergency weekly visit in Yellapalem for RCH 4098, age 24, pregnant mother. She reported vomiting blood this morning along with severe weakness. Temperature is 101.2 degrees. Mother nutritional value and hemoglobin are low. Escalating untampered medical record immediately to Government Hospital Doctor.',
    rawAsr:
      '[crowd noise] emergency weekly visit in Yellapalem <sp> for rch four zero nine eight <sp> age twenty four <sp> pregnant mother <lp> she reported vomiting blood this morning <sp> along with severe weakness <lp> temperature is one hundred one point two degrees <lp> uh mother nutritional value and hemoglobin are low <lp> escalating untampered medical record immediately to government hospital doctor',
  },
  {
    id: 'sujatha-telugu-codemix',
    title: 'Voice Sample 3',
    subtitle: 'Sujatha · Telugu–English code-mixed (Coastal Andhra)',
    languageCode: 'te-IN',
    dialectId: 'coastal-andhra',
    spoken:
      'Sujatha intiki vellanu, RCH 4092, Yellapalem lo. Ivvala baby ki Day 7 HBNC visit. Baruvu rendu point okati aidu kilolu. Temperature 98.2 degrees. Swasa 48 per minute. Boddu endipoyindi. Paalu baga taaguthundi. Amma ki jwaram ledu, raktasravam ledu, Hb 9.2. Family income samvatsaraniki 48 thousand. Rendu ORS packets, padi IFA tablets icchanu.',
    rawAsr:
      '[pressure cooker whistle] Sujatha intiki vellanu <sp> rch four zero nine two <sp> Yellapalem lo <lp> ivvala baby ki day seven hbnc visit <lp> baruvu rendu point okati aidu kilolu <lp> temperature ninety eight point two degrees <lp> swasa forty eight per minute <lp> boddu endipoyindi <lp> paalu baga taaguthundi <lp> amma ki jwaram ledu <sp> raktasravam ledu <sp> hb nine point two <lp> family income samvatsaraniki forty eight thousand <lp> rendu ors packets <sp> padi ifa tablets icchanu',
  },
];
