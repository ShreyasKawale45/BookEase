import { BookingStatus } from '../api/models';
import { ChipTone } from '../../shared/ui/card';

export const STATUS_LABELS: Record<BookingStatus, string> = {
  pendingPayment: 'Awaiting payment',
  pending: 'Pending',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  noShow: 'No-show',
};

export const STATUS_TONES: Record<BookingStatus, ChipTone> = {
  pendingPayment: 'warning',
  pending: 'warning',
  confirmed: 'primary',
  completed: 'success',
  cancelled: 'neutral',
  noShow: 'danger',
};

/** Calendar block colours when colouring by status. */
export const STATUS_COLORS: Record<BookingStatus, string> = {
  pendingPayment: '#d97706',
  pending: '#f59e0b',
  confirmed: '#4f46e5',
  completed: '#059669',
  cancelled: '#94a3b8',
  noShow: '#e11d48',
};

/** Statuses the table filter offers (pendingPayment arrives with Phase 4 payments). */
export const FILTER_STATUSES: BookingStatus[] = ['pending', 'confirmed', 'completed', 'noShow', 'cancelled'];

/** Status changes a business can make from `status`. */
export function nextStatuses(status: BookingStatus): BookingStatus[] {
  switch (status) {
    case 'pending':
    case 'pendingPayment':
      return ['confirmed', 'completed', 'noShow', 'cancelled'];
    case 'confirmed':
      return ['completed', 'noShow', 'cancelled'];
    case 'completed':
      return ['confirmed', 'noShow'];
    case 'noShow':
      return ['completed', 'confirmed'];
    case 'cancelled':
      return ['confirmed'];
  }
}

/** Bookings that still occupy the diary (shown solid on calendars). */
export function isActive(status: BookingStatus): boolean {
  return status !== 'cancelled';
}

/**
 * One-line detail for a history event's JSON `data`: "Confirmed → Cancelled · reason" for status
 * changes, the reason alone otherwise. Tolerant of missing/invalid JSON and unknown values.
 */
export function historyDetail(data: string | null | undefined): string | null {
  if (!data) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const d = parsed as Record<string, unknown>;
  const label = (v: unknown): string | null => {
    if (typeof v !== 'string' || !v) return null;
    const key = (v.charAt(0).toLowerCase() + v.slice(1)) as BookingStatus;
    return STATUS_LABELS[key] ?? v;
  };
  const parts: string[] = [];
  const from = label(d['from']);
  const to = label(d['to']);
  if (from && to) parts.push(`${from} → ${to}`);
  if (typeof d['reason'] === 'string' && d['reason'].trim()) parts.push(d['reason'].trim());
  return parts.length ? parts.join(' · ') : null;
}
