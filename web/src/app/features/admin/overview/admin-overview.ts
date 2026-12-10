import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApi } from '../../../core/api/api';
import { AdminStatsDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { tradeBreakdown } from '../shared/admin-format';
import { AdminBarChart } from '../shared/bar-chart';

interface Tile {
  label: string;
  icon: string;
  value: string;
  hint?: string;
  link?: { path: string; query?: Record<string, string> };
}

/** /admin — platform totals, businesses by trade and the last 30 days. */
@Component({
  selector: 'be-admin-overview',
  imports: [RouterLink, AdminBarChart, Button, Icon, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-page-header title="Overview" eyebrow="Platform" subtitle="Every business on BookEase at a glance.">
      <button type="button" beBtn variant="outline" [loading]="loading() && !!stats()" (click)="load()"><be-icon name="refresh-cw" [size]="16" /> Refresh</button>
    </be-page-header>

    @if (error(); as e) {
      <div class="card mb-6 flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center" role="alert">
        <span class="grid size-10 shrink-0 place-items-center rounded-full bg-rose-500/12 text-rose-600"><be-icon name="alert-circle" /></span>
        <div class="min-w-0 flex-1">
          <p class="font-semibold text-text">Couldn't load platform stats</p>
          <p class="text-sm text-muted">{{ e }}</p>
        </div>
        <button type="button" beBtn variant="outline" (click)="load()">Try again</button>
      </div>
    }

    <!-- Tiles -->
    <section class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Totals">
      @for (t of tiles(); track t.label; let i = $index) {
        <div class="card fade-up relative p-4 sm:p-5" [style.animation-delay.ms]="i * 40">
          <p class="flex items-center gap-2 text-xs font-semibold text-muted"><be-icon [name]="t.icon" [size]="15" /> {{ t.label }}</p>
          @if (stats()) {
            <p class="mt-2 truncate font-display text-2xl font-bold text-text tabular-nums" [attr.title]="t.value">{{ t.value }}</p>
            @if (t.hint) {
              <p class="mt-0.5 truncate text-xs text-muted">{{ t.hint }}</p>
            }
            @if (t.link) {
              <a [routerLink]="t.link.path" [queryParams]="t.link.query" class="absolute inset-0 rounded-theme" [attr.aria-label]="t.label + ': ' + t.value + ' — view'"></a>
            }
          } @else if (error()) {
            <p class="mt-2 font-display text-2xl font-bold text-muted">—</p>
          } @else {
            <div class="mt-2 h-8 w-20 animate-pulse rounded bg-muted/15"></div>
            <div class="mt-1.5 h-3 w-24 animate-pulse rounded bg-muted/10"></div>
          }
        </div>
      }
    </section>

    <div class="grid gap-4 lg:grid-cols-5">
      <!-- Last 30 days -->
      <section class="card p-5 lg:col-span-3" aria-labelledby="ov-30d">
        <h2 id="ov-30d" class="font-display text-lg font-bold">Last 30 days</h2>
        <p class="text-xs text-muted">Daily new businesses and bookings across the platform</p>
        @if (stats(); as s) {
          @if (s.last30Days.length) {
            <div class="mt-5 space-y-6">
              <be-admin-bar-chart label="Bookings" [values]="bookingsSeries()" [dates]="dates()" color="var(--primary)" [height]="132" />
              <be-admin-bar-chart label="New businesses" [values]="signupsSeries()" [dates]="dates()" color="var(--accent)" [height]="72" />
            </div>
          } @else {
            <p class="mt-6 text-sm text-muted">No activity in the last 30 days.</p>
          }
        } @else if (!error()) {
          <div class="mt-5 space-y-6" aria-busy="true" aria-label="Loading chart">
            <div class="h-40 animate-pulse rounded-theme-sm bg-muted/10"></div>
            <div class="h-24 animate-pulse rounded-theme-sm bg-muted/10"></div>
          </div>
        }
      </section>

      <!-- By trade -->
      <section class="card p-5 lg:col-span-2" aria-labelledby="ov-trade">
        <h2 id="ov-trade" class="font-display text-lg font-bold">Businesses by trade</h2>
        @if (stats()) {
          <ul class="mt-4 space-y-1" role="list">
            @for (t of trades(); track t.label) {
              <li>
                <a
                  [routerLink]="['/admin/businesses']"
                  [queryParams]="{ trade: t.id }"
                  class="flex min-h-11 items-center gap-3 rounded-theme-sm px-2 py-1.5 transition hover:bg-primary/5"
                  [attr.aria-label]="t.label + ': ' + t.count + (t.count === 1 ? ' business' : ' businesses')"
                >
                  <span
                    class="grid size-9 shrink-0 place-items-center rounded-xl"
                    [style.background]="'color-mix(in oklab, ' + t.color + ' 16%, transparent)'"
                    [style.color]="'color-mix(in oklab, ' + t.color + ' 75%, var(--text))'"
                  >
                    <be-icon [name]="t.icon" [size]="17" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center justify-between gap-2 text-sm">
                      <span class="truncate font-medium text-text">{{ t.label }}</span>
                      <span class="font-semibold text-text tabular-nums">{{ t.count }} <span class="text-xs font-medium text-muted">{{ t.share }}%</span></span>
                    </span>
                    <span class="mt-1.5 block h-1.5 rounded-full bg-muted/10">
                      <span class="block h-full rounded-full transition-[width] duration-500" [style.width.%]="t.bar" [style.background]="t.color"></span>
                    </span>
                  </span>
                </a>
              </li>
            }
          </ul>
        } @else if (!error()) {
          <div class="mt-4 space-y-3" aria-busy="true" aria-label="Loading trades">
            @for (i of [1, 2, 3, 4, 5, 6]; track i) {
              <div class="h-11 animate-pulse rounded-theme-sm bg-muted/10"></div>
            }
          </div>
        }
      </section>
    </div>
  `,
})
export class AdminOverview {
  private readonly api = inject(AdminApi);

  protected readonly stats = signal<AdminStatsDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly trades = computed(() => tradeBreakdown(this.stats()?.byTrade ?? []));
  protected readonly dates = computed(() => (this.stats()?.last30Days ?? []).map((d) => d.date));
  protected readonly bookingsSeries = computed(() => (this.stats()?.last30Days ?? []).map((d) => d.bookings));
  protected readonly signupsSeries = computed(() => (this.stats()?.last30Days ?? []).map((d) => d.signups));

  protected readonly tiles = computed((): Tile[] => {
    const s = this.stats();
    const n = (v: number | undefined) => (v ?? 0).toLocaleString('en-IN');
    const suspended = s ? s.businesses - s.activeBusinesses : 0;
    const proShare = s && s.businesses ? Math.round((s.proBusinesses / s.businesses) * 100) : 0;
    return [
      { label: 'Businesses', icon: 'building', value: n(s?.businesses), hint: `${n(s?.newBusinesses30d)} new in 30 days`, link: { path: '/admin/businesses' } },
      {
        label: 'Active',
        icon: 'check-circle',
        value: n(s?.activeBusinesses),
        hint: suspended ? `${n(suspended)} suspended` : 'None suspended',
        link: { path: '/admin/businesses', query: { status: suspended ? 'suspended' : 'active' } },
      },
      { label: 'On Pro', icon: 'crown', value: n(s?.proBusinesses), hint: `${proShare}% of businesses`, link: { path: '/admin/businesses', query: { plan: 'pro' } } },
      { label: 'MRR', icon: 'banknote', value: formatMoney(s?.mrr ?? 0, s?.currency || 'INR'), hint: 'From active subscriptions' },
      { label: 'Active subscriptions', icon: 'refresh-cw', value: n(s?.activeSubscriptions), link: { path: '/admin/subscriptions', query: { status: 'active' } } },
      { label: 'New businesses', icon: 'trending-up', value: n(s?.newBusinesses30d), hint: 'Last 30 days' },
      { label: 'Bookings', icon: 'calendar', value: n(s?.bookings30d), hint: 'Last 30 days' },
      { label: 'Clients', icon: 'users', value: n(s?.clients), hint: 'All businesses' },
    ];
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.stats().subscribe({
      next: (s) => {
        this.stats.set(s);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }
}
