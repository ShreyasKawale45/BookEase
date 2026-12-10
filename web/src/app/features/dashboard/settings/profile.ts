import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SettingsApi } from '../../../core/api/api';
import { BusinessProfileDto, BusinessProfileUpdate } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ToastService } from '../../../core/toast/toast.service';
import { CURRENCIES, allTimezones } from '../../../core/util/hours';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';

const PHONE = /^\+?[0-9 ()-]{7,20}$/;
const URL_OPT = /^(https?:\/\/.+)?$/;

@Component({
  selector: 'be-profile-settings',
  imports: [ReactiveFormsModule, Button, Field, Icon],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    @if (loading()) {
      <div class="card h-96 animate-pulse"></div>
    } @else {
      <form class="card grid gap-5 p-5 sm:grid-cols-2 sm:p-7" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="flex flex-wrap items-center gap-3 rounded-theme-sm bg-surface p-4 sm:col-span-2">
          <be-icon name="link" class="text-primary-ink" />
          <span class="text-sm text-muted">Booking link</span>
          <span class="font-semibold text-text">{{ displayUrl() }}</span>
          <span class="ml-auto text-xs text-muted">{{ tradeLabel() }} · link can't be changed yet</span>
        </div>

        <be-field class="sm:col-span-2" label="Business name" for="p-name" [control]="form.controls.name">
          <input id="p-name" class="input" formControlName="name" />
        </be-field>
        <be-field label="Phone" for="p-phone" [control]="form.controls.phone" [messages]="{ pattern: 'Enter a valid phone number' }">
          <input id="p-phone" type="tel" class="input" formControlName="phone" />
        </be-field>
        <be-field label="WhatsApp" for="p-wa" [optional]="true" [control]="form.controls.whatsApp" [messages]="{ pattern: 'Enter a valid phone number' }">
          <input id="p-wa" type="tel" class="input" formControlName="whatsApp" placeholder="Same as phone" />
        </be-field>
        <be-field label="Email" for="p-email" [optional]="true" [control]="form.controls.email">
          <input id="p-email" type="email" class="input" formControlName="email" />
        </be-field>
        <be-field label="City" for="p-city" [control]="form.controls.city">
          <input id="p-city" class="input" formControlName="city" />
        </be-field>
        <be-field class="sm:col-span-2" label="Address" for="p-addr" [optional]="true" [control]="form.controls.address">
          <textarea id="p-addr" class="input" rows="2" formControlName="address"></textarea>
        </be-field>
        <be-field label="Time zone" for="p-tz" [control]="form.controls.timeZoneId">
          <select id="p-tz" class="input" formControlName="timeZoneId">
            @for (tz of timezones; track tz) {
              <option [value]="tz">{{ tz }}</option>
            }
          </select>
        </be-field>
        <be-field label="Currency" for="p-cur" [control]="form.controls.currency">
          <select id="p-cur" class="input" formControlName="currency">
            @for (c of currencies; track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </be-field>
        <be-field label="Logo URL" for="p-logo" [optional]="true" [control]="form.controls.logoUrl" [messages]="{ pattern: 'Must start with http:// or https://' }">
          <input id="p-logo" type="url" class="input" formControlName="logoUrl" placeholder="https://…" />
        </be-field>
        <be-field label="Cover image URL" for="p-cover" [optional]="true" [control]="form.controls.coverUrl" [messages]="{ pattern: 'Must start with http:// or https://' }">
          <input id="p-cover" type="url" class="input" formControlName="coverUrl" placeholder="https://…" />
        </be-field>

        <div class="flex justify-end gap-2 border-t border-border pt-5 sm:col-span-2">
          <button type="button" beBtn variant="ghost" (click)="reset()" [disabled]="form.pristine">Discard</button>
          <button type="submit" beBtn [loading]="saving()" [disabled]="form.pristine">Save changes</button>
        </div>
      </form>
    }
  `,
})
export class ProfileSettings implements OnInit {
  private readonly api = inject(SettingsApi);
  private readonly auth = inject(AuthService);
  private readonly tenant = inject(TenantService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly timezones = allTimezones();
  protected readonly currencies = CURRENCIES;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly profile = signal<BusinessProfileDto | null>(null);
  protected readonly tradeLabel = () => this.tenant.theme().label;
  protected readonly displayUrl = () => this.tenant.bookingUrl().replace(/^https?:\/\//, '');

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE)]],
    whatsApp: ['', [Validators.pattern(PHONE)]],
    email: ['', [Validators.email, Validators.maxLength(256)]],
    address: ['', [Validators.maxLength(300)]],
    city: ['', [Validators.required, Validators.maxLength(80)]],
    timeZoneId: ['Asia/Kolkata', [Validators.required]],
    currency: ['INR', [Validators.required]],
    logoUrl: ['', [Validators.pattern(URL_OPT), Validators.maxLength(500)]],
    coverUrl: ['', [Validators.pattern(URL_OPT), Validators.maxLength(500)]],
  });

  ngOnInit(): void {
    this.api.getProfile().subscribe({
      next: (p) => {
        this.profile.set(p);
        this.reset();
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }

  reset(): void {
    const p = this.profile();
    if (!p) return;
    this.form.reset({
      name: p.name,
      phone: p.phone ?? '',
      whatsApp: p.whatsApp ?? '',
      email: p.email ?? '',
      address: p.address ?? '',
      city: p.city ?? '',
      timeZoneId: p.timeZoneId,
      currency: p.currency,
      logoUrl: p.logoUrl ?? '',
      coverUrl: p.coverUrl ?? '',
    });
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const nullIfEmpty = (s: string) => s.trim() || null;
    const body: BusinessProfileUpdate = {
      name: v.name.trim(),
      phone: v.phone.trim(),
      whatsApp: nullIfEmpty(v.whatsApp),
      email: nullIfEmpty(v.email),
      address: nullIfEmpty(v.address),
      city: v.city.trim(),
      timeZoneId: v.timeZoneId,
      currency: v.currency,
      logoUrl: nullIfEmpty(v.logoUrl),
      coverUrl: nullIfEmpty(v.coverUrl),
    };
    this.saving.set(true);
    this.api.updateProfile(body).subscribe({
      next: (p) => {
        this.profile.set(p);
        this.reset();
        this.auth.patchBusiness({ name: p.name, city: p.city, timeZoneId: p.timeZoneId, currency: p.currency });
        this.saving.set(false);
        this.toast.success('Profile saved');
      },
      error: (err) => {
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.form, p.fieldErrors);
        if (unmatched.length || !Object.keys(p.fieldErrors).length) this.toast.error(unmatched[0] ?? problemMessage(p));
        this.saving.set(false);
      },
    });
  }
}
