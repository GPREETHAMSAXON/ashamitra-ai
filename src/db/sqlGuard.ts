// ─────────────────────────────────────────────────────────────
// Guard for the Inspector's read-only SQL box. Only one SELECT /
// WITH / DESCRIBE / SHOW statement; no writes, no settings, and no
// functions that read files or reach the network.
// ─────────────────────────────────────────────────────────────

const ALLOWED_START = /^(select|with|describe|show)\b/i;

const DENIED = [
  /\b(insert|update|delete|drop|create|alter|truncate|replace|merge|upsert)\b/i,
  /\b(attach|detach|copy|export|import|install|load|pragma|set|reset|call|checkpoint|vacuum|begin|commit|rollback)\b/i,
  /\bread_\w+\s*\(/i, // read_csv, read_parquet, read_json, read_text, read_blob …
  /\b\w+_scan\s*\(/i, // parquet_scan, csv_scan …
  /\b(glob|getenv|current_setting)\s*\(/i,
  /(https?|s3|gcs|r2|az|opfs|file):\/\//i,
];

export class ReadOnlyError extends Error {}

/** Returns the cleaned statement or throws ReadOnlyError explaining why. */
export function guardSql(sql: string): string {
  const s = sql.trim().replace(/;+\s*$/, '');
  if (!s) throw new ReadOnlyError('Type a query first.');
  if (s.includes(';')) throw new ReadOnlyError('One statement at a time.');
  if (!ALLOWED_START.test(s)) throw new ReadOnlyError('Inspector is read-only: start with SELECT, WITH, DESCRIBE or SHOW.');
  for (const re of DENIED) {
    const m = s.match(re);
    if (m) throw new ReadOnlyError(`Not allowed in the read-only inspector: "${m[0].trim()}"`);
  }
  return s;
}

/** Replace any cell exactly equal to a secret (e.g. the device research salt). */
export function maskSecrets<T extends Record<string, unknown>>(rows: T[], secrets: string[]): T[] {
  const set = new Set(secrets.filter(Boolean));
  if (!set.size) return rows;
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && set.has(v) ? '•••• (device secret)' : v])) as T);
}
