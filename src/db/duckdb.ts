// ─────────────────────────────────────────────────────────────
// DuckDB-WASM bootstrap.
// Preferred: a real database file in the browser's Origin Private
// File System (opfs://asha_mitra.duckdb) — survives reloads, never
// leaves the device. Fallback (older browsers / private windows):
// in-memory DuckDB + a JSON snapshot of medical_records in
// localStorage, replayed on load.
// ─────────────────────────────────────────────────────────────

import * as duckdb from '@duckdb/duckdb-wasm';
import mvpWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import mvpWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import ehWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import ehWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import { DB_FILE, DDL } from './rows';

export type PersistenceMode = 'opfs-file' | 'memory+snapshot';

export interface DuckHandle {
  db: duckdb.AsyncDuckDB;
  conn: duckdb.AsyncDuckDBConnection;
  mode: PersistenceMode;
  version: string;
}

const BUNDLES: duckdb.DuckDBBundles = {
  mvp: { mainModule: mvpWasm, mainWorker: mvpWorker },
  eh: { mainModule: ehWasm, mainWorker: ehWorker },
};

let handlePromise: Promise<DuckHandle> | null = null;

/** Singleton: every caller shares one database and one connection. */
export function getDuck(): Promise<DuckHandle> {
  if (!handlePromise) handlePromise = open();
  return handlePromise;
}

async function open(): Promise<DuckHandle> {
  const bundle = await duckdb.selectBundle(BUNDLES);
  const worker = new Worker(bundle.mainWorker!);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);

  let mode: PersistenceMode = 'memory+snapshot';
  if (typeof navigator !== 'undefined' && 'storage' in navigator && 'getDirectory' in navigator.storage) {
    try {
      await db.open({ path: `opfs://${DB_FILE}`, accessMode: duckdb.DuckDBAccessMode.READ_WRITE });
      mode = 'opfs-file';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // The OPFS file allows one writer. A second tab must not fall back to an
      // empty in-memory copy and diverge from the real records.
      if (/access handle|another open/i.test(msg)) {
        await worker.terminate();
        throw new Error('ASHAMitra is already open in another tab. Close the other tab and reload this one.');
      }
      console.warn('[ASHAMitra] OPFS unavailable, using in-memory DuckDB + snapshot', err);
      await db.open({});
    }
  } else {
    await db.open({});
  }

  const conn = await db.connect();
  for (const stmt of DDL) await conn.query(stmt);
  const version = await db.getVersion();
  return { db, conn, mode, version };
}

/** Flush the write-ahead log into the OPFS file. */
export async function checkpoint(h: DuckHandle): Promise<void> {
  if (h.mode === 'opfs-file') await h.conn.query('CHECKPOINT');
}
