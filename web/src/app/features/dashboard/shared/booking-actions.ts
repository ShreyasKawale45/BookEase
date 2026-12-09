import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { BookingsApi } from '../../../core/api/api';
import { BookingListItemDto, BookingStatus } from '../../../core/api/models';
import { ParsedProblem, parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService, publicOrigin } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { ToastService } from '../../../core/toast/toast.service';
import { LONG_DATE, TIME_ONLY, formatInZone } from '../../../core/util/booking-time';
import { STATUS_LABELS } from '../../../core/util/booking-status';
import { countryCodeForCurrency, whatsappLink } from '../../../core/util/whatsapp';
import { DialogService } from '../../../shared/ui/dialog';
import { DashboardData } from './dashboard-data';

export type ActionResult<T> = { ok: true; value: T } | { ok: false; problem: ParsedProblem | null };

/** Booking mutations with consistent 409 handling, toasts and change notification. */
@Injectable({ providedIn: 'root' })
export class BookingActions {
  private readonly api = inject(BookingsApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly data = inject(DashboardData);
  private readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly document = inject(DOCUMENT);

  /**
   * Run a create/move request. On 409 `outside_hours` ask "book anyway?" and retry with
   * allowOutsideHours = true. Returns the problem (not toasted) so callers can show it inline,
   * or null when the user declined.
   */
  async withHoursOverride<T>(request: (allowOutsideHours: boolean) => Observable<T>): Promise<ActionResult<T>> {
    try {
      return { ok: true, value: await firstValueFrom(request(false)) };
    } catch (err) {
      const p = parseProblem(err);
      if (p.status !== 409 || p.code !== 'outside_hours') return { ok: false, problem: p };
      const yes = await firstValueFrom(
        this.dialogs.confirm({
          title: 'Outside working hours',
          message: `That time is outside the ${this.theme.word('staff').toLowerCase()}'s working hours or the opening hours. Book it anyway?`,
          confirmLabel: 'Book anyway',
        }),
      );
      if (!yes) return { ok: false, problem: null };
      try {
        return { ok: true, value: await firstValueFrom(request(true)) };
      } catch (err2) {
        return { ok: false, problem: parseProblem(err2) };
      }
    }
  }

  /** Move a booking (drag/drop or reschedule). Toasts errors; null when refused/declined. */
  async move(booking: Pick<BookingListItemDto, 'id'>, startAt: string, staffId: string): Promise<BookingListItemDto | null> {
    const result = await this.withHoursOverride((allowOutsideHours) => this.api.move(booking.id, { startAt, staffId, allowOutsideHours }));
    if (result.ok) {
      this.toast.success(`Moved to ${formatInZone(result.value.startAt, this.tenant.timeZone())}`);
      this.data.bookingsChanged();
      return result.value;
    }
    if (result.problem) this.toast.error(problemMessage(result.problem));
    return null;
  }

  async setStatus(booking: Pick<BookingListItemDto, 'id'>, status: BookingStatus, reason: string | null = null, quiet = false): Promise<BookingListItemDto | null> {
    try {
      const updated = await firstValueFrom(this.api.setStatus(booking.id, { status, reason }));
      if (!quiet) {
        this.toast.success(`Marked ${STATUS_LABELS[status].toLowerCase()}`);
        this.data.bookingsChanged();
      }
      return updated;
    } catch (err) {
      if (!quiet) this.toast.error(problemMessage(parseProblem(err)));
      return null;
    }
  }

  /** Apply a status to many bookings; one summary toast. */
  async bulkStatus(ids: string[], status: BookingStatus): Promise<{ ok: number; failed: number }> {
    let ok = 0;
    let failed = 0;
    for (const id of ids) {
      if (await this.setStatus({ id }, status, null, true)) ok++;
      else failed++;
    }
    const label = STATUS_LABELS[status].toLowerCase();
    if (failed === 0) this.toast.success(`${ok} marked ${label}`);
    else this.toast.error(`${ok} marked ${label}, ${failed} could not be changed`);
    this.data.bookingsChanged();
    return { ok, failed };
  }

  /** Customer's manage-booking link. */
  manageLink(ref: string): string {
    return `${publicOrigin(this.document)}/booking/${encodeURIComponent(ref)}`;
  }

  /** wa.me reminder using the trade theme's template ({client_name} {service} {date} {time} {business} {link}). */
  reminderLink(b: Pick<BookingListItemDto, 'clientName' | 'clientPhone' | 'serviceName' | 'startAt' | 'ref'>): string {
    const tz = this.tenant.timeZone();
    const text = this.theme
      .theme()
      .copy.reminderTemplate.replaceAll('{client_name}', b.clientName.split(' ')[0] ?? b.clientName)
      .replaceAll('{service}', b.serviceName)
      .replaceAll('{date}', formatInZone(b.startAt, tz, { ...LONG_DATE, year: undefined }))
      .replaceAll('{time}', formatInZone(b.startAt, tz, TIME_ONLY))
      .replaceAll('{business}', this.tenant.business()?.name ?? '')
      .replaceAll('{link}', this.manageLink(b.ref));
    return whatsappLink(b.clientPhone, text, countryCodeForCurrency(this.tenant.currency()));
  }
}
