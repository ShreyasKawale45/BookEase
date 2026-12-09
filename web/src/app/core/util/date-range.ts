import { addDays, todayInZone } from './booking-time';
import { toOffsetIso, zonedToInstant } from './zoned-time';

export type RangePreset = 'today' | 'next7' | 'thisMonth' | 'past30' | 'all' | 'custom';

/** Calendar-date range in the business zone: [from, to) as yyyy-MM-dd (to exclusive). Null = open-ended. */
export interface DateRange {
  from: string | null;
  to: string | null;
}

export const RANGE_PRESETS: { key: Exclude<RangePreset, 'custom'>; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'next7', label: 'Next 7 days' },
  { key: 'thisMonth', label: 'This month' },
  { key: 'past30', label: 'Past 30 days' },
  { key: 'all', label: 'All time' },
];

/** Dates for a preset, judged in `timeZone` ("today" is the business's today). */
export function presetRange(preset: Exclude<RangePreset, 'custom'>, timeZone: string, now: Date = new Date()): DateRange {
  const today = todayInZone(timeZone, now);
  switch (preset) {
    case 'today':
      return { from: today, to: addDays(today, 1) };
    case 'next7':
      return { from: today, to: addDays(today, 7) };
    case 'past30':
      return { from: addDays(today, -30), to: addDays(today, 1) };
    case 'thisMonth': {
      const first = `${today.slice(0, 7)}-01`;
      const [y, m] = first.split('-').map(Number);
      const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
      return { from: first, to: next };
    }
    case 'all':
      return { from: null, to: null };
  }
}

/** Local dates → API instants (local midnight in the business zone). */
export function rangeToInstants(range: DateRange, timeZone: string): { from: string | null; to: string | null } {
  return {
    from: range.from ? toOffsetIso(zonedToInstant(range.from, 0, timeZone), timeZone) : null,
    to: range.to ? toOffsetIso(zonedToInstant(range.to, 0, timeZone), timeZone) : null,
  };
}

export type LastVisitFilter = 'any' | 'recent' | 'lapsing' | 'lapsed' | 'never';

export const LAST_VISIT_OPTIONS: { key: LastVisitFilter; label: string }[] = [
  { key: 'any', label: 'Any time' },
  { key: 'recent', label: 'Last 30 days' },
  { key: 'lapsing', label: '30–90 days ago' },
  { key: 'lapsed', label: 'Over 90 days ago' },
  { key: 'never', label: 'Never visited' },
];

/** Client last-visit filter → API params. */
export function lastVisitParams(
  key: LastVisitFilter,
  timeZone: string,
  now: Date = new Date(),
): { lastVisitFrom: string | null; lastVisitTo: string | null; neverVisited: boolean | null } {
  const today = todayInZone(timeZone, now);
  const at = (days: number) => toOffsetIso(zonedToInstant(addDays(today, days), 0, timeZone), timeZone);
  switch (key) {
    case 'recent':
      return { lastVisitFrom: at(-30), lastVisitTo: null, neverVisited: null };
    case 'lapsing':
      return { lastVisitFrom: at(-90), lastVisitTo: at(-30), neverVisited: null };
    case 'lapsed':
      return { lastVisitFrom: null, lastVisitTo: at(-90), neverVisited: null };
    case 'never':
      return { lastVisitFrom: null, lastVisitTo: null, neverVisited: true };
    default:
      return { lastVisitFrom: null, lastVisitTo: null, neverVisited: null };
  }
}

/** Monday of the week containing the local date `iso` (yyyy-MM-dd); weeks start on Monday. */
export function weekStart(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(iso, -((weekday + 6) % 7));
}
