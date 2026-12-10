import { BookingPaymentsDto, BookingStatus, PaymentMethod } from '../../../core/api/models';
import { ChipTone } from '../../../shared/ui/card';

/** Ways the owner can take the money for a package at the counter (the API accepts only these). */
export const SELL_METHODS: PaymentMethod[] = ['cash', 'upi', 'card', 'other'];

export type ClientPackageStatus = 'active' | 'used_up' | 'expired';

export const CLIENT_PACKAGE_STATUS: Record<ClientPackageStatus, { label: string; tone: ChipTone }> =
  {
    active: { label: 'Active', tone: 'success' },
    used_up: { label: 'Used up', tone: 'neutral' },
    expired: { label: 'Expired', tone: 'warning' },
  };

/** Status meta for any string the API sends (unknown → neutral, shown as-is). */
export function clientPackageStatus(status: string): { label: string; tone: ChipTone } {
  return CLIENT_PACKAGE_STATUS[status as ClientPackageStatus] ?? { label: status, tone: 'neutral' };
}

/** "1 session" / "10 sessions". */
export function sessionsLabel(n: number): string {
  return `${n} ${n === 1 ? 'session' : 'sessions'}`;
}

/**
 * Validity in words: 0 → "Never expires"; whole years / months read naturally (365 → "1 year",
 * 180 → "6 months"); anything else in days.
 */
export function validityLabel(days: number): string {
  if (!days || days <= 0) return 'Never expires';
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (days % 365 === 0) return `Valid ${plural(days / 365, 'year')}`;
  if (days % 30 === 0) return `Valid ${plural(days / 30, 'month')}`;
  if (days % 7 === 0) return `Valid ${plural(days / 7, 'week')}`;
  return `Valid ${plural(days, 'day')}`;
}

/** Price of one session, rounded to 2 decimals (0 when there are no sessions). */
export function perSessionPrice(price: number, sessions: number): number {
  if (!sessions || sessions <= 0) return 0;
  return Math.round((price / sessions) * 100) / 100;
}

/** Sessions used/left as a clamped percentage for a progress bar (share LEFT of the total). */
export function sessionsLeftPercent(left: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((Math.max(0, Math.min(total, left)) / total) * 100);
}

const NO_PACKAGE_STATUSES: BookingStatus[] = ['cancelled', 'pendingPayment'];

/**
 * Whether the booking drawer should look for package sessions to pay with: not already paid with
 * a package, nothing paid yet, and the booking can still be paid for (not cancelled / held online).
 */
export function canUsePackage(
  p: Pick<BookingPaymentsDto, 'clientPackageId' | 'paid' | 'bookingStatus'>,
): boolean {
  return !p.clientPackageId && p.paid <= 0 && !NO_PACKAGE_STATUSES.includes(p.bookingStatus);
}

/** Owner-facing message for a failed package delete. */
export function deletePackageError(code: string | null, fallback: string): string {
  return code === 'in_use'
    ? 'This package has been sold, so it can’t be deleted. Turn it off instead to stop selling it.'
    : fallback;
}
