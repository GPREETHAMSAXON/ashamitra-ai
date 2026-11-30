// ─────────────────────────────────────────────────────────────
// Stage 2 extraction contract — the integration seam for OS1.
//
// Shape follows the System One interface: one STATE (the clarified
// transcript + context) and a list of TYPED QUESTIONS go in; every
// question gets a calibrated distribution back, evaluated in parallel.
//
// Implementations:
//   • RuleEngine      (Step 3)  — deterministic stand-in, ships now
//   • OS1Engine       (later)   — HTTP adapter to the OS1 FastAPI server
//                                 (/v1/systemone-compatible); only this
//                                 file's types are shared with the UI.
// ─────────────────────────────────────────────────────────────

import { CONFIDENCE } from '../domain/thresholds';

export type QuestionType = 'number' | 'enum' | 'boolean' | 'text' | 'box';

export interface TypedQuestion {
  /** Stable field id, also the key written into the record. */
  id: string;
  type: QuestionType;
  /** Natural-language question for the model. */
  prompt: string;
  /** Allowed labels for `enum` (and `boolean` → ['yes','no']). */
  options?: string[];
  unit?: string;
  /** Plausible range for `number`; values outside it lower confidence. */
  range?: [number, number];
  /** Missing or low-confidence mandatory fields trigger a Stage 3 follow-up. */
  mandatory: boolean;
  /** Spoken follow-up template for Stage 3 (per language later). */
  followUp?: string;
}

/** Bounding box in image pixels: [x, y, width, height]. */
export type BBox = [number, number, number, number];

export interface ExtractionState {
  transcript: string;
  language: string; // BCP-47, e.g. 'te-IN'
  dialect?: string; // e.g. 'coastal-andhra'
  /** Up to 4 form images for `box` questions (Safe Digital Lock). */
  images?: { id: string; width: number; height: number; dataUrl?: string }[];
  visitDate: string;
}

export interface ExtractionRequest {
  state: ExtractionState;
  questions: TypedQuestion[];
}

export interface FieldAnswer {
  id: string;
  /** Point value (argmax / expected value); null = not found. */
  value: string | number | boolean | null;
  /** Calibrated probability that `value` is correct, 0.00–0.98. */
  confidence: number;
  /** Optional full distribution over labels for enum/boolean questions. */
  distribution?: { label: string; p: number }[];
  /** Transcript span the value came from, for the review UI. */
  evidence?: string;
  /** For `box` questions. */
  boxes?: { imageId: string; label: string; bbox: BBox; confidence: number }[];
  /** 'asha' when the worker supplied or confirmed the value in Stage 3. */
  source?: 'engine' | 'asha';
}

export interface ExtractionResult {
  answers: FieldAnswer[];
  latencyMs: number;
  engine: { name: string; version: string };
}

export interface ExtractionEngine {
  readonly name: string;
  readonly version: string;
  extract(req: ExtractionRequest): Promise<ExtractionResult>;
}

/** Enforce the anti-overfitting rule: never show more than 0.98. */
export function capConfidence(p: number): number {
  if (!Number.isFinite(p) || p < 0) return 0;
  return Math.min(CONFIDENCE.max, Math.round(p * 100) / 100);
}

/** Questions that need a Stage 3 follow-up: mandatory and missing or below threshold. */
export function questionsNeedingFollowUp(
  questions: TypedQuestion[],
  result: ExtractionResult,
  threshold: number = CONFIDENCE.followUpBelow,
): TypedQuestion[] {
  const byId = new Map(result.answers.map((a) => [a.id, a]));
  return questions.filter((q) => {
    if (!q.mandatory) return false;
    const a = byId.get(q.id);
    return !a || a.value == null || a.confidence < threshold;
  });
}
