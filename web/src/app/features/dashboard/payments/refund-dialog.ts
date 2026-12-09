import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PaymentsApi } from '../../../core/api/api';
import { BookingPaymentsDto, PaymentListItemDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem } from '../../../core/api/problem';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { METHOD_META, paymentErrorMessage, refundable } from '../../../core/util/payments';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';

export interface RefundData {
  payment: PaymentListItemDto;
  currency: string;
}

/** Full or partial refund of one payment (owner only). Closes with the booking's payments. */
@Component({
  selector: 'be-refund-dialog',
  imports: [ReactiveFormsModule, Button, Field, Icon],
  changeDetection: ChangeDetectionStrategy.Default,
  host: { class: 'block rounded-3xl bg-surface-alt p-6 text-text shadow-2xl' },
  template: `
    <div class="flex gap-4">
      <div class="grid size-11 shrink-0 place-items-center rounded-full bg-rose-500/12 text-rose-600"><be-icon name="undo-2" /></div>
      <div>
        <h2 class="font-display text-lg font-bold">Refund payment</h2>
        <p class="mt-1 text-sm text-muted">
          {{ money(data.payment.amount) }} {{ meta[data.payment.method].short }} · {{ data.payment.clientName }} · {{ data.payment.bookingRef }}
        </p>
      </div>
    </div>
    <p class="mt-4 rounded-theme-sm bg-primary/6 px-3 py-2 text-xs text-muted">
      @if (data.payment.provider === 'razorpay') {
        The money goes back to the customer's original payment method through Razorpay (usually 5–7 working days).
      } @else {
        This records a refund you hand back yourself (cash or UPI). No money moves automatically.
      }
    </p>
    <form [formGroup]="form" class="mt-4 space-y-4" (ngSubmit)="submit()" novalidate>
      <be-field label="Amount" for="rf-amount" [hint]="'Up to ' + money(max)" [control]="form.controls.amount" [messages]="{ max: 'More than can be refunded', min: 'Enter an amount' }">
        <div class="flex gap-2">
          <input id="rf-amount" class="input flex-1" type="number" inputmode="decimal" step="0.01" formControlName="amount" />
          <button type="button" beBtn variant="outline" (click)="form.controls.amount.setValue(max)">Full</button>
        </div>
      </be-field>
      <be-field label="Reason" for="rf-reason" [optional]="true" [control]="form.controls.reason">
        <input id="rf-reason" class="input" formControlName="reason" placeholder="e.g. Cancelled by the business" />
      </be-field>
      @if (error()) {
        <p class="rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" beBtn variant="danger" [loading]="saving()">Refund {{ money(form.controls.amount.value || 0) }}</button>
      </div>
    </form>
  `,
})
export class RefundDialog {
  protected readonly data = inject<RefundData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<BookingPaymentsDto>>(DialogRef);
  private readonly api = inject(PaymentsApi);
  protected readonly meta = METHOD_META;
  protected readonly max = refundable(this.data.payment);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    amount: [this.max, [Validators.required, Validators.min(0.01), Validators.max(this.max)]],
    reason: ['', [Validators.maxLength(300)]],
  });

  protected money(n: number): string {
    return formatMoney(Number(n) || 0, this.data.currency);
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.api.refund(this.data.payment.id, { amount: Number(v.amount), reason: v.reason.trim() || null }).subscribe({
      next: (r) => this.ref.close(r),
      error: (err: unknown) => {
        this.saving.set(false);
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.form, p.fieldErrors);
        if (!Object.keys(p.fieldErrors).length || unmatched.length) this.error.set(unmatched[0] ?? paymentErrorMessage(p.code, p.detail, p.title));
      },
    });
  }
}
