import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi } from '../../../core/api/api';
import { AdminBusinessDetailDto } from '../../../core/api/models';
import { parseProblem } from '../../../core/api/problem';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';
import { BusinessChange, changeCopy, updateBody } from '../shared/admin-actions';

export interface ChangeDialogData {
  businessId: string;
  businessName: string;
  change: BusinessChange;
}

const REASON_MAX = 300;

/** Confirms a plan change or suspend / reactivate with an optional reason; closes with the refreshed detail. */
@Component({
  selector: 'be-admin-change-dialog',
  imports: [FormsModule, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block rounded-3xl bg-surface-alt p-6 text-text shadow-2xl' },
  template: `
    <form (submit)="$event.preventDefault(); submit()" novalidate>
      <div class="flex gap-4">
        <div class="grid size-11 shrink-0 place-items-center rounded-full" [class]="copy.danger ? 'bg-rose-500/12 text-rose-600' : 'bg-primary/12 text-primary-ink'">
          <be-icon [name]="copy.icon" />
        </div>
        <div class="min-w-0">
          <h2 class="font-display text-lg font-bold break-words">{{ copy.title }}</h2>
          <p class="mt-1 text-sm text-muted">{{ copy.message }}</p>
        </div>
      </div>

      <div class="mt-5">
        <label class="label" for="admin-reason">Reason <span class="font-normal text-muted">(optional)</span></label>
        <textarea
          id="admin-reason"
          name="reason"
          class="input !min-h-[84px]"
          rows="3"
          [maxlength]="max"
          [ngModel]="reason()"
          (ngModelChange)="reason.set($event)"
          placeholder="Saved in the business's platform actions"
          aria-describedby="admin-reason-hint"
        ></textarea>
        <p id="admin-reason-hint" class="mt-1.5 text-right text-xs text-muted tabular-nums">{{ reason().length }}/{{ max }}</p>
      </div>

      @if (error()) {
        <p class="mt-3 rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }

      <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" beBtn variant="ghost" (click)="ref.close()" [disabled]="saving()">Cancel</button>
        <button type="submit" beBtn [variant]="copy.danger ? 'danger' : 'primary'" [loading]="saving()">{{ copy.confirmLabel }}</button>
      </div>
    </form>
  `,
})
export class AdminChangeDialog {
  protected readonly data = inject<ChangeDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<AdminBusinessDetailDto>>(DialogRef);
  private readonly api = inject(AdminApi);

  protected readonly copy = changeCopy(this.data.change, this.data.businessName);
  protected readonly max = REASON_MAX;
  protected readonly reason = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.updateBusiness(this.data.businessId, updateBody(this.data.change, this.reason().slice(0, REASON_MAX))).subscribe({
      next: (detail) => this.ref.close(detail),
      error: (err: unknown) => {
        this.saving.set(false);
        const p = parseProblem(err);
        this.error.set(Object.values(p.fieldErrors)[0] ?? p.detail ?? p.title);
      },
    });
  }
}
