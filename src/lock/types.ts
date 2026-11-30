// ─────────────────────────────────────────────────────────────
// Safe Digital Lock — proof that the ASHA worker visited the house.
// Families fill and sign physical CBAC / Birth Care forms; up to 4
// photos per visit record are locked with detected regions.
// ─────────────────────────────────────────────────────────────

import type { BBox } from '../engine/contract';

export type BoxLabel = 'signature_or_thumbprint' | 'rch_id_box' | 'asha_stamp';
export type FormType = 'CBAC' | 'BIRTH_CARE' | 'OTHER';
export type BoxMethod = 'template-locator' | 'manual' | 'os1-vision';

export const MAX_SLOTS = 4;

export const BOX_LABELS: { id: BoxLabel; name: string; short: string; colour: string }[] = [
  { id: 'signature_or_thumbprint', name: 'Family member signature / thumbprint', short: 'Signature / thumb', colour: '#0f766e' },
  { id: 'rch_id_box', name: '12-digit RCH ID box', short: 'RCH ID box', colour: '#b45309' },
  { id: 'asha_stamp', name: 'ASHA worker stamp', short: 'ASHA stamp', colour: '#1d4ed8' },
];

export const FORM_TYPE_LABEL: Record<FormType, string> = {
  CBAC: 'CBAC form',
  BIRTH_CARE: 'Birth Care proof form',
  OTHER: 'Other signed form',
};

export interface DetectedBox {
  label: BoxLabel;
  /** Image pixels: [x, y, width, height]. */
  bbox: BBox;
  confidence: number;
  method: BoxMethod;
}

/** A form photo being prepared in a slot (not yet locked). */
export interface DraftSlot {
  slot: number;
  formType: FormType;
  source: 'sample' | 'upload';
  dataUrl: string;
  width: number;
  height: number;
  boxes: DetectedBox[];
  /** RCH number read from the RCH box (sample forms); null for photos. */
  rchOnForm: string | null;
  /** ASHA confirmed the RCH number on the photo matches the visit. */
  rchConfirmed: boolean;
}

/** Row of the local vector store (LanceDB-equivalent). */
export interface LockedProof extends DraftSlot {
  id: string; // `${recordId}#${slot}`
  recordId: string;
  rchId: string;
  sha256: string;
  /** 256-d perceptual fingerprint, L2-normalised. */
  vector: number[];
  lockedAt: string;
  ashaWorkerId: string;
  /** Integrity warnings raised at lock time (e.g. near-duplicate photo) for operator review. */
  flags?: string[];
}

/** Light metadata kept in DuckDB `lock_proofs` for joins and portal badges. */
export interface LockProofRow {
  recordId: string;
  rchId: string;
  slot: number;
  formType: FormType;
  sha256: string;
  boxes: DetectedBox[];
  lockedAt: string;
}
