export function formatBytes(n: number | null | undefined): string {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function formatInr(n: number | null | undefined): string {
  if (n == null) return '—';
  return `INR ${n.toLocaleString('en-IN')}`;
}

const LABELS: Record<string, string> = {
  dry: 'Dry',
  moist: 'Moist',
  red_or_pus: 'Red / pus',
  well: 'Feeding well',
  poor: 'Poor feeding',
  not_feeding: 'Not feeding',
  none: 'No yellowing',
  yellow_observed: 'Yellow observed',
};

/** Human-readable label for a stored enum value. */
export function label(v: string | null | undefined): string {
  if (v == null) return '—';
  return LABELS[v] ?? v.replaceAll('_', ' ');
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
