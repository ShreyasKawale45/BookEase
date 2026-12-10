import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { StaffApi } from '../../../core/api/api';
import { HoursRangeDto, StaffDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { validateRanges } from '../../../core/util/hours';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { HoursEditor } from '../../../shared/ui/hours-editor';

export interface StaffHoursDialogData {
  staff: StaffDto;
  /** Business opening hours, offered as a one-click template. */
  businessHours: HoursRangeDto[];
}

/** Weekly working hours for one staff member (several ranges per day allowed). Closes with saved ranges. */
@Component({
  selector: 'be-staff-hours-dialog',
  imports: [Button, DrawerShell, HoursEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-drawer-shell [title]="data.staff.name" eyebrow="Working hours" (closed)="ref.close()">
      @if (error()) {
        <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      @if (data.businessHours.length) {
        <button type="button" class="mb-4 text-xs font-semibold text-primary-ink hover:underline" (click)="ranges.set(data.businessHours)">
          Use business opening hours
        </button>
      }
      <be-hours-editor [(ranges)]="ranges" [multi]="true" />

      <ng-container footer>
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="button" beBtn [loading]="saving()" [disabled]="!valid()" (click)="save()">Save hours</button>
      </ng-container>
    </be-drawer-shell>
  `,
})
export class StaffHoursDialog {
  protected readonly data = inject<StaffHoursDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<HoursRangeDto[]>>(DialogRef);
  private readonly api = inject(StaffApi);

  protected readonly ranges = signal<HoursRangeDto[]>(this.data.staff.hours ?? []);
  protected readonly valid = computed(() => validateRanges(this.ranges()).size === 0);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  save(): void {
    if (!this.valid() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.setHours(this.data.staff.id, this.ranges()).subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err) => {
        this.error.set(problemMessage(parseProblem(err)));
        this.saving.set(false);
      },
    });
  }
}
