// ─────────────────────────────────────────────────────────────
// App state (Zustand). UI preferences persist in localStorage;
// records always come from DuckDB via the repo.
// ─────────────────────────────────────────────────────────────

import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import * as repo from '../db/repo';
import type { DbStatus } from '../db/repo';
import type { CategorizedRecord, MedicalRecord } from '../domain/types';
import { DEFAULT_DIALECT, DEFAULT_LANGUAGE, languageByCode } from '../i18n/languages';
import * as vectors from '../db/vectorStore';
import { lockSlot, seedProofsIfEmpty, syncIndex, type LockOutcome } from '../lock/lockService';
import type { DraftSlot, LockProofRow } from '../lock/types';
import type { Guidance } from '../doctor/types';
import { signGuidance, type GuidanceDraft } from '../doctor/guidance';
import { buildSeedGuidance } from '../data/seedGuidance';
import { generateRegionalRecords } from '../data/regions';
import { extractFromRecord } from '../data/seedTranscripts';
import type { ExtractionRow, VerificationRow } from '../db/rows';

import { loadSnapshot, publishSnapshot, type PharmaSnapshot } from '../pharma/publish';

const OPERATOR_ID = 'DEO-GNT-004';

export type Role = 'asha' | 'doctor' | 'officials' | 'pharma';

export interface SyncLogEntry {
  at: string;
  message: string;
}

interface AppState {
  role: Role;
  languageCode: string;
  dialectId: string;
  online: boolean;
  telemetryOpen: boolean;
  inspectorOpen: boolean;
  syncLog: SyncLogEntry[];

  dbState: 'loading' | 'ready' | 'error';
  dbError: string | null;
  dbStatus: DbStatus | null;
  medical: MedicalRecord[];
  categorized: CategorizedRecord[];

  /** Safe Digital Lock index (from DuckDB lock_proofs) + vector store size. */
  lockProofs: LockProofRow[];
  vectorBytes: number | null;
  /** Visit record whose forms are open in the lock viewer. */
  lockTarget: string | null;
  /** Doctor → ASHA guidance messages, newest first. */
  guidance: Guidance[];
  /** Data operator verifications of visit rows. */
  verifications: VerificationRow[];
  /** Last anonymized dataset shared with the pharma portal (only while Online). */
  pharma: PharmaSnapshot | null;
  verifyRow: (recordId: string, status: 'VERIFIED' | 'MISMATCH', note?: string) => Promise<void>;

  boot: () => Promise<void>;
  refresh: () => Promise<void>;
  saveRecord: (rec: MedicalRecord, extraction?: ExtractionRow) => Promise<CategorizedRecord>;
  resetDemo: () => Promise<void>;
  refreshLocks: () => Promise<void>;
  lockForm: (draft: DraftSlot, record: MedicalRecord) => Promise<LockOutcome>;
  setLockTarget: (recordId: string | null) => void;
  sendGuidance: (draft: GuidanceDraft, record: MedicalRecord) => Promise<Guidance>;
  markGuidance: (id: string, status: 'READ' | 'DONE') => Promise<void>;
  setRole: (role: Role) => void;
  setLanguage: (code: string) => void;
  setDialect: (id: string) => void;
  setOnline: (online: boolean) => void;
  toggleTelemetry: () => void;
  setInspectorOpen: (open: boolean) => void;
  log: (message: string) => void;
}

/** localStorage that never throws (private mode, quota, sandboxed frames). */
const safeStorage: StateStorage = {
  getItem: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

const now = () => new Date().toISOString();

/** Boot runs once per page load, even under React StrictMode's double effects. */
let bootPromise: Promise<void> | null = null;

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      role: 'asha',
      languageCode: DEFAULT_LANGUAGE,
      dialectId: DEFAULT_DIALECT,
      online: false,
      telemetryOpen: false,
      inspectorOpen: false,
      syncLog: [],

      dbState: 'loading',
      dbError: null,
      dbStatus: null,
      medical: [],
      categorized: [],
      lockProofs: [],
      vectorBytes: null,
      lockTarget: null,
      guidance: [],
      verifications: [],
      pharma: null,

      boot: () => {
        bootPromise ??= (async () => {
          try {
            const status = await repo.initRepo();
            const { data, lockedNow, regional } = await seedExtras();
            await syncIndex();
            set({
              dbState: 'ready',
              dbStatus: await repo.getStatus(),
              guidance: await repo.listGuidance(),
              verifications: await repo.listVerifications(),
              ...data,
            });
            await get().refreshLocks();
            set({ pharma: await loadSnapshot() });
            await deliverQueued();
            await syncVerifications();
            await publishPharma();
            if (regional) get().log(`Regional data: ${regional} records added for 5 neighbouring villages`);
            get().log(
              status.seededThisSession
                ? `Local DuckDB created and seeded with ${status.medicalCount} Yellapalem records`
                : `Local DuckDB opened: ${status.medicalCount} records restored from device storage`,
            );
            if (lockedNow) get().log(`Safe Digital Lock: ${lockedNow} sample proof forms locked in the local vector store`);
          } catch (err) {
            set({ dbState: 'error', dbError: err instanceof Error ? err.message : String(err) });
          }
        })();
        return bootPromise;
      },

      refresh: async () => {
        const [data, status] = await Promise.all([repo.loadAll(), repo.getStatus()]);
        set({ ...data, dbStatus: status });
      },

      saveRecord: async (rec, extraction) => {
        const cat = await repo.saveRecord(rec);
        if (extraction) await repo.saveExtractions([extraction]);
        await get().refresh();
        get().log(`Saved RCH …${rec.rchId.slice(-4)} to medical_records + categorized_records`);
        await publishPharma();
        return cat;
      },

      resetDemo: async () => {
        await vectors.clearProofs();
        await repo.resetDemo();
        const { data } = await seedExtras();
        set({
          dbStatus: await repo.getStatus(),
          lockTarget: null,
          guidance: await repo.listGuidance(),
          verifications: await repo.listVerifications(),
          pharma: null,
          ...data,
        });
        await get().refreshLocks();
        await publishPharma();
        get().log('Demo data reset: seed cohorts, regional data, sample proofs and guidance restored');
      },

      refreshLocks: async () => {
        const [lockProofs, vectorBytes, status] = await Promise.all([
          repo.listLockProofs(),
          vectors.storeBytes().catch(() => null),
          repo.getStatus(),
        ]);
        set({ lockProofs, vectorBytes, dbStatus: status });
      },

      lockForm: async (draft, record) => {
        const outcome = await lockSlot(draft, record);
        await get().refreshLocks();
        get().log(
          `Locked ${draft.formType} form (slot ${draft.slot + 1}) for RCH …${record.rchId.slice(-4)} · sha256 ${outcome.proof.sha256.slice(0, 12)}…`,
        );
        for (const w of outcome.warnings) get().log(`WARNING: ${w}`);
        return outcome;
      },

      setLockTarget: (recordId) => set({ lockTarget: recordId }),

      verifyRow: async (recordId, status, note) => {
        const at = new Date().toISOString();
        const online = get().online;
        await repo.saveVerifications([
          { recordId, status, note: note?.trim() || null, operatorId: OPERATOR_ID, verifiedAt: at, syncedAt: online ? at : null },
        ]);
        set({ verifications: await repo.listVerifications() });
        const rec = get().medical.find((m) => m.recordId === recordId);
        get().log(
          `Operator ${status === 'VERIFIED' ? 'verified' : 'flagged mismatch on'} RCH …${rec?.rchId.slice(-4) ?? '?'}${online ? ' · synced' : ' · sync pending (offline)'}`,
        );
      },

      sendGuidance: async (draft, record) => {
        const g = await signGuidance(draft, record, { online: get().online });
        await repo.saveGuidance([g]);
        set({ guidance: await repo.listGuidance() });
        get().log(
          g.status === 'QUEUED'
            ? `Guidance for RCH …${g.rchId.slice(-4)} signed and QUEUED (offline): delivers when Online`
            : `Guidance for RCH …${g.rchId.slice(-4)} signed and delivered to ASHA inbox`,
        );
        return g;
      },

      markGuidance: async (id, status) => {
        const g = get().guidance.find((x) => x.id === id);
        if (!g) return;
        const at = new Date().toISOString();
        const next: Guidance =
          status === 'READ' ? { ...g, status: 'READ', readAt: g.readAt ?? at } : { ...g, status: 'DONE', readAt: g.readAt ?? at, doneAt: at };
        await repo.saveGuidance([next]);
        set({ guidance: await repo.listGuidance() });
        get().log(`ASHA marked guidance for RCH …${g.rchId.slice(-4)} as ${status}`);
      },

      setRole: (role) => set({ role }),
      setLanguage: (code) => set({ languageCode: code, dialectId: languageByCode(code).dialects[0].id }),
      setDialect: (id) => set({ dialectId: id }),
      setOnline: (online) => {
        set({ online });
        get().log(online ? 'Network: ONLINE — portal sync enabled' : 'Network: OFFLINE — saving to local storage only');
        if (online) {
          void deliverQueued();
          void syncVerifications();
          void publishPharma();
        }
      },
      toggleTelemetry: () => set((s) => ({ telemetryOpen: !s.telemetryOpen })),
      setInspectorOpen: (open) => set({ inspectorOpen: open }),
      log: (message) => set((s) => ({ syncLog: [{ at: now(), message }, ...s.syncLog].slice(0, 200) })),
    }),
    {
      name: 'ashamitra.ui.v1',
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ role: s.role, languageCode: s.languageCode, dialectId: s.dialectId, online: s.online }),
    },
  ),
);

/** Deliver guidance queued while offline (runs on boot and when switching Online). */
async function deliverQueued(): Promise<void> {
  const { online, guidance, log } = useApp.getState();
  const queued = guidance.filter((g) => g.status === 'QUEUED');
  if (!online || !queued.length) return;
  const at = new Date().toISOString();
  await repo.saveGuidance(queued.map((g) => ({ ...g, status: 'DELIVERED' as const, deliveredAt: at })));
  useApp.setState({ guidance: await repo.listGuidance() });
  log(`Sync: delivered ${queued.length} queued guidance message${queued.length > 1 ? 's' : ''} to the ASHA inbox`);
}

/**
 * One-time, idempotent seeding beyond the base cohort (flags in app_meta):
 * regional villages, register-replay extractions, Yellapalem proofs, guidance.
 */
async function seedExtras() {
  let regional = 0;
  if (!(await repo.getMeta('regions_seeded'))) {
    const recs = generateRegionalRecords();
    await repo.insertRecords(recs);
    await repo.setMeta('regions_seeded', new Date().toISOString());
    regional = recs.length;
  }
  const data = await repo.loadAll();

  const have = await repo.extractedRecordIds();
  const missing = data.medical.filter((m) => !have.has(m.recordId));
  if (missing.length) {
    const rows: ExtractionRow[] = [];
    for (const m of missing) {
      const { transcript, result } = await extractFromRecord(m);
      rows.push({
        recordId: m.recordId,
        engine: result.engine.name,
        engineVersion: result.engine.version,
        latencyMs: result.latencyMs,
        transcript,
        answers: result.answers,
        origin: 'register',
        createdAt: new Date().toISOString(),
      });
    }
    await repo.saveExtractions(rows);
  }

  const lockedNow = await seedProofsIfEmpty(data.medical);
  if (!(await repo.getMeta('guidance_seeded'))) {
    await repo.saveGuidance(await buildSeedGuidance(data.medical));
    await repo.setMeta('guidance_seeded', new Date().toISOString());
  }
  return { data, lockedNow, regional };
}

/** Mark operator verifications made offline as synced once Online. */
async function syncVerifications(): Promise<void> {
  const { online, verifications, log } = useApp.getState();
  const pending = verifications.filter((v) => v.syncedAt == null);
  if (!online || !pending.length) return;
  const at = new Date().toISOString();
  await repo.saveVerifications(pending.map((v) => ({ ...v, syncedAt: at })));
  useApp.setState({ verifications: await repo.listVerifications() });
  log(`Sync: ${pending.length} verified row${pending.length > 1 ? 's' : ''} pushed to the government portal`);
}

/** Share the anonymized research dataset; only ever runs while Online. */
async function publishPharma(): Promise<void> {
  const { online, medical, log } = useApp.getState();
  if (!online) return;
  const snapshot = await publishSnapshot(medical);
  useApp.setState({ pharma: snapshot });
  const d = snapshot.dataset;
  log(
    d.withheld
      ? 'Sync: pharma dataset withheld (fewer than 5 consenting mothers)'
      : `Sync: anonymized dataset published to pharma portal (${d.persons.length} persons, ${d.excludedNoConsent} without consent excluded)`,
  );
}

