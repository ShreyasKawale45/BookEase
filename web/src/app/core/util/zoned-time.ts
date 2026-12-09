/**
 * Wall-clock ↔ instant conversion in a named IANA time zone, using only Intl (no libraries).
 * The dashboard always works in the BUSINESS time zone, never the browser's.
 */

export interface ZonedParts {
  /** yyyy-MM-dd */
  date: string;
  /** HH:mm (24h) */
  time: string;
  /** Minutes since local midnight. */
  minutes: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

function rawParts(instant: Date, timeZone: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(timeZone).formatToParts(instant)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

/** UTC offset of `timeZone` at `instant`, in minutes (Asia/Kolkata → 330). */
export function tzOffsetMinutes(instant: Date, timeZone: string): number {
  const p = rawParts(instant, timeZone);
  const asUtc = Date.UTC(p['year'], p['month'] - 1, p['day'], p['hour'] % 24, p['minute'], p['second']);
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
}

/** Local date/time of an instant in `timeZone`. */
export function zonedParts(instant: Date | string, timeZone: string): ZonedParts {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  const p = rawParts(d, timeZone);
  const hour = p['hour'] % 24;
  const date = `${p['year']}-${pad(p['month'])}-${pad(p['day'])}`;
  return {
    date,
    time: `${pad(hour)}:${pad(p['minute'])}`,
    minutes: hour * 60 + p['minute'],
    weekday: new Date(Date.UTC(p['year'], p['month'] - 1, p['day'])).getUTCDay(),
  };
}

/** The instant at local wall time `date` (yyyy-MM-dd) + `minutes` after midnight in `timeZone`. */
export function zonedToInstant(date: string, minutes: number, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  // Two passes handle offset changes (DST) between the guess and the answer.
  let guess = wall - tzOffsetMinutes(new Date(wall), timeZone) * 60000;
  guess = wall - tzOffsetMinutes(new Date(guess), timeZone) * 60000;
  return new Date(guess);
}

/** "HH:mm" → minutes after midnight. */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

/** minutes after midnight → "HH:mm". */
export function minutesToHhmm(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/**
 * A FullCalendar date string → instant. Strings with an offset/Z are absolute; bare
 * "yyyy-MM-ddTHH:mm[:ss]" are wall time in `timeZone`.
 */
export function parseWallOrInstant(value: string, timeZone: string): Date {
  if (/(Z|[+-]\d\d:?\d\d)$/.test(value)) return new Date(value);
  const [date, time = '00:00'] = value.split('T');
  return zonedToInstant(date, hhmmToMinutes(time.slice(0, 5)), timeZone);
}

/** Move an instant by whole local days (calendar days in `timeZone`) plus milliseconds. */
export function shiftInstant(instant: Date | string, days: number, ms: number, timeZone: string): Date {
  const z = zonedParts(instant, timeZone);
  const [y, m, d] = z.date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  return new Date(zonedToInstant(target, z.minutes, timeZone).getTime() + ms);
}

/** ISO string with the zone's offset, e.g. "2026-12-10T11:30:00+05:30" (what the API echoes back). */
export function toOffsetIso(instant: Date, timeZone: string): string {
  const off = tzOffsetMinutes(instant, timeZone);
  const local = new Date(instant.getTime() + off * 60000);
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  return `${local.toISOString().slice(0, 19)}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
