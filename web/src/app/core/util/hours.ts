import { HoursRangeDto } from '../api/models';

export interface WeekdayInfo {
  /** 0 = Sunday … 6 = Saturday (API convention). */
  value: number;
  short: string;
  long: string;
}

/** Display order: Monday first. */
export const WEEKDAYS: readonly WeekdayInfo[] = [
  { value: 1, short: 'Mon', long: 'Monday' },
  { value: 2, short: 'Tue', long: 'Tuesday' },
  { value: 3, short: 'Wed', long: 'Wednesday' },
  { value: 4, short: 'Thu', long: 'Thursday' },
  { value: 5, short: 'Fri', long: 'Friday' },
  { value: 6, short: 'Sat', long: 'Saturday' },
  { value: 0, short: 'Sun', long: 'Sunday' },
];

export function toMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '0:0').split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

/** "HH:mm:ss" or "H:mm" → "HH:mm". */
export function normaliseTime(t: string): string {
  const [h = '0', m = '0'] = (t || '').split(':');
  return `${h.padStart(2, '0')}:${m.padStart(2, '0').slice(0, 2)}`;
}

export function sortRanges(ranges: HoursRangeDto[]): HoursRangeDto[] {
  const order = (d: number) => (d === 0 ? 7 : d);
  return [...ranges]
    .map((r) => ({ weekday: r.weekday, start: normaliseTime(r.start), end: normaliseTime(r.end) }))
    .sort((a, b) => order(a.weekday) - order(b.weekday) || toMinutes(a.start) - toMinutes(b.start));
}

/** Problems with a set of ranges (end before start, overlaps), keyed by weekday. */
export function validateRanges(ranges: HoursRangeDto[]): Map<number, string> {
  const errors = new Map<number, string>();
  for (const day of WEEKDAYS) {
    const list = sortRanges(ranges.filter((r) => r.weekday === day.value));
    for (let i = 0; i < list.length; i++) {
      if (toMinutes(list[i].end) <= toMinutes(list[i].start)) {
        errors.set(day.value, 'Closing time must be after opening time');
        break;
      }
      if (i > 0 && toMinutes(list[i].start) < toMinutes(list[i - 1].end)) {
        errors.set(day.value, 'Time ranges overlap');
        break;
      }
    }
  }
  return errors;
}

/** Same start/end on the given weekdays (e.g. Mon–Sat 10:00–19:00). */
export function uniformHours(weekdays: number[], start: string, end: string): HoursRangeDto[] {
  return weekdays.map((weekday) => ({ weekday, start, end }));
}

export const DEFAULT_HOURS: HoursRangeDto[] = uniformHours([1, 2, 3, 4, 5, 6], '10:00', '19:00');

/** Short human summary, e.g. "Mon–Sat · 10:00–19:00" or "5 days open". */
export function summariseHours(ranges: HoursRangeDto[]): string {
  if (!ranges.length) return 'No hours set';
  const sorted = sortRanges(ranges);
  const days = [...new Set(sorted.map((r) => r.weekday))];
  const first = sorted[0];
  const uniform = days.length === sorted.length && sorted.every((r) => r.start === first.start && r.end === first.end);
  if (!uniform) return `${days.length} day${days.length === 1 ? '' : 's'} open`;
  const label = WEEKDAYS.filter((d) => days.includes(d.value)).map((d) => d.short);
  const idx = WEEKDAYS.map((d) => d.value);
  const contiguous = days.length > 2 && days.every((d, i) => i === 0 || idx.indexOf(d) === idx.indexOf(days[i - 1]) + 1);
  const dayText = contiguous ? `${label[0]}–${label[label.length - 1]}` : label.join(', ');
  return `${dayText} · ${first.start}–${first.end}`;
}

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Kathmandu',
  'Asia/Dhaka',
  'Asia/Colombo',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
];

export function allTimezones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  const all = intl.supportedValuesOf?.('timeZone') ?? [];
  return [...new Set([...COMMON_TIMEZONES, ...all])];
}

export const CURRENCIES = ['INR', 'USD', 'AED', 'GBP', 'EUR', 'SGD', 'AUD', 'NPR', 'LKR', 'BDT'];
