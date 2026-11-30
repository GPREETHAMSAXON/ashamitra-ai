// ─────────────────────────────────────────────────────────────
// Repository — the ONLY module that touches storage.
// Track B (Flutter) swaps this file for native DuckDB bindings;
// the UI keeps calling the same functions.
// ─────────────────────────────────────────────────────────────

import { categorize } from '../domain/categorize';
import type { CategorizedRecord, MedicalRecord } from '../domain/types';
import { SEED_MEDICAL_RECORDS } from '../data/seed';
import { checkpoint, getDuck, type DuckHandle, type PersistenceMode } from './duckdb';
import {
  CATEGORIZED_COLUMNS,
  categorizedToRow,
  EXTRACTION_COLUMNS,
  extractionToRow,
  rowToExtraction,
  VERIFICATION_COLUMNS,
  verificationToRow,
  rowToVerification,
  type ExtractionRow,
  type VerificationRow,
  GUIDANCE_COLUMNS,
  guidanceToRow,
  rowToGuidance,
  LOCK_COLUMNS,
  lockToRow,
  MEDICAL_COLUMNS,
  medicalToRow,
  rowToCategorized,
  rowToLock,
  rowToMedical,
  upsertSql,
  type Row,
} from './rows';
import type { LockProofRow } from '../lock/types';
import type { Guidance } from '../doctor/types';
import { guardSql, maskSecrets } from './sqlGuard';

const SNAPSHOT_KEY = 'ashamitra.snapshot.v1';

export interface DbStatus {
  mode: PersistenceMode;
  engineVersion: string;
  medicalCount: number;
  categorizedCount: number;
  bytesUsed: number | null;
  seededThisSession: boolean;
}

async function rows(h: DuckHandle, sql: string): Promise<Row[]> {
  const table = await h.conn.query(sql);
  return table.toArray().map((r) => r.toJSON() as Row);
}

async function count(h: DuckHandle, table: string): Promise<number> {
  const [r] = await rows(h, `SELECT COUNT(*)::INTEGER AS n FROM ${table}`);
  return Number(r?.n ?? 0);
}

function readSnapshot(): MedicalRecord[] | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as MedicalRecord[]) : null;
  } catch {
    return null;
  }
}

async function writeSnapshot(h: DuckHandle): Promise<void> {
  if (h.mode !== 'memory+snapshot') return;
  try {
    const medical = (await rows(h, 'SELECT * FROM medical_records')).map(rowToMedical);
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(medical));
  } catch {
    /* storage full or blocked — records still live in memory for this session */
  }
}

/** Write medical + categorized rows for each record in one transaction. */
async function writeRecords(h: DuckHandle, records: MedicalRecord[]): Promise<CategorizedRecord[]> {
  const medStmt = await h.conn.prepare(upsertSql('medical_records', MEDICAL_COLUMNS));
  const catStmt = await h.conn.prepare(upsertSql('categorized_records', CATEGORIZED_COLUMNS));
  const out: CategorizedRecord[] = [];
  await h.conn.query('BEGIN TRANSACTION');
  try {
    for (const rec of records) {
      const cat = categorize(rec);
      await medStmt.query(...medicalToRow(rec));
      await catStmt.query(...categorizedToRow(cat));
      out.push(cat);
    }
    await h.conn.query('COMMIT');
  } catch (err) {
    await h.conn.query('ROLLBACK');
    throw err;
  } finally {
    await medStmt.close();
    await catStmt.close();
  }
  await checkpoint(h);
  await writeSnapshot(h);
  return out;
}

/**
 * Bytes of record data actually used inside the database file
 * (used blocks × block size), not the pre-allocated file size.
 */
async function bytesUsed(h: DuckHandle): Promise<number | null> {
  try {
    if (h.mode === 'opfs-file') {
      const [r] = await rows(
        h,
        `SELECT (used_blocks * block_size)::DOUBLE AS bytes
         FROM pragma_database_size() WHERE database_name = current_database()`,
      );
      return r?.bytes != null ? Number(r.bytes) : null;
    }
    return new Blob([localStorage.getItem(SNAPSHOT_KEY) ?? '']).size;
  } catch {
    return null;
  }
}

async function status(h: DuckHandle, seededThisSession: boolean): Promise<DbStatus> {
  return {
    mode: h.mode,
    engineVersion: h.version,
    medicalCount: await count(h, 'medical_records'),
    categorizedCount: await count(h, 'categorized_records'),
    bytesUsed: await bytesUsed(h),
    seededThisSession,
  };
}

// ── Public API ───────────────────────────────────────────────

/** Open the database; seed (or restore the snapshot) if it is empty. */
export async function initRepo(): Promise<DbStatus> {
  const h = await getDuck();
  let seeded = false;
  if ((await count(h, 'medical_records')) === 0) {
    const snapshot = h.mode === 'memory+snapshot' ? readSnapshot() : null;
    await writeRecords(h, snapshot ?? SEED_MEDICAL_RECORDS);
    seeded = snapshot == null;
  }
  return status(h, seeded);
}

export async function loadAll(): Promise<{ medical: MedicalRecord[]; categorized: CategorizedRecord[] }> {
  const h = await getDuck();
  const medical = (await rows(h, 'SELECT * FROM medical_records ORDER BY visit_date DESC, created_at DESC')).map(
    rowToMedical,
  );
  const categorized = (await rows(h, 'SELECT * FROM categorized_records ORDER BY visit_date DESC')).map(
    rowToCategorized,
  );
  return { medical, categorized };
}

/** Commit one visit (voice capture, manual entry, operator edit). */
export async function saveRecord(rec: MedicalRecord): Promise<CategorizedRecord> {
  const h = await getDuck();
  const [cat] = await writeRecords(h, [rec]);
  return cat;
}

// ── Safe Digital Lock index ──────────────────────────────────

/** Record a locked proof in DuckDB (images and vectors live in the vector store). */
export async function saveLockProofs(rows: LockProofRow[]): Promise<void> {
  if (!rows.length) return;
  const h = await getDuck();
  const stmt = await h.conn.prepare(upsertSql('lock_proofs', LOCK_COLUMNS));
  await h.conn.query('BEGIN TRANSACTION');
  try {
    for (const r of rows) await stmt.query(...lockToRow(r));
    await h.conn.query('COMMIT');
  } catch (err) {
    await h.conn.query('ROLLBACK');
    throw err;
  } finally {
    await stmt.close();
  }
  await checkpoint(h);
}

export async function listLockProofs(): Promise<LockProofRow[]> {
  const h = await getDuck();
  return (await rows(h, 'SELECT * FROM lock_proofs ORDER BY locked_at')).map(rowToLock);
}

// ── App metadata (one-time seeding flags) ───────────────────

export async function getMeta(key: string): Promise<string | null> {
  const h = await getDuck();
  const stmt = await h.conn.prepare('SELECT value FROM app_meta WHERE key = ?');
  try {
    const [r] = (await stmt.query(key)).toArray().map((x) => x.toJSON() as Row);
    return r?.value != null ? String(r.value) : null;
  } finally {
    await stmt.close();
  }
}

export async function setMeta(key: string, value: string): Promise<void> {
  const h = await getDuck();
  const stmt = await h.conn.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)');
  try {
    await stmt.query(key, value);
  } finally {
    await stmt.close();
  }
  await checkpoint(h);
}

// ── Doctor guidance ──────────────────────────────────────────

export async function saveGuidance(items: Guidance[]): Promise<void> {
  if (!items.length) return;
  const h = await getDuck();
  const stmt = await h.conn.prepare(upsertSql('doctor_guidance', GUIDANCE_COLUMNS));
  await h.conn.query('BEGIN TRANSACTION');
  try {
    for (const g of items) await stmt.query(...guidanceToRow(g));
    await h.conn.query('COMMIT');
  } catch (err) {
    await h.conn.query('ROLLBACK');
    throw err;
  } finally {
    await stmt.close();
  }
  await checkpoint(h);
}

export async function listGuidance(): Promise<Guidance[]> {
  const h = await getDuck();
  return (await rows(h, 'SELECT * FROM doctor_guidance ORDER BY created_at DESC')).map(rowToGuidance);
}

// ── Generic batch upsert helper ─────────────────────────────

async function upsertMany(table: string, columns: readonly string[], values: unknown[][]): Promise<void> {
  if (!values.length) return;
  const h = await getDuck();
  const stmt = await h.conn.prepare(upsertSql(table, columns));
  await h.conn.query('BEGIN TRANSACTION');
  try {
    for (const v of values) await stmt.query(...v);
    await h.conn.query('COMMIT');
  } catch (err) {
    await h.conn.query('ROLLBACK');
    throw err;
  } finally {
    await stmt.close();
  }
  await checkpoint(h);
}

// ── Extractions (Stage 2 output per visit) ───────────────────

export async function saveExtractions(items: ExtractionRow[]): Promise<void> {
  await upsertMany('extractions', EXTRACTION_COLUMNS, items.map(extractionToRow));
}

export async function getExtraction(recordId: string): Promise<ExtractionRow | null> {
  const h = await getDuck();
  const stmt = await h.conn.prepare('SELECT * FROM extractions WHERE record_id = ?');
  try {
    const [r] = (await stmt.query(recordId)).toArray().map((x) => x.toJSON() as Row);
    return r ? rowToExtraction(r) : null;
  } finally {
    await stmt.close();
  }
}

export async function extractedRecordIds(): Promise<Set<string>> {
  const h = await getDuck();
  return new Set((await rows(h, 'SELECT record_id FROM extractions')).map((r) => String(r.record_id)));
}

// ── Data operator verifications ──────────────────────────────

export async function saveVerifications(items: VerificationRow[]): Promise<void> {
  await upsertMany('operator_verifications', VERIFICATION_COLUMNS, items.map(verificationToRow));
}

export async function listVerifications(): Promise<VerificationRow[]> {
  const h = await getDuck();
  return (await rows(h, 'SELECT * FROM operator_verifications ORDER BY verified_at DESC')).map(rowToVerification);
}

/** Insert records that do not exist yet (one-time regional seed). */
export async function insertRecords(records: MedicalRecord[]): Promise<void> {
  await writeRecords(await getDuck(), records);
}

/** Wipe all tables and reload the Yellapalem seed cohort. */
export async function resetDemo(): Promise<DbStatus> {
  const h = await getDuck();
  await h.conn.query('DELETE FROM operator_verifications');
  await h.conn.query('DELETE FROM extractions');
  await h.conn.query('DELETE FROM app_meta');
  await h.conn.query('DELETE FROM doctor_guidance');
  await h.conn.query('DELETE FROM lock_proofs');
  await h.conn.query('DELETE FROM categorized_records');
  await h.conn.query('DELETE FROM medical_records');
  await writeRecords(h, SEED_MEDICAL_RECORDS);
  return status(h, true);
}

export async function getStatus(): Promise<DbStatus> {
  return status(await getDuck(), false);
}

/** Read-only SQL for the Database Inspector. Only SELECT/DESCRIBE/SHOW allowed. */
export async function inspect(sql: string, limit = 200): Promise<Row[]> {
  const safe = guardSql(sql);
  const h = await getDuck();
  const out = await rows(h, /^(select|with)\b/i.test(safe) ? `SELECT * FROM (${safe}) LIMIT ${limit}` : safe);
  return maskSecrets(out.map(plain), await secrets());
}

// ── Local Database Inspector ─────────────────────────────────

export const INSPECTABLE_TABLES = [
  'medical_records',
  'categorized_records',
  'lock_proofs',
  'doctor_guidance',
  'extractions',
  'operator_verifications',
  'app_meta',
] as const;
export type InspectableTable = (typeof INSPECTABLE_TABLES)[number];

function assertTable(name: string): InspectableTable {
  if (!(INSPECTABLE_TABLES as readonly string[]).includes(name)) throw new Error(`Unknown table: ${name}`);
  return name as InspectableTable;
}

/** Arrow may hand back BigInt / typed values; make them JSON- and UI-safe. */
function plain(r: Row): Row {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v]));
}

async function secrets(): Promise<string[]> {
  const salt = await getMeta('pharma_salt');
  return salt ? [salt] : [];
}

export interface TableInfo {
  name: InspectableTable;
  rows: number;
  columns: { name: string; type: string }[];
}

export async function tableOverview(): Promise<TableInfo[]> {
  const h = await getDuck();
  const out: TableInfo[] = [];
  for (const name of INSPECTABLE_TABLES) {
    const cols = (await rows(h, `DESCRIBE ${name}`)).map((c) => ({ name: String(c.column_name), type: String(c.column_type) }));
    out.push({ name, rows: await count(h, name), columns: cols });
  }
  return out;
}

export async function tableRows(name: string, limit = 25, offset = 0): Promise<Row[]> {
  const t = assertTable(name);
  const h = await getDuck();
  const lim = Math.max(1, Math.min(200, Math.floor(limit)));
  const off = Math.max(0, Math.floor(offset));
  const r = await rows(h, `SELECT * FROM ${t} LIMIT ${lim} OFFSET ${off}`);
  return maskSecrets(r.map(plain), await secrets());
}
