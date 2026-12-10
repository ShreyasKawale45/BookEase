import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { StaffApi } from '../../../core/api/api';
import { ServiceDto, StaffDto, StaffUpsert } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';

export interface StaffDialogData {
  staff: StaffDto | null;
  services: ServiceDto[];
}

/** Calendar colours for staff (distinct, readable with white initials). */
export const STAFF_COLORS = ['#0E7C86', '#C2185B', '#4F46E5', '#F97316', '#16A34A', '#0891B2', '#7C3AED', '#DB2777', '#CA8A04', '#475569'];

@Component({
  selector: 'be-staff-dialog',
  imports: [ReactiveFormsModule, Avatar, Button, DrawerShell, Field, Icon, VocabPipe],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <be-drawer-shell
      [title]="data.staff ? 'Edit ' + data.staff.name : 'Add ' + ('staff' | vocab: 'singular' : 'lower')"
      [eyebrow]="'staff' | vocab: 'plural'"
      (closed)="ref.close()"
    >
      @if (error()) {
        <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <form id="staff-form" class="grid gap-5" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="flex items-center gap-4">
          <be-avatar [name]="form.controls.name.value || '?'" [color]="form.controls.color.value" [photoUrl]="form.controls.photoUrl.value || null" [size]="64" />
          <be-field class="flex-1" label="Name" for="st-name" [control]="form.controls.name">
            <input id="st-name" class="input" formControlName="name" placeholder="Full name" />
          </be-field>
        </div>

        <be-field label="Short bio" for="st-bio" [optional]="true" [control]="form.controls.bio" hint="Shown on your booking page">
          <textarea id="st-bio" class="input" rows="3" formControlName="bio" placeholder="Specialities, experience, languages"></textarea>
        </be-field>

        <be-field label="Photo URL" for="st-photo" [optional]="true" [control]="form.controls.photoUrl">
          <input id="st-photo" type="url" class="input" formControlName="photoUrl" placeholder="https://…" />
        </be-field>

        <fieldset>
          <legend class="label">Calendar colour</legend>
          <div class="flex flex-wrap gap-2" role="radiogroup">
            @for (c of colors; track c) {
              <button
                type="button"
                role="radio"
                class="grid size-10 place-items-center rounded-full text-white ring-offset-2 ring-offset-surface-alt transition hover:scale-110"
                [style.background]="c"
                [class.ring-2]="form.controls.color.value === c"
                [style.--tw-ring-color]="c"
                [attr.aria-checked]="form.controls.color.value === c"
                [attr.aria-label]="'Colour ' + c"
                (click)="form.controls.color.setValue(c)"
              >
                @if (form.controls.color.value === c) {
                  <be-icon name="check" [size]="16" [stroke]="3" />
                }
              </button>
            }
          </div>
        </fieldset>

        @if (data.services.length) {
          <fieldset>
            <legend class="label">{{ 'service' | vocab: 'plural' }} they perform</legend>
            <div class="flex flex-wrap gap-2">
              @for (s of data.services; track s.id) {
                @let on = form.controls.serviceIds.value.includes(s.id);
                <button
                  type="button"
                  class="h-10 rounded-full border px-4 text-sm font-medium transition"
                  [class]="on ? 'border-primary bg-primary/10 text-primary-ink' : 'border-border text-muted hover:text-text'"
                  [attr.aria-pressed]="on"
                  (click)="toggleService(s.id)"
                >
                  {{ s.name }}
                </button>
              }
            </div>
          </fieldset>
        }

        <label class="flex cursor-pointer items-center justify-between gap-4 rounded-theme-sm border border-border p-4">
          <span>
            <span class="block text-sm font-semibold text-text">Taking {{ 'booking' | vocab: 'plural' : 'lower' }}</span>
            <span class="block text-xs text-muted">Turn off for leave or inactive team members</span>
          </span>
          <button
            type="button"
            role="switch"
            class="switch"
            [attr.aria-checked]="form.controls.active.value"
            (click)="form.controls.active.setValue(!form.controls.active.value)"
          ></button>
        </label>
      </form>

      <ng-container footer>
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" form="staff-form" beBtn [loading]="saving()">{{ data.staff ? 'Save changes' : 'Add' }}</button>
      </ng-container>
    </be-drawer-shell>
  `,
})
export class StaffDialog {
  protected readonly data = inject<StaffDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<StaffDto>>(DialogRef);
  private readonly api = inject(StaffApi);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly colors = STAFF_COLORS;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    name: [this.data.staff?.name ?? '', [Validators.required, Validators.maxLength(100)]],
    bio: [this.data.staff?.bio ?? '', [Validators.maxLength(500)]],
    photoUrl: [this.data.staff?.photoUrl ?? '', [Validators.maxLength(500), Validators.pattern(/^(https?:\/\/.+)?$/)]],
    color: [this.data.staff?.color ?? STAFF_COLORS[0], [Validators.required]],
    active: [this.data.staff?.active ?? true],
    serviceIds: [this.data.staff?.serviceIds ?? ([] as string[])],
  });

  protected toggleService(id: string): void {
    const ids = this.form.controls.serviceIds.value;
    this.form.controls.serviceIds.setValue(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const body: StaffUpsert = {
      name: v.name.trim(),
      bio: v.bio.trim() || null,
      photoUrl: v.photoUrl.trim() || null,
      color: v.color,
      active: v.active,
      serviceIds: v.serviceIds,
    };
    this.saving.set(true);
    this.error.set(null);
    const req = this.data.staff ? this.api.update(this.data.staff.id, body) : this.api.create(body);
    req.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err) => {
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.form, p.fieldErrors);
        this.error.set(unmatched[0] ?? (Object.keys(p.fieldErrors).length ? null : problemMessage(p)));
        this.saving.set(false);
      },
    });
  }
}
