import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RemindersApi } from '../../../core/api/api';
import { BookingListItemDto, ReminderLogItemDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { CHANNEL_META, KIND_META, REMINDER_STATUS } from '../../../core/util/reminders';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { Icon } from '../../../shared/ui/icon';
import { BookingActions } from '../shared/booking-actions';
import { ZonedPipe } from '../shared/zoned.pipe';

/** Booking drawer section: emails / WhatsApp reminders for this booking, plus "Email reminder" and WhatsApp. */
@Component({
  selector: 'be-booking-messages',
  imports: [Button, Chip, Icon, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h3 class="eyebrow mb-2">Messages</h3>
    <div class="rounded-theme border border-border">
      @if (items(); as list) {
        @if (list.length) {
          <ul class="max-h-72 divide-y divide-border overflow-auto">
            @for (m of list; track m.id) {
              <li class="flex items-start gap-3 px-4 py-3">
                <span
                  class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full"
                  [class]="m.channel === 'whatsApp' ? 'bg-emerald-500/12 text-emerald-700' : 'bg-primary/10 text-primary-ink'"
                >
                  <be-icon [name]="channel[m.channel].icon" [size]="15" />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                    {{ kind[m.kind].label }}
                    <span class="text-xs font-normal text-muted">· {{ channel[m.channel].label }}</span>
                  </p>
                  <p class="truncate text-xs text-muted" [title]="m.recipient">
                    {{ m.status === 'scheduled' ? 'Sends' : '' }} {{ m.sentAt ?? m.sendAt | zoned: 'dateTime' }} · {{ m.recipient }}
                  </p>
                  @if (m.lastError && m.status !== 'sent') {
                    <p class="mt-0.5 text-xs" [class]="m.status === 'cancelled' ? 'text-muted' : 'text-rose-600'">{{ m.lastError }}</p>
                  }
                </div>
                <be-chip [tone]="status[m.status].tone">{{ status[m.status].label }}</be-chip>
              </li>
            }
          </ul>
        } @else {
          <p class="px-4 py-4 text-sm text-muted">No messages yet. Confirmations and reminders show up here as they go out.</p>
        }
      } @else if (error()) {
        <p class="px-4 py-3 text-sm text-rose-600" role="alert">{{ error() }}</p>
      } @else {
        <div class="m-3 h-14 animate-pulse rounded-theme-sm bg-muted/10" aria-busy="true"></div>
      }

      <div class="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
        <button
          type="button"
          beBtn
          size="sm"
          variant="outline"
          [disabled]="!email() || !remindable()"
          [loading]="sending()"
          (click)="sendEmail()"
          [attr.title]="emailHint()"
        >
          <be-icon name="mail" [size]="15" /> Email reminder
        </button>
        <a
          beBtn
          size="sm"
          variant="outline"
          class="!text-emerald-700 dark:!text-emerald-300"
          [href]="actions.reminderLink(booking())"
          (click)="whatsApp()"
          target="_blank"
          rel="noopener"
        >
          <be-icon name="message-circle" [size]="15" /> WhatsApp
        </a>
        @if (emailHint(); as hint) {
          <p class="w-full text-[11px] text-muted">{{ hint }}</p>
        } @else if (!email()) {
          <p class="w-full text-[11px] text-muted">No email on file, so this {{ 'client' | vocab: 'singular' : 'lower' }} only gets WhatsApp reminders.</p>
        }
      </div>
    </div>
  `,
})
export class BookingMessages {
  readonly booking = input.required<BookingListItemDto>();
  readonly email = input<string | null>(null);

  private readonly api = inject(RemindersApi);
  private readonly theme = inject(ThemeService);
  protected readonly actions = inject(BookingActions);

  protected readonly kind = KIND_META;
  protected readonly channel = CHANNEL_META;
  protected readonly status = REMINDER_STATUS;

  protected readonly items = signal<ReminderLogItemDto[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly sending = signal(false);

  /** Upcoming confirmed/pending bookings only (the API answers 409 not_remindable otherwise). */
  protected readonly remindable = computed(() => {
    const b = this.booking();
    return (b.status === 'confirmed' || b.status === 'pending') && new Date(b.startAt).getTime() > Date.now();
  });
  protected readonly emailHint = computed(() => {
    if (!this.email()) return null;
    return this.remindable() ? null : `Email reminders are for upcoming confirmed or pending ${this.theme.word('booking', true).toLowerCase()} only.`;
  });

  constructor() {
    // Reload whenever the drawer reloads its booking (a status change can queue or skip messages).
    effect(() => {
      this.booking();
      untracked(() => this.reload());
    });
  }

  reload(): void {
    this.api.forBooking(this.booking().id).subscribe({
      next: (list) => {
        this.items.set(list);
        this.error.set(null);
      },
      error: (err) => this.error.set(problemMessage(parseProblem(err))),
    });
  }

  protected async sendEmail(): Promise<void> {
    if (this.sending()) return;
    this.sending.set(true);
    const item = await this.actions.emailReminder(this.booking().id);
    this.sending.set(false);
    if (item) this.reload();
  }

  protected async whatsApp(): Promise<void> {
    if (await this.actions.logWhatsApp(this.booking())) this.reload();
  }
}
