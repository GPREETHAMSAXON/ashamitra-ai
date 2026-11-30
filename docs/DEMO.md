# ASHAMitra AI — 5-minute demo script

**Before you start:** open the app in Chrome or Edge on a laptop. Open **System telemetry → Reset demo data**, make sure the header shows **OFFLINE MODE**, and set **Language** to *Telugu* with the *Coastal Andhra (Guntur / Yellapalem)* dialect. Close other tabs running the app (the database file allows one tab).

---

## 0:00 – 0:30 · The problem, in one sentence

> "ASHA workers visit 10–15 mothers a week and write everything into paper registers. ASHAMitra lets them speak the visit instead, works with no network, and turns one spoken visit into the right view for doctors, officials and researchers."

Point at the header: language and dialect selector, **OFFLINE MODE**, and the telemetry bar ("DuckDB: 52 records · device file").

## 0:30 – 2:00 · Portal 1, ASHA worker: speak a visit

1. The interface is in Telugu (badge under the selector: *100% translated · machine draft, needs native review*).
2. **Voice Sample 1 → ప్రాసెస్ చేయి (Run pipeline).**
   - **Stage 1:** raw speech with noise tags struck through and pause marks, then the clean punctuated transcript. Badge: *Indian English · Coastal Andhra accent*.
   - **Stage 2:** 17 questions answered in parallel; raw value vs categorized tier vs probability (max 0.98). Jaundice row: **MISSING MANDATORY FIELD**.
   - **Stage 3:** the spoken follow-up in Telugu, English underneath. Tap **మామూలుగా ఉంది** (normal looking).
3. Confirmation: *HIGH RISK WATCH · Universal Index 6.7* → **Confirm and save**.
4. Optional, 15 s: **Voice Sample 3** (Telugu–English code-mixed) gives the same extraction; open "Show normalisations" to show *baruvu → weight*, *rendu point okati aidu → 2.15*.
5. **🔒 Lock proof forms → Use sample CBAC form → Lock.** Point at the three boxes and the SHA-256 receipt: *"proof the ASHA worker was actually in the house."*

## 2:00 – 2:45 · Portal 2, Government doctor

1. Switch language to **Indian English** for the professional portals.
2. **Government Doctor**: Lakshmi Devi (vomiting blood) is first in the **CRITICAL PRIORITY** queue; Sujatha now shows Day 7, 2.15 kg.
3. **✉ Medication & guidance** on Lakshmi: type *Ibuprofen*, show the red **AVOID** flag and the disabled button; swap to *Paracetamol*, fill dose/frequency/duration, **Sign and queue (offline)**.

## 2:45 – 3:45 · Portal 3, Officials and operators

1. **3A dashboard**: region chips, Tenali 9.1 vs Chebrolu 5.9. Click **Chebrolu**: schemes with reasons (*Anemia Mukt Bharat — 100% anemic, WHO severe level*).
2. Formula box: drag **Mother hemoglobin** to 12.5 → index rises live. *"Same code as the stored records."*
3. **View Stockpiled Medical Records and Safe Digital Lock Proofs**: raw records + form thumbnails, logged in the audit trail.
4. **3B operator**: signed form crops on the left, extracted fields with probabilities on the right, six checks → **Verify and Sync Row** (*sync pending*).

## 3:45 – 4:30 · Go Online, then Portal 4

1. Toggle **ONLINE MODE**. In telemetry's sync log: guidance delivered, verification synced, anonymized dataset published.
2. **Pharma Research**: *Anonymized Masked Dataset*, Person A–AU, zones instead of villages, bands instead of exact values, 5 mothers without consent excluded. Click **Zone Inland**.

## 4:30 – 5:00 · Trust and close

1. **🗄 Local DB Inspector**: *Zero external database servers*, the 7 tables, the vector store, the read-only SQL box (try `DELETE` to show it's blocked), the three CSV exports.
2. Close with: *"Everything you saw ran on this device. Nothing reached a server until we chose to go Online."*

---

### If something goes wrong

| Symptom | Fix |
| --- | --- |
| "ASHAMitra is already open in another tab" | Close the other tab, reload |
| No spoken audio | The device has no voice for that language; the app says so and speaks English. Text still works |
| Data looks different from this script | System telemetry → **Reset demo data** |

### Honest answers to likely questions

- **Is the speech recognition real?** Stage 1's text clean-up is real; audio input is pre-recorded transcripts or the browser mic (demo only — it sends audio to the browser vendor). The on-device build uses a local speech model.
- **Is the AI extraction real?** Stage 2 runs a rules engine behind the same contract as OS1 (the System One model in development); set `VITE_OS1_URL` to switch.
- **Are the other villages real data?** No. Five neighbouring villages use synthetic cohorts; density and food-habit columns are demo figures.
- **Are the translations checked?** Not yet: all non-English text is machine-drafted and needs native-speaker review.
