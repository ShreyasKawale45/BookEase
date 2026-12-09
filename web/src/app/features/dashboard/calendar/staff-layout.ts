import { HoursRangeDto } from '../../../core/api/models';
import { hhmmToMinutes } from '../../../core/util/zoned-time';

/** Pure layout maths for the custom staff-column day view. All times are minutes after local midnight. */

export interface TimedItem {
  id: string;
  start: number;
  end: number;
}

export interface LaneSlot {
  /** 0-based lane within its overlap cluster. */
  lane: number;
  /** Number of lanes in the cluster (width = 1 / lanes). */
  lanes: number;
}

export function minutesToPx(minutes: number, axisStart: number, pxPerMinute: number): number {
  return (minutes - axisStart) * pxPerMinute;
}

export function pxToMinutes(px: number, axisStart: number, pxPerMinute: number): number {
  return axisStart + px / pxPerMinute;
}

/** Round to the nearest `step` minutes. */
export function snapMinutes(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/**
 * Side-by-side lanes for overlapping items in one column (like Google Calendar): items are grouped
 * into clusters of transitive overlaps; within a cluster each item takes the first free lane.
 * Back-to-back items (end == next start) don't overlap.
 */
export function assignLanes(items: TimedItem[]): Map<string, LaneSlot> {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));
  const result = new Map<string, LaneSlot>();
  let cluster: { id: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    const lanes = laneEnds.length;
    for (const c of cluster) result.set(c.id, { lane: c.lane, lanes });
    cluster = [];
    laneEnds = [];
  };

  for (const item of sorted) {
    if (item.start >= clusterEnd) {
      flush();
      clusterEnd = -Infinity;
    }
    let lane = laneEnds.findIndex((end) => end <= item.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.end);
    } else {
      laneEnds[lane] = item.end;
    }
    cluster.push({ id: item.id, lane });
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  flush();
  return result;
}

/** Working ranges for a weekday as minute intervals, sorted. */
export function workingIntervals(hours: HoursRangeDto[], weekday: number): { start: number; end: number }[] {
  return hours
    .filter((h) => h.weekday === weekday)
    .map((h) => ({ start: hhmmToMinutes(h.start), end: hhmmToMinutes(h.end) }))
    .sort((a, b) => a.start - b.start);
}

/** Non-working gaps within [axisStart, axisEnd) — shaded in the view. */
export function offIntervals(working: { start: number; end: number }[], axisStart: number, axisEnd: number): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let cursor = axisStart;
  for (const w of working) {
    if (w.start > cursor) out.push({ start: cursor, end: Math.min(w.start, axisEnd) });
    cursor = Math.max(cursor, w.end);
  }
  if (cursor < axisEnd) out.push({ start: cursor, end: axisEnd });
  return out.filter((i) => i.end > i.start);
}

/**
 * Visible hours: the earliest start / latest end across staff hours and bookings, padded to whole
 * hours, defaulting to 08:00–20:00 when there's nothing to show.
 */
export function axisBounds(intervals: { start: number; end: number }[], fallback = { start: 8 * 60, end: 20 * 60 }): { start: number; end: number } {
  if (!intervals.length) return fallback;
  const start = Math.min(...intervals.map((i) => i.start));
  const end = Math.max(...intervals.map((i) => i.end));
  return { start: Math.max(0, Math.floor(start / 60) * 60), end: Math.min(24 * 60, Math.ceil(end / 60) * 60) };
}

/** Which column (0-based) an x offset falls in, for equal-width columns. */
export function columnAt(x: number, columnWidth: number, columns: number): number {
  return clamp(Math.floor(x / columnWidth), 0, Math.max(0, columns - 1));
}

/** Text colour for a filled event: dark on light backgrounds, white on dark (WCAG relative luminance). */
export function readableText(hex: string | null | undefined, dark = '#0b1220', light = '#ffffff'): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex ?? '').trim());
  if (!m) return light;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Contrast ratio against white vs. black: pick whichever is higher.
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? light : dark;
}
