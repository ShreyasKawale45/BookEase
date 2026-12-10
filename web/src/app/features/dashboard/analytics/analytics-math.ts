import { StatDelta, statDelta } from '../../../core/util/stat-delta';

// ---------- Date ranges ----------

export type AnalyticsPreset = 'last7' | 'last30' | 'last90' | 'thisMonth' | 'lastMonth';

export const ANALYTICS_RANGES: { key: AnalyticsPreset; label: string; short: string }[] = [
  { key: 'last7', label: 'Last 7 days', short: '7 days' },
  { key: 'last30', label: 'Last 30 days', short: '30 days' },
  { key: 'last90', label: 'Last 90 days', short: '90 days' },
  { key: 'thisMonth', label: 'This month', short: 'This month' },
  { key: 'lastMonth', label: 'Last month', short: 'Last month' },
];

/** The API accepts at most 366 days (to − from ≤ 365). */
export const MAX_RANGE_DAYS = 366;

export interface DateRange {
  from: string;
  to: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** yyyy-MM-dd ± days (calendar arithmetic, no time zone involved). */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Days in an inclusive range: 2026-12-01 → 2026-12-07 is 7. */
export function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Inclusive business-local range for a preset, given today's business-local date. */
export function analyticsRange(preset: AnalyticsPreset, today: string): DateRange {
  switch (preset) {
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'last90':
      return { from: addDays(today, -89), to: today };
    case 'thisMonth':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastMonth': {
      const firstOfThis = `${today.slice(0, 7)}-01`;
      const to = addDays(firstOfThis, -1);
      return { from: `${to.slice(0, 7)}-01`, to };
    }
  }
}

export function isPreset(value: string | null | undefined): value is AnalyticsPreset {
  return ANALYTICS_RANGES.some((r) => r.key === value);
}

/**
 * A custom range the API will take: valid dates, from ≤ to (swapped otherwise) and at most a year long
 * (keeps `to`, pulls `from` forward). Null when either date is missing or malformed.
 */
export function normaliseRange(from: string | null | undefined, to: string | null | undefined): DateRange | null {
  if (!from || !to || !ISO_DATE.test(from) || !ISO_DATE.test(to)) return null;
  if (Number.isNaN(Date.parse(`${from}T00:00:00Z`)) || Number.isNaN(Date.parse(`${to}T00:00:00Z`))) return null;
  if (from > to) [from, to] = [to, from];
  if (dayCount(from, to) > MAX_RANGE_DAYS) from = addDays(to, -(MAX_RANGE_DAYS - 1));
  return { from, to };
}

// ---------- Change vs previous period ----------

/** Change in a rate (already a percentage, e.g. 7.6) shown in percentage points: "+1.4 pts". */
export function rateDelta(value: number, previous: number, higherIsBetter = true): StatDelta {
  const diff = Math.round((value - previous) * 10) / 10;
  if (diff === 0) return { pct: 0, direction: 'flat', label: '0 pts', tone: 'neutral' };
  const direction = diff > 0 ? 'up' : 'down';
  const good = direction === 'up' ? higherIsBetter : !higherIsBetter;
  return { pct: diff, direction, label: `${diff > 0 ? '+' : '−'}${Math.abs(diff)} pts`, tone: good ? 'good' : 'bad' };
}

export type KpiFormat = 'count' | 'money' | 'rate';

/** Delta for a KPI: percent change for counts and money, percentage points for rates. */
export function kpiDelta(format: KpiFormat, value: number, previous: number, higherIsBetter = true): StatDelta {
  return format === 'rate' ? rateDelta(value, previous, higherIsBetter) : statDelta(value, previous, higherIsBetter);
}

/** "7.6%" — rates come from the API as percentages with one decimal. */
export function formatRate(rate: number): string {
  return `${Math.round(rate * 10) / 10}%`;
}

// ---------- Chart scaling ----------

export interface AxisScale {
  step: number;
  max: number;
  /** 0, step, 2·step … max (intervals + 1 values). */
  ticks: number[];
}

/** 1, 2, 2.5, 5, 10 × 10ⁿ at or above `raw` (2.5 skipped for whole-number axes). */
export function niceStep(raw: number, integer = false): number {
  if (!(raw > 0)) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  const steps = integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  const nice = steps.find((s) => f <= s + 1e-9) ?? 10;
  const step = nice * exp;
  return integer ? Math.max(1, Math.ceil(step)) : step;
}

/**
 * Axis from 0 with a fixed number of intervals, so two axes (bookings left, money right) share gridlines.
 * `integer` keeps whole-number steps for counts.
 */
export function axisScale(maxValue: number, intervals = 4, integer = false): AxisScale {
  const step = niceStep(Math.max(0, maxValue) / intervals, integer);
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => Math.round(i * step * 1e6) / 1e6);
  return { step, max: ticks[intervals], ticks };
}

/** Show every k-th x label so labels stay at least `minGap` px apart. */
export function labelEvery(count: number, plotWidth: number, minGap = 48): number {
  if (count <= 0) return 1;
  const fit = Math.max(1, Math.floor(plotWidth / minGap));
  return Math.max(1, Math.ceil(count / fit));
}

export interface ChartPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface DayPoint {
  date: string;
  bookings: number;
  collected: number;
}

export interface ChartBar {
  index: number;
  date: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Slot (hit area) left edge and width. */
  slotX: number;
  slotWidth: number;
  /** Centre of the slot and the collected line's y here. */
  cx: number;
  lineY: number;
  showLabel: boolean;
}

export interface DailyChartGeometry {
  width: number;
  height: number;
  plot: { x: number; y: number; width: number; height: number };
  bookingsAxis: AxisScale;
  moneyAxis: AxisScale;
  /** y of each gridline (shared by both axes), top to bottom in tick order 0 → max. */
  gridY: number[];
  bars: ChartBar[];
  /** SVG path for the collected line ('' when nothing was collected). */
  linePath: string;
  /** Closed path under the line for a soft fill. */
  areaPath: string;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Bars (bookings, left axis) and a line (collected, right axis) for a width × height SVG. */
export function dailyChart(days: DayPoint[], width: number, height: number, pad: ChartPadding, intervals = 4): DailyChartGeometry {
  const plot = { x: pad.left, y: pad.top, width: Math.max(1, width - pad.left - pad.right), height: Math.max(1, height - pad.top - pad.bottom) };
  const bookingsAxis = axisScale(Math.max(0, ...days.map((d) => d.bookings)), intervals, true);
  const moneyAxis = axisScale(Math.max(0, ...days.map((d) => d.collected)), intervals);
  const gridY = bookingsAxis.ticks.map((_, i) => round(plot.y + plot.height - (i / intervals) * plot.height));
  const n = Math.max(1, days.length);
  const slot = plot.width / n;
  const barWidth = Math.max(1, Math.min(28, slot * (slot > 6 ? 0.62 : 0.8)));
  const every = labelEvery(days.length, plot.width);
  const lastIndex = days.length - 1;

  const bars: ChartBar[] = days.map((d, i) => {
    const h = bookingsAxis.max > 0 ? (d.bookings / bookingsAxis.max) * plot.height : 0;
    const slotX = plot.x + i * slot;
    const cx = slotX + slot / 2;
    const lineY = plot.y + plot.height - (moneyAxis.max > 0 ? (d.collected / moneyAxis.max) * plot.height : 0);
    // Label from the right end so the latest day is always labelled.
    const showLabel = (lastIndex - i) % every === 0;
    return {
      index: i,
      date: d.date,
      x: round(cx - barWidth / 2),
      y: round(plot.y + plot.height - h),
      width: round(barWidth),
      height: round(h),
      slotX: round(slotX),
      slotWidth: round(slot),
      cx: round(cx),
      lineY: round(lineY),
      showLabel,
    };
  });

  const anyCollected = days.some((d) => d.collected > 0);
  const linePath = anyCollected && bars.length ? bars.map((b, i) => `${i ? 'L' : 'M'}${b.cx} ${b.lineY}`).join(' ') : '';
  const baseY = round(plot.y + plot.height);
  const areaPath = linePath ? `${linePath} L${bars[bars.length - 1].cx} ${baseY} L${bars[0].cx} ${baseY} Z` : '';
  return { width, height, plot, bookingsAxis, moneyAxis, gridY, bars, linePath, areaPath };
}

// ---------- Slices (top services / staff) ----------

export interface SliceRow {
  id: string | null;
  name: string;
  bookings: number;
  bookedValue: number;
  color: string | null;
}

/** Top `limit` slices by booked value (bookings as tie-break) with bar width as % of the leader. */
export function topSlices<T extends SliceRow>(rows: T[], limit = 5): (T & { pct: number })[] {
  const sorted = [...rows].sort((a, b) => b.bookedValue - a.bookedValue || b.bookings - a.bookings).slice(0, limit);
  const max = Math.max(0, ...sorted.map((r) => r.bookedValue));
  return sorted.map((r) => ({ ...r, pct: max > 0 ? Math.max(2, Math.round((r.bookedValue / max) * 100)) : 0 }));
}

/** Whole-number percentage of a part (0 when the total is 0). */
export function sharePct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

// ---------- Heatmap ----------

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Hours to show: from the first to the last hour with any activity, widened to at least `minSpan`
 * hours (inside 0–23). With no activity at all: 9 am – 6 pm.
 */
export function heatmapHours(heatmap: number[][], minSpan = 8): number[] {
  const active: number[] = [];
  for (let h = 0; h < 24; h++) if (heatmap.some((row) => (row?.[h] ?? 0) > 0)) active.push(h);
  let start = active.length ? active[0] : 9;
  let end = active.length ? active[active.length - 1] : 18;
  while (end - start + 1 < minSpan && (start > 0 || end < 23)) {
    if (start > 0) start--;
    if (end - start + 1 < minSpan && end < 23) end++;
  }
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

/** Intensity bucket 0–4 (0 = none). */
export function heatLevel(value: number, max: number): number {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
}

export function heatMax(heatmap: number[][]): number {
  return Math.max(0, ...heatmap.flat());
}

/** The single busiest weekday × hour (first wins on ties), or null with no activity. */
export function busiestSlot(heatmap: number[][]): { weekday: number; hour: number; count: number } | null {
  let best: { weekday: number; hour: number; count: number } | null = null;
  heatmap.forEach((row, weekday) =>
    row.forEach((count, hour) => {
      if (count > 0 && (!best || count > best.count)) best = { weekday, hour, count };
    }),
  );
  return best;
}

/** 0 → "12am", 9 → "9am", 12 → "12pm", 15 → "3pm". */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}${h < 12 ? 'am' : 'pm'}`;
}

/** "9am–10am". */
export function hourRangeLabel(hour: number): string {
  return `${hourLabel(hour)}–${hourLabel(hour + 1)}`;
}

// ---------- Formatting ----------

/** "₹86.4K" / "₹1.2L" style for tiles and axes (full figures go in titles). Small amounts stay exact. */
export function compactMoney(amount: number, currency = 'INR', exactBelow = 10_000): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en';
  try {
    if (Math.abs(amount) < exactBelow) {
      return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Math.round(amount));
    }
    return new Intl.NumberFormat(locale, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount)}`;
  }
}

/** "3 Dec" for a yyyy-MM-dd (calendar date, no time zone shift). */
export function shortDate(iso: string, withYear = false): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
}

/** "11 Nov – 10 Dec 2026", "3 Dec 2026", "28 Dec 2026 – 3 Jan 2027". */
export function rangeLabel(from: string, to: string): string {
  if (from === to) return shortDate(from, true);
  return from.slice(0, 4) === to.slice(0, 4) ? `${shortDate(from)} – ${shortDate(to, true)}` : `${shortDate(from, true)} – ${shortDate(to, true)}`;
}
