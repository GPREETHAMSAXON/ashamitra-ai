// Rules a form photo must pass before it can be locked.

import type { MedicalRecord } from '../domain/types';
import { BOX_LABELS, type DraftSlot } from './types';

export interface LockCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

const MIN_SIDE = 20; // px

export function lockChecks(slot: DraftSlot, record: MedicalRecord): LockCheck[] {
  const checks: LockCheck[] = BOX_LABELS.map(({ id, name }) => {
    const box = slot.boxes.find((b) => b.label === id);
    if (!box) return { id, label: name, ok: false, detail: 'Not found: draw this box on the photo' };
    const [x, y, w, h] = box.bbox;
    const inside = x >= 0 && y >= 0 && x + w <= slot.width + 1 && y + h <= slot.height + 1;
    const bigEnough = w >= MIN_SIDE && h >= MIN_SIDE;
    return {
      id,
      label: name,
      ok: inside && bigEnough,
      detail: !inside ? 'Box is outside the photo' : !bigEnough ? 'Box is too small' : `Found · ${box.confidence.toFixed(2)} · ${box.method}`,
    };
  });

  const rchMatches = slot.rchOnForm != null ? slot.rchOnForm === record.rchId : slot.rchConfirmed;
  checks.push({
    id: 'rch_match',
    label: 'RCH on form matches visit',
    ok: rchMatches,
    detail:
      slot.rchOnForm != null
        ? rchMatches
          ? `Read ${slot.rchOnForm} from the RCH box`
          : `Form shows ${slot.rchOnForm}, visit is ${record.rchId}`
        : rchMatches
          ? 'Confirmed by the ASHA worker'
          : 'Confirm the RCH number written on the photo',
  });
  return checks;
}

export const canLock = (checks: LockCheck[]) => checks.every((c) => c.ok);
