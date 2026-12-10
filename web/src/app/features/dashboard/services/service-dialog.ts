import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ServicesApi } from '../../../core/api/api';
import { DepositType, ServiceDto, ServiceUpsert, StaffDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { Field } from '../../../shared/ui/field';

export interface ServiceDialogData {
  service: ServiceDto | null;
  staff: StaffDto[];
  categories: string[];
}

/** Create / edit a service (drawer). Closes with the saved ServiceDto. */
@Component({
  selector: 'be-service-dialog',
  imports: [ReactiveFormsModule, Avatar, Button, DrawerShell, Field, VocabPipe],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <be-drawer-shell
      [title]="data.service ? 'Edit ' + ('service' | vocab: 'singular' : 'lower') : 'New ' + ('service' | vocab: 'singular' : 'lower')"
      [eyebrow]="'service' | vocab: 'plural'"
      (closed)="ref.close()"
    >
      @if (error()) {
        <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <form id="service-form" class="grid gap-5" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <be-field label="Name" for="svc-name" [control]="form.controls.name">
          <input id="svc-name" class="input" formControlName="name" [placeholder]="examples.name" />
        </be-field>
        <be-field label="Description" for="svc-desc" [optional]="true" [control]="form.controls.description">
          <textarea id="svc-desc" class="input" rows="3" formControlName="description" placeholder="What's included"></textarea>
        </be-field>
        <be-field label="Category" for="svc-cat" [optional]="true" [control]="form.controls.category" hint="Groups items on your booking page">
          <input id="svc-cat" class="input" formControlName="category" list="svc-categories" [placeholder]="examples.category" />
          <datalist id="svc-categories">
            @for (c of data.categories; track c) {
              <option [value]="c"></option>
            }
          </datalist>
        </be-field>

        <div class="grid grid-cols-2 gap-4">
          <be-field label="Duration (min)" for="svc-dur" [control]="form.controls.durationMin">
            <input id="svc-dur" type="number" min="5" step="5" class="input" formControlName="durationMin" />
          </be-field>
          <be-field label="Buffer after (min)" for="svc-buf" [control]="form.controls.bufferMin" hint="Clean-up / travel time">
            <input id="svc-buf" type="number" min="0" step="5" class="input" formControlName="bufferMin" />
          </be-field>
        </div>

        <be-field [label]="'Price (' + tenant.currency() + ')'" for="svc-price" [control]="form.controls.price">
          <input id="svc-price" type="number" min="0" step="1" class="input" formControlName="price" />
        </be-field>

        <fieldset>
          <legend class="label">Deposit</legend>
          <div class="grid grid-cols-3 gap-2" role="radiogroup">
            @for (opt of depositOptions; track opt.value) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="form.controls.depositType.value === opt.value"
                class="h-11 rounded-theme-sm border text-sm font-semibold transition"
                [class]="form.controls.depositType.value === opt.value ? 'border-primary bg-primary/10 text-primary-ink' : 'border-border text-muted hover:text-text'"
                (click)="setDepositType(opt.value)"
              >
                {{ opt.label }}
              </button>
            }
          </div>
          @if (form.controls.depositType.value !== 'none') {
            <be-field
              class="mt-3 block"
              [label]="form.controls.depositType.value === 'percent' ? 'Deposit (%)' : 'Deposit amount (' + tenant.currency() + ')'"
              for="svc-dep"
              [control]="form.controls.depositValue"
            >
              <input id="svc-dep" type="number" min="0" class="input" formControlName="depositValue" />
            </be-field>
          }
        </fieldset>

        @if (data.staff.length) {
          <fieldset>
            <legend class="label">Who can perform it</legend>
            <p class="mb-2 text-xs text-muted">Leave empty to allow any {{ 'staff' | vocab: 'singular' : 'lower' }}.</p>
            <div class="flex flex-wrap gap-2">
              @for (s of data.staff; track s.id) {
                @let on = form.controls.staffIds.value.includes(s.id);
                <button
                  type="button"
                  class="flex h-11 items-center gap-2 rounded-full border pr-4 pl-1.5 text-sm font-medium transition"
                  [class]="on ? 'border-primary bg-primary/10 text-text' : 'border-border text-muted hover:text-text'"
                  [attr.aria-pressed]="on"
                  (click)="toggleStaff(s.id)"
                >
                  <be-avatar [name]="s.name" [color]="s.color" [photoUrl]="s.photoUrl" [size]="30" />
                  {{ s.name }}
                </button>
              }
            </div>
          </fieldset>
        }

        <label class="flex cursor-pointer items-center justify-between gap-4 rounded-theme-sm border border-border p-4">
          <span>
            <span class="block text-sm font-semibold text-text">Bookable online</span>
            <span class="block text-xs text-muted">Hidden from your booking page when off</span>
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
        <button type="submit" form="service-form" beBtn [loading]="saving()">{{ data.service ? 'Save changes' : 'Create' }}</button>
      </ng-container>
    </be-drawer-shell>
  `,
})
export class ServiceDialog {
  protected readonly data = inject<ServiceDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ServiceDto>>(DialogRef);
  protected readonly tenant = inject(TenantService);
  private readonly api = inject(ServicesApi);
  private readonly fb = inject(NonNullableFormBuilder);

  private readonly preset = inject(ThemeService).theme().servicePresets[0];
  /** Placeholders come from the trade theme, never hard-coded. */
  protected readonly examples = {
    name: this.preset ? `e.g. ${this.preset.name}` : 'Name',
    category: this.preset?.category ? `e.g. ${this.preset.category}` : 'Category',
  };
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly depositOptions: { value: DepositType; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'fixed', label: 'Fixed' },
    { value: 'percent', label: 'Percent' },
  ];

  protected readonly form = this.fb.group({
    name: [this.data.service?.name ?? '', [Validators.required, Validators.maxLength(120)]],
    description: [this.data.service?.description ?? '', [Validators.maxLength(1000)]],
    category: [this.data.service?.category ?? '', [Validators.maxLength(60)]],
    durationMin: [this.data.service?.durationMin ?? 30, [Validators.required, Validators.min(5), Validators.max(1440)]],
    bufferMin: [this.data.service?.bufferMin ?? 0, [Validators.required, Validators.min(0), Validators.max(240)]],
    price: [this.data.service?.price ?? 0, [Validators.required, Validators.min(0)]],
    depositType: [(this.data.service?.depositType ?? 'none') as DepositType],
    depositValue: [this.data.service?.depositValue ?? 0, [Validators.min(0)]],
    imageUrl: [this.data.service?.imageUrl ?? ''],
    active: [this.data.service?.active ?? true],
    staffIds: [this.data.service?.staffIds ?? ([] as string[])],
  });

  protected setDepositType(value: DepositType): void {
    this.form.controls.depositType.setValue(value);
    if (value === 'none') this.form.controls.depositValue.setValue(0);
    this.form.controls.depositValue.setValidators(value === 'percent' ? [Validators.min(0), Validators.max(100)] : [Validators.min(0)]);
    this.form.controls.depositValue.updateValueAndValidity();
  }

  protected toggleStaff(id: string): void {
    const ids = this.form.controls.staffIds.value;
    this.form.controls.staffIds.setValue(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const body: ServiceUpsert = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      category: v.category.trim() || null,
      durationMin: Number(v.durationMin),
      bufferMin: Number(v.bufferMin),
      price: Number(v.price),
      depositType: v.depositType,
      depositValue: v.depositType === 'none' ? 0 : Number(v.depositValue),
      imageUrl: v.imageUrl.trim() || null,
      active: v.active,
      staffIds: v.staffIds,
    };
    this.saving.set(true);
    this.error.set(null);
    const req = this.data.service ? this.api.update(this.data.service.id, body) : this.api.create(body);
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
