import type { ReminderChannel, ReminderKind, ReminderStatus } from '../api/models';
import type { ChipTone } from '../../shared/ui/card';

/** Variables a reminder template may use (the API also lists them in ReminderSettingsDto.variables). */
export const REMINDER_VARIABLES = ['client_name', 'service', 'date', 'time', 'business', 'link'] as const;
export type ReminderVariable = (typeof REMINDER_VARIABLES)[number];
export type ReminderValues = Record<ReminderVariable, string>;

/** Same limit as the API (ReminderTemplate.MaxLength). */
export const TEMPLATE_MAX = 1000;
/** Reminder offsets offered as one-tap chips (hours before the start). */
export const REMINDER_PRESETS = [48, 24, 12, 2, 1];
export const MAX_REMINDERS = 3;
export const MAX_REMINDER_HOURS = 168;

const TOKEN = /\{([a-zA-Z_]+)\}/g;

/** Replace {variables}; unknown ones stay as typed (like the server's ReminderTemplate.Render). */
export function renderTemplate(template: string, values: Partial<Record<string, string>>): string {
  return template.replace(TOKEN, (match, name: string) => values[name] ?? match);
}

/** {variables} in the template that the API won't accept, without duplicates. */
export function unknownVariables(template: string, known: readonly string[] = REMINDER_VARIABLES): string[] {
  const found = new Set<string>();
  for (const m of template.matchAll(TOKEN)) if (!known.includes(m[1])) found.add(m[1]);
  return [...found];
}

/** Insert `{variable}` over the selection [start, end); returns the new text and caret position. */
export function insertAt(text: string, insert: string, start: number, end = start): { text: string; caret: number } {
  const s = Math.max(0, Math.min(start, text.length));
  const e = Math.max(s, Math.min(end, text.length));
  return { text: text.slice(0, s) + insert + text.slice(e), caret: s + insert.length };
}

/** First word of a name (reminders greet by first name). */
export function firstName(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim();
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

/** 0 → "12 AM", 9 → "9 AM", 12 → "12 PM", 18 → "6 PM". */
export function formatHour12(hour: number): string {
  const h = ((Math.trunc(hour) % 24) + 24) % 24;
  const suffix = h < 12 ? 'AM' : 'PM';
  return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`;
}

/** Reminder offset: 1 → "1 hour", 12 → "12 hours", 24 → "1 day", 48 → "2 days", 36 → "36 hours". */
export function formatOffset(hours: number): string {
  if (hours >= 24 && hours % 24 === 0) {
    const days = hours / 24;
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** Add or remove an offset; keeps at most `max`, distinct, sorted latest-first (largest first) like the API. */
export function toggleOffset(hours: readonly number[], value: number, max = MAX_REMINDERS): number[] {
  if (hours.includes(value)) return hours.filter((h) => h !== value);
  if (hours.length >= max) return [...hours];
  return [...hours, value].sort((a, b) => b - a);
}

/** "Thu, 11 Dec 2026" — the date format the server uses in emails. */
export function reminderDate(instant: Date | string, timeZone: string): string {
  const parts = partsOf(instant, timeZone, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return `${parts['weekday']}, ${parts['day']} ${parts['month']} ${parts['year']}`;
}

/** "10:00 AM" — the time format the server uses in emails. */
export function reminderTime(instant: Date | string, timeZone: string): string {
  const parts = partsOf(instant, timeZone, { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${parts['hour']}:${parts['minute']} ${(parts['dayPeriod'] ?? '').toUpperCase()}`.trim();
}

function partsOf(instant: Date | string, timeZone: string, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  let zone = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
  } catch {
    zone = 'UTC';
  }
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', { ...options, timeZone: zone }).formatToParts(d)) out[p.type] = p.value;
  return out;
}

/** Values for one booking's reminder. */
export function reminderValues(input: {
  clientName: string;
  serviceName: string;
  startAt: Date | string;
  timeZone: string;
  business: string;
  link: string;
}): ReminderValues {
  return {
    client_name: firstName(input.clientName) || input.clientName,
    service: input.serviceName,
    date: reminderDate(input.startAt, input.timeZone),
    time: reminderTime(input.startAt, input.timeZone),
    business: input.business,
    link: input.link,
  };
}

/** Short relative time: "in 3 h", "in 2 days", "5 min ago", "just now". */
export function relativeTime(instant: Date | string, now: Date = new Date()): string {
  const diff = (typeof instant === 'string' ? new Date(instant) : instant).getTime() - now.getTime();
  const abs = Math.abs(diff);
  const min = Math.round(abs / 60_000);
  if (min < 1) return 'just now';
  let text: string;
  if (min < 60) text = `${min} min`;
  else if (min < 48 * 60) text = `${Math.round(min / 60)} h`;
  else {
    const days = Math.round(min / 1440);
    text = `${days} days`;
  }
  return diff > 0 ? `in ${text}` : `${text} ago`;
}

// ---------- Labels (message types are not trade vocabulary) ----------

export const KIND_META: Record<ReminderKind, { label: string; icon: string }> = {
  confirmation: { label: 'Confirmation', icon: 'check-circle' },
  reminder: { label: 'Reminder', icon: 'bell' },
  cancellation: { label: 'Cancellation', icon: 'calendar-x' },
  receipt: { label: 'Receipt', icon: 'receipt' },
  dailySummary: { label: 'Daily summary', icon: 'list' },
  reviewRequest: { label: 'Review request', icon: 'star' },
};
export const REMINDER_KINDS = Object.keys(KIND_META) as ReminderKind[];

export const CHANNEL_META: Record<ReminderChannel, { label: string; icon: string }> = {
  email: { label: 'Email', icon: 'mail' },
  whatsApp: { label: 'WhatsApp', icon: 'message-circle' },
};

/** Cancelled messages were skipped on purpose (booking moved, setting turned off…): reason in lastError. */
export const REMINDER_STATUS: Record<ReminderStatus, { label: string; tone: ChipTone }> = {
  scheduled: { label: 'Queued', tone: 'primary' },
  sent: { label: 'Sent', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Skipped', tone: 'neutral' },
};
