import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PaymentsApi } from '../../../core/api/api';
import { BookingPaymentsDto, PaymentMethod } from '../../../core/api/models';
import { applyFieldErrors, parseProblem } from '../../../core/api/problem';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { METHOD_META, paymentErrorMessage, round2 } from '../../../core/util/payments';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';

export interface MarkPaidData {
  bookingId: string;
  due: number;
  currency: string;
  /** e.g. "Riya · Haircut" */
  subtitle: string;
}

const METHODS: PaymentMethod[] = ['cash', 'upi', 'card', 'other'];

/** Record money received at the venue (cash, UPI to the owner, card machine). Closes with the booking's payments. */
@Component({
  selector: 'be-mark-paid-dialog',
  imports: [ReactiveFormsModule, Button, Field, Icon],
  changeDetection: ChangeDetectionStrategy.Default,
  host: { class: 'block rounded-3xl bg-surface-alt p-6 text-text shadow-2xl' },
  template: `
    <div class="flex gap-4">
      <div class="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-500/12 text-emerald-600"><be-icon name="banknote" /></div>
      <div>
        <h2 class="font-display text-lg font-bold">Mark paid</h2>
        <p class="mt-1 text-sm text-muted">{{ data.subtitle }} · {{ money(data.due) }} due</p>
      </div>
    </div>
    <form [formGroup]="form" class="mt-5 space-y-4" (ngSubmit)="submit()" novalidate>
      <div role="radiogroup" aria-label="Method" class="grid grid-cols-4 gap-1.5">
        @for (m of methods; track m) {
          <button
            type="button"
            role="radio"
            class="flex flex-col items-center gap-1 rounded-theme-sm border px-2 py-2.5 text-xs font-semibold transition"
            [class]="form.controls.method.value === m ? 'border-primary bg-primary/10 text-primary-ink' : 'border-border text-muted hover:text-text'"
            [attr.aria-checked]="form.controls.method.value === m"
            (click)="form.controls.method.setValue(m)"
          >
            <be-icon [name]="meta[m].icon" [size]="18" /> {{ meta[m].short }}
          </button>
        }
      </div>
      <be-field label="Amount received" for="mp-amount" [control]="form.controls.amount" [messages]="{ max: 'More than the balance due', min: 'Enter an amount' }">
        <input id="mp-amount" class="input" type="number" inputmode="decimal" step="0.01" formControlName="amount" />
      </be-field>
      <be-field label="Reference" for="mp-ref" [optional]="true" hint="UPI transaction ID or receipt number" [control]="form.controls.reference">
        <input id="mp-ref" class="input" formControlName="reference" autocomplete="off" />
      </be-field>
      @if (error()) {
        <p class="rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" beBtn [loading]="saving()">Record {{ money(form.controls.amount.value || 0) }}</button>
      </div>
    </form>
  `,
})
export class MarkPaidDialog {
  protected readonly data = inject<MarkPaidData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<BookingPaymentsDto>>(DialogRef);
  private readonly api = inject(PaymentsApi);
  protected readonly meta = METHOD_META;
  protected readonly methods = METHODS;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    method: ['cash' as PaymentMethod],
    amount: [round2(this.data.due), [Validators.required, Validators.min(0.01), Validators.max(round2(this.data.due))]],
    reference: ['', [Validators.maxLength(100)]],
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
    this.api.markPaid(this.data.bookingId, { amount: Number(v.amount), method: v.method, reference: v.reference.trim() || null, paymentId: null }).subscribe({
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
