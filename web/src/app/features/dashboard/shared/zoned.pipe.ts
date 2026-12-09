import { Pipe, PipeTransform, inject } from '@angular/core';
import { TenantService } from '../../../core/tenant/tenant.service';
import { LONG_DATE, TIME_ONLY, formatInZone } from '../../../core/util/booking-time';

const FORMATS: Record<string, Intl.DateTimeFormatOptions> = {
  time: TIME_ONLY,
  date: { weekday: 'short', day: 'numeric', month: 'short' },
  dateYear: { day: 'numeric', month: 'short', year: 'numeric' },
  long: LONG_DATE,
  dateTime: { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false },
};

/** `{{ booking.startAt | zoned:'time' }}` — formats an instant in the BUSINESS time zone. */
@Pipe({ name: 'zoned', pure: false })
export class ZonedPipe implements PipeTransform {
  private readonly tenant = inject(TenantService);

  transform(value: string | null | undefined, format: keyof typeof FORMATS | string = 'dateTime'): string {
    if (!value) return '—';
    return formatInZone(value, this.tenant.timeZone(), FORMATS[format] ?? FORMATS['dateTime']);
  }
}
