import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PackagesApi } from '../../../core/api/api';
import { PackageDto, PackageUpsertRequest, ServiceDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { Field } from '../../../shared/ui/field';
import { perSessionPrice, sessionsLabel, validityLabel } from './package-labels';

export interface PackageDialogData {
  pkg: PackageDto | null;
  services: ServiceDto[];
}

/** Quick picks for validity (0 = never expires). */
const VALIDITY_PRESETS = [0, 30, 90, 180, 365];

/** Create / edit a session package (drawer). Closes with the saved PackageDto. */
@Component({
  selector: 'be-package-dialog',
  imports: [ReactiveFormsModule, Button, DrawerShell, Field, MoneyPipe, VocabPipe],
  // Default on purpose: reactive-form state is not signal-based (same as the other form drawers).
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <be-drawer-shell
      [title]="data.pkg ? 'Edit package' : 'New package'"
      eyebrow="Packages"
      (closed)="ref.close()"
    >
      @if (error()) {
        <p
          class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
          role="alert"
        >
          {{ error() }}
        </p>
      }
      <form
        id="package-form"
        class="grid gap-5"
        [formGroup]="form"
        (submit)="$event.preventDefault(); save()"
        novalidate
      >
        <be-field label="Name" for="pk-name" [control]="form.controls.name">
          <input
            id="pk-name"
            class="input"
            formControlName="name"
            [placeholder]="namePlaceholder"
            autocomplete="off"
          />
        </be-field>

        <be-field
          [label]="'Covers which ' + ('service' | vocab: 'singular' : 'lower')"
          for="pk-service"
          [control]="form.controls.serviceId"
          [hint]="
            'A session can only pay for a ' +
            ('booking' | vocab: 'singular' : 'lower') +
            ' of this ' +
            ('service' | vocab: 'singular' : 'lower') +
            '.'
          "
        >
          <select id="pk-service" class="input" formControlName="serviceId">
            <option value="">Any {{ 'service' | vocab: 'singular' : 'lower' }}</option>
            @for (s of data.services; track s.id) {
              <option [value]="s.id">{{ s.name }}{{ s.active ? '' : ' (hidden)' }}</option>
            }
          </select>
        </be-field>

        <div class="grid grid-cols-2 gap-4">
          <be-field label="Sessions" for="pk-sessions" [control]="form.controls.sessions">
            <input
              id="pk-sessions"
              type="number"
              inputmode="numeric"
              min="1"
              max="500"
              step="1"
              class="input"
              formControlName="sessions"
            />
          </be-field>
          <be-field
            [label]="'Price (' + tenant.currency() + ')'"
            for="pk-price"
            [control]="form.controls.price"
          >
            <input
              id="pk-price"
              type="number"
              inputmode="decimal"
              min="0"
              step="1"
              class="input"
              formControlName="price"
            />
          </be-field>
        </div>
        @if (form.controls.sessions.value > 0) {
          <p class="-mt-2 text-xs text-muted">
            {{ sessionsLabel(+form.controls.sessions.value) }} · {{ perSession() | money }} per
            session
          </p>
        }

        <div>
          <be-field
            label="Valid for (days)"
            for="pk-validity"
            [control]="form.controls.validityDays"
            [messages]="{ max: 'At most 3650 days (10 years)', min: 'Use 0 for never expires' }"
            [hint]="
              'Counted from the day it is sold. 0 = never expires. ' +
              validityLabel(+form.controls.validityDays.value) +
              '.'
            "
          >
            <input
              id="pk-validity"
              type="number"
              inputmode="numeric"
              min="0"
              max="3650"
              step="1"
              class="input"
              formControlName="validityDays"
            />
          </be-field>
          <div class="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Validity presets">
            @for (d of validityPresets; track d) {
              @let on = +form.controls.validityDays.value === d;
              <button
                type="button"
                class="h-9 rounded-full border px-3 text-xs font-semibold transition"
                [class]="
                  on
                    ? 'border-primary bg-primary/10 text-primary-ink'
                    : 'border-border text-muted hover:text-text'
                "
                [attr.aria-pressed]="on"
                (click)="form.controls.validityDays.setValue(d)"
              >
                {{ d === 0 ? 'Never expires' : validityLabel(d).replace('Valid ', '') }}
              </button>
            }
          </div>
        </div>

        <div
          class="flex items-center justify-between gap-4 rounded-theme-sm border border-border p-4"
        >
          <span id="pk-active-label">
            <span class="block text-sm font-semibold text-text">On sale</span>
            <span class="block text-xs text-muted"
              >Turn off to stop selling it. Packages already sold keep working.</span
            >
          </span>
          <button
            type="button"
            role="switch"
            class="switch shrink-0"
            aria-labelledby="pk-active-label"
            [attr.aria-checked]="form.controls.active.value"
            (click)="form.controls.active.setValue(!form.controls.active.value)"
          ></button>
        </div>
      </form>

      <ng-container footer>
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" form="package-form" beBtn [loading]="saving()">
          {{ data.pkg ? 'Save changes' : 'Create package' }}
        </button>
      </ng-container>
    </be-drawer-shell>
  `,
})
export class PackageDialog {
  protected readonly data = inject<PackageDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PackageDto>>(DialogRef);
  protected readonly tenant = inject(TenantService);
  private readonly api = inject(PackagesApi);

  protected readonly validityPresets = VALIDITY_PRESETS;
  protected readonly sessionsLabel = sessionsLabel;
  protected readonly validityLabel = validityLabel;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly preset = inject(ThemeService).theme().servicePresets[0];
  /** Placeholder from the trade theme, never hard-coded. */
  protected readonly namePlaceholder = this.preset
    ? `e.g. ${this.preset.name} × 10`
    : 'e.g. 10-session pack';

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.data.pkg?.name ?? '', [Validators.required, Validators.maxLength(120)]],
    serviceId: [this.data.pkg?.serviceId ?? ''],
    sessions: [
      this.data.pkg?.sessions ?? 10,
      [Validators.required, Validators.min(1), Validators.max(500)],
    ],
    price: [
      this.data.pkg?.price ?? 0,
      [Validators.required, Validators.min(0), Validators.max(10_000_000)],
    ],
    validityDays: [
      this.data.pkg?.validityDays ?? 90,
      [Validators.required, Validators.min(0), Validators.max(3650)],
    ],
    active: [this.data.pkg?.active ?? true],
  });

  protected perSession(): number {
    return perSessionPrice(
      Number(this.form.controls.price.value) || 0,
      Number(this.form.controls.sessions.value) || 0,
    );
  }

  protected save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const body: PackageUpsertRequest = {
      name: v.name.trim(),
      serviceId: v.serviceId || null,
      sessions: Math.round(Number(v.sessions)),
      price: Number(v.price),
      validityDays: Math.round(Number(v.validityDays)),
      active: v.active,
    };
    this.saving.set(true);
    this.error.set(null);
    const req = this.data.pkg ? this.api.update(this.data.pkg.id, body) : this.api.create(body);
    req.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err) => {
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.form, p.fieldErrors);
        this.error.set(
          unmatched[0] ?? (Object.keys(p.fieldErrors).length ? null : problemMessage(p)),
        );
        this.saving.set(false);
      },
    });
  }
}
