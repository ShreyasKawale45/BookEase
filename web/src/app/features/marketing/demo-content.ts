import { resolveTokens } from '../../core/theme/theme.service';
import { formatMoney } from '../../core/tenant/tenant.service';
import { addDays, formatDuration, todayInZone } from '../../core/util/booking-time';
import { renderTemplate, reminderValues } from '../../core/util/reminders';
import { AppTheme, ServicePreset } from '../../themes/types';

export { DEFAULT_DEMO_TRADE, tradeFromParam } from './demo-route';

/**
 * Sample data and helpers for the marketing previews. Everything trade-specific comes from the
 * theme passed in; the samples here are generic (names, times) and the same for every trade.
 */

/** Sample bookings in the previews are in India time (prices are INR). */
export const SAMPLE_TIME_ZONE = 'Asia/Kolkata';

export const SAMPLE_CLIENTS = ['Asha Verma', 'Rohan Mehta', 'Neha Iyer', 'Kabir Singh'] as const;
export const SAMPLE_STAFF = ['Priya', 'Arjun', 'Meera'] as const;

export interface SampleSlot {
  time: string;
  /** Already booked (shown greyed out). */
  taken: boolean;
}

export interface SampleSlotGroup {
  label: string;
  slots: SampleSlot[];
}

/** Time chips grouped like the real booking flow (SPEC §7.1 step 4). */
export const SAMPLE_SLOTS: readonly SampleSlotGroup[] = [
  {
    label: 'Morning',
    slots: [
      { time: '9:30', taken: false },
      { time: '10:00', taken: true },
      { time: '10:30', taken: false },
      { time: '11:30', taken: false },
    ],
  },
  {
    label: 'Afternoon',
    slots: [
      { time: '12:30', taken: false },
      { time: '2:00', taken: false },
      { time: '3:00', taken: true },
      { time: '4:30', taken: false },
    ],
  },
  {
    label: 'Evening',
    slots: [
      { time: '5:30', taken: false },
      { time: '6:00', taken: false },
      { time: '7:00', taken: false },
    ],
  },
];

/** "a Stylist", "an Instructor". */
export function withArticle(word: string): string {
  return `${/^[aeiou]/i.test(word.trim()) ? 'an' : 'a'} ${word}`;
}

/** Preset price for display: 0 → "Free", otherwise INR with en-IN grouping. */
export function presetPrice(price: number): string {
  return price > 0 ? formatMoney(price) : 'Free';
}

/** "45 min · ₹800". */
export function presetSummary(p: ServicePreset): string {
  return `${formatDuration(p.duration)} · ${presetPrice(p.price)}`;
}

/** The business shown in previews: the live demo business for the trade, else a generic name. */
export function sampleBusinessName(demoName: string | null | undefined): string {
  return demoName?.trim() || 'Your business';
}

/** Tomorrow at 10:30 in the sample time zone. */
export function sampleStart(now: Date = new Date()): Date {
  const tomorrow = addDays(todayInZone(SAMPLE_TIME_ZONE, now), 1);
  return new Date(`${tomorrow}T10:30:00+05:30`);
}

/** The trade's reminder template with sample values filled in ({client_name} {service} {date} {time} {business} {link}). */
export function sampleReminder(theme: AppTheme, business: string, link: string, now: Date = new Date()): string {
  const values = reminderValues({
    clientName: SAMPLE_CLIENTS[0],
    serviceName: theme.servicePresets[0]?.name ?? theme.vocab.service,
    startAt: sampleStart(now),
    timeZone: SAMPLE_TIME_ZONE,
    business,
    link,
  });
  return renderTemplate(theme.copy.reminderTemplate, values);
}

export interface SampleBooking {
  time: string;
  client: string;
  service: string;
  staff: string;
  price: number;
}

/** A short "today" list for the dashboard glimpse, built from the trade's service presets. */
export function sampleDay(theme: AppTheme): SampleBooking[] {
  const presets = theme.servicePresets;
  if (!presets.length) return [];
  const times = ['10:30', '12:00', '15:30'];
  return times.map((time, i) => {
    const p = presets[i % presets.length];
    return { time, client: SAMPLE_CLIENTS[i], service: p.name, staff: SAMPLE_STAFF[i % SAMPLE_STAFF.length], price: p.price };
  });
}

/** Next `count` days (today first) as short labels for the preview's date chips. */
export function sampleDays(count: number, now: Date = new Date()): { iso: string; weekday: string; day: number }[] {
  const today = todayInZone(SAMPLE_TIME_ZONE, now);
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' });
  return Array.from({ length: count }, (_, i) => {
    const iso = addDays(today, i);
    const [y, m, d] = iso.split('-').map(Number);
    return { iso, weekday: i === 0 ? 'Today' : fmt.format(new Date(Date.UTC(y, m - 1, d, 12))), day: d };
  });
}

/**
 * CSS variables that preview a theme inside one element (trade cards, the landing phone) without
 * changing the page's theme. Pair with `[class.dark]="theme.tokens.dark"`.
 */
export function themeStyle(theme: AppTheme): Record<string, string> {
  const t = resolveTokens(theme.tokens);
  return {
    '--primary': t.primary,
    '--primary-fg': t.primaryFg,
    '--primary-ink': t.primaryInk,
    '--accent': t.accent,
    '--surface': t.surface,
    '--surface-alt': t.surfaceAlt,
    '--text': t.text,
    '--muted': t.muted,
    '--border': t.border,
    '--radius': t.radius,
    '--shadow': t.shadow,
    '--font-display': fontStack(theme.fonts.display),
    '--font-body': fontStack(theme.fonts.body),
    'color-scheme': t.dark ? 'dark' : 'light',
    color: 'var(--text)',
    'font-family': 'var(--font-body)',
  };
}

function fontStack(family: string): string {
  return `"${family}", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif`;
}
