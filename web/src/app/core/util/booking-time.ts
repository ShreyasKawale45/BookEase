import { HoursRangeDto, SlotDto } from '../api/models';

/** A selectable calendar day in the business time zone. */
export interface BookingDay {
  /** yyyy-MM-dd (business-local calendar date). */
  iso: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  dayOfMonth: number;
  weekdayShort: string;
  monthShort: string;
  isToday: boolean;
  /** Business has opening hours on this weekday. */
  open: boolean;
}

export type SlotPeriod = 'morning' | 'afternoon' | 'evening';

export interface SlotGroup {
  period: SlotPeriod;
  label: string;
  slots: SlotDto[];
}

const PERIOD_LABELS: Record<SlotPeriod, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };

/** Today's calendar date (yyyy-MM-dd) in `timeZone`. */
export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return isoDateInZone(now, timeZone);
}

/** Calendar date (yyyy-MM-dd) of an instant as seen in `timeZone`. */
export function isoDateInZone(instant: Date | string, timeZone: string): string {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: safeZone(timeZone), year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Adds whole days to a yyyy-MM-dd date (pure calendar arithmetic, no time zone involved). */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

function utcNoon(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/**
 * Days a customer can pick: today … today + maxAdvanceDays, in the business time zone.
 * Weekdays without opening hours are marked closed.
 */
export function bookingDays(timeZone: string, maxAdvanceDays: number, openingHours: HoursRangeDto[], now: Date = new Date()): BookingDay[] {
  const today = todayInZone(timeZone, now);
  const openDays = new Set(openingHours.map((r) => r.weekday));
  const weekdayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' });
  const monthFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });
  const days: BookingDay[] = [];
  for (let i = 0; i <= Math.max(0, maxAdvanceDays); i++) {
    const iso = addDays(today, i);
    const noon = utcNoon(iso);
    const weekday = noon.getUTCDay();
    days.push({
      iso,
      weekday,
      dayOfMonth: noon.getUTCDate(),
      weekdayShort: weekdayFmt.format(noon),
      monthShort: monthFmt.format(noon),
      isToday: i === 0,
      open: openDays.has(weekday),
    });
  }
  return days;
}

/** Morning (< 12:00), Afternoon (12:00–16:59), Evening (≥ 17:00) by the slot's local "HH:mm". Empty groups dropped. */
export function groupSlots(slots: SlotDto[]): SlotGroup[] {
  const groups: Record<SlotPeriod, SlotDto[]> = { morning: [], afternoon: [], evening: [] };
  for (const s of slots) {
    const hour = parseInt(s.time.slice(0, 2), 10);
    groups[hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'].push(s);
  }
  return (Object.keys(groups) as SlotPeriod[])
    .filter((p) => groups[p].length)
    .map((p) => ({ period: p, label: PERIOD_LABELS[p], slots: groups[p] }));
}

/** "11:30" → "11:30" (24h) or "11:30 am" style when `h12`. */
export function formatSlotTime(hhmm: string, h12 = false): string {
  if (!h12) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h < 12 ? 'am' : 'pm';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** "Thu 10 Dec" for a yyyy-MM-dd date. */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(utcNoon(iso));
}

/** Format an instant in the business time zone, e.g. "Thu 10 Dec, 11:30". */
export function formatInZone(instant: string | Date, timeZone: string, options: Intl.DateTimeFormatOptions = DEFAULT_DT): string {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: safeZone(timeZone) }).format(d);
}

const DEFAULT_DT: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false };

export const LONG_DATE: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
export const TIME_ONLY: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };

/** "45 min", "1 h", "1 h 30 min", "8 h". */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Opening ranges for a weekday as "10:00–13:00, 14:00–19:00" or "Closed". */
export function hoursForWeekday(ranges: HoursRangeDto[], weekday: number): string {
  const list = ranges.filter((r) => r.weekday === weekday).sort((a, b) => a.start.localeCompare(b.start));
  return list.length ? list.map((r) => `${r.start}–${r.end}`).join(', ') : 'Closed';
}

function safeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}
