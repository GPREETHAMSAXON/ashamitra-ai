// ─────────────────────────────────────────────────────────────
// Local vector store for Safe Digital Lock proofs.
// Web build: IndexedDB database `ashamitra-lancedb`, table
// `digital_lock_vectors` — same row shape LanceDB stores on the
// phone in Track B (id, vector, metadata, image). Append-only:
// there is no update or delete for a single proof.
// ─────────────────────────────────────────────────────────────

import type { LockedProof } from '../lock/types';

const DB_NAME = 'ashamitra-lancedb';
const TABLE = 'digital_lock_vectors';
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TABLE)) {
        const store = db.createObjectStore(TABLE, { keyPath: 'id' });
        store.createIndex('recordId', 'recordId');
        store.createIndex('sha256', 'sha256');
        store.createIndex('rchId', 'rchId');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the local vector store'));
  });
  return dbPromise;
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(mode: IDBTransactionMode) {
  return (await open()).transaction(TABLE, mode).objectStore(TABLE);
}

/** Insert a proof. Fails if that record/slot is already locked (append-only). */
export async function addProof(p: LockedProof): Promise<void> {
  await done((await store('readwrite')).add(p));
}

export async function proofsForRecord(recordId: string): Promise<LockedProof[]> {
  const rows = await done((await store('readonly')).index('recordId').getAll(recordId));
  return (rows as LockedProof[]).sort((a, b) => a.slot - b.slot);
}

export async function proofsBySha(sha256: string): Promise<LockedProof[]> {
  return (await done((await store('readonly')).index('sha256').getAll(sha256))) as LockedProof[];
}

export async function allProofs(): Promise<LockedProof[]> {
  return (await done((await store('readonly')).getAll())) as LockedProof[];
}

export async function countProofs(): Promise<number> {
  return done((await store('readonly')).count());
}

/** Demo reset only. */
export async function clearProofs(): Promise<void> {
  await done((await store('readwrite')).clear());
}

/** Approximate bytes held (images + vectors) for the telemetry bar. */
export async function storeBytes(): Promise<number> {
  const all = await allProofs();
  return all.reduce((sum, p) => sum + p.dataUrl.length + p.vector.length * 4 + 400, 0);
}

/** k nearest proofs by cosine similarity (vectors are L2-normalised → dot product). */
export async function nearest(vector: number[], k = 3, exclude?: (p: LockedProof) => boolean): Promise<{ proof: LockedProof; score: number }[]> {
  const all = await allProofs();
  return all
    .filter((p) => !exclude?.(p))
    .map((proof) => ({ proof, score: proof.vector.reduce((s, v, i) => s + v * (vector[i] ?? 0), 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
