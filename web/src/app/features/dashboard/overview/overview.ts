import { ChangeDetectionStrategy, Component, DestroyRef as DestroyRefToken, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { DashboardApi } from '../../../core/api/api';
import { BookingListItemDto, DashboardSummaryDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { StatDelta, statDelta } from '../../../core/util/stat-delta';
import { zonedParts } from '../../../core/util/zoned-time';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { Card } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { Icon } from '../../../shared/ui/icon';
import { ShareLink } from '../../../shared/ui/share-link';
import { BookingDrawer, BookingDrawerData } from '../bookings/booking-drawer';
import { NewBookingData, NewBookingDialog } from '../bookings/new-booking-dialog';
import { ClientDialog, ClientDialogData } from '../clients/client-dialog';
import { DashboardData } from '../shared/dashboard-data';
import { StatusChip } from '../shared/status-chip';
import { ZonedPipe } from '../shared/zoned.pipe';

interface StatCard {
  label: string;
  value: string;
  icon: string;
  delta: StatDelta;
  title?: string;
}

@Component({
  selector: 'be-overview',
  imports: [RouterLink, Avatar, Button, Card, Icon, MoneyPipe, ShareLink, StatusChip, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div class="fade-up">
        <h1 class="font-display text-2xl font-bold text-text sm:text-[28px]">{{ greeting() }}, {{ auth.firstName() }}</h1>
        <p class="mt-1 text-sm text-muted">
          {{ todayLabel() }}
          @if (summary(); as s) {
            · {{ s.today.total }} {{ s.today.total === 1 ? ('booking' | vocab: 'singular' : 'lower') : ('booking' | vocab: 'plural' : 'lower') }} today
          }
        </p>
      </div>
      <button type="button" beBtn class="self-start sm:self-auto" (click)="newBooking()">
        <be-icon name="plus" [size]="18" /> New {{ 'booking' | vocab: 'singular' : 'lower' }}
      </button>
    </div>

    <!-- Stat cards -->
    <section class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" [attr.aria-label]="'Last ' + periodDays() + ' days'">
      @if (summary()) {
        @for (s of stats(); track s.label; let i = $index) {
          <be-card class="fade-up" [style.animation-delay.ms]="i * 50">
            <div class="flex items-start justify-between gap-2">
              <p class="text-xs font-medium text-muted">{{ s.label }}</p>
              <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-ink"><be-icon [name]="s.icon" [size]="16" /></span>
            </div>
            <p class="mt-3 font-display text-[clamp(1.25rem,2.4vw,1.875rem)] leading-tight font-bold break-words text-text" [attr.title]="s.title">{{ s.value }}</p>
            <p class="mt-1.5 flex flex-wrap items-center gap-x-1 text-[11px] font-semibold"
               [class.text-emerald-700]="s.delta.tone === 'good'"
               [class.dark:text-emerald-400]="s.delta.tone === 'good'"
               [class.text-rose-600]="s.delta.tone === 'bad'"
               [class.dark:text-rose-400]="s.delta.tone === 'bad'"
               [class.text-muted]="s.delta.tone === 'neutral'">
              @if (s.delta.direction !== 'flat') {
                <be-icon [name]="s.delta.direction === 'up' ? 'trending-up' : 'trending-down'" [size]="13" />
              }
              {{ s.delta.label }}
              <span class="font-medium whitespace-nowrap text-muted">vs last {{ periodDays() }} days</span>
            </p>
          </be-card>
        }
      } @else {
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="card h-[132px] animate-pulse bg-muted/5" aria-hidden="true"></div>
        }
      }
    </section>

    @if (error()) {
      <p class="mt-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
        {{ error() }} <button type="button" class="ml-2 font-semibold underline" (click)="load()">Retry</button>
      </p>
    }

    <div class="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <!-- Today's timeline -->
      <be-card>
        <div class="flex items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-base font-bold text-text">Today's {{ 'booking' | vocab: 'plural' : 'lower' }}</h2>
            @if (summary(); as s) {
              <p class="mt-0.5 text-xs text-muted">
                {{ s.today.completed }} done · {{ s.today.upcoming }} upcoming
                @if (s.today.noShows) { · {{ s.today.noShows }} no-show }
                @if (s.today.cancelled) { · {{ s.today.cancelled }} cancelled }
                · {{ s.today.expectedRevenue | money }} expected
              </p>
            }
          </div>
          <a routerLink="/app/calendar" class="shrink-0 text-xs font-semibold text-primary-ink hover:underline">Open calendar</a>
        </div>

        @if (summary(); as s) {
          @if (s.timeline.length) {
            <ol class="relative mt-5 space-y-1" aria-label="Today's timeline">
              @for (b of s.timeline; track b.id) {
                @if (nowIndex() === $index) {
                  <li class="flex items-center gap-2 py-1" aria-label="Now">
                    <span class="w-12 text-right text-[11px] font-bold text-rose-600 dark:text-rose-400">{{ nowTime() }}</span>
                    <span class="size-2 rounded-full bg-rose-500"></span>
                    <span class="h-px flex-1 bg-rose-500/60"></span>
                  </li>
                }
                <li>
                  <button
                    type="button"
                    class="group flex w-full items-center gap-3 rounded-theme-sm px-1 py-2 text-left transition hover:bg-primary/5"
                    [class.opacity-55]="b.status === 'cancelled'"
                    (click)="open(b)"
                  >
                    <span class="w-12 shrink-0 text-right text-sm font-semibold text-text tabular-nums">{{ b.startAt | zoned: 'time' }}</span>
                    <span class="h-10 w-1 shrink-0 rounded-full" [style.background]="b.staffColor"></span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm font-semibold text-text" [class.line-through]="b.status === 'cancelled'">{{ b.clientName }}</span>
                      <span class="block truncate text-xs text-muted">{{ b.serviceName }} · {{ b.staffName }}</span>
                    </span>
                    <be-status-chip [status]="b.status" />
                  </button>
                </li>
              }
              @if (nowIndex() === s.timeline.length && isToday()) {
                <li class="flex items-center gap-2 py-1" aria-label="Now">
                  <span class="w-12 text-right text-[11px] font-bold text-rose-600 dark:text-rose-400">{{ nowTime() }}</span>
                  <span class="size-2 rounded-full bg-rose-500"></span>
                  <span class="h-px flex-1 bg-rose-500/60"></span>
                </li>
              }
            </ol>
          } @else {
            <div class="mt-6 flex flex-col items-center py-8 text-center">
              <span class="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary-ink"><be-icon name="calendar" [size]="22" /></span>
              <p class="mt-3 text-sm font-semibold text-text">Nothing booked today</p>
              <p class="mt-1 max-w-sm text-xs text-muted">Share your booking link or add a {{ 'booking' | vocab: 'singular' : 'lower' }} yourself.</p>
              <button type="button" beBtn size="sm" variant="secondary" class="mt-4" (click)="newBooking()"><be-icon name="plus" [size]="16" /> New {{ 'booking' | vocab: 'singular' : 'lower' }}</button>
            </div>
          }
        } @else {
          <div class="mt-5 space-y-2" aria-busy="true">
            @for (i of [1, 2, 3, 4, 5]; track i) {
              <div class="h-12 animate-pulse rounded-theme-sm bg-muted/8"></div>
            }
          </div>
        }
      </be-card>

      <div class="grid grid-cols-1 content-start gap-4">
        <!-- Quick actions -->
        <be-card>
          <h2 class="font-display text-base font-bold text-text">Quick actions</h2>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <button type="button" class="quick" (click)="newBooking()"><be-icon name="calendar-plus" [size]="18" /> New {{ 'booking' | vocab: 'singular' : 'lower' }}</button>
            <a routerLink="/app/calendar" class="quick"><be-icon name="calendar" [size]="18" /> Open calendar</a>
            <button type="button" class="quick" (click)="addClient()"><be-icon name="user-plus" [size]="18" /> Add {{ 'client' | vocab: 'singular' : 'lower' }}</button>
            <button type="button" class="quick" (click)="copyLink()"><be-icon name="link" [size]="18" /> Copy booking link</button>
          </div>
        </be-card>

        <!-- Next up -->
        <be-card>
          <div class="flex items-center justify-between">
            <h2 class="font-display text-base font-bold text-text">Next up</h2>
            <a routerLink="/app/bookings" class="text-xs font-semibold text-primary-ink hover:underline">All {{ 'booking' | vocab: 'plural' : 'lower' }}</a>
          </div>
          @if (summary(); as s) {
            <ul class="mt-3 divide-y divide-border">
              @for (b of s.nextUp; track b.id) {
                <li>
                  <button type="button" class="flex w-full items-center gap-3 py-2.5 text-left transition hover:opacity-80" (click)="open(b)">
                    <be-avatar [name]="b.clientName" [color]="b.staffColor" [size]="36" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm font-semibold text-text">{{ b.clientName }}</span>
                      <span class="block truncate text-xs text-muted">{{ b.serviceName }}</span>
                    </span>
                    <span class="shrink-0 text-right text-xs font-semibold text-text">{{ b.startAt | zoned: 'date' }}<br /><span class="font-medium text-muted">{{ b.startAt | zoned: 'time' }}</span></span>
                  </button>
                </li>
              } @empty {
                <li class="py-6 text-center text-xs text-muted">No upcoming {{ 'booking' | vocab: 'plural' : 'lower' }}.</li>
              }
            </ul>
          } @else {
            <div class="mt-3 space-y-2">
              @for (i of [1, 2, 3]; track i) {
                <div class="h-11 animate-pulse rounded-theme-sm bg-muted/8"></div>
              }
            </div>
          }
        </be-card>

        <be-card>
          <be-share-link [url]="tenant.bookingUrl()" [businessName]="tenant.business()?.name ?? ''" />
        </be-card>
      </div>
    </div>
  `,
  styles: `
    .quick {
      display: flex;
      min-height: 72px;
      flex-direction: column;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.5rem;
      border-radius: calc(var(--radius) * 0.6);
      border: 1px solid var(--border);
      padding: 0.75rem;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--text);
      text-align: left;
      transition: border-color 150ms ease, background-color 150ms ease;
    }
    .quick:hover {
      border-color: color-mix(in oklab, var(--primary) 45%, transparent);
      background: color-mix(in oklab, var(--primary) 5%, transparent);
    }
    .quick be-icon {
      color: var(--primary);
    }
  `,
})
export class Overview {
  protected readonly auth = inject(AuthService);
  protected readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly api = inject(DashboardApi);
  private readonly dialogs = inject(DialogService);
  private readonly lookups = inject(DashboardData);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly summary = signal<DashboardSummaryDto | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly periodDays = signal(7);
  /** Ticks every minute for the "now" line and greeting. */
  private readonly now = signal(new Date());

  protected readonly greeting = computed(() => {
    const hour = Math.floor(zonedParts(this.now(), this.tenant.timeZone()).minutes / 60);
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  });
  protected readonly todayLabel = computed(() =>
    new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: this.tenant.timeZone() }).format(this.now()),
  );
  protected readonly isToday = computed(() => this.summary()?.date === zonedParts(this.now(), this.tenant.timeZone()).date);
  protected readonly nowTime = computed(() => zonedParts(this.now(), this.tenant.timeZone()).time);
  /** Index in the timeline where the "now" line goes (-1 when the summary isn't today). */
  protected readonly nowIndex = computed(() => {
    const s = this.summary();
    if (!s || !this.isToday()) return -1;
    const t = this.now().getTime();
    const i = s.timeline.findIndex((b) => new Date(b.startAt).getTime() > t);
    return i === -1 ? s.timeline.length : i;
  });

  protected readonly stats = computed<StatCard[]>(() => {
    const s = this.summary()?.stats;
    if (!s) return [];
    const v = this.theme.vocab();
    return [
      { label: v.bookingPlural, value: String(s.bookings.value), icon: 'calendar', delta: statDelta(s.bookings.value, s.bookings.previous) },
      { label: 'Revenue', value: this.compactMoney(s.revenue.value), title: this.tenant.formatMoney(s.revenue.value), icon: 'trending-up', delta: statDelta(s.revenue.value, s.revenue.previous) },
      { label: 'No-shows', value: String(s.noShows.value), icon: 'user-x', delta: statDelta(s.noShows.value, s.noShows.previous, false) },
      { label: `New ${v.clientPlural.toLowerCase()}`, value: String(s.newClients.value), icon: 'user-plus', delta: statDelta(s.newClients.value, s.newClients.previous) },
    ];
  });

  constructor() {
    // Reload on any booking change (drawer, new booking).
    effect(() => {
      this.lookups.bookingsVersion();
      void this.load();
    });
    const timer = setInterval(() => this.now.set(new Date()), 60_000);
    inject(DestroyRefToken).onDestroy(() => clearInterval(timer));
  }

  /** ₹86.4K style for the stat tile; the full figure is in the tooltip. */
  private compactMoney(amount: number): string {
    if (Math.abs(amount) < 10_000) return this.tenant.formatMoney(amount);
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: this.tenant.currency(), notation: 'compact', maximumFractionDigits: 1 }).format(amount);
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.summary.set(await firstValueFrom(this.api.summary(null, this.periodDays())));
    } catch (err) {
      this.error.set(problemMessage(parseProblem(err)));
    }
  }

  protected open(b: BookingListItemDto): void {
    this.dialogs.drawer<BookingDrawer, BookingDrawerData, boolean>(BookingDrawer, { id: b.id });
  }

  protected newBooking(): void {
    this.dialogs.drawer<NewBookingDialog, NewBookingData, unknown>(NewBookingDialog, {});
  }

  protected addClient(): void {
    const ref = this.dialogs.drawer<ClientDialog, ClientDialogData, { id: string }>(ClientDialog, { client: null, knownTags: [] });
    ref.closed.subscribe((c) => c && this.router.navigate(['/app/clients', c.id]));
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.tenant.bookingUrl());
      this.toast.success('Booking link copied');
    } catch {
      this.toast.info(this.tenant.bookingUrl());
    }
  }
}


