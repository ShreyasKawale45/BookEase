import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { PaymentMethod, PaymentOption, PublicPaymentOptionsDto } from '../../../core/api/models';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { METHOD_META, amountNow, paymentChoices } from '../../../core/util/payments';
import { Icon } from '../../../shared/ui/icon';

/**
 * Payment method picker: Pay at venue / UPI / Card / Netbanking / Wallets (only what the business allows),
 * plus "Pay deposit now, rest at venue" vs "Pay in full" when the service has a deposit.
 */
@Component({
  selector: 'be-payment-picker',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = choices();
    @if (c.depositChoice && depositLeft() > 0 && method() !== 'cash') {
      <div class="mb-4 grid grid-cols-2 gap-1 rounded-theme-sm bg-muted/10 p-1" role="radiogroup" aria-label="How much to pay now">
        <button type="button" role="radio" class="seg" [attr.aria-checked]="option() === 'deposit'" (click)="option.set('deposit')">
          <span class="block text-sm font-semibold">Pay deposit</span>
          <span class="block text-xs opacity-80">{{ money(depositLeft()) }} now, rest at venue</span>
        </button>
        <button type="button" role="radio" class="seg" [attr.aria-checked]="option() === 'full'" (click)="option.set('full')">
          <span class="block text-sm font-semibold">Pay in full</span>
          <span class="block text-xs opacity-80">{{ money(due()) }} now</span>
        </button>
      </div>
    }
    <div class="space-y-2.5" role="radiogroup" aria-label="Payment method">
      @if (c.payAtVenue && allowVenue()) {
        <button type="button" role="radio" class="option" [attr.aria-checked]="method() === 'cash'" (click)="method.set('cash')">
          <span class="method-ic"><be-icon [name]="meta.cash.icon" [size]="20" /></span>
          <span class="min-w-0 flex-1 text-left">
            <span class="block font-semibold">{{ meta.cash.label }}</span>
            <span class="block text-sm text-muted">{{ meta.cash.hint }}</span>
          </span>
          <span class="radio-dot"><be-icon name="check" [size]="13" [stroke]="3" /></span>
        </button>
      }
      @for (m of c.online; track m) {
        <button type="button" role="radio" class="option" [attr.aria-checked]="method() === m" (click)="method.set(m)">
          <span class="method-ic"><be-icon [name]="meta[m].icon" [size]="20" /></span>
          <span class="min-w-0 flex-1 text-left">
            <span class="block font-semibold">{{ meta[m].label }}</span>
            <span class="block text-sm text-muted">{{ m === 'upi' && options().manualUpi ? 'Pay to our UPI ID, we confirm it' : meta[m].hint }}</span>
          </span>
          <span class="radio-dot"><be-icon name="check" [size]="13" [stroke]="3" /></span>
        </button>
      }
    </div>
    @if (method(); as m) {
      <p class="mt-4 flex items-start gap-2 text-xs text-muted">
        <be-icon [name]="m === 'cash' ? 'store' : 'lock'" [size]="15" class="mt-px text-primary-ink" />
        @if (now() > 0) {
          <span>
            You'll pay <b class="text-text">{{ money(now()) }}</b> now@if (now() < due()) {, {{ money(due() - now()) }} at the venue}.
            @if (options().razorpayEnabled) { Secure checkout by Razorpay. }
            @if (options().razorpayEnabled && options().holdMinutes > 0 && holdNote()) { We hold your time for {{ options().holdMinutes }} minutes while you pay. }
          </span>
        } @else {
          <span>Nothing to pay now — settle {{ money(due()) }} at the venue.</span>
        }
      </p>
    }
  `,
  styles: `
    .method-ic {
      display: grid;
      place-items: center;
      width: 2.75rem;
      height: 2.75rem;
      flex-shrink: 0;
      border-radius: 9999px;
      background: color-mix(in srgb, var(--primary) 12%, transparent);
      color: var(--primary);
    }
    .seg {
      border-radius: inherit;
      padding: 0.55rem 0.5rem;
      text-align: center;
      color: var(--muted);
      transition: background 0.15s, color 0.15s;
    }
    .seg[aria-checked='true'] {
      background: var(--surface-alt);
      color: var(--text);
      box-shadow: 0 1px 3px rgb(0 0 0 / 0.08);
    }
  `,
  styleUrl: '../public.css',
})
export class PaymentPicker {
  readonly options = input.required<PublicPaymentOptionsDto>();
  readonly price = input.required<number>();
  readonly depositAmount = input(0);
  /** Already paid (paying a balance later). */
  readonly paid = input(0);
  readonly currency = input('INR');
  /** False when paying a balance online (the venue option makes no sense there). */
  readonly allowVenue = input(true);
  /** Show the slot-hold note (new bookings paid via the gateway). */
  readonly holdNote = input(true);

  readonly method = model<PaymentMethod | null>(null);
  readonly option = model<PaymentOption>('deposit');

  protected readonly meta = METHOD_META;
  protected readonly choices = computed(() => paymentChoices(this.options(), this.price(), this.depositAmount()));
  protected readonly due = computed(() => Math.max(0, this.price() - this.paid()));
  protected readonly depositLeft = computed(() => Math.max(0, Math.min(this.depositAmount() - this.paid(), this.due())));
  protected readonly now = computed(() =>
    amountNow(this.method(), this.choices().depositChoice && this.depositLeft() > 0 ? this.option() : 'full', this.price(), this.depositAmount(), this.paid()),
  );

  protected money(n: number): string {
    return formatMoney(n, this.currency());
  }
}
