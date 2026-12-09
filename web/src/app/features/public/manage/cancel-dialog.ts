import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PublicApi } from '../../../core/api/api';
import { PublicBookingDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';
import { PHONE_PATTERN } from '../booking/booking.store';

export interface CancelDialogData {
  booking: PublicBookingDto;
  /** e.g. "appointment" (trade vocabulary, lower case). */
  noun: string;
}

/** Cancel a booking: the customer confirms with the phone number used to book. */
@Component({
  selector: 'be-cancel-dialog',
  imports: [ReactiveFormsModule, Button, Field, Icon],
  changeDetection: ChangeDetectionStrategy.Default,
  host: { class: 'block rounded-3xl bg-surface-alt p-6 text-text shadow-2xl' },
  template: `
    <div class="flex gap-4">
      <div class="grid size-11 shrink-0 place-items-center rounded-full bg-rose-500/12 text-rose-600"><be-icon name="calendar-x" /></div>
      <div>
        <h2 class="font-display text-lg font-bold">Cancel this {{ data.noun }}?</h2>
        <p class="mt-1 text-sm text-muted">{{ data.booking.serviceName }} with {{ data.booking.staffName }}. Enter the mobile number you booked with to confirm.</p>
      </div>
    </div>
    <form [formGroup]="form" class="mt-5 space-y-4" (ngSubmit)="submit()" novalidate>
      <be-field label="Mobile number" for="cx-phone" [control]="form.controls.phone" [messages]="{ pattern: 'Enter a valid phone number' }">
        <input id="cx-phone" class="input" type="tel" inputmode="tel" autocomplete="tel" formControlName="phone" placeholder="+91 98765 43210" />
      </be-field>
      <be-field label="Reason" for="cx-reason" [optional]="true" [control]="form.controls.reason">
        <textarea id="cx-reason" class="input" rows="2" formControlName="reason" placeholder="Let them know why (optional)"></textarea>
      </be-field>
      @if (error()) {
        <p class="rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Keep it</button>
        <button type="submit" beBtn variant="danger" [loading]="saving()">Cancel {{ data.noun }}</button>
      </div>
    </form>
  `,
})
export class CancelDialog {
  protected readonly data = inject<CancelDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PublicBookingDto>>(DialogRef);
  private readonly api = inject(PublicApi);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    reason: ['', [Validators.maxLength(500)]],
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const { phone, reason } = this.form.getRawValue();
    this.api.cancel(this.data.booking.ref, { phone: phone.trim(), reason: reason.trim() || null }).subscribe({
      next: (b) => this.ref.close(b),
      error: (err: unknown) => {
        this.saving.set(false);
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.form, p.fieldErrors);
        if (!Object.keys(p.fieldErrors).length || unmatched.length) this.error.set(unmatched[0] ?? problemMessage(p));
      },
    });
  }
}
