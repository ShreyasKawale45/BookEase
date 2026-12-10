import { PaymentListItemDto } from '../../../core/api/models';
import { refundable } from '../../../core/util/payments';

type RowLike = Pick<PaymentListItemDto, 'bookingId' | 'bookingRef' | 'clientPackageId' | 'serviceName' | 'status' | 'amount' | 'refundedAmount'>;

/** A package sale (money taken for a package, not for a booking): no booking to open, link or refund through. */
export function isPackageSale(p: Pick<PaymentListItemDto, 'bookingId' | 'clientPackageId'>): boolean {
  return !!p.clientPackageId || !p.bookingId;
}

/** Second line under the client name: "Package sale · Glow 5-pack" for a package sale, else the service name. */
export function paymentItemLabel(p: Pick<PaymentListItemDto, 'bookingId' | 'clientPackageId' | 'serviceName'>): string {
  if (!isPackageSale(p)) return p.serviceName;
  return p.serviceName ? `Package sale · ${p.serviceName}` : 'Package sale';
}

/** The booking this payment belongs to, or null for a package sale. */
export function paymentBookingId(p: Pick<PaymentListItemDto, 'bookingId' | 'clientPackageId'>): string | null {
  return isPackageSale(p) ? null : p.bookingId;
}

/** Amount that can still be refunded from the dashboard: package sales can't be (the API answers 409 package_payment). */
export function refundableAmount(p: RowLike): number {
  return isPackageSale(p) ? 0 : refundable(p);
}
