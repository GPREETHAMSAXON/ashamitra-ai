# ASHAMitra AI — Phase 0 spec decisions

Locked decisions that the code follows. Change them here first, then in code.

## Corrections to the original brief
| Brief says | Locked decision |
| --- | --- |
| Llama 3.2 2B | **No general-purpose LLM.** See "Speech and language stack" (decided 2026-11-30) |
| < 4.8 MB footprint | < 4.8 MB of **records data** (DuckDB + vectors); models are separate |
| Ollama + Pipecat on the phone | Not used. Speech runs on ONNX on device (onnxruntime-web / sherpa-onnx) |
| Chroma + LanceDB | LanceDB only (IndexedDB-backed equivalent in the web build) |
| "RCH 4092" as the ID | Full 12-digit RCH ID stored; last 4 digits shown as alias |
| Low / Medium / High birth weight | WHO: LOW < 2.5 kg, NORMAL 2.5–4.0, HIGH > 4.0 |
| Person A–F | Person A, B, C … as many as needed; aggregates suppress groups < 5 |
| Jeb v1.14 engine | `ExtractionEngine` contract (`src/engine/contract.ts`); OS1 plugs in via adapter |

## Clinical thresholds (`src/domain/thresholds.ts`)
- Hb in pregnancy/postpartum: ≥ 11 normal · 10–10.9 mild · 7–9.9 moderate · < 7 severe
- Infant temp: < 95.9 °F hypothermia (danger) · 97.5–99.5 normal · ≥ 100.4 fever (danger)
- Infant breathing: ≥ 60/min fast breathing (danger) · < 30 slow
- Income bands: < ₹1L low (welfare eligible) · < ₹5L middle · ≥ ₹5L higher (scheme rules vary)

## Sub-scores (1–10, piecewise linear) — `src/domain/scoring.ts`
| Sub-score | Weight | Mapping |
| --- | --- | --- |
| Infant weight | 0.20 | 1.5 kg→1, 2.5→7, 3.0–3.8→10, 4.5→7 |
| Mother Hb | 0.20 | 6→1, 7→3, 10→7, 11→8.5, ≥12→10 |
| Temp & breathing | 0.15 | mean of temp and breathing scores, capped at worst+3 |
| Cord & breastfeeding | 0.15 | cord dry 10 / moist 6 / red-pus 2; BF well 10 / poor 5 / not 1; mean |
| Maternal & infant nutrition | 0.15 | mean(mother NV, infant NV) |
| Family income resilience | 0.15 | ₹24k→2, ₹48k→4, ₹1L→6, ₹2.5L→8, ≥₹5L→10 |

- Mother nutritional value = Hb score − 1 per fever/bleeding
- Infant nutritional value = 0.6 × weight score + 0.4 × breastfeeding score
- Missing sub-scores (e.g. ANC, no infant) → remaining weights renormalised

**Sujatha RCH 4092, Day 7:** weight 4.9 · Hb 5.9 · temp/breathing 10 · cord/BF 10 · nutrition 6.4 · income 4 → **Universal Index 6.7**, HIGH RISK WATCH. (Brief's illustrative 6.2 / 6.8 nutrition values are replaced by computed 5.9 / 6.9.)

## Triage (`src/domain/triage.ts`)
- **CRITICAL PRIORITY:** maternal danger symptoms (vomiting blood, bleeding, convulsions…), Hb < 7, pregnant + temp ≥ 101 °F, infant breathing ≥ 60, hypothermia, infant fever, not feeding, weight < 1.5 kg → banner: *Refer now / call 108*
- **HIGH RISK WATCH:** moderate anemia, maternal fever, LBW, jaundice observed, cord infection signs, poor feeding
- **NORMAL STABLE:** none of the above

## Extraction
- Confidence capped at 0.98; mandatory field missing or < 0.70 → Stage 3 follow-up
- Atomic typed questions (`src/engine/schema.ts`), grouped into the 10-row grid in the UI

## Privacy
- `researchConsent` per record (DPDP Act); records without consent never reach the pharma portal
- Doctor medication panel = signed guidance to the ASHA worker, not ASHA prescribing

## Speech and language stack (decided 2026-11-30)
Rule: **no external API and no third-party service touches patient speech or text**, in any build. Every
model is open-licensed, downloaded once, and runs on the device.

| Concern | Decision |
| --- | --- |
| General LLM | None. Llama 3.2 1B/3B dropped: officially supports Hindi only among Indian languages |
| Speech → text | Meta **Omnilingual ASR CTC 300M v2**, int8 (Apache-2.0, 1,600+ languages incl. all 22 scheduled Indian languages), as exported by sherpa-onnx |
| Web runtime | onnxruntime-web (WASM) in a Web Worker; model served from `public/models/` and kept in Cache Storage. Fetch once with `npm run fetch:asr` |
| Phone runtime (Flutter) | sherpa-onnx native (Dart bindings), same model file |
| Cleanup ("Wispr-style") | Stage 1 normaliser (noise, fillers, numbers, units, code-mix lexicon) — on device |
| Language hint | Unicode script of the ASR output (Telugu, Devanagari, Odia, …) plus the code-mix lexicon; ASHA's selected language wins when it shares the script |
| Extraction | Saxon's **OS1** model (Stage 2), via the `ExtractionEngine` contract; `RuleEngine` until then |
| Cloud browser speech (Web Speech API) | Removed: Chrome sends that audio to Google |
| ElevenLabs calibration | Dropped (third-party service) |
| MMS-LID language ID | Excluded: CC-BY-NC (non-commercial) |

Known limits (to work on):
- ASR output is lower-case and unpunctuated; Indian-language speech comes back in native script.
  The rule engine is tuned on romanised text, so native-script extraction stays weak until OS1 or a
  native-script lexicon covers it.
- Omnilingual has no language-ID or dialect output. Dialect/accent detection is still lexicon + place
  gazetteer.
- Model is ~350 MB on disk; it is separate from the < 4.8 MB records budget.

Next, in order:
1. Record real Telugu (then Hindi) ASHA-style samples; measure word error rate and tune Stage 1 on native script.
2. Dialect classifier trained on Vaani (CC-BY, district-level speech) on top of ASR encoder features.
3. Optional on-device punctuation (e.g. Cadence-Fast, MIT) if its size fits.
4. Benchmark per language: WER, language-ID accuracy, dialect accuracy, latency, RAM on a ₹10k Android phone.
