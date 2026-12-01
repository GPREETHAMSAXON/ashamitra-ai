<div align="center">

# ASHAMitra AI

**Voice-first, offline public-health records for India's ASHA workers**

Speak a home visit → get a structured, triaged, tamper-evident health record, all on the device.

**[Live demo → ashamitra-ai.vercel.app](https://ashamitra-ai.vercel.app)**

![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![DuckDB-WASM](https://img.shields.io/badge/DuckDB--WASM-1.32.0-fff000?logo=duckdb&logoColor=black)
![ONNX Runtime Web](https://img.shields.io/badge/onnxruntime--web-1.31-005ced?logo=onnx&logoColor=white)
![Tests](https://img.shields.io/badge/unit%20tests-141%20passing-2ea44f)
![a11y](https://img.shields.io/badge/axe--core-0%20violations-2ea44f)
![Offline](https://img.shields.io/badge/works-offline-0f766e)

</div>

---

![ASHA worker portal](docs/images/01-asha-portal.png)

## Table of contents

- [Why this exists](#why-this-exists)
- [What it does](#what-it-does)
- [Architecture](#architecture)
- [The three-stage voice pipeline](#the-three-stage-voice-pipeline)
- [On-device speech recognition](#on-device-speech-recognition)
- [Data, privacy and security](#data-privacy-and-security)
- [Project status](#project-status)
- [Getting started](#getting-started)
- [Deploying to Vercel](#deploying-to-vercel)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Roadmap](#roadmap)
- [Limitations](#limitations)
- [Acknowledgements and licences](#acknowledgements-and-licences)

## Why this exists

ASHA (Accredited Social Health Activist) workers each look after 10–15 pregnant and postnatal mothers on a weekly cycle. Today they record visits on paper or in typing-heavy apps. That approach fails in the field:

| Problem in the field | What ASHAMitra does |
| --- | --- |
| Typing is slow; speech is multilingual, accented and code-mixed | Voice capture with on-device speech recognition for 1,600+ languages, then a Telugu/Hindi/Odia code-mix normaliser |
| Network is unreliable | Everything works offline; sharing waits for **Online mode** |
| Health data is sensitive | No external API ever receives patient speech or text |
| Visit proof is easy to fake | **Safe Digital Lock**: SHA-256 plus a perceptual fingerprint blocks reuse of the same form photo |
| Danger signs are found late | WHO-threshold triage with reasons; critical cases go to the top of the doctor's queue |
| Research needs data without exposing mothers | Consent filter, salted pseudonyms, k ≥ 5 group anonymity |

## What it does

One local database, four portals:

| Portal | Who | Key features |
| --- | --- | --- |
| **1 · ASHA worker** | Field worker | Voice capture (live mic, audio file, samples or typed), three-stage pipeline, spoken follow-ups, Safe Digital Lock, doctor-guidance inbox with read-aloud |
| **2 · Government doctor** | Hospital doctor | Triage queue (critical first), untampered records, pregnancy medication safety panel, signed guidance (no doses sent to ASHAs) |
| **3 · Officials & operators** | District officials, data-entry operators | Universal Index (0–10) by region, WHO anaemia prevalence, scheme suggestions, live index calculator, stockpiled records and proofs, operator verify/mismatch workflow |
| **4 · Pharma research** | Researchers | Anonymised, masked dataset: Person A, B…, zones instead of villages, value bands, k ≥ 5, consent-only, CSV export |
| **Local DB inspector** | Auditors | Read-only SQL over the on-device DuckDB, with a query guard and secret masking |

<table>
<tr>
<td><img src="docs/images/03-stage2-grid.png" alt="Stage 2 extraction grid"/><br/><sub>Stage 2: 17 typed questions answered in parallel, each with a probability</sub></td>
<td><img src="docs/images/05-doctor-portal.png" alt="Doctor portal"/><br/><sub>Doctor portal: critical cases first</sub></td>
</tr>
<tr>
<td><img src="docs/images/06-officials-dashboard.png" alt="Officials dashboard"/><br/><sub>Officials: Universal Index by region, straight from the bucketed table</sub></td>
<td><img src="docs/images/07-pharma-anonymised.png" alt="Pharma anonymised dataset"/><br/><sub>Pharma: anonymised, masked, k ≥ 5</sub></td>
</tr>
</table>

## Architecture

The app is **local-first**. The database, scoring logic and speech model all live on the device. "Online" only switches on syncing, delivery and publishing.

```mermaid
flowchart LR
    subgraph DEVICE["This device: works fully offline"]
        direction LR
        IN["🎙 Voice input<br/>mic · audio file · sample · typed"] --> ASR["On-device ASR<br/>Omnilingual 300M · Web Worker"]
        ASR --> S1["Stage 1<br/>clarify + language"]
        S1 --> S2["Stage 2<br/>RuleEngine → OS1"]
        S2 --> S3["Stage 3<br/>spoken follow-up"]
        S3 --> SC["Scoring + triage<br/>WHO bands · Universal Index"]
        SC --> DB[("DuckDB-WASM<br/>opfs://asha_mitra.duckdb")]
        LOCK["Safe Digital Lock<br/>SHA-256 + 256-d vector"] --> DB
        LOCK --> VEC[("Vector store<br/>IndexedDB")]
        DB --> P1["ASHA portal"]
        DB --> P2["Doctor portal"]
        DB --> P3["Officials & operators"]
        DB --> P4["Pharma research"]
        DB --> INS["DB inspector<br/>read-only SQL"]
    end
    DB -. "Online only" .-> SYNC["Guidance delivery · operator sync ·<br/>anonymised pharma snapshot"]
```

### Technology stack

| Layer | Choice | Why |
| --- | --- | --- |
| UI | React 18, TypeScript, Vite 8, Tailwind CSS 3 | Fast iteration, type-safe domain code |
| State | Zustand (persisted, with a safe-storage wrapper) | Small and predictable |
| Records database | DuckDB-WASM **1.32.0** (pinned) on OPFS | Real SQL in the browser, persisted to a device file |
| Vector store | IndexedDB, LanceDB-equivalent schema | Perceptual fingerprints for proof forms |
| Speech to text | Meta Omnilingual ASR CTC 300M v2 (int8) on onnxruntime-web | On-device, Apache-2.0, every scheduled Indian language |
| Text to speech | Browser speech synthesis, falling back to English | Spoken follow-ups and read-back |
| Extraction | `RuleEngine` today; `OS1Engine` adapter ready | Swappable behind one contract |
| Testing | Vitest, puppeteer-core, axe-core | Logic, real-browser flows, accessibility |

## The three-stage voice pipeline

```mermaid
sequenceDiagram
    autonumber
    actor ASHA as ASHA worker
    participant UI as Voice capture
    participant W as ASR Web Worker
    participant S1 as Stage 1 · clarify
    participant S2 as Stage 2 · extract
    participant S3 as Stage 3 · follow-up
    participant DB as DuckDB (OPFS)

    ASHA->>UI: Speak the visit (or upload / pick a sample)
    UI->>UI: Capture via AudioWorklet, resample to 16 kHz mono
    UI->>W: Float32 samples (stays in this tab)
    W->>W: Normalise, chunk ≤ 30 s, ONNX inference, greedy CTC
    W-->>UI: Transcript + timing
    UI->>S1: Raw transcript
    S1-->>UI: Clean text, language (script + lexicon), dialect (gazetteer)
    UI->>S2: Typed questions (HBNC or maternal)
    S2-->>UI: Answers with confidence ≤ 0.98 and evidence
    UI->>S3: Missing mandatory or confidence < 0.70
    S3->>ASHA: Spoken question in her language
    ASHA->>S3: Tap / answer
    S3->>DB: Save record, scores, triage, extraction trail
    DB-->>ASHA: ✓ Saved locally · CRITICAL cases queued for the doctor
```

| Stage | What happens | Status |
| --- | --- | --- |
| **Speech → text** | Omnilingual ASR 300M in a Web Worker; audio never leaves the device | ✅ Live |
| **1 · Clarify** | Noise tags, fillers, code-mix lexicon (Telugu/Hindi/Odia), number words, units, pause marks, Unicode-script language hint, place-gazetteer dialect | ✅ Live |
| **2 · Extract** | `ExtractionEngine` contract; `RuleEngine` answers typed questions in parallel; confidence capped at 0.98 | ✅ Live (OS1 pending) |
| **3 · Follow up** | Spoken questions for missing or low-confidence (< 0.70) mandatory fields | ✅ Live |
| **Score + triage** | WHO birth-weight and haemoglobin bands, Universal Index (0.20/0.20/0.15×4), triage reasons | ✅ Live |

<details>
<summary>Stage 1 and Stage 3 screenshots</summary>

![Stage 1](docs/images/02-stage1.png)
![Stage 3](docs/images/04-stage3-followup.png)

</details>

## On-device speech recognition

![On-device ASR controls](docs/images/09-on-device-asr.png)

```mermaid
flowchart TB
    subgraph SETUP["One-time setup"]
        F["npm run fetch:asr<br/>(GitHub release, ~280 MB)"] --> PM["public/models/omnilingual-300m"]
    end
    subgraph TAB["Browser tab"]
        MIC["Microphone (AudioWorklet)<br/>or audio file"] --> RS["Resample → 16 kHz mono"]
        subgraph WORKER["Web Worker"]
            N["Normalise + chunk<br/>≤ 30 s at quietest 20 ms"] --> ORT["onnxruntime-web (WASM)<br/>1–4 threads"] --> CTC["Greedy CTC decode"]
        end
        RS --> N
        CTC --> PIPE["Stage 1 → 2 → 3"]
    end
    PM --> CACHE[("Cache Storage<br/>reload ≈ 1.8 s")] --> ORT
```

| Option considered | Decision | Reason |
| --- | --- | --- |
| Llama 3.2 1B/3B | ❌ Dropped | Officially supports Hindi only among Indian languages |
| Cloud speech APIs (incl. Wispr Flow) | ❌ Rejected | Patient speech would reach third-party servers |
| Browser Web Speech API | ❌ Removed | Chrome sends the audio to Google |
| MMS-LID | ❌ Excluded | CC-BY-NC (non-commercial) |
| IndicConformer 600M | ⏸ Candidate | MIT, 22 languages, but needs the language up front and its weights are gated |
| **Omnilingual ASR 300M int8** | ✅ **Chosen** | Apache-2.0, 1,600+ languages, ~350 MB, ONNX export by sherpa-onnx |

**Measured** (headless Chrome, 1 thread): 3.8 s of audio transcribed in 3.7 s; first model load 17.5 s; reload from cache 1.8 s; only the app's own origin contacted.

The web build runs the model through **onnxruntime-web**. The planned Flutter phone build uses **sherpa-onnx native** with the same model file.

## Data, privacy and security

```mermaid
erDiagram
    medical_records ||--|| categorized_records : "scored as"
    medical_records ||--o| extractions : "captured by"
    medical_records ||--o{ lock_proofs : "proven by"
    medical_records ||--o{ doctor_guidance : "receives"
    medical_records ||--o| operator_verifications : "verified by"
    medical_records {
        string record_id PK
        string rch_id "12-digit RCH ID"
        string mother_name
        float mother_hb_gdl
        float infant_weight_kg
        bool research_consent
    }
    categorized_records {
        string record_id FK
        float universal_index "0-10"
        string triage "CRITICAL PRIORITY / HIGH RISK WATCH / NORMAL STABLE"
    }
    lock_proofs {
        string record_id FK
        int slot
        string form_type
        string sha256 "256-d vector kept in IndexedDB"
    }
```

| Safeguard | How |
| --- | --- |
| **No third-party processing** | Speech, extraction, scoring and storage all run on the device; no LLM or speech API |
| **Tamper-evident visit proof** | SHA-256 plus a 256-dimension perceptual vector; exact reuse blocked, near-duplicates (≥ 0.985) flagged |
| **Signed doctor guidance** | SHA-256 digest verified in the ASHA inbox; templates carry no doses |
| **Research anonymity** | Consent filter → salted pseudonyms → zone/age-band/stage generalisation → groups under 5 withheld; small kit-trend weeks merged |
| **Read-only inspector** | Single SELECT/WITH/DESCRIBE/SHOW; blocks writes, file/URL reads, PRAGMA, COPY, ATTACH; masks the pharma salt |
| **Safe exports** | CSV formula-injection protection, UTF-8 BOM, local-date file names |
| **Gated sync** | Guidance delivery, operator verification and the pharma snapshot only move when **Online mode** is on |
| **Hardened headers** | COOP/COEP isolation, `nosniff`, `no-referrer`, microphone limited to this origin (see `vercel.json`) |

> **Data notice:** every record, name and form in this repository is synthetic. No real patient data is included.

## Project status

| Phase | Delivered | Status |
| --- | --- | --- |
| Phase 0 | Locked spec: WHO thresholds, scoring weights, corrected brief (`docs/SPEC.md`) | ✅ |
| Step 1 | Scaffold, domain model, scoring, triage, DuckDB on OPFS, seed data | ✅ |
| Steps 2–3 | Voice pipeline: Stage 1 normaliser, extraction contract, `RuleEngine`, grid, Stage 3 follow-ups | ✅ |
| Step 4 | Safe Digital Lock | ✅ |
| Step 5 | Doctor portal: pregnancy medication safety, signed guidance, offline queue | ✅ |
| Step 6 | Officials and data-operator portal, five regions, operator verification | ✅ |
| Step 7 | Pharma research portal with k-anonymity | ✅ |
| Step 8 | Local DB inspector with SQL guard | ✅ |
| Step 9 | i18n (Telugu/Hindi/Odia full; 13 more navigation), accessibility, CSV exports | ✅ |
| ASR | On-device speech recognition; cloud recogniser removed | ✅ |
| Next | Telugu field test, OS1 in Stage 2, dialect classifier, Flutter app | 🔜 |

| Metric | Value |
| --- | --- |
| Portals | 4 + DB inspector |
| Local tables | 7 (DuckDB) + 1 vector store |
| UI languages | 17 (3 fully translated ASHA-facing + English) |
| Speech languages | 1,600+ (Omnilingual ASR) |
| Source | ~11,000 lines of TypeScript across 87 files |
| Unit tests | 141 passing (12 files) |
| Browser flows | 9 end-to-end suites, 0 axe-core violations |

See [`docs/SPEC.md`](docs/SPEC.md) for locked decisions and [`docs/DEMO.md`](docs/DEMO.md) for a 5-minute demo script.

## Getting started

**Requirements:** Node.js 20+ and Chrome or Edge (OPFS, AudioWorklet, WASM threads).

```bash
git clone https://github.com/GPREETHAMSAXON/ashamitra-ai.git
cd ashamitra-ai
npm install
npm run fetch:asr   # one-time: downloads the ~280 MB speech model into public/models (git-ignored)
npm run dev         # http://localhost:5173
```

> The database file can be open in **one tab at a time**. If the app stays on "Opening local DuckDB…", close other ASHAMitra tabs or windows and reload.

| Script | Purpose |
| --- | --- |
| `npm run dev` | Dev server with COOP/COEP headers |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run all unit tests |
| `npm run typecheck` | TypeScript only |
| `npm run fetch:asr` | Download the on-device speech model |

### Configuration (optional)

Copy `.env.example` to `.env.local`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_OS1_URL` | unset → `RuleEngine` | Route Stage 2 to the OS1 extraction model |
| `VITE_ASR_MODEL_URL` | `/models/omnilingual-300m` | Where the speech model is served (must allow CORS if cross-origin) |

## Deploying to Vercel

The repository is ready for Vercel: `vercel.json` sets the build, the SPA rewrite and the cross-origin isolation headers.

1. Import the GitHub repository at [vercel.com/new](https://vercel.com/new). The framework is detected as **Vite**.
2. Add `VITE_ASR_MODEL_URL` (below) to enable live speech recognition, then deploy. Everything else needs no configuration.

**About the speech model on hosted deploys.** The 365 MB model file exceeds GitHub's 100 MB file limit, so it is not in the repository. Hosted deploys load it from a CORS-enabled host set in `VITE_ASR_MODEL_URL`. The live demo uses the sherpa-onnx author's copy on Hugging Face:

```
VITE_ASR_MODEL_URL=https://huggingface.co/csukuangfj/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/resolve/main
```

Set it in **Vercel → Project → Settings → Environment Variables**, then redeploy. Only the model weights are downloaded from that host, once per browser; recorded audio never leaves the device. Without the variable, the site still runs everything except live speech recognition.

| | Local (`npm run fetch:asr`) | Live demo |
| --- | --- | --- |
| Model release | v2 (Feb 2026) | v1 (Nov 2025) |
| Served from | This app (`public/models`) | Hugging Face |
| Measured | 3.8 s audio → 3.7 s (1 thread) | 3.8 s audio → 1.6 s (4 threads) |

To serve v2 on the live demo, upload `model.int8.onnx`, `tokens.txt` and `LICENSE` to your own Hugging Face model repo and point `VITE_ASR_MODEL_URL` at its `/resolve/main`.

**On phones:** the first load downloads about 350 MB (use Wi-Fi) and recognition needs roughly 1 GB of free memory. Recent Android phones in Chrome work; low-end phones may stall the tab.

## Testing

```bash
npm test
```

| Level | Tool | Coverage |
| --- | --- | --- |
| Unit | Vitest (141 tests) | Scoring and triage thresholds, extraction pipeline, Stage 1 normaliser and script detection, lock detector, guidance digest, k-anonymity, CSV safety, CTC decoding, WAV parsing |
| End-to-end | puppeteer-core, headless Chrome | Voice samples, on-device ASR (file and simulated microphone), lock, guidance, officials, pharma, inspector, Telugu UI |
| Accessibility | axe-core | Every portal, drawer and dialog: 0 violations |

## Project structure

```text
ashamitra-ai/
├── docs/                 # SPEC.md (locked decisions), DEMO.md, images/
├── public/models/        # speech model (git-ignored, created by fetch:asr)
├── scripts/              # fetch-asr-model.mjs
├── src/
│   ├── asr/              # on-device ASR: worker, CTC decoding, mic + file capture
│   ├── voice/            # Stage 1 normaliser, samples, text-to-speech
│   ├── engine/           # Stage 2 contract, RuleEngine, OS1 adapter, schema
│   ├── domain/           # types, WHO thresholds, scoring, triage
│   ├── db/               # DuckDB bootstrap, DDL, repository, vector store, SQL guard
│   ├── lock/             # Safe Digital Lock: forms, detector, fingerprint
│   ├── doctor/           # pregnancy safety, guidance templates, digests
│   ├── officials/        # regional aggregates, index simulator
│   ├── pharma/           # anonymisation, analytics, publishing
│   ├── exports/          # CSV exports
│   ├── i18n/             # 17 languages, dialects, strings
│   ├── store/            # Zustand app store
│   ├── components/       # header, telemetry, inspector, badges
│   └── portals/          # ASHA, Doctor, Officials, Pharma UIs
├── vercel.json
└── vite.config.ts
```

## Roadmap

```mermaid
flowchart LR
    A["✅ Steps 1–9<br/>offline web app"] --> B["✅ On-device ASR"]
    B --> C["Telugu field test<br/>WER + Stage 1 tuning"]
    C --> D["OS1 in Stage 2<br/>native-script extraction"]
    D --> E["Dialect classifier<br/>trained on Vaani"]
    E --> F["Flutter phone app<br/>sherpa-onnx native"]
    C -.-> G["Optional on-device<br/>punctuation"]
```

Open decisions: how to enforce the 4.8 MB records budget, and whether to add l-diversity to the pharma portal.

## Limitations

| Limitation | Impact | Plan |
| --- | --- | --- |
| ASR output is lower-case, unpunctuated, and native-script for Indian languages | `RuleEngine` (tuned on romanised text) extracts fewer fields → more Stage 3 questions | OS1 or a native-script lexicon; tune on real recordings |
| No dialect/language-ID model | Dialect comes from lexicon and place names only | Vaani-trained classifier |
| Model is ~350 MB | Heavy on low-end phones | Benchmark RAM; consider smaller models |
| One-thread speed is near real time | A 30 s note takes about 30 s on weak devices | WASM threads; native runtime on phones |
| Web prototype with synthetic data | Real-world accuracy not yet measured | Field recordings and a benchmark |

**ASHAMitra AI is a research prototype, not a medical device.** Triage and medication flags are decision support for trained health workers and doctors.

## Acknowledgements and licences

| Component | Licence |
| --- | --- |
| [Meta Omnilingual ASR](https://github.com/facebookresearch/omnilingual-asr) (model weights, not in this repo) | Apache-2.0 |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (ONNX export of the model) | Apache-2.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | MIT |
| [DuckDB-WASM](https://github.com/duckdb/duckdb-wasm) | MIT |
| React, Vite, Zustand, Tailwind CSS | MIT |

No licence has been chosen for this project's own code yet, so all rights are reserved by the author until one is added.

---

<div align="center">
Built by <a href="https://github.com/GPREETHAMSAXON">G. Preetham Saxon</a> · B.Tech CSE, Vignan's Institute of Information Technology, Visakhapatnam
</div>
