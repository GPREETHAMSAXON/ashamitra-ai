import type { Guidance } from '../doctor/types';

const STYLE: Record<Guidance['status'], { cls: string; text: string }> = {
  QUEUED: { cls: 'badge bg-watch-bg text-watch', text: 'QUEUED · offline' },
  DELIVERED: { cls: 'badge bg-teal-light text-teal-dark', text: 'DELIVERED · unread' },
  READ: { cls: 'badge bg-surface-sunk text-ink-soft', text: 'READ by ASHA' },
  DONE: { cls: 'badge-stable', text: 'DONE · given to family' },
};

export function GuidanceStatusBadge({ g }: { g: Pick<Guidance, 'status'> }) {
  const s = STYLE[g.status];
  return <span className={s.cls}>{s.text}</span>;
}
