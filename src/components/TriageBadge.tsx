import type { TriageLevel } from '../domain/types';

const CLASS: Record<TriageLevel, string> = {
  'CRITICAL PRIORITY': 'badge-critical',
  'HIGH RISK WATCH': 'badge-watch',
  'NORMAL STABLE': 'badge-stable',
};

/** Text label is always shown so status never relies on colour alone. */
export function TriageBadge({ level }: { level: TriageLevel }) {
  return <span className={CLASS[level]}>{level}</span>;
}
