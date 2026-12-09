import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { ClientsApi } from '../../../core/api/api';
import { ClientProfileDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { ThemeService } from '../../../core/theme/theme.service';
import { buildIntakeGroup, intakeValue, scaleBounds } from '../../../core/util/intake-form';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { Field } from '../../../shared/ui/field';
import { FieldDef } from '../../../themes/types';

/** Edit a client's trade-specific fields (the theme's intake fields). Unknown keys are preserved. */
@Component({
  selector: 'be-client-fields-dialog',
  imports: [ReactiveFormsModule, Button, DrawerShell, Field],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <be-drawer-shell title="Edit details" [eyebrow]="client.name" (closed)="ref.close()">
      @if (error()) {
        <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <form id="client-fields-form" class="grid gap-5" [formGroup]="form" (ngSubmit)="save()" novalidate>
        @for (f of fields; track f.key) {
          @let ctl = form.controls[f.key];
          @let id = 'cf-' + f.key;
          @switch (f.type) {
            @case ('textarea') {
              <be-field [label]="f.label" [for]="id" [optional]="true" [control]="ctl">
                <textarea [id]="id" class="input" [formControlName]="f.key" [placeholder]="f.placeholder ?? ''" rows="3"></textarea>
              </be-field>
            }
            @case ('select') {
              <be-field [label]="f.label" [optional]="true" [control]="ctl">
                <div class="flex flex-wrap gap-2" role="radiogroup" [attr.aria-label]="f.label">
                  @for (o of f.options ?? []; track o) {
                    <button type="button" role="radio" class="pill" [attr.aria-checked]="ctl.value === o" (click)="ctl.setValue(ctl.value === o ? '' : o); ctl.markAsDirty()">{{ o }}</button>
                  }
                </div>
              </be-field>
            }
            @case ('boolean') {
              <div class="flex items-center justify-between gap-4 rounded-theme-sm border border-border px-4 py-3">
                <span class="text-sm font-medium" [id]="id">{{ f.label }}</span>
                <button type="button" role="switch" class="switch" [attr.aria-checked]="!!ctl.value" [attr.aria-labelledby]="id" (click)="ctl.setValue(!ctl.value); ctl.markAsDirty()"></button>
              </div>
            }
            @case ('scale') {
              <be-field [label]="f.label" [optional]="true" [control]="ctl">
                <div class="grid grid-cols-5 gap-1.5 sm:grid-cols-10" role="radiogroup" [attr.aria-label]="f.label">
                  @for (n of scale(f); track n) {
                    <button type="button" role="radio" class="pill !px-0" [attr.aria-checked]="ctl.value === n" (click)="ctl.setValue(ctl.value === n ? null : n); ctl.markAsDirty()">{{ n }}</button>
                  }
                </div>
              </be-field>
            }
            @case ('number') {
              <be-field [label]="f.label" [for]="id" [optional]="true" [control]="ctl">
                <input [id]="id" class="input" type="number" inputmode="decimal" [formControlName]="f.key" [attr.min]="f.min ?? null" [attr.max]="f.max ?? null" />
              </be-field>
            }
            @case ('date') {
              <be-field [label]="f.label" [for]="id" [optional]="true" [control]="ctl">
                <input [id]="id" class="input" type="date" [formControlName]="f.key" />
              </be-field>
            }
            @case ('phone') {
              <be-field [label]="f.label" [for]="id" [optional]="true" [control]="ctl" [messages]="{ pattern: 'Enter a valid phone number' }">
                <input [id]="id" class="input" type="tel" [formControlName]="f.key" />
              </be-field>
            }
            @default {
              <be-field [label]="f.label" [for]="id" [optional]="true" [control]="ctl">
                <input [id]="id" class="input" [formControlName]="f.key" [placeholder]="f.placeholder ?? ''" />
              </be-field>
            }
          }
        }
      </form>
      <ng-container footer>
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" form="client-fields-form" beBtn [loading]="saving()">Save</button>
      </ng-container>
    </be-drawer-shell>
  `,
  styles: `
    .pill {
      min-height: 2.75rem;
      border-radius: 9999px;
      border: 1px solid var(--border);
      padding: 0 1rem;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--muted);
      transition: all 150ms ease;
    }
    .pill:hover {
      color: var(--text);
    }
    .pill[aria-checked='true'] {
      border-color: var(--primary);
      background: var(--primary);
      color: var(--primary-fg);
    }
  `,
})
export class ClientFieldsDialog {
  protected readonly client = inject<ClientProfileDto>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ClientProfileDto>>(DialogRef);
  private readonly api = inject(ClientsApi);
  // Edits are all optional here: required-ness applies at booking time, not on the profile.
  protected readonly fields: FieldDef[] = inject(ThemeService).theme().intakeFields.map((f) => ({ ...f, required: false }));
  protected readonly form = buildIntakeGroup(this.fields, this.client.customFields);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected scale(f: FieldDef): number[] {
    const { min, max } = scaleBounds(f);
    return Array.from({ length: max - min + 1 }, (_, i) => min + i);
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const known = new Set(this.fields.map((f) => f.key));
    const kept = Object.fromEntries(Object.entries(this.client.customFields ?? {}).filter(([k]) => !known.has(k)));
    const c = this.client;
    this.saving.set(true);
    this.error.set(null);
    this.api
      .update(c.id, { name: c.name, phone: c.phone, email: c.email, notes: c.notes, tags: c.tags, customFields: { ...kept, ...intakeValue(this.form, this.fields) } })
      .subscribe({
        next: (saved) => this.ref.close(saved),
        error: (err) => {
          const p = parseProblem(err);
          const prefixed = Object.fromEntries(Object.entries(p.fieldErrors).map(([k, v]) => [k.replace(/^customFields\./, ''), v]));
          const unmatched = applyFieldErrors(this.form, prefixed);
          this.error.set(unmatched[0] ?? (Object.keys(p.fieldErrors).length ? null : problemMessage(p)));
          this.saving.set(false);
        },
      });
  }
}
