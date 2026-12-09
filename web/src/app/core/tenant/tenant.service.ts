import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { getTheme } from '../../themes/registry';
import { AuthService } from '../auth/auth.service';

/** The current tenant (business) from the session, plus helpers that depend on it. */
@Injectable({ providedIn: 'root' })
export class TenantService {
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);

  readonly business = this.auth.business;
  readonly businessId = computed(() => this.business()?.id ?? null);
  readonly trade = computed(() => this.business()?.trade ?? null);
  readonly theme = computed(() => getTheme(this.trade()));
  readonly timeZone = computed(() => this.business()?.timeZoneId || 'Asia/Kolkata');
  readonly currency = computed(() => this.business()?.currency || 'INR');
  readonly bookingUrl = computed(() => {
    const slug = this.business()?.slug;
    return slug ? bookingUrlFor(slug, this.document) : '';
  });

  formatMoney(amount: number | null | undefined): string {
    return formatMoney(amount ?? 0, this.currency());
  }
}

export function publicOrigin(doc?: Document): string {
  return environment.publicBookingBaseUrl || doc?.location?.origin || 'https://bookease.app';
}

export function bookingUrlFor(slug: string, doc?: Document): string {
  return `${publicOrigin(doc)}/b/${slug}`;
}

export function formatMoney(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', {
      style: 'currency',
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}
