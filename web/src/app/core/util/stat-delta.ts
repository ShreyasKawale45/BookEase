export type DeltaTone = 'good' | 'bad' | 'neutral';

export interface StatDelta {
  /** Rounded percentage change, null when there is no previous value to compare with. */
  pct: number | null;
  direction: 'up' | 'down' | 'flat';
  /** "+12%", "−8%", "0%", "New" */
  label: string;
  tone: DeltaTone;
}

/**
 * Change vs the previous period. `higherIsBetter=false` for things like no-shows,
 * so a drop shows as good (green).
 */
export function statDelta(value: number, previous: number, higherIsBetter = true): StatDelta {
  if (previous === 0) {
    if (value === 0) return { pct: 0, direction: 'flat', label: '0%', tone: 'neutral' };
    return { pct: null, direction: 'up', label: 'New', tone: higherIsBetter ? 'good' : 'bad' };
  }
  const pct = Math.round(((value - previous) / Math.abs(previous)) * 100);
  if (pct === 0) return { pct: 0, direction: 'flat', label: '0%', tone: 'neutral' };
  const direction = pct > 0 ? 'up' : 'down';
  const good = direction === 'up' ? higherIsBetter : !higherIsBetter;
  return { pct, direction, label: `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`, tone: good ? 'good' : 'bad' };
}
