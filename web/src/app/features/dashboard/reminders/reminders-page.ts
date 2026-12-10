import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { debounceTime, distinctUntilChanged, skip } from 'rxjs';
import { RemindersApi, SettingsApi } from '../../../core/api/api';
import { ReminderChannel, ReminderKind, ReminderLogItemDto, ReminderPage, ReminderSettingsDto, ReminderStatus, ReminderSummaryDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { CHANNEL_META, KIND_META, REMINDER_KINDS, REMINDER_STATUS, relativeTime } from '../../../core/util/reminders';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { BookingDrawer, BookingDrawerData } from '../bookings/booking-drawer';
import { DashboardData } from '../shared/dashboard-data';
import { ReminderSettingsStore } from '../shared/reminder-settings.store';
import { UrlState } from '../shared/url-state';
import { ZonedPipe } from '../shared/zoned.pipe';
import { ReminderSettingsCard } from './reminder-settings-card';

const PAGE_SIZE = 25;

type LogTab = 'queue' | 'sent' | 'failed' | 'all';
const TABS: { key: LogTab; label: string; statuses: ReminderStatus[] }[] = [
  { key: 'queue', label: 'Queue', statuses: ['scheduled'] },
  { key: 'sent', label: 'Sent', statuses: ['sent'] },
  { key: 'failed', label: 'Failed', statuses: ['failed'] },
  { key: 'all', label: 'All', statuses: [] },
];
const CHANNELS: ReminderChannel[] = ['email', 'whatsApp'];

/** /app/reminders — automatic emails (settings + wording) and the delivery log of emails and WhatsApp reminders. */
@Component({
  selector: 'be-reminders-page',
  imports: [FormsModule, Button, Chip, EmptyState, Icon, PageHeader, ReminderSettingsCard, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <be-page-header title="Reminders" [subtitle]="'Confirmations, reminders and receipts for your ' + ('client' | vocab: 'plural' : 'lower') + ', sent automatically.'">
      <button type="button" beBtn variant="outline" size="sm" (click)="refresh()" [loading]="refreshing()"><be-icon name="refresh-cw" [size]="15" /> Refresh</button>
    </be-page-header>

    @if (error()) {
      <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
    }

    <!-- Stats -->
    <section class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Last 7 days">
      @for (s of stats(); track s.label) {
        <button
          type="button"
          class="card group p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md sm:p-5"
          (click)="jump(s.tab, s.channel)"
          [attr.aria-label]="s.label + ': ' + s.value + '. Show in the log'"
        >
          <p class="flex items-center gap-2 text-xs font-semibold text-muted">
            <span class="grid size-7 place-items-center rounded-full" [class]="s.iconClass"><be-icon [name]="s.icon" [size]="14" /></span>
            {{ s.label }}
          </p>
          @if (summary()) {
            <p class="mt-2 font-display text-2xl font-bold tabular-nums" [class.text-rose-600]="s.alert && s.value > 0">{{ s.value }}</p>
          } @else {
            <div class="mt-2 h-8 w-16 animate-pulse rounded bg-muted/15"></div>
          }
          <p class="mt-0.5 text-[11px] text-muted">{{ s.sub }}</p>
        </button>
      }
    </section>

    <!-- Delivery -->
    @if (delivery(); as dl) {
      @if (dl.mode === 'pickup') {
        <div class="mb-6 flex items-start gap-3 rounded-theme border border-sky-500/25 bg-sky-500/8 px-4 py-3 text-sm" role="status">
          <span class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300"><be-icon name="info" [size]="16" /></span>
          <div class="min-w-0">
            <p class="font-semibold text-text">Emails are saved, not sent — no mail server is set up yet</p>
            <p class="mt-0.5 text-xs text-muted">
              Everything else works as normal: messages are queued, logged and written as .eml files you can open in any mail app.
              Connect an SMTP server to start delivering them.
            </p>
            @if (dl.pickupDirectory) {
              <p class="mt-1.5 truncate font-mono text-[11px] text-muted" [title]="dl.pickupDirectory">{{ dl.pickupDirectory }}</p>
            }
          </div>
        </div>
      } @else {
        <div class="mb-6 flex items-center gap-2 text-xs text-muted" role="status">
          <span class="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/15"></span>
          Email delivery is on{{ dl.fromAddress ? ' · sending from ' : '' }}<span class="font-medium text-text">{{ dl.fromAddress }}</span>
        </div>
      }
    } @else {
      <div class="mb-6 h-5"></div>
    }

    <div class="mb-6">
      <be-reminder-settings-card [settings]="settings()" (saved)="onSaved($event)" />
    </div>

    <!-- Delivery log -->
    <section class="card overflow-hidden" aria-labelledby="log-h">
      <div class="grid gap-3 border-b border-border p-4 sm:p-5">
        <div class="flex flex-wrap items-center gap-2">
          <div class="mr-auto">
            <h2 id="log-h" class="font-display text-lg font-bold">Delivery log</h2>
            <p class="text-xs text-muted">{{ tabHint() }}</p>
          </div>
          <div class="flex gap-1 rounded-theme-sm bg-muted/10 p-1" role="tablist" aria-label="Messages">
            @for (t of tabs; track t.key) {
              <button
                type="button"
                role="tab"
                class="flex h-9 items-center gap-1.5 rounded-[inherit] px-3 text-xs font-semibold whitespace-nowrap transition"
                [class]="tab() === t.key ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
                [attr.aria-selected]="tab() === t.key"
                (click)="setTab(t.key)"
              >
                {{ t.label }}
                @if (t.key === 'queue' && summary()?.scheduled) {
                  <span class="rounded-full bg-primary/12 px-1.5 text-[10px] text-primary-ink tabular-nums">{{ summary()!.scheduled }}</span>
                }
                @if (t.key === 'failed' && summary()?.failedLast7Days) {
                  <span class="rounded-full bg-rose-500/15 px-1.5 text-[10px] text-rose-700 tabular-nums dark:text-rose-300">{{ summary()!.failedLast7Days }}</span>
                }
              </button>
            }
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-[200px] flex-1">
            <be-icon name="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input class="input !h-10 !pl-10" type="search" [ngModel]="searchText()" (ngModelChange)="searchText.set($event)" placeholder="Name, email, phone, ref or subject" aria-label="Search messages" />
          </div>
          <select class="input !h-10 !w-auto" [ngModel]="channel() ?? ''" (ngModelChange)="channel.set($event || null); page.set(1)" aria-label="Channel">
            <option value="">All channels</option>
            @for (c of channels; track c) {
              <option [value]="c">{{ channelMeta[c].label }}</option>
            }
          </select>
          <select class="input !h-10 !w-auto" [ngModel]="kind() ?? ''" (ngModelChange)="kind.set($event || null); page.set(1)" aria-label="Type">
            <option value="">All types</option>
            @for (k of kinds; track k) {
              <option [value]="k">{{ kindMeta[k].label }}</option>
            }
          </select>
        </div>
      </div>

      @if (log(); as p) {
        @if (p.items.length) {
          <!-- Desktop table -->
          <div class="hidden overflow-x-auto lg:block">
            <table class="w-full text-sm">
              <thead class="text-xs text-muted">
                <tr class="border-b border-border">
                  <th class="px-5 py-2.5 text-left font-semibold">Message</th>
                  <th class="px-3 py-2.5 text-left font-semibold">To</th>
                  <th class="px-3 py-2.5 text-left font-semibold">{{ tab() === 'queue' ? 'Sends' : 'When' }}</th>
                  <th class="px-3 py-2.5 text-left font-semibold">Status</th>
                  <th class="px-5 py-2.5"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (m of p.items; track m.id) {
                  <tr class="border-b border-border/60 align-top transition last:border-0 hover:bg-primary/3">
                    <td class="max-w-[340px] px-5 py-3">
                      <p class="flex items-center gap-2">
                        <span class="grid size-7 shrink-0 place-items-center rounded-full" [class]="channelClass(m)" [title]="channelMeta[m.channel].label">
                          <be-icon [name]="channelMeta[m.channel].icon" [size]="14" />
                        </span>
                        <span class="font-semibold">{{ kindMeta[m.kind].label }}</span>
                      </p>
                      @if (m.subject || m.preview) {
                        <p class="mt-1 truncate text-xs text-text/80" [title]="m.subject ?? ''">{{ m.subject ?? m.preview }}</p>
                      }
                      @if (m.subject && m.preview) {
                        <p class="line-clamp-1 text-[11px] text-muted" [title]="m.preview">{{ m.preview }}</p>
                      }
                    </td>
                    <td class="max-w-[260px] px-3 py-3">
                      <p class="truncate font-medium" [title]="m.recipient">{{ m.recipient }}</p>
                      @if (m.bookingId) {
                        <button type="button" class="block max-w-full truncate text-left text-xs text-muted hover:text-primary-ink" (click)="openBooking(m.bookingId)">
                          {{ m.clientName }}@if (m.serviceName) { · {{ m.serviceName }} } · <span class="font-mono underline decoration-dotted underline-offset-2">{{ m.bookingRef }}</span>
                        </button>
                      } @else if (m.kind === 'dailySummary') {
                        <p class="text-xs text-muted">You (owner)</p>
                      }
                    </td>
                    <td class="px-3 py-3 whitespace-nowrap">
                      <p class="font-medium">{{ whenOf(m) | zoned: 'dateTime' }}</p>
                      <p class="text-[11px] text-muted">{{ rel(whenOf(m)) }}</p>
                    </td>
                    <td class="max-w-[260px] px-3 py-3">
                      <be-chip [tone]="statusMeta[m.status].tone">{{ statusMeta[m.status].label }}</be-chip>
                      @if (m.status === 'failed' || m.status === 'cancelled' || (m.status === 'scheduled' && m.lastError)) {
                        <p class="mt-1 line-clamp-2 text-[11px]" [class]="m.status === 'cancelled' ? 'text-muted' : 'text-rose-600'" [title]="m.lastError ?? ''">
                          @if (m.attempts > 0 && m.status !== 'cancelled') { {{ m.attempts }} {{ m.attempts === 1 ? 'attempt' : 'attempts' }} · }{{ m.lastError }}
                        </p>
                      }
                    </td>
                    <td class="px-5 py-3 text-right whitespace-nowrap">
                      @if (m.status === 'failed') {
                        <button type="button" beBtn size="sm" variant="outline" [loading]="retrying() === m.id" (click)="retry(m)"><be-icon name="refresh-cw" [size]="14" /> Retry</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Mobile cards -->
          <ul class="divide-y divide-border lg:hidden">
            @for (m of p.items; track m.id) {
              <li class="flex gap-3 px-4 py-3.5">
                <span class="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full" [class]="channelClass(m)">
                  <be-icon [name]="channelMeta[m.channel].icon" [size]="16" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <p class="truncate text-sm font-semibold">{{ kindMeta[m.kind].label }}</p>
                    <be-chip [tone]="statusMeta[m.status].tone">{{ statusMeta[m.status].label }}</be-chip>
                  </div>
                  <p class="truncate text-xs text-text/80">{{ m.recipient }}</p>
                  @if (m.bookingId) {
                    <button type="button" class="block max-w-full truncate text-left text-xs text-muted hover:text-primary-ink" (click)="openBooking(m.bookingId)">
                      {{ m.clientName }}@if (m.serviceName) { · {{ m.serviceName }} } · <span class="font-mono">{{ m.bookingRef }}</span>
                    </button>
                  }
                  @if (m.subject) {
                    <p class="mt-1 truncate text-xs text-muted">{{ m.subject }}</p>
                  }
                  <p class="mt-1 text-[11px] text-muted">{{ m.status === 'scheduled' ? 'Sends ' : '' }}{{ whenOf(m) | zoned: 'dateTime' }} · {{ rel(whenOf(m)) }}</p>
                  @if (m.lastError && m.status !== 'sent') {
                    <p class="mt-1 text-[11px]" [class]="m.status === 'cancelled' ? 'text-muted' : 'text-rose-600'">
                      @if (m.attempts > 0 && m.status !== 'cancelled') { {{ m.attempts }} {{ m.attempts === 1 ? 'attempt' : 'attempts' }} · }{{ m.lastError }}
                    </p>
                  }
                  @if (m.status === 'failed') {
                    <button type="button" beBtn size="sm" variant="outline" class="mt-2" [loading]="retrying() === m.id" (click)="retry(m)"><be-icon name="refresh-cw" [size]="14" /> Retry</button>
                  }
                </div>
              </li>
            }
          </ul>

          <div class="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-muted">
            <span>{{ (p.page - 1) * p.pageSize + 1 }}–{{ (p.page - 1) * p.pageSize + p.items.length }} of {{ p.total }}</span>
            <div class="flex gap-2">
              <button type="button" beBtn variant="outline" size="sm" [disabled]="p.page <= 1" (click)="page.set(p.page - 1)"><be-icon name="chevron-left" [size]="16" /> Prev</button>
              <button type="button" beBtn variant="outline" size="sm" [disabled]="p.page * p.pageSize >= p.total" (click)="page.set(p.page + 1)">Next <be-icon name="chevron-right" [size]="16" /></button>
            </div>
          </div>
        } @else {
          <div class="p-6">
            <be-empty-state [icon]="empty().icon" [title]="empty().title" [message]="empty().message">
              @if (hasFilters()) {
                <button type="button" beBtn variant="outline" (click)="clearFilters()">Clear filters</button>
              }
            </be-empty-state>
          </div>
        }
      } @else {
        <div class="space-y-2 p-5" aria-busy="true">
          @for (i of [1, 2, 3, 4, 5]; track i) {
            <div class="h-14 animate-pulse rounded bg-muted/10"></div>
          }
        </div>
      }
    </section>
  `,
})
export class RemindersPage {
  private readonly api = inject(RemindersApi);
  private readonly settingsApi = inject(SettingsApi);
  private readonly store = inject(ReminderSettingsStore);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly data = inject(DashboardData);
  private readonly url = inject(UrlState);

  protected readonly tabs = TABS;
  protected readonly channels = CHANNELS;
  protected readonly kinds = REMINDER_KINDS;
  protected readonly kindMeta = KIND_META;
  protected readonly channelMeta = CHANNEL_META;
  protected readonly statusMeta = REMINDER_STATUS;

  protected readonly settings = signal<ReminderSettingsDto | null>(null);
  protected readonly summary = signal<ReminderSummaryDto | null>(null);
  protected readonly log = signal<ReminderPage | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly retrying = signal<string | null>(null);
  protected readonly refreshing = signal(false);

  protected readonly tab = signal<LogTab>('queue');
  protected readonly channel = signal<ReminderChannel | null>(null);
  protected readonly kind = signal<ReminderKind | null>(null);
  protected readonly searchText = signal('');
  private readonly search = signal('');
  protected readonly page = signal(1);
  /** Bumped to reload summary + log. */
  private readonly version = signal(0);

  protected readonly delivery = computed(() => this.summary()?.delivery ?? this.settings()?.delivery ?? null);
  protected readonly hasFilters = computed(() => !!(this.channel() || this.kind() || this.search()));

  protected readonly stats = computed(() => {
    const s = this.summary();
    return [
      { label: 'Queued', sub: 'Waiting to go out', icon: 'clock', iconClass: 'bg-primary/10 text-primary-ink', value: s?.scheduled ?? 0, alert: false, tab: 'queue' as LogTab, channel: null },
      { label: 'Emails sent', sub: 'Last 7 days', icon: 'mail', iconClass: 'bg-emerald-500/12 text-emerald-600', value: s?.sentLast7Days ?? 0, alert: false, tab: 'sent' as LogTab, channel: 'email' as ReminderChannel },
      { label: 'Failed', sub: 'Last 7 days', icon: 'alert-circle', iconClass: 'bg-rose-500/12 text-rose-600', value: s?.failedLast7Days ?? 0, alert: true, tab: 'failed' as LogTab, channel: null },
      { label: 'WhatsApp', sub: 'Reminders you sent · 7 days', icon: 'message-circle', iconClass: 'bg-emerald-500/12 text-emerald-600', value: s?.whatsAppLast7Days ?? 0, alert: false, tab: 'sent' as LogTab, channel: 'whatsApp' as ReminderChannel },
    ];
  });

  protected readonly tabHint = computed(() => {
    switch (this.tab()) {
      case 'queue':
        return 'Next to go out, soonest first.';
      case 'sent':
        return 'Delivered emails and the WhatsApp reminders you opened, newest first.';
      case 'failed':
        return 'Could not be delivered after several tries. Fix the cause, then retry.';
      default:
        return 'Everything, newest first. Skipped messages were no longer needed (e.g. the time changed).';
    }
  });

  protected readonly empty = computed(() => {
    if (this.hasFilters()) return { icon: 'search-x', title: 'No matching messages', message: 'Try a different search or clear the filters.' };
    switch (this.tab()) {
      case 'queue':
        return { icon: 'clock', title: 'Nothing queued', message: 'Confirmations and reminders appear here until they go out.' };
      case 'sent':
        return { icon: 'send', title: 'Nothing sent yet', message: 'Sent emails and WhatsApp reminders will be listed here.' };
      case 'failed':
        return { icon: 'check-circle', title: 'No failures', message: 'Every message went through.' };
      default:
        return { icon: 'bell', title: 'No messages yet', message: 'Messages show up here as soon as the first one is planned.' };
    }
  });

  constructor() {
    const q = inject(ActivatedRoute).snapshot.queryParamMap;
    const t = q.get('tab') as LogTab | null;
    if (t && TABS.some((x) => x.key === t)) this.tab.set(t);
    const ch = q.get('channel') as ReminderChannel | null;
    if (ch && CHANNELS.includes(ch)) this.channel.set(ch);
    const k = q.get('kind') as ReminderKind | null;
    if (k && REMINDER_KINDS.includes(k)) this.kind.set(k);
    if (q.get('q')) {
      this.searchText.set(q.get('q')!);
      this.search.set(q.get('q')!.trim());
    }

    this.settingsApi.getReminders().subscribe({
      next: (s) => {
        this.settings.set(s);
        this.store.set(s);
      },
      error: (err) => this.error.set(problemMessage(parseProblem(err))),
    });

    toObservable(this.searchText)
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((v) => {
        this.search.set(v.trim());
        this.page.set(1);
      });

    effect((onCleanup) => {
      this.version();
      this.data.bookingsVersion();
      const sub = this.api.summary().subscribe({
        next: (s) => {
          this.summary.set(s);
          this.refreshing.set(false);
        },
        error: (err) => {
          this.refreshing.set(false);
          this.error.set(problemMessage(parseProblem(err)));
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect((onCleanup) => {
      const tab = TABS.find((x) => x.key === this.tab())!;
      const query = {
        status: tab.statuses,
        channel: this.channel(),
        kind: this.kind(),
        search: this.search() || null,
        page: this.page(),
        pageSize: PAGE_SIZE,
      };
      this.version();
      this.data.bookingsVersion();
      untracked(() => this.url.replace({ tab: tab.key === 'queue' ? null : tab.key, channel: query.channel, kind: query.kind, q: query.search }));
      const sub = this.api.list(query).subscribe({
        next: (page) => {
          this.log.set(page);
          this.error.set(null);
        },
        error: (err) => this.error.set(problemMessage(parseProblem(err))),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected setTab(t: LogTab): void {
    if (this.tab() === t) return;
    this.tab.set(t);
    this.page.set(1);
    this.log.set(null);
  }

  /** Stat card → matching log view. */
  protected jump(tab: LogTab, channel: ReminderChannel | null): void {
    this.tab.set(tab);
    this.channel.set(channel);
    this.kind.set(null);
    this.page.set(1);
    if (typeof document !== 'undefined') document.getElementById('log-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected clearFilters(): void {
    this.channel.set(null);
    this.kind.set(null);
    this.searchText.set('');
    this.search.set('');
    this.page.set(1);
  }

  protected refresh(): void {
    this.refreshing.set(true);
    this.version.update((v) => v + 1);
  }

  protected onSaved(s: ReminderSettingsDto): void {
    this.settings.set(s);
    this.version.update((v) => v + 1); // saving can withdraw queued reminders
  }

  protected whenOf(m: ReminderLogItemDto): string {
    return m.status === 'scheduled' ? m.sendAt : (m.sentAt ?? m.sendAt);
  }

  protected rel(iso: string): string {
    return relativeTime(iso);
  }

  protected channelClass(m: ReminderLogItemDto): string {
    return m.channel === 'whatsApp' ? 'bg-emerald-500/12 text-emerald-600' : 'bg-primary/10 text-primary-ink';
  }

  protected retry(m: ReminderLogItemDto): void {
    if (this.retrying()) return;
    this.retrying.set(m.id);
    this.api.retry(m.id).subscribe({
      next: () => {
        this.retrying.set(null);
        this.toast.success('Queued again. It goes out within a minute.');
        this.version.update((v) => v + 1);
      },
      error: (err) => {
        this.retrying.set(null);
        const p = parseProblem(err);
        this.toast.error(p.code === 'not_failed' ? 'This message is no longer failed.' : problemMessage(p));
        this.version.update((v) => v + 1);
      },
    });
  }

  protected openBooking(id: string): void {
    this.dialogs.drawer<BookingDrawer, BookingDrawerData, boolean>(BookingDrawer, { id }).closed.subscribe((changed) => {
      if (changed) this.data.bookingsChanged();
      else this.version.update((v) => v + 1); // e.g. an email/WhatsApp reminder sent from the drawer
    });
  }
}
