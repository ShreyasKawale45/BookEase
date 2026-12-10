import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { BookingsApi, RemindersApi } from '../../../core/api/api';
import { BookingListItemDto, BookingStatus, ReminderLogItemDto } from '../../../core/api/models';
import { ParsedProblem, parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService, publicOrigin } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { ToastService } from '../../../core/toast/toast.service';
import { formatInZone } from '../../../core/util/booking-time';
import { STATUS_LABELS } from '../../../core/util/booking-status';
import { reminderValues, renderTemplate } from '../../../core/util/reminders';
import { countryCodeForCurrency, whatsappLink } from '../../../core/util/whatsapp';
import { DialogService } from '../../../shared/ui/dialog';
import { DashboardData } from './dashboard-data';
import { ReminderSettingsStore } from './reminder-settings.store';

type ReminderBooking = Pick<BookingListItemDto, 'id' | 'clientName' | 'clientPhone' | 'serviceName' | 'startAt' | 'ref'>;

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
  private readonly reminders = inject(RemindersApi);
  private readonly reminderSettings = inject(ReminderSettingsStore);

  constructor() {
    this.reminderSettings.ensure();
  }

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

  /** Reminder wording for one booking: the business's saved template (trade wording until it loads). */
  reminderText(b: Omit<ReminderBooking, 'id' | 'clientPhone'>): string {
    return renderTemplate(
      this.reminderSettings.template(),
      reminderValues({
        clientName: b.clientName,
        serviceName: b.serviceName,
        startAt: b.startAt,
        timeZone: this.tenant.timeZone(),
        business: this.tenant.business()?.name ?? '',
        link: this.manageLink(b.ref),
      }),
    );
  }

  /** wa.me reminder link (keep it a real <a href> so popup blockers allow it; call logWhatsApp on click). */
  reminderLink(b: Omit<ReminderBooking, 'id'>): string {
    return whatsappLink(b.clientPhone, this.reminderText(b), countryCodeForCurrency(this.tenant.currency()));
  }

  /** Record the WhatsApp reminder the owner just opened, so it shows in the delivery log. Never throws. */
  async logWhatsApp(b: ReminderBooking): Promise<ReminderLogItemDto | null> {
    try {
      return await firstValueFrom(this.reminders.logWhatsApp(b.id, this.reminderText(b)));
    } catch {
      return null; // the message itself went out via WhatsApp; the log entry is best-effort
    }
  }

  /** Email the client a reminder now, with friendly messages for the API's 409 codes. */
  async emailReminder(bookingId: string): Promise<ReminderLogItemDto | null> {
    try {
      const item = await firstValueFrom(this.reminders.emailBooking(bookingId));
      if (item.status === 'sent') this.toast.success(`Reminder emailed to ${item.recipient}`);
      else this.toast.info("The mail server didn't take it yet. It will be retried automatically.");
      return item;
    } catch (err) {
      const p = parseProblem(err);
      const client = this.theme.word('client').toLowerCase();
      const bookings = this.theme.word('booking', true).toLowerCase();
      if (p.code === 'no_email') this.toast.error(`This ${client} has no email address. Add one to their profile first.`);
      else if (p.code === 'not_remindable') this.toast.error(`Reminders can only go out for upcoming confirmed or pending ${bookings}.`);
      else this.toast.error(problemMessage(p));
      return null;
    }
  }
}
