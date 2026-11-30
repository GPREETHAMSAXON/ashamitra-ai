// ─────────────────────────────────────────────────────────────
// Locking a form photo:
//   1. validate (3 regions + RCH match)
//   2. SHA-256 of the image → block exact reuse across mothers
//   3. 256-d vector → warn on near-duplicate photos
//   4. append to the vector store + index row in DuckDB
// ─────────────────────────────────────────────────────────────

import type { MedicalRecord } from '../domain/types';
import * as vectors from '../db/vectorStore';
import * as repo from '../db/repo';
import { imageVector, sha256Hex } from './fingerprint';
import { generateForm } from './forms';
import { locateTemplateBoxes } from './detector';
import { canLock, lockChecks } from './validate';
import type { DraftSlot, LockedProof, LockProofRow } from './types';
import { ASHA_HOME_AREA } from '../data/regions';

/** Above this cosine score, two uploaded photos are probably the same paper. */
export const NEAR_DUPLICATE = 0.985;

export interface LockOutcome {
  proof: LockedProof;
  warnings: string[];
}

export function toIndexRow(p: LockedProof): LockProofRow {
  return { recordId: p.recordId, rchId: p.rchId, slot: p.slot, formType: p.formType, sha256: p.sha256, boxes: p.boxes, lockedAt: p.lockedAt };
}

export async function lockSlot(draft: DraftSlot, record: MedicalRecord): Promise<LockOutcome> {
  const checks = lockChecks(draft, record);
  if (!canLock(checks)) {
    throw new Error(`Cannot lock yet: ${checks.filter((c) => !c.ok).map((c) => c.label).join(', ')}`);
  }

  const sha256 = await sha256Hex(draft.dataUrl);
  const reused = (await vectors.proofsBySha(sha256)).find((p) => p.rchId !== record.rchId);
  if (reused) {
    throw new Error(
      `This exact image is already locked for RCH …${reused.rchId.slice(-4)} (${reused.lockedAt.slice(0, 10)}). A form can prove only one family's visit.`,
    );
  }

  const vector = await imageVector(draft.dataUrl);
  const warnings: string[] = [];
  if (draft.source === 'upload') {
    const [best] = await vectors.nearest(vector, 1, (p) => p.rchId === record.rchId || p.source !== 'upload');
    if (best && best.score >= NEAR_DUPLICATE) {
      warnings.push(
        `This photo looks very similar (${best.score.toFixed(3)}) to a form locked for RCH …${best.proof.rchId.slice(-4)}. Flagged for the data operator to review.`,
      );
    }
  }

  const proof: LockedProof = {
    ...draft,
    id: `${record.recordId}#${draft.slot}`,
    recordId: record.recordId,
    rchId: record.rchId,
    sha256,
    vector,
    lockedAt: new Date().toISOString(),
    ashaWorkerId: record.ashaWorkerId,
    flags: warnings,
  };
  try {
    await vectors.addProof(proof);
  } catch {
    throw new Error(`Slot ${draft.slot + 1} for this visit is already locked.`);
  }
  await repo.saveLockProofs([toIndexRow(proof)]);
  return { proof, warnings };
}

/** Rebuild the DuckDB index from the vector store if they drifted (e.g. memory fallback). */
export async function syncIndex(): Promise<void> {
  const [all, indexed] = await Promise.all([vectors.allProofs(), repo.listLockProofs()]);
  if (all.length === indexed.length) return;
  const have = new Set(indexed.map((r) => `${r.recordId}#${r.slot}`));
  await repo.saveLockProofs(all.filter((p) => !have.has(p.id)).map(toIndexRow));
}

/** Records in the seed cohort that start WITHOUT proof, so the UI shows the missing state. */
const UNLOCKED_SEED = new Set(['seed-006', 'seed-008']); // Swapna (4097), Mounika (4100)

/** First launch: lock sample forms for most seed visits so every portal has proofs to show. */
export async function seedProofsIfEmpty(records: MedicalRecord[]): Promise<number> {
  if ((await vectors.countProofs()) > 0) return 0;
  let n = 0;
  // Only the demo ASHA's own area: other villages' proofs live on their ASHA workers' phones.
  for (const rec of records.filter((r) => r.source === 'seed' && r.village === ASHA_HOME_AREA && !UNLOCKED_SEED.has(r.recordId))) {
    const types = rec.visitType === 'HBNC' ? (['CBAC', 'BIRTH_CARE'] as const) : (['CBAC'] as const);
    for (const [slot, type] of types.entries()) {
      const form = generateForm(rec, type);
      await lockSlot(
        {
          slot,
          formType: type,
          source: 'sample',
          dataUrl: form.dataUrl,
          width: form.width,
          height: form.height,
          boxes: locateTemplateBoxes(form, `${rec.recordId}:${slot}`),
          rchOnForm: form.rchOnForm,
          rchConfirmed: false,
        },
        rec,
      );
      n++;
    }
  }
  return n;
}
