import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { BookingsApi } from '../../../core/api/api';
import { BookingDetailDto, BookingStatus } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { STATUS_LABELS, historyDetail, nextStatuses } from '../../../core/util/booking-status';
import { formatDuration } from '../../../core/util/booking-time';
import { humanizeKey, labelAnswers } from '../../../core/util/intake-labels';
import { telLink } from '../../../core/util/whatsapp';
import { toOffsetIso, zonedParts, zonedToInstant, hhmmToMinutes } from '../../../core/util/zoned-time';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { Icon } from '../../../shared/ui/icon';
import { BookingActions } from '../shared/booking-actions';
import { DashboardData } from '../shared/dashboard-data';
import { StatusChip } from '../shared/status-chip';
import { timeOptions } from '../shared/time-options';
import { ZonedPipe } from '../shared/zoned.pipe';
import { BookingPayments } from '../payments/booking-payments';
import { BookingMessages } from './booking-messages';
import { BookingPackage } from './booking-package';

export interface BookingDrawerData {
  id: string;
}

const ACTION_META: Partial<Record<BookingStatus, { label: string; icon: string; variant: 'primary' | 'outline' | 'danger' }>> = {
  confirmed: { label: 'Confirm', icon: 'check', variant: 'primary' },
  completed: { label: 'Mark completed', icon: 'check-circle', variant: 'outline' },
  noShow: { label: 'No-show', icon: 'user-x', variant: 'outline' },
};

/** Booking detail + actions (drawer). Closes with `true` when something changed. */
@Component({
  selector: 'be-booking-drawer',
  imports: [FormsModule, RouterLink, Avatar, BookingMessages, BookingPackage, BookingPayments, Button, DrawerShell, Icon, MoneyPipe, StatusChip, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-drawer-shell [title]="title()" [eyebrow]="detail()?.booking?.ref ?? ('booking' | vocab)" (closed)="close()">
      @if (detail(); as d) {
        @let b = d.booking;
        <div class="space-y-6">
          <div class="flex flex-wrap items-center gap-2">
            <be-status-chip [status]="b.status" />
            <span class="text-xs text-muted">{{ b.source === 'online' ? 'Booked online' : 'Added by the team' }} · {{ b.createdAt | zoned: 'dateYear' }}</span>
          </div>

          <!-- When / who -->
          <section class="grid gap-3 rounded-theme border border-border p-4">
            <div class="flex items-start gap-3">
              <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary-ink"><be-icon name="calendar" [size]="18" /></span>
              <div>
                <p class="text-sm font-semibold text-text">{{ b.startAt | zoned: 'long' }}</p>
                <p class="text-sm text-muted">{{ b.startAt | zoned: 'time' }} – {{ b.endAt | zoned: 'time' }} · {{ duration(b.durationMin) }}</p>
              </div>
            </div>
            <div class="flex items-center gap-3">
              <be-avatar [name]="b.staffName" [color]="b.staffColor" [size]="40" />
              <div>
                <p class="text-sm font-semibold text-text">{{ b.serviceName }}</p>
                <p class="text-sm text-muted">with {{ b.staffName }}</p>
              </div>
            </div>
            <div class="flex items-center justify-between border-t border-border pt-3 text-sm">
              <span class="text-muted">Amount</span>
              <span class="font-semibold text-text">{{ b.totalAmount | money }}
                <span class="ml-1 text-xs font-medium text-muted">· {{ paymentLabel() }}</span></span>
            </div>
          </section>

          <!-- Payments -->
          <section>
            <be-booking-payments [bookingId]="b.id" [label]="b.clientName + ' · ' + b.serviceName" (changed)="paymentsChanged()" />
            <be-booking-package [bookingId]="b.id" [bookingStatus]="b.status" (changed)="packageChanged()" />
            @if (b.status === 'pendingPayment' && b.holdExpiresAt) {
              <p class="mt-2 text-xs text-muted">Held for online payment until {{ b.holdExpiresAt | zoned: 'time' }}; released automatically if unpaid.</p>
            }
          </section>

          <!-- Client -->
          <section>
            <h3 class="eyebrow mb-2">{{ 'client' | vocab }}</h3>
            <div class="flex items-center gap-3 rounded-theme border border-border p-3">
              <be-avatar [name]="b.clientName" [size]="40" />
              <div class="min-w-0 flex-1">
                <a [routerLink]="['/app/clients', b.clientId]" (click)="close()" class="block truncate text-sm font-semibold text-text hover:text-primary-ink hover:underline">{{ b.clientName }}</a>
                <p class="truncate text-xs text-muted">{{ b.clientPhone }}{{ d.clientEmail ? ' · ' + d.clientEmail : '' }}</p>
              </div>
              <a [href]="tel(b.clientPhone)" class="grid size-11 place-items-center rounded-full text-muted transition hover:bg-primary/10 hover:text-primary-ink" aria-label="Call">
                <be-icon name="phone" [size]="18" />
              </a>
              <a [href]="actions.reminderLink(b)" (click)="whatsApp()" target="_blank" rel="noopener" class="grid size-11 place-items-center rounded-full text-muted transition hover:bg-emerald-500/10 hover:text-emerald-600" aria-label="Send WhatsApp reminder" title="Send WhatsApp reminder">
                <be-icon name="message-circle" [size]="18" />
              </a>
            </div>
          </section>

          <!-- Messages (emails + WhatsApp reminders) -->
          <section>
            <be-booking-messages [booking]="b" [email]="d.clientEmail" />
          </section>

          <!-- Actions -->
          @if (b.status !== 'cancelled' || canReactivate()) {
            <section>
              <h3 class="eyebrow mb-2">Actions</h3>
              <div class="flex flex-wrap gap-2">
                @for (s of statusActions(); track s) {
                  @let meta = actionMeta(s);
                  <button type="button" beBtn size="sm" [variant]="meta.variant" [loading]="busy() === s" (click)="setStatus(s)">
                    <be-icon [name]="meta.icon" [size]="16" /> {{ meta.label }}
                  </button>
                }
                @if (b.status !== 'cancelled' && b.status !== 'completed') {
                  <button type="button" beBtn size="sm" variant="outline" (click)="toggleReschedule()" [attr.aria-expanded]="rescheduling()">
                    <be-icon name="rotate-ccw" [size]="16" /> Reschedule
                  </button>
                }
                @if (b.status !== 'cancelled') {
                  <button type="button" beBtn size="sm" variant="ghost" class="!text-rose-600" (click)="cancelling.set(!cancelling())" [attr.aria-expanded]="cancelling()">
                    <be-icon name="calendar-x" [size]="16" /> Cancel
                  </button>
                }
              </div>

              @if (cancelling()) {
                <div class="mt-3 rounded-theme border border-rose-500/30 bg-rose-500/5 p-4" animate.enter="fade-up">
                  <label class="label" for="cancel-reason">Reason <span class="font-normal text-muted">(optional)</span></label>
                  <input id="cancel-reason" class="input" [(ngModel)]="cancelReason" [placeholder]="'e.g. ' + ('client' | vocab) + ' asked to cancel'" />
                  <div class="mt-3 flex justify-end gap-2">
                    <button type="button" beBtn size="sm" variant="ghost" (click)="cancelling.set(false)">Keep it</button>
                    <button type="button" beBtn size="sm" variant="danger" [loading]="busy() === 'cancelled'" (click)="setStatus('cancelled', cancelReason)">Cancel {{ 'booking' | vocab: 'singular' : 'lower' }}</button>
                  </div>
                </div>
              }

              @if (rescheduling()) {
                <div class="mt-3 grid gap-3 rounded-theme border border-border bg-primary/4 p-4" animate.enter="fade-up">
                  <div class="grid grid-cols-2 gap-3">
                    <div>
                      <label class="label" for="rs-date">Date</label>
                      <input id="rs-date" type="date" class="input" [(ngModel)]="rsDate" />
                    </div>
                    <div>
                      <label class="label" for="rs-time">Time</label>
                      <select id="rs-time" class="input" [(ngModel)]="rsTime">
                        @for (t of times(); track t) {
                          <option [value]="t">{{ t }}</option>
                        }
                      </select>
                    </div>
                  </div>
                  <div>
                    <label class="label" for="rs-staff">{{ 'staff' | vocab }}</label>
                    <select id="rs-staff" class="input" [(ngModel)]="rsStaff">
                      @for (s of staffOptions(); track s.id) {
                        <option [value]="s.id">{{ s.name }}</option>
                      }
                    </select>
                  </div>
                  <div class="flex justify-end gap-2">
                    <button type="button" beBtn size="sm" variant="ghost" (click)="rescheduling.set(false)">Cancel</button>
                    <button type="button" beBtn size="sm" [loading]="busy() === 'move'" (click)="reschedule()">Move {{ 'booking' | vocab: 'singular' : 'lower' }}</button>
                  </div>
                </div>
              }
            </section>
          }

          <!-- Intake -->
          @if (answers().length) {
            <section>
              <h3 class="eyebrow mb-2">Intake answers</h3>
              <dl class="divide-y divide-border rounded-theme border border-border">
                @for (a of answers(); track a.key) {
                  <div class="grid gap-1 px-4 py-3 sm:grid-cols-[150px_1fr]">
                    <dt class="text-xs font-medium text-muted">{{ a.label }}</dt>
                    <dd class="text-sm whitespace-pre-line text-text">{{ a.value }}</dd>
                  </div>
                }
              </dl>
            </section>
          }

          <!-- Notes -->
          <section>
            <label class="eyebrow mb-2 block" for="bk-notes">Notes</label>
            <textarea id="bk-notes" class="input" rows="3" [(ngModel)]="notes" placeholder="Private notes for the team"></textarea>
            @if (notes !== (b.notes ?? '')) {
              <div class="mt-2 flex justify-end">
                <button type="button" beBtn size="sm" [loading]="busy() === 'notes'" (click)="saveNotes()">Save notes</button>
              </div>
            }
          </section>

          <!-- History -->
          @if (d.history.length) {
            <section>
              <h3 class="eyebrow mb-3">History</h3>
              <ol class="relative ml-2 space-y-4 border-l border-border pl-5">
                @for (h of d.history; track $index) {
                  <li class="relative">
                    <span class="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-primary ring-4 ring-surface-alt"></span>
                    <p class="text-sm font-medium text-text">{{ historyLabel(h.action) }}</p>
                    @if (detailOf(h.data); as more) {
                      <p class="text-xs text-text/80">{{ more }}</p>
                    }
                    <p class="text-xs text-muted">{{ h.at | zoned: 'dateTime' }}</p>
                  </li>
                }
              </ol>
            </section>
          }
        </div>
      } @else if (error()) {
        <p class="rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      } @else {
        <div class="space-y-3" aria-busy="true" aria-label="Loading">
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="h-16 animate-pulse rounded-theme bg-muted/10"></div>
          }
        </div>
      }

      <ng-container footer>
        <button type="button" beBtn variant="ghost" (click)="close()">Close</button>
      </ng-container>
    </be-drawer-shell>
  `,
})
export class BookingDrawer {
  private readonly input = inject<BookingDrawerData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly api = inject(BookingsApi);
  private readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly toast = inject(ToastService);
  private readonly lookups = inject(DashboardData);
  protected readonly actions = inject(BookingActions);
  private readonly messages = viewChild(BookingMessages);
  private readonly paymentsView = viewChild(BookingPayments);
  private readonly packageView = viewChild(BookingPackage);

  protected readonly detail = signal<BookingDetailDto | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly cancelling = signal(false);
  protected readonly rescheduling = signal(false);
  private changed = false;

  protected notes = '';
  protected cancelReason = '';
  protected rsDate = '';
  protected rsTime = '';
  protected rsStaff = '';

  protected readonly title = computed(() => {
    const b = this.detail()?.booking;
    return b ? `${b.clientName} · ${b.serviceName}` : this.theme.word('booking');
  });
  protected readonly answers = computed(() => labelAnswers(this.detail()?.intake ?? null, this.theme.theme().intakeFields));
  protected readonly statusActions = computed(() => {
    const b = this.detail()?.booking;
    return b ? nextStatuses(b.status).filter((s) => s !== 'cancelled') : [];
  });
  protected readonly canReactivate = computed(() => this.detail()?.booking.status === 'cancelled');
  protected readonly staffOptions = computed(() => this.lookups.staffFor(this.detail()?.booking.serviceId));
  protected readonly times = computed(() => timeOptions(15, 6 * 60, 22 * 60 + 45, this.rsTime || null));
  protected readonly paymentLabel = computed(() => {
    const s = this.detail()?.booking.paymentStatus;
    return s === 'paid' ? 'Paid' : s === 'partial' ? 'Part paid' : s === 'refunded' ? 'Refunded' : 'Unpaid';
  });

  constructor() {
    void this.lookups.ensure();
    void this.load();
    this.ref.backdropClick.subscribe(() => this.close());
    this.ref.keydownEvents.subscribe((e) => e.key === 'Escape' && this.close());
    this.ref.disableClose = true;
  }

  protected duration = formatDuration;
  protected tel = telLink;

  protected actionMeta(s: BookingStatus): { label: string; icon: string; variant: 'primary' | 'outline' | 'danger' } {
    const current = this.detail()?.booking.status;
    if (s === 'confirmed' && current === 'cancelled') return { label: 'Restore', icon: 'rotate-ccw', variant: 'primary' };
    if (s === 'confirmed' && (current === 'completed' || current === 'noShow')) return { label: 'Reopen', icon: 'rotate-ccw', variant: 'outline' };
    return ACTION_META[s] ?? { label: STATUS_LABELS[s], icon: 'check', variant: 'outline' };
  }

  protected readonly detailOf = historyDetail;

  protected historyLabel(action: string): string {
    const known: Record<string, string> = {
      created_online: 'Booked online',
      created_manual: 'Added by the team',
      cancelled_by_client: `Cancelled by the ${this.theme.word('client').toLowerCase()}`,
      rescheduled_by_client: `Rescheduled by the ${this.theme.word('client').toLowerCase()}`,
      rescheduled: 'Rescheduled',
      moved: 'Moved',
      status_changed: 'Status changed',
      notes_updated: 'Notes updated',
      payment_started: 'Online payment started',
      payment_succeeded: 'Payment received',
      payment_refunded: 'Payment refunded',
      payment_setup_failed: "Couldn't start the online payment",
      hold_expired: 'Released: payment not completed in time',
      rebooked_after_late_payment: 'Restored after a late payment',
      auto_refund_failed: 'Automatic refund failed',
      upi_reference_submitted: 'UPI transaction ID sent',
      package_redeemed: 'Paid with a package session',
      package_redemption_undone: 'Package session given back',
    };
    return known[action] ?? humanizeKey(action);
  }

  private async load(): Promise<void> {
    try {
      const d = await firstValueFrom(this.api.get(this.input.id));
      this.detail.set(d);
      this.notes = d.booking.notes ?? '';
      const z = zonedParts(d.booking.startAt, this.tenant.timeZone());
      this.rsDate = z.date;
      this.rsTime = z.time;
      this.rsStaff = d.booking.staffId;
    } catch (err) {
      this.error.set(problemMessage(parseProblem(err)));
    }
  }

  protected async setStatus(status: BookingStatus, reason: string | null = null): Promise<void> {
    const b = this.detail()?.booking;
    if (!b || this.busy()) return;
    this.busy.set(status);
    const updated = await this.actions.setStatus(b, status, reason?.trim() || null);
    this.busy.set(null);
    if (updated) {
      this.changed = true;
      this.cancelling.set(false);
      await this.load();
    }
  }

  /** The WhatsApp link opened (real anchor); record it and refresh the Messages list. */
  protected async whatsApp(): Promise<void> {
    const b = this.detail()?.booking;
    if (b && (await this.actions.logWhatsApp(b))) this.messages()?.reload();
  }

  protected async paymentsChanged(): Promise<void> {
    this.changed = true;
    this.packageView()?.reload(); // e.g. Mark paid → no more "Use a package session"
    await this.load();
  }

  /** A package session was used / given back: refresh the payment view and the booking. */
  protected async packageChanged(): Promise<void> {
    this.changed = true;
    this.paymentsView()?.reload();
    await this.load();
  }

  protected toggleReschedule(): void {
    this.rescheduling.update((v) => !v);
    this.cancelling.set(false);
  }

  protected async reschedule(): Promise<void> {
    const b = this.detail()?.booking;
    if (!b || !this.rsDate || !this.rsTime || this.busy()) return;
    const tz = this.tenant.timeZone();
    const startAt = toOffsetIso(zonedToInstant(this.rsDate, hhmmToMinutes(this.rsTime), tz), tz);
    this.busy.set('move');
    const moved = await this.actions.move(b, startAt, this.rsStaff || b.staffId);
    this.busy.set(null);
    if (moved) {
      this.changed = true;
      this.rescheduling.set(false);
      await this.load();
    }
  }

  protected async saveNotes(): Promise<void> {
    const b = this.detail()?.booking;
    if (!b) return;
    this.busy.set('notes');
    try {
      await firstValueFrom(this.api.setNotes(b.id, this.notes.trim() || null));
      this.toast.success('Notes saved');
      this.changed = true;
      this.lookups.bookingsChanged();
      await this.load();
    } catch (err) {
      this.toast.error(problemMessage(parseProblem(err)));
    } finally {
      this.busy.set(null);
    }
  }

  protected close(): void {
    this.ref.close(this.changed);
  }
}
