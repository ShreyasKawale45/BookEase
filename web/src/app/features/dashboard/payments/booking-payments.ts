import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { BookingsApi } from '../../../core/api/api';
import { BookingPaymentsDto, PaymentListItemDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { METHOD_META, PAYMENT_STATUS, PAYMENT_SUMMARY, PROVIDER_LABEL, refundable } from '../../../core/util/payments';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { Icon } from '../../../shared/ui/icon';
import { ZonedPipe } from '../shared/zoned.pipe';
import { PaymentActions } from './payment-actions';

/** Booking drawer section: total / deposit / paid / due, each payment, Mark paid, confirm UPI, refunds. */
@Component({
  selector: 'be-booking-payments',
  imports: [Button, Chip, Icon, MoneyPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h3 class="eyebrow mb-2">Payments</h3>
    @if (data(); as d) {
      <div class="rounded-theme border border-border">
        <div class="grid grid-cols-4 divide-x divide-border text-center">
          @for (t of totals(d); track t.label) {
            <div class="px-2 py-3">
              <p class="text-[11px] font-medium text-muted">{{ t.label }}</p>
              <p class="mt-0.5 text-sm font-bold tabular-nums" [class.text-amber-600]="t.label === 'Due' && t.value > 0">{{ t.value | money: d.currency }}</p>
            </div>
          }
        </div>
        @if (d.payments.length) {
          <ul class="divide-y divide-border border-t border-border">
            @for (p of d.payments; track p.id) {
              <li class="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-sm">
                <span class="grid size-8 place-items-center rounded-full bg-primary/10 text-primary-ink"><be-icon [name]="meta[p.method].icon" [size]="15" /></span>
                <div class="min-w-0 flex-1">
                  <p class="font-semibold tabular-nums">
                    {{ p.amount | money: d.currency }}
                    @if (p.refundedAmount > 0) {
                      <span class="text-xs font-medium text-muted">· {{ p.refundedAmount | money: d.currency }} refunded</span>
                    }
                  </p>
                  <p class="truncate text-xs text-muted">
                    {{ meta[p.method].short }} · {{ provider[p.provider] }} · {{ p.paidAt ?? p.createdAt | zoned: 'dateTime' }}
                    @if (p.reference) { · Ref {{ p.reference }} }
                  </p>
                </div>
                <be-chip [tone]="status[p.status].tone">{{ p.status === 'pending' && p.provider === 'upiManual' ? 'To confirm' : status[p.status].label }}</be-chip>
                @if (p.status === 'pending' && p.provider === 'upiManual') {
                  <button type="button" beBtn size="sm" variant="outline" (click)="confirm(p, d.currency)"><be-icon name="check" [size]="14" /> Confirm</button>
                }
                @if (isOwner() && refundableOf(p) > 0) {
                  <button type="button" beBtn size="sm" variant="ghost" (click)="refund(p, d.currency)"><be-icon name="undo-2" [size]="14" /> Refund</button>
                }
              </li>
            }
          </ul>
        }
        <div class="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
          <be-chip [tone]="summary[d.paymentStatus].tone">{{ summary[d.paymentStatus].label }}</be-chip>
          @if (d.due > 0 && d.bookingStatus !== 'cancelled') {
            <button type="button" beBtn size="sm" (click)="markPaid(d)"><be-icon name="banknote" [size]="15" /> Mark paid</button>
          }
        </div>
      </div>
    } @else if (error()) {
      <p class="text-sm text-rose-600" role="alert">{{ error() }}</p>
    } @else {
      <div class="h-24 animate-pulse rounded-theme bg-muted/10" aria-busy="true"></div>
    }
  `,
})
export class BookingPayments {
  readonly bookingId = input.required<string>();
  /** Subtitle for dialogs, e.g. "Riya · Haircut". */
  readonly label = input('');
  readonly changed = output<BookingPaymentsDto>();

  private readonly api = inject(BookingsApi);
  private readonly actions = inject(PaymentActions);
  protected readonly isOwner = inject(AuthService).isOwner;
  protected readonly meta = METHOD_META;
  protected readonly status = PAYMENT_STATUS;
  protected readonly summary = PAYMENT_SUMMARY;
  protected readonly provider = PROVIDER_LABEL;
  protected readonly refundableOf = refundable;
  protected readonly data = signal<BookingPaymentsDto | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect((onCleanup) => {
      const sub = this.api.payments(this.bookingId()).subscribe({
        next: (d) => this.data.set(d),
        error: (err) => this.error.set(problemMessage(parseProblem(err))),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  /** Reload after something outside changed the booking (status, etc.). */
  reload(): void {
    this.api.payments(this.bookingId()).subscribe({ next: (d) => this.data.set(d), error: () => undefined });
  }

  protected totals(d: BookingPaymentsDto): { label: string; value: number }[] {
    return [
      { label: 'Total', value: d.total },
      { label: 'Deposit', value: d.deposit },
      { label: 'Paid', value: d.paid },
      { label: 'Due', value: d.due },
    ];
  }

  protected async markPaid(d: BookingPaymentsDto): Promise<void> {
    this.apply(await this.actions.markPaid({ bookingId: d.bookingId, due: d.due, currency: d.currency, subtitle: this.label() || d.ref }));
  }

  protected async confirm(p: PaymentListItemDto, currency: string): Promise<void> {
    this.apply(await this.actions.confirmUpi(p, currency));
  }

  protected async refund(p: PaymentListItemDto, currency: string): Promise<void> {
    this.apply(await this.actions.refund(p, currency));
  }

  private apply(r: BookingPaymentsDto | undefined): void {
    if (!r) return;
    this.data.set(r);
    this.changed.emit(r);
  }
}
