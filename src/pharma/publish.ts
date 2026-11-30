// The pharma portal only ever sees what was shared while Online.
// The device keeps a private salt for pseudonym ordering and the last
// published snapshot; both live in DuckDB app_meta on this device.

import * as repo from '../db/repo';
import type { MedicalRecord } from '../domain/types';
import { buildDataset, type Dataset } from './anonymize';

export interface PharmaSnapshot {
  publishedAt: string;
  dataset: Dataset;
}

async function deviceSalt(): Promise<string> {
  const existing = await repo.getMeta('pharma_salt');
  if (existing) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  await repo.setMeta('pharma_salt', salt);
  return salt;
}

export async function loadSnapshot(): Promise<PharmaSnapshot | null> {
  const raw = await repo.getMeta('pharma_snapshot');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PharmaSnapshot;
  } catch {
    return null;
  }
}

export async function publishSnapshot(records: MedicalRecord[]): Promise<PharmaSnapshot> {
  const snapshot: PharmaSnapshot = {
    publishedAt: new Date().toISOString(),
    dataset: buildDataset(records, await deviceSalt()),
  };
  await repo.setMeta('pharma_snapshot', JSON.stringify(snapshot));
  return snapshot;
}

/** Consenting visits saved after the last publish (waiting for the next Online sync). */
export function pendingSince(records: MedicalRecord[], snapshot: PharmaSnapshot | null): number {
  return records.filter((r) => r.researchConsent && (!snapshot || r.createdAt > snapshot.publishedAt)).length;
}
