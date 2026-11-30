// ─────────────────────────────────────────────────────────────
// Box detection for the Safe Digital Lock.
//   Sample forms → template locator: knows each form layout and
//     returns its regions with small positional jitter, as a real
//     detector would. Labelled 'template-locator' everywhere.
//   Uploaded photos → manual boxes drawn by the ASHA worker.
//   Track B / OS1 → a vision model answers `box` typed questions
//     (see TypedQuestion type 'box' in engine/contract.ts).
// ─────────────────────────────────────────────────────────────

import type { BBox } from '../engine/contract';
import { capConfidence } from '../engine/contract';
import { seeded, type GeneratedForm } from './forms';
import type { BoxLabel, DetectedBox } from './types';

const BASE_CONFIDENCE: Record<BoxLabel, number> = {
  signature_or_thumbprint: 0.93,
  rch_id_box: 0.96,
  asha_stamp: 0.94,
};

const MAX_JITTER = 6; // px

export function locateTemplateBoxes(form: GeneratedForm, seed: string): DetectedBox[] {
  const rand = seeded(`detect:${seed}`);
  const j = () => Math.round((rand() * 2 - 1) * MAX_JITTER);
  return form.truth.map(({ label, bbox }) => {
    const [x, y, w, h] = bbox;
    const out: BBox = [x + j(), y + j(), w + j(), h + j()];
    return {
      label,
      bbox: out,
      confidence: capConfidence(BASE_CONFIDENCE[label] + (rand() * 0.03 - 0.01)),
      method: 'template-locator',
    };
  });
}

/** Intersection-over-union of two boxes (used in tests and for overlap warnings). */
export function iou(a: BBox, b: BBox): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a[2] * a[3] + b[2] * b[3] - inter;
  return union > 0 ? inter / union : 0;
}

/** Normalise a dragged rectangle (any corner order) and clamp it to the image. */
export function manualBox(label: BoxLabel, x1: number, y1: number, x2: number, y2: number, w: number, h: number): DetectedBox {
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
  const ax = clamp(Math.min(x1, x2), w);
  const ay = clamp(Math.min(y1, y2), h);
  const bx = clamp(Math.max(x1, x2), w);
  const by = clamp(Math.max(y1, y2), h);
  return { label, bbox: [ax, ay, bx - ax, by - ay], confidence: 0.98, method: 'manual' };
}
