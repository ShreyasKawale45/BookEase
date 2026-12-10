import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SettingsApi } from '../../../core/api/api';
import { ReminderSettingsDto, UpdateReminderSettingsRequest } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { addDays, todayInZone } from '../../../core/util/booking-time';
import {
  MAX_REMINDERS,
  MAX_REMINDER_HOURS,
  REMINDER_PRESETS,
  REMINDER_VARIABLES,
  TEMPLATE_MAX,
  formatHour12,
  formatOffset,
  insertAt,
  reminderValues,
  renderTemplate,
  toggleOffset,
  unknownVariables,
} from '../../../core/util/reminders';
import { zonedToInstant } from '../../../core/util/zoned-time';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { Icon } from '../../../shared/ui/icon';
import { BookingActions } from '../shared/booking-actions';
import { DashboardData } from '../shared/dashboard-data';
import { ReminderSettingsStore } from '../shared/reminder-settings.store';

type Toggle = 'emailConfirmations' | 'emailReminders' | 'emailCancellations' | 'emailReceipts' | 'emailReviewRequests' | 'ownerDailySummary';

interface Draft {
  emailConfirmations: boolean;
  emailReminders: boolean;
  reminderHours: number[];
  emailCancellations: boolean;
  emailReceipts: boolean;
  emailReviewRequests: boolean;
  ownerDailySummary: boolean;
  dailySummaryHour: number;
  template: string;
}

const draftOf = (s: ReminderSettingsDto): Draft => ({
  emailConfirmations: s.emailConfirmations,
  emailReminders: s.emailReminders,
  reminderHours: [...s.reminderHours].sort((a, b) => b - a),
  emailCancellations: s.emailCancellations,
  emailReceipts: s.emailReceipts,
  emailReviewRequests: s.emailReviewRequests,
  ownerDailySummary: s.ownerDailySummary,
  dailySummaryHour: s.dailySummaryHour,
  template: s.template,
});

const VARIABLE_LABELS: Record<string, string> = {
  client_name: 'First name',
  service: 'Service',
  date: 'Date',
  time: 'Time',
  business: 'Business',
  link: 'Manage link',
};

/** Reminder settings: which emails go out, when reminders go, the wording (with live preview) and a test email. */
@Component({
  selector: 'be-reminder-settings-card',
  imports: [FormsModule, Button, Chip, Icon, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (draft(); as d) {
      <form class="card overflow-hidden" (ngSubmit)="save()" novalidate aria-labelledby="rs-h">
        <div class="flex flex-wrap items-start gap-3 border-b border-border p-5 sm:px-7 sm:pt-6">
          <div class="mr-auto">
            <h2 id="rs-h" class="font-display text-lg font-bold">Automatic messages</h2>
            <p class="text-sm text-muted">Sent by email for you, around the clock. Only {{ 'client' | vocab: 'plural' : 'lower' }} with an email address get them.</p>
          </div>
          @if (!owner()) {
            <be-chip><be-icon name="lock" [size]="12" /> View only</be-chip>
          }
        </div>

        <!-- What goes out -->
        <div class="grid gap-3 p-5 sm:px-7">
          @for (t of toggles(); track t.key) {
            <div class="rounded-theme-sm border border-border transition" [class.border-primary/40]="d[t.key]" [class.bg-primary/3]="d[t.key]">
              <div class="flex items-center justify-between gap-4 px-4 py-3">
                <span class="flex min-w-0 items-center gap-3">
                  <span class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary-ink"><be-icon [name]="t.icon" [size]="17" /></span>
                  <span class="min-w-0">
                    <span [id]="'rs-' + t.key" class="block text-sm font-semibold">{{ t.label }}</span>
                    <span class="block text-xs text-muted">{{ t.hint }}</span>
                  </span>
                </span>
                <button type="button" role="switch" class="switch shrink-0" [attr.aria-labelledby]="'rs-' + t.key" [attr.aria-checked]="d[t.key]" [disabled]="!owner()" (click)="toggle(t.key)"></button>
              </div>

              @if (t.key === 'emailReminders' && d.emailReminders) {
                <div class="border-t border-border px-4 py-3" animate.enter="fade-up">
                  <div class="mb-2 flex items-center justify-between gap-2">
                    <span id="rs-when" class="text-xs font-semibold text-muted">Send before the start</span>
                    <span class="text-[11px] text-muted tabular-nums">{{ d.reminderHours.length }}/{{ maxReminders }} chosen</span>
                  </div>
                  <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="rs-when">
                    @for (h of offsetChoices(); track h) {
                      @let on = d.reminderHours.includes(h);
                      @let full = !on && d.reminderHours.length >= maxReminders;
                      <button
                        type="button"
                        class="h-9 rounded-full border px-3.5 text-xs font-semibold transition disabled:opacity-40"
                        [class]="on ? 'border-primary bg-primary text-primary-fg shadow-sm' : 'border-border text-muted hover:border-primary/40 hover:text-text'"
                        [attr.aria-pressed]="on"
                        [disabled]="!owner() || full"
                        [title]="full ? 'Up to ' + maxReminders + ' reminders' : ''"
                        (click)="toggleHour(h)"
                      >
                        @if (on) {
                          <be-icon name="check" [size]="12" class="mr-0.5 -ml-0.5 align-[-1px]" />
                        }
                        {{ offsetLabel(h) }}
                      </button>
                    }
                    @if (owner() && d.reminderHours.length < maxReminders) {
                      <span class="flex items-center gap-1">
                        <input
                          class="input !h-9 !w-20 !rounded-full !px-3 text-xs"
                          type="number"
                          inputmode="numeric"
                          min="1"
                          [max]="maxHours"
                          placeholder="Other"
                          aria-label="Other: hours before"
                          [(ngModel)]="customHours"
                          name="customHours"
                          (keydown.enter)="$event.preventDefault(); addCustom()"
                        />
                        <button type="button" beBtn size="sm" variant="ghost" class="!h-9 !px-2.5" [disabled]="!customValid()" (click)="addCustom()">
                          <be-icon name="plus" [size]="14" /> h
                        </button>
                      </span>
                    }
                  </div>
                  @if (fieldError('reminderHours'); as e) {
                    <p class="mt-2 text-xs font-medium text-rose-600" role="alert">{{ e }}</p>
                  } @else if (!d.reminderHours.length) {
                    <p class="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">Pick at least one time, or turn reminders off.</p>
                  } @else {
                    <p class="mt-2 text-[11px] text-muted">Changing times only affects reminders not sent yet.</p>
                  }
                </div>
              }

              @if (t.key === 'ownerDailySummary' && d.ownerDailySummary) {
                <div class="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3" animate.enter="fade-up">
                  <label for="rs-hour" class="text-xs font-semibold text-muted">Every day at</label>
                  <select id="rs-hour" class="input !h-9 !w-auto text-sm" [ngModel]="d.dailySummaryHour" (ngModelChange)="patch({ dailySummaryHour: +$event })" name="dailySummaryHour" [disabled]="!owner()">
                    @for (h of hours; track h) {
                      <option [ngValue]="h">{{ hourLabel(h) }}</option>
                    }
                  </select>
                  <span class="text-[11px] text-muted">your local time · sent to the owner's email</span>
                  @if (fieldError('dailySummaryHour'); as e) {
                    <p class="w-full text-xs font-medium text-rose-600" role="alert">{{ e }}</p>
                  }
                </div>
              }
            </div>
          }
        </div>

        <!-- Wording -->
        <div class="grid gap-6 border-t border-border p-5 sm:px-7 lg:grid-cols-2">
          <div class="min-w-0">
            <div class="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 class="font-display text-base font-bold"><label for="rs-template">Reminder wording</label></h3>
                <p class="text-xs text-muted">Used in reminder emails and the WhatsApp messages you send.</p>
              </div>
              @if (owner() && d.template !== tradeTemplate()) {
                <button type="button" beBtn size="sm" variant="ghost" (click)="resetToTrade()" title="Use the suggested wording for your trade">
                  <be-icon name="rotate-ccw" [size]="14" /> Reset to {{ tradeLabel() }} default
                </button>
              }
            </div>

            <textarea
              #area
              id="rs-template"
              class="input min-h-40 resize-y !py-3 font-mono text-[13px] leading-relaxed"
              rows="6"
              name="template"
              [maxlength]="max"
              [ngModel]="d.template"
              (ngModelChange)="patch({ template: $event })"
              [disabled]="!owner()"
              [attr.aria-invalid]="!!templateError() || null"
              aria-describedby="rs-template-help"
            ></textarea>

            <div id="rs-template-help" class="mt-2 flex flex-wrap items-start justify-between gap-2">
              <div class="flex flex-wrap gap-1.5" role="group" aria-label="Insert a variable">
                @for (v of variables(); track v) {
                  <button
                    type="button"
                    class="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-primary/40 bg-primary/5 px-2.5 font-mono text-[11px] font-semibold text-primary-ink transition hover:border-solid hover:bg-primary/10 disabled:opacity-50"
                    [disabled]="!owner()"
                    [title]="'Insert ' + variableLabel(v)"
                    (click)="insert(v)"
                  >
                    <be-icon name="plus" [size]="11" />{{ token(v) }}
                  </button>
                }
              </div>
              <span class="ml-auto text-[11px] tabular-nums" [class]="d.template.length > max * 0.9 ? 'text-amber-600 font-semibold' : 'text-muted'">
                {{ d.template.length }}/{{ max }}
              </span>
            </div>
            @if (templateError(); as e) {
              <p class="mt-2 flex items-center gap-1.5 text-xs font-medium text-rose-600" role="alert"><be-icon name="alert-circle" [size]="14" /> {{ e }}</p>
            }
          </div>

          <!-- Live preview -->
          <div class="min-w-0" aria-label="Preview">
            <p class="mb-2 flex items-center gap-2 text-xs font-semibold text-muted">
              <be-icon name="eye" [size]="14" /> Preview · {{ sample().whenLabel }}
            </p>
            <div class="grid gap-3">
              <!-- WhatsApp -->
              <div class="wa rounded-theme p-3 sm:p-4">
                <div class="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-200/80">
                  <be-icon name="message-circle" [size]="13" /> WhatsApp
                </div>
                <div class="wa-bubble relative ml-auto max-w-[92%] rounded-xl rounded-tr-sm px-3 py-2 text-[13px] leading-snug shadow-sm">
                  <p class="break-words whitespace-pre-wrap">{{ preview() || '…' }}</p>
                  <p class="mt-1 text-right text-[10px] opacity-60">{{ sample().nowTime }} ✓✓</p>
                </div>
              </div>

              <!-- Email -->
              <div class="overflow-hidden rounded-theme border border-border bg-surface shadow-sm">
                <div class="border-b border-border bg-muted/5 px-4 py-2 text-[11px] text-muted">
                  <p class="truncate"><span class="font-semibold text-text">{{ businessName() }}</span> · Reminder: {{ sample().service }} {{ sample().relative }} at {{ sample().time }}</p>
                </div>
                <div class="h-1 bg-primary"></div>
                <div class="px-4 py-4">
                  <p class="text-[11px] font-semibold tracking-wide text-muted uppercase">{{ businessName() }}</p>
                  <p class="mt-1 font-display text-base font-bold">See you {{ sample().relative }} at {{ sample().time }}</p>
                  @for (para of previewParagraphs(); track $index) {
                    <p class="mt-2 text-[13px] leading-relaxed break-words whitespace-pre-line text-text/85">{{ para }}</p>
                  }
                  <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-theme-sm bg-muted/6 px-3 py-2 text-[12px]">
                    <dt class="text-muted">What</dt>
                    <dd class="truncate font-medium">{{ sample().service }}</dd>
                    <dt class="text-muted">When</dt>
                    <dd class="truncate font-medium">{{ sample().date }}, {{ sample().time }}</dd>
                    <dt class="text-muted">Reference</dt>
                    <dd class="font-mono font-medium">{{ sampleRef }}</dd>
                  </dl>
                  <span class="mt-3 inline-block rounded-theme-sm bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-fg">View or reschedule</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        @if (owner()) {
          <div class="flex flex-wrap items-center gap-2 border-t border-border bg-muted/4 px-5 py-4 sm:px-7">
            <button type="button" beBtn variant="outline" size="sm" [loading]="testing()" [disabled]="dirty()" (click)="sendTest()" [title]="dirty() ? 'Save first: the test uses your saved wording' : 'Send a sample reminder to your own email'">
              <be-icon name="send" [size]="15" /> Send test email
            </button>
            @if (dirty()) {
              <span class="text-[11px] text-muted">Save first to test the new wording.</span>
            }
            <span class="flex-1"></span>
            <button type="button" beBtn variant="ghost" (click)="discard()" [disabled]="!dirty()">Discard</button>
            <button type="submit" beBtn [loading]="saving()" [disabled]="!dirty() || !valid()">Save changes</button>
          </div>
        } @else {
          <p class="border-t border-border px-5 py-4 text-xs text-muted sm:px-7">Only the owner can change reminder settings.</p>
        }
      </form>
    } @else {
      <div class="card h-[32rem] animate-pulse" aria-busy="true"></div>
    }
  `,
  styles: `
    .wa {
      background-color: #efeae2;
      background-image: radial-gradient(rgb(0 0 0 / 0.04) 1px, transparent 1px);
      background-size: 14px 14px;
    }
    .wa-bubble {
      background: #d9fdd3;
      color: #111b21;
    }
    :host-context(.dark) .wa {
      background-color: #0b141a;
      background-image: radial-gradient(rgb(255 255 255 / 0.04) 1px, transparent 1px);
    }
    :host-context(.dark) .wa-bubble {
      background: #005c4b;
      color: #e9edef;
    }
  `,
})
export class ReminderSettingsCard {
  /** Settings as loaded by the page. */
  readonly settings = input.required<ReminderSettingsDto | null>();
  /** Saved (new settings) — the page refreshes its summary/log. */
  readonly saved = output<ReminderSettingsDto>();

  private readonly api = inject(SettingsApi);
  private readonly toast = inject(ToastService);
  private readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly store = inject(ReminderSettingsStore);
  private readonly data = inject(DashboardData);
  private readonly actions = inject(BookingActions);
  protected readonly owner = inject(AuthService).isOwner;

  private readonly area = viewChild<ElementRef<HTMLTextAreaElement>>('area');

  protected readonly max = TEMPLATE_MAX;
  protected readonly maxReminders = MAX_REMINDERS;
  protected readonly maxHours = MAX_REMINDER_HOURS;
  protected readonly hours = Array.from({ length: 24 }, (_, h) => h);
  protected readonly hourLabel = formatHour12;
  protected readonly sampleRef = 'BE-7K2Q9P';

  protected readonly draft = signal<Draft | null>(null);
  protected readonly saving = signal(false);
  protected readonly testing = signal(false);
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected customHours: number | null = null;

  protected readonly toggles = computed(() => {
    const bookings = this.theme.word('booking', true).toLowerCase();
    const Booking = this.theme.word('booking');
    const booking = Booking.toLowerCase();
    const clients = this.theme.word('client', true).toLowerCase();
    return [
      { key: 'emailConfirmations' as Toggle, icon: 'check-circle', label: `${Booking} confirmations`, hint: 'The moment it is confirmed, with a link to view or reschedule.' },
      { key: 'emailReminders' as Toggle, icon: 'bell', label: 'Reminders', hint: `Before each upcoming ${booking}. Cuts no-shows.` },
      { key: 'emailCancellations' as Toggle, icon: 'calendar-x', label: 'Cancellation notices', hint: `When one is cancelled (only to ${clients} who got a confirmation).` },
      { key: 'emailReceipts' as Toggle, icon: 'receipt', label: 'Payment receipts', hint: 'When a payment is received, online or at the venue.' },
      { key: 'emailReviewRequests' as Toggle, icon: 'star', label: 'Ask for a review', hint: `A couple of hours after a ${booking} is marked completed, once.` },
      { key: 'ownerDailySummary' as Toggle, icon: 'list', label: 'Daily summary for you', hint: `The day's ${bookings} in your inbox each morning.` },
    ];
  });

  /** Presets plus any other saved offsets, largest first. */
  protected readonly offsetChoices = computed(() => {
    const set = new Set([...REMINDER_PRESETS, ...(this.draft()?.reminderHours ?? [])]);
    return [...set].sort((a, b) => b - a);
  });
  protected readonly variables = computed(() => this.settings()?.variables?.length ? this.settings()!.variables : [...REMINDER_VARIABLES]);
  protected readonly tradeTemplate = computed(() => this.tenant.theme().copy.reminderTemplate);
  protected readonly tradeLabel = computed(() => this.tenant.theme().label.toLowerCase());
  protected readonly businessName = computed(() => this.tenant.business()?.name ?? 'Your business');

  /** Sample booking tomorrow at 10:00 business time, with a real service name when there is one. */
  protected readonly sample = computed(() => {
    const tz = this.tenant.timeZone();
    const start = zonedToInstant(addDays(todayInZone(tz), 1), 10 * 60, tz);
    const service = this.data.activeServices()[0]?.name ?? this.tenant.theme().servicePresets[0]?.name ?? 'Sample service';
    const values = reminderValues({
      clientName: 'Priya Sharma',
      serviceName: service,
      startAt: start,
      timeZone: tz,
      business: this.businessName(),
      link: this.actions.manageLink(this.sampleRef),
    });
    const nowTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date());
    return { values, service, date: values.date, time: values.time, relative: 'tomorrow', whenLabel: `${values.date}, ${values.time}`, nowTime };
  });
  protected readonly preview = computed(() => renderTemplate(this.draft()?.template ?? '', this.sample().values).trim());
  protected readonly previewParagraphs = computed(() =>
    this.preview()
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean),
  );

  protected readonly dirty = computed(() => {
    const d = this.draft();
    const s = this.settings();
    return !!d && !!s && JSON.stringify(d) !== JSON.stringify(draftOf(s));
  });
  protected readonly templateError = computed(() => {
    const server = this.serverErrors()['template'];
    if (server) return server;
    const t = this.draft()?.template ?? '';
    if (!t.trim()) return 'Write a message, or reset to the default.';
    if (t.length > TEMPLATE_MAX) return `Keep it under ${TEMPLATE_MAX} characters.`;
    const unknown = unknownVariables(t, this.variables());
    return unknown.length ? `Unknown variable {${unknown[0]}}. Use one of the variables listed.` : null;
  });
  protected readonly valid = computed(() => {
    const d = this.draft();
    if (!d || this.templateError()) return false;
    return !d.emailReminders || d.reminderHours.length > 0;
  });

  constructor() {
    effect(() => {
      const s = this.settings();
      untracked(() => {
        if (s) this.draft.set(draftOf(s));
        this.serverErrors.set({});
      });
    });
    void this.data.ensure().catch(() => undefined);
  }

  protected offsetLabel(h: number): string {
    return formatOffset(h);
  }

  protected token(v: string): string {
    return `{${v}}`;
  }

  protected variableLabel(v: string): string {
    return VARIABLE_LABELS[v] ?? v;
  }

  protected fieldError(key: string): string | null {
    return this.serverErrors()[key] ?? null;
  }

  protected patch(p: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...p } : d));
    const keys = Object.keys(p);
    if (keys.some((k) => this.serverErrors()[k])) {
      this.serverErrors.update((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))));
    }
  }

  protected toggle(key: Toggle): void {
    const d = this.draft();
    if (!d || !this.owner()) return;
    const next: Partial<Draft> = { [key]: !d[key] };
    // Turning reminders on with no times: start from the usual 24 h + 2 h.
    if (key === 'emailReminders' && !d.emailReminders && !d.reminderHours.length) next.reminderHours = [24, 2];
    this.patch(next);
  }

  protected toggleHour(h: number): void {
    const d = this.draft();
    if (d) this.patch({ reminderHours: toggleOffset(d.reminderHours, h) });
  }

  protected customValid(): boolean {
    const h = Number(this.customHours);
    return Number.isInteger(h) && h >= 1 && h <= MAX_REMINDER_HOURS && !this.draft()?.reminderHours.includes(h);
  }

  protected addCustom(): void {
    if (!this.customValid()) return;
    this.toggleHour(Number(this.customHours));
    this.customHours = null;
  }

  /** Insert {variable} at the caret (replacing any selection) and keep typing from there. */
  protected insert(variable: string): void {
    const d = this.draft();
    const el = this.area()?.nativeElement;
    if (!d) return;
    const start = el?.selectionStart ?? d.template.length;
    const end = el?.selectionEnd ?? start;
    const { text, caret } = insertAt(d.template, `{${variable}}`, start, end);
    if (text.length > TEMPLATE_MAX) {
      this.toast.info(`The wording can be at most ${TEMPLATE_MAX} characters.`);
      return;
    }
    this.patch({ template: text });
    if (el) {
      el.value = text;
      el.focus();
      el.setSelectionRange(caret, caret);
    }
  }

  protected resetToTrade(): void {
    this.patch({ template: this.tradeTemplate() });
    this.area()?.nativeElement.focus();
  }

  protected discard(): void {
    const s = this.settings();
    if (s) this.draft.set(draftOf(s));
    this.serverErrors.set({});
  }

  protected save(): void {
    const d = this.draft();
    const s = this.settings();
    if (!d || !s || !this.owner() || this.saving() || !this.dirty() || !this.valid()) return;
    // Untouched neutral default stays "no custom wording" (null) so it keeps following the default.
    const template = !s.customTemplate && d.template === s.template ? null : d.template;
    const body: UpdateReminderSettingsRequest = { ...d, template };
    this.saving.set(true);
    this.serverErrors.set({});
    this.api.updateReminders(body).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.store.set(updated);
        this.saved.emit(updated);
        this.toast.success('Reminder settings saved');
      },
      error: (err) => {
        this.saving.set(false);
        const p = parseProblem(err);
        this.serverErrors.set(p.fieldErrors);
        const inline = ['reminderHours', 'dailySummaryHour', 'template'];
        const other = Object.entries(p.fieldErrors).filter(([k]) => !inline.includes(k));
        if (!Object.keys(p.fieldErrors).length) this.toast.error(problemMessage(p));
        else if (other.length) this.toast.error(other[0][1]);
        else this.toast.error('Please fix the highlighted settings.');
      },
    });
  }

  protected sendTest(): void {
    if (this.testing()) return;
    this.testing.set(true);
    this.api.testReminderEmail().subscribe({
      next: (r) => {
        this.testing.set(false);
        if (r.delivery.mode === 'pickup') this.toast.success(`Test email for ${r.sentTo} saved to the pickup folder (no mail server set up).`);
        else this.toast.success(`Test email sent to ${r.sentTo}`);
      },
      error: (err) => {
        this.testing.set(false);
        const p = parseProblem(err);
        if (p.code === 'email_error' || p.status === 502) {
          this.toast.error(`The mail server didn't accept the test email${p.detail ? `: ${p.detail}` : '.'} Check the SMTP settings.`);
        } else this.toast.error(problemMessage(p));
      },
    });
  }
}
