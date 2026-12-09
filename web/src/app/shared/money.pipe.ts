import { Pipe, PipeTransform, inject } from '@angular/core';
import { TenantService, formatMoney } from '../core/tenant/tenant.service';

/** `{{ 1499 | money }}` → "₹1,499" in the business currency (or an explicit one). */
@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly tenant = inject(TenantService);

  transform(amount: number | null | undefined, currency?: string): string {
    return formatMoney(amount ?? 0, currency ?? this.tenant.currency());
  }
}
