import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PaymentsApi } from '../../../core/api/api';
import { BookingPaymentsDto, PaymentListItemDto } from '../../../core/api/models';
import { parseProblem } from '../../../core/api/problem';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { ToastService } from '../../../core/toast/toast.service';
import { paymentErrorMessage } from '../../../core/util/payments';
import { DialogService } from '../../../shared/ui/dialog';
import { DashboardData } from '../shared/dashboard-data';
import { MarkPaidData, MarkPaidDialog } from './mark-paid-dialog';
import { paymentBookingId } from './payment-row';
import { RefundData, RefundDialog } from './refund-dialog';

/** Mark paid / confirm UPI / refund, shared by the booking drawer and the payments page. Resolves with the
 * booking's updated payments, or undefined when cancelled or failed (failures are toasted). */
@Injectable({ providedIn: 'root' })
export class PaymentActions {
  private readonly api = inject(PaymentsApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly data = inject(DashboardData);

  async markPaid(input: MarkPaidData): Promise<BookingPaymentsDto | undefined> {
    const result = await firstValueFrom(this.dialogs.modal<MarkPaidDialog, MarkPaidData, BookingPaymentsDto>(MarkPaidDialog, input).closed);
    if (result) this.done(`${formatMoney(result.paid, result.currency)} paid${result.due > 0 ? ` · ${formatMoney(result.due, result.currency)} still due` : ''}`);
    return result;
  }

  async confirmUpi(p: PaymentListItemDto, currency: string): Promise<BookingPaymentsDto | undefined> {
    const bookingId = paymentBookingId(p);
    if (!bookingId) return undefined; // package sales are recorded as paid when sold
    const ok = await firstValueFrom(
      this.dialogs.confirm({
        title: 'Confirm UPI payment?',
        message: `Only confirm once ${formatMoney(p.amount, currency)} from ${p.clientName} shows in your bank or UPI app${p.reference ? ` (UTR ${p.reference})` : ''}.`,
        confirmLabel: 'Money received',
      }),
    );
    if (!ok) return undefined;
    try {
      const result = await firstValueFrom(this.api.markPaid(bookingId, { paymentId: p.id, amount: null, method: 'upi', reference: p.reference }));
      this.done('UPI payment confirmed');
      return result;
    } catch (err) {
      const pr = parseProblem(err);
      this.toast.error(paymentErrorMessage(pr.code, pr.detail, pr.title));
      return undefined;
    }
  }

  async refund(payment: PaymentListItemDto, currency: string): Promise<BookingPaymentsDto | undefined> {
    if (!paymentBookingId(payment)) {
      this.toast.error('Package sales can’t be refunded here.');
      return undefined;
    }
    const result = await firstValueFrom(this.dialogs.modal<RefundDialog, RefundData, BookingPaymentsDto>(RefundDialog, { payment, currency }).closed);
    if (result) this.done('Refund recorded');
    return result;
  }

  private done(message: string): void {
    this.toast.success(message);
    this.data.bookingsChanged();
  }
}
