import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AnalyticsApi } from '../../../core/api/api';
import { AnalyticsDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService, formatMoney } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { todayInZone } from '../../../core/util/booking-time';
import { StatDelta } from '../../../core/util/stat-delta';
import { Button } from '../../../shared/ui/button';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { Stars } from '../../../shared/ui/stars';
import { UrlState } from '../shared/url-state';
import {
  ANALYTICS_RANGES,
  AnalyticsPreset,
  KpiFormat,
  WEEKDAYS,
  analyticsRange,
  busiestSlot,
  compactMoney,
  dailyChart,
  dayCount,
  formatRate,
  heatLevel,
  heatMax,
  heatmapHours,
  hourLabel,
  hourRangeLabel,
  isPreset,
  kpiDelta,
  normaliseRange,
  rangeLabel,
  sharePct,
  shortDate,
  topSlices,
} from './analytics-math';

interface Kpi {
  label: string;
  icon: string;
  value: string;
  title: string;
  delta: StatDelta;
  /** The previous period's figure, formatted (in the delta's tooltip). */
  previousValue: string;
}

const CHART_HEIGHT = 224;
const CHART_PAD = { top: 12, right: 46, bottom: 26, left: 30 };
const HEAT_FILL = [
  'color-mix(in oklab, var(--muted) 10%, transparent)',
  'color-mix(in oklab, var(--primary) 22%, transparent)',
  'color-mix(in oklab, var(--primary) 45%, transparent)',
  'color-mix(in oklab, var(--primary) 70%, transparent)',
  'var(--primary)',
];

/** /app/analytics — owner-only business performance over a date range, compared with the period before. */
@Component({
  selector: 'be-analytics-page',
  imports: [Button, EmptyState, Icon, PageHeader, Stars, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  styles: `
    .grid-line {
      stroke: var(--border);
      stroke-width: 1;
    }
    .axis {
      fill: var(--muted);
      font-size: 10px;
      font-variant-numeric: tabular-nums;
    }
    .bar {
      fill: color-mix(in oklab, var(--primary) 72%, transparent);
      transition: fill 120ms ease;
    }
    .bar.on {
      fill: var(--primary);
    }
    .slot.on {
      fill: color-mix(in oklab, var(--primary) 8%, transparent);
    }
    .line {
      fill: none;
      stroke: var(--text);
      stroke-opacity: 0.85;
      stroke-width: 2;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
    .area {
      fill: color-mix(in oklab, var(--text) 6%, transparent);
    }
    .dot {
      fill: var(--surface-alt);
      stroke: var(--text);
      stroke-width: 2;
    }
    .swatch-bar {
      background: color-mix(in oklab, var(--primary) 72%, transparent);
    }
    .swatch-line {
      background: var(--text);
      opacity: 0.85;
    }
    .heat {
      display: grid;
      gap: 3px;
      align-items: center;
    }
    .heat-cell {
      height: 1.5rem;
      border-radius: 4px;
    }
    @media (min-width: 640px) {
      .heat-cell {
        height: 1.75rem;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bar,
      .meter {
        transition: none;
      }
    }
  `,
  template: `
    <be-page-header title="Analytics" [subtitle]="subtitle()">
      @if (!forbidden()) {
        <div class="flex flex-wrap gap-1 rounded-theme-sm bg-muted/10 p-1" role="radiogroup" aria-label="Period">
          @for (r of ranges; track r.key) {
            <button
              type="button"
              role="radio"
              class="h-11 rounded-[inherit] px-3 text-xs font-semibold whitespace-nowrap transition sm:h-9"
              [class]="preset() === r.key ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
              [attr.aria-checked]="preset() === r.key"
              [attr.aria-label]="r.label"
              (click)="setPreset(r.key)"
            >
              {{ r.short }}
            </button>
          }
          <button
            type="button"
            role="radio"
            class="h-11 rounded-[inherit] px-3 text-xs font-semibold transition sm:h-9"
            [class]="preset() === 'custom' ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
            [attr.aria-checked]="preset() === 'custom'"
            (click)="preset.set('custom')"
          >
            Custom
          </button>
        </div>
      }
    </be-page-header>

    @if (!forbidden() && preset() === 'custom') {
      <form class="card -mt-2 mb-6 flex flex-wrap items-end gap-3 p-4" (submit)="$event.preventDefault()" aria-label="Custom period">
        <label class="grid gap-1 text-xs font-semibold text-muted" for="an-from">
          From
          <input id="an-from" type="date" class="input !h-11 !w-auto" [value]="from()" [max]="to()" (change)="setCustom(value($event), to())" />
        </label>
        <label class="grid gap-1 text-xs font-semibold text-muted" for="an-to">
          To (inclusive)
          <input id="an-to" type="date" class="input !h-11 !w-auto" [value]="to()" [min]="from()" (change)="setCustom(from(), value($event))" />
        </label>
        <p class="pb-3 text-xs text-muted">Up to a year at a time.</p>
      </form>
    }

    @if (forbidden()) {
      <be-empty-state icon="lock" title="Analytics is for the business owner" message="Ask the owner if you need these numbers. Your calendar, {{ 'booking' | vocab: 'plural' : 'lower' }} and {{ 'client' | vocab: 'plural' : 'lower' }} are still all yours to use." />
    } @else if (error() && !data()) {
      <div class="rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
        {{ error() }} <button type="button" class="ml-2 min-h-11 font-semibold underline" (click)="reload()">Retry</button>
      </div>
    } @else if (data(); as d) {
      @if (error()) {
        <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
          {{ error() }} <button type="button" class="ml-2 font-semibold underline" (click)="reload()">Retry</button>
        </p>
      }
      <div class="transition-opacity" [class.opacity-60]="loading()" [attr.aria-busy]="loading()">
        @if (d.totals.bookings === 0) {
          <be-empty-state
            icon="bar-chart"
            [title]="'No ' + vocab().bookingPlural.toLowerCase() + ' in this period'"
            [message]="'Nothing was booked in ' + periodLabel() + '. Pick a longer period, or share your booking link to fill the calendar.'"
          >
            @if (preset() !== 'last90') {
              <button type="button" beBtn variant="secondary" (click)="setPreset('last90')"><be-icon name="calendar" [size]="16" /> Show last 90 days</button>
            }
          </be-empty-state>
        } @else {
          <!-- KPIs -->
          <section class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-labelledby="an-kpi-h">
            <h2 id="an-kpi-h" class="sr-only">Totals for {{ periodLabel() }}</h2>
            @for (k of kpis(); track k.label; let i = $index) {
              <div class="card fade-up p-4 sm:p-5" [style.animation-delay.ms]="i * 30">
                <div class="flex items-start justify-between gap-2">
                  <p class="text-xs font-medium text-muted">{{ k.label }}</p>
                  <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-ink"><be-icon [name]="k.icon" [size]="16" /></span>
                </div>
                <p class="mt-3 font-display text-[clamp(1.25rem,2.4vw,1.75rem)] leading-tight font-bold break-words text-text tabular-nums" [attr.title]="k.title">
                  {{ k.value }}
                </p>
                <p
                  class="mt-1.5 flex flex-wrap items-center gap-x-1 text-[11px] font-semibold"
                  [class.text-emerald-600]="k.delta.tone === 'good'"
                  [class.dark:text-emerald-400]="k.delta.tone === 'good'"
                  [class.text-rose-600]="k.delta.tone === 'bad'"
                  [class.dark:text-rose-400]="k.delta.tone === 'bad'"
                  [class.text-muted]="k.delta.tone === 'neutral'"
                  [attr.title]="'Previous period (' + previousRange() + '): ' + k.previousValue"
                >
                  @if (k.delta.direction !== 'flat') {
                    <be-icon [name]="k.delta.direction === 'up' ? 'trending-up' : 'trending-down'" [size]="13" />
                  }
                  {{ k.delta.label }}
                  <span class="font-medium whitespace-nowrap text-muted">vs {{ previousLabel() }}</span>
                </p>
              </div>
            }
          </section>

          <!-- Daily chart -->
          <section class="card mt-6 p-4 sm:p-6" aria-labelledby="an-daily-h">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="an-daily-h" class="font-display text-base font-bold text-text">Day by day</h2>
                <p class="mt-0.5 min-h-5 text-xs text-muted">
                  @if (hoveredDay(); as h) {
                    <span class="font-semibold text-text">{{ dayName(h.date) }}</span> · {{ h.bookings }}
                    {{ h.bookings === 1 ? vocab().booking.toLowerCase() : vocab().bookingPlural.toLowerCase() }} · {{ money(h.bookedValue) }} booked ·
                    {{ money(h.collected) }} collected
                  } @else {
                    {{ d.totals.bookings }} {{ vocab().bookingPlural.toLowerCase() }} · {{ money(d.totals.collected) }} collected
                  }
                </p>
              </div>
              <div class="flex items-center gap-4 text-xs text-muted" aria-hidden="true">
                <span class="flex items-center gap-1.5"><span class="swatch-bar size-2.5 rounded-sm"></span> {{ vocab().bookingPlural }}</span>
                <span class="flex items-center gap-1.5"><span class="swatch-line h-0.5 w-4 rounded-full"></span> Collected</span>
              </div>
            </div>

            <div #chartBox class="mt-4 w-full" (mouseleave)="hover.set(null)">
              @if (chart(); as g) {
                <svg
                  class="block w-full overflow-visible"
                  [attr.viewBox]="'0 0 ' + g.width + ' ' + g.height"
                  [attr.height]="g.height"
                  role="img"
                  [attr.aria-label]="'Daily ' + vocab().bookingPlural.toLowerCase() + ' and money collected, ' + periodLabel() + '. Figures are in the table that follows.'"
                >
                  @for (y of g.gridY; track $index) {
                    <line class="grid-line" [attr.x1]="g.plot.x" [attr.x2]="g.plot.x + g.plot.width" [attr.y1]="y" [attr.y2]="y" />
                    <text class="axis" [attr.x]="g.plot.x - 6" [attr.y]="y + 3" text-anchor="end">{{ g.bookingsAxis.ticks[$index] }}</text>
                    @if (g.linePath) {
                      <text class="axis" [attr.x]="g.plot.x + g.plot.width + 6" [attr.y]="y + 3" text-anchor="start">{{ axisMoney(g.moneyAxis.ticks[$index]) }}</text>
                    }
                  }
                  @for (b of g.bars; track b.date) {
                    <rect class="slot" [class.on]="hover() === b.index" [attr.x]="b.slotX" [attr.y]="g.plot.y" [attr.width]="b.slotWidth" [attr.height]="g.plot.height" fill="transparent" />
                    <rect class="bar" [class.on]="hover() === b.index" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.width" [attr.height]="b.height" rx="2" />
                    @if (b.showLabel) {
                      <text class="axis" [attr.x]="b.cx" [attr.y]="g.height - 8" text-anchor="middle">{{ tick(b.date) }}</text>
                    }
                  }
                  @if (g.areaPath) {
                    <path class="area" [attr.d]="g.areaPath" />
                    <path class="line" [attr.d]="g.linePath" />
                  }
                  @if (hover() !== null && g.linePath) {
                    @let hb = g.bars[hover()!];
                    @if (hb) {
                      <circle class="dot" [attr.cx]="hb.cx" [attr.cy]="hb.lineY" r="4" />
                    }
                  }
                  <!-- Hit areas on top so hovering anywhere in a day's column shows it -->
                  @for (b of g.bars; track b.date) {
                    <rect [attr.x]="b.slotX" [attr.y]="g.plot.y" [attr.width]="b.slotWidth" [attr.height]="g.plot.height" fill="transparent" (mouseenter)="hover.set(b.index)">
                      <title>{{ dayTitle(b.index) }}</title>
                    </rect>
                  }
                </svg>
              } @else {
                <div class="animate-pulse rounded-theme-sm bg-muted/8" [style.height.px]="chartHeight"></div>
              }
            </div>

            <div class="sr-only"><table>
              <caption>Day by day, {{ periodLabel() }}</caption>
              <thead>
                <tr><th scope="col">Day</th><th scope="col">{{ vocab().bookingPlural }}</th><th scope="col">Booked value</th><th scope="col">Collected</th></tr>
              </thead>
              <tbody>
                @for (day of d.days; track day.date) {
                  <tr><th scope="row">{{ dayName(day.date) }}</th><td>{{ day.bookings }}</td><td>{{ money(day.bookedValue) }}</td><td>{{ money(day.collected) }}</td></tr>
                }
              </tbody>
            </table></div>
          </section>

          <div class="mt-6 grid gap-4 lg:grid-cols-2">
            <!-- Top services -->
            <section class="card p-4 sm:p-6" aria-labelledby="an-svc-h">
              <h2 id="an-svc-h" class="font-display text-base font-bold text-text">Top {{ vocab().servicePlural.toLowerCase() }}</h2>
              <p class="mt-0.5 text-xs text-muted">By booked value</p>
              <ul class="mt-4 space-y-3.5">
                @for (s of services(); track s.id ?? s.name) {
                  <li>
                    <div class="mb-1 flex items-baseline justify-between gap-3 text-sm">
                      <span class="min-w-0 truncate font-medium text-text">{{ s.name }}</span>
                      <span class="shrink-0 font-semibold text-text tabular-nums" [attr.title]="money(s.bookedValue)">
                        {{ short(s.bookedValue) }} <span class="text-xs font-medium text-muted">· {{ s.bookings }}</span>
                      </span>
                    </div>
                    <div class="h-2 rounded-full bg-muted/10" aria-hidden="true">
                      <div class="meter h-full rounded-full bg-primary transition-[width] duration-500" [style.width.%]="s.pct"></div>
                    </div>
                  </li>
                } @empty {
                  <li class="text-sm text-muted">Nothing booked yet.</li>
                }
              </ul>
            </section>

            <!-- Top staff -->
            <section class="card p-4 sm:p-6" aria-labelledby="an-staff-h">
              <h2 id="an-staff-h" class="font-display text-base font-bold text-text">Top {{ vocab().staffPlural.toLowerCase() }}</h2>
              <p class="mt-0.5 text-xs text-muted">By booked value</p>
              <ul class="mt-4 space-y-3.5">
                @for (s of staff(); track s.id ?? s.name) {
                  <li>
                    <div class="mb-1 flex items-baseline justify-between gap-3 text-sm">
                      <span class="flex min-w-0 items-center gap-2 font-medium text-text">
                        <span class="size-2.5 shrink-0 rounded-full" [style.background]="s.color || 'var(--primary)'" aria-hidden="true"></span>
                        <span class="truncate">{{ s.name }}</span>
                      </span>
                      <span class="shrink-0 font-semibold text-text tabular-nums" [attr.title]="money(s.bookedValue)">
                        {{ short(s.bookedValue) }} <span class="text-xs font-medium text-muted">· {{ s.bookings }}</span>
                      </span>
                    </div>
                    <div class="h-2 rounded-full bg-muted/10" aria-hidden="true">
                      <div class="meter h-full rounded-full transition-[width] duration-500" [style.width.%]="s.pct" [style.background]="s.color || 'var(--primary)'"></div>
                    </div>
                  </li>
                } @empty {
                  <li class="text-sm text-muted">Nothing booked yet.</li>
                }
              </ul>
            </section>
          </div>

          <div class="mt-6 grid gap-4 lg:grid-cols-3">
            <!-- Heatmap -->
            <section class="card p-4 sm:p-6 lg:col-span-2" aria-labelledby="an-heat-h">
              <h2 id="an-heat-h" class="font-display text-base font-bold text-text">Busiest times</h2>
              <p class="mt-0.5 text-xs text-muted">
                @if (busiest(); as b) {
                  Peak: {{ weekdays[b.weekday] }}s, {{ hourRange(b.hour) }} · {{ b.count }} {{ b.count === 1 ? vocab().booking.toLowerCase() : vocab().bookingPlural.toLowerCase() }}
                } @else {
                  {{ vocab().bookingPlural }} by weekday and start time
                }
              </p>
              <div class="heat mt-4" [style.grid-template-columns]="'2.25rem repeat(' + hours().length + ', minmax(0, 1fr))'" aria-hidden="true">
                @for (row of heatRows(); track row.weekday) {
                  <span class="pr-1 text-[11px] font-medium text-muted">{{ row.short }}</span>
                  @for (c of row.cells; track c.hour) {
                    <span class="heat-cell" [style.background]="c.fill" [attr.title]="row.name + ' ' + hourRange(c.hour) + ': ' + c.count"></span>
                  }
                }
                <span></span>
                @for (h of hours(); track h; let i = $index) {
                  <span class="overflow-visible pt-1 text-[10px] whitespace-nowrap text-muted">{{ i % hourLabelEvery() === 0 ? hourText(h) : '' }}</span>
                }
              </div>
              <div class="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-muted" aria-hidden="true">
                Fewer
                @for (f of heatFill; track $index) {
                  <span class="size-3 rounded-[3px]" [style.background]="f"></span>
                }
                More
              </div>
              <div class="sr-only"><table>
                <caption>{{ vocab().bookingPlural }} by weekday and start hour, {{ periodLabel() }}</caption>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    @for (h of hours(); track h) {
                      <th scope="col">{{ hourRange(h) }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of heatRows(); track row.weekday) {
                    <tr>
                      <th scope="row">{{ row.name }}</th>
                      @for (c of row.cells; track c.hour) {
                        <td>{{ c.count }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table></div>
            </section>

            <div class="grid content-start gap-4">
              <!-- Online vs manual -->
              <section class="card p-4 sm:p-6" aria-labelledby="an-src-h">
                <h2 id="an-src-h" class="font-display text-base font-bold text-text">How they booked</h2>
                <div class="mt-4 flex h-3 overflow-hidden rounded-full bg-muted/10" aria-hidden="true">
                  <span class="h-full bg-primary" [style.width.%]="onlinePct()"></span>
                  <span class="h-full bg-muted/40" [style.width.%]="d.manualBookings ? 100 - onlinePct() : 0"></span>
                </div>
                <dl class="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt class="flex items-center gap-1.5 text-xs text-muted"><span class="size-2.5 rounded-full bg-primary" aria-hidden="true"></span> Online</dt>
                    <dd class="mt-0.5 font-display text-xl font-bold text-text tabular-nums">{{ onlinePct() }}%</dd>
                    <dd class="text-xs text-muted">{{ d.onlineBookings }} from your booking page</dd>
                  </div>
                  <div>
                    <dt class="flex items-center gap-1.5 text-xs text-muted"><span class="size-2.5 rounded-full bg-muted/40" aria-hidden="true"></span> Added by you</dt>
                    <dd class="mt-0.5 font-display text-xl font-bold text-text tabular-nums">{{ d.manualBookings ? 100 - onlinePct() : 0 }}%</dd>
                    <dd class="text-xs text-muted">{{ d.manualBookings }} by phone, walk-in or the team</dd>
                  </div>
                </dl>
              </section>

              <!-- Rating -->
              <section class="card p-4 sm:p-6" aria-labelledby="an-rating-h">
                <h2 id="an-rating-h" class="font-display text-base font-bold text-text">Rating</h2>
                @if (d.rating.count > 0) {
                  <div class="mt-3 flex items-center gap-3">
                    <span class="font-display text-3xl font-bold text-text tabular-nums">{{ ratingText() }}</span>
                    <be-stars [rating]="d.rating.average" [size]="20" />
                  </div>
                  <p class="mt-1 text-xs text-muted">From {{ d.rating.count }} {{ d.rating.count === 1 ? 'review' : 'reviews' }} in this period</p>
                } @else {
                  <p class="mt-2 text-sm text-muted">No reviews in this period.</p>
                }
              </section>
            </div>
          </div>
        }
      </div>
    } @else {
      <!-- First load -->
      <div aria-busy="true" aria-label="Loading analytics">
        <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          @for (i of [1, 2, 3, 4, 5, 6, 7, 8]; track i) {
            <div class="card h-[124px] animate-pulse bg-muted/5"></div>
          }
        </div>
        <div class="card mt-6 h-72 animate-pulse bg-muted/5"></div>
        <div class="mt-6 grid gap-4 lg:grid-cols-2">
          <div class="card h-64 animate-pulse bg-muted/5"></div>
          <div class="card h-64 animate-pulse bg-muted/5"></div>
        </div>
      </div>
    }
  `,
})
export class AnalyticsPage {
  private readonly api = inject(AnalyticsApi);
  private readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly url = inject(UrlState);

  protected readonly ranges = ANALYTICS_RANGES;
  protected readonly weekdays = WEEKDAYS;
  protected readonly heatFill = HEAT_FILL;
  protected readonly chartHeight = CHART_HEIGHT;
  protected readonly vocab = this.theme.vocab;

  private readonly today = todayInZone(this.tenant.timeZone());
  protected readonly preset = signal<AnalyticsPreset | 'custom'>('last30');
  protected readonly from = signal(analyticsRange('last30', this.today).from);
  protected readonly to = signal(this.today);
  private readonly reloadTick = signal(0);

  protected readonly data = signal<AnalyticsDto | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly forbidden = signal(false);

  private readonly chartBox = viewChild<ElementRef<HTMLElement>>('chartBox');
  private readonly chartWidth = signal(0);
  protected readonly hover = signal<number | null>(null);

  private readonly currency = computed(() => this.data()?.currency ?? this.tenant.currency());

  protected readonly periodLabel = computed(() => rangeLabel(this.from(), this.to()));
  protected readonly subtitle = computed(() => {
    if (this.forbidden()) return '';
    const d = this.data();
    const base = this.periodLabel();
    return d && d.from === this.from() && d.to === this.to() ? `${base} · compared with ${rangeLabel(d.previousFrom, d.previousTo)}` : base;
  });
  protected readonly previousRange = computed(() => {
    const d = this.data();
    return d ? rangeLabel(d.previousFrom, d.previousTo) : '';
  });
  /** "previous 30 days" — the API compares with the same number of days just before. */
  protected readonly previousLabel = computed(() => {
    const d = this.data();
    if (!d) return 'previous period';
    const n = dayCount(d.from, d.to);
    return n === 1 ? 'previous day' : `previous ${n} days`;
  });

  protected readonly kpis = computed<Kpi[]>(() => {
    const d = this.data();
    if (!d) return [];
    const t = d.totals;
    const p = d.previous;
    const v = this.vocab();
    const row = (label: string, icon: string, format: KpiFormat, value: number, previous: number, higherIsBetter = true): Kpi => ({
      label,
      icon,
      value: this.fmt(format, value),
      title: format === 'money' ? this.money(value) : this.fmt(format, value),
      delta: kpiDelta(format, value, previous, higherIsBetter),
      previousValue: format === 'money' ? this.money(previous) : this.fmt(format, previous),
    });
    return [
      row(v.bookingPlural, 'calendar', 'count', t.bookings, p.bookings),
      row('Booked value', 'trending-up', 'money', t.bookedValue, p.bookedValue),
      row('Collected', 'wallet', 'money', t.collected, p.collected),
      row(`Average ${v.booking.toLowerCase()}`, 'receipt', 'money', t.averageValue, p.averageValue),
      row(`New ${v.clientPlural.toLowerCase()}`, 'user-plus', 'count', t.newClients, p.newClients),
      row(`Returning ${v.clientPlural.toLowerCase()}`, 'users', 'count', t.returningClients, p.returningClients),
      row('Cancellation rate', 'calendar-x', 'rate', t.cancellationRate, p.cancellationRate, false),
      row('No-show rate', 'user-x', 'rate', t.noShowRate, p.noShowRate, false),
    ];
  });

  protected readonly chart = computed(() => {
    const d = this.data();
    const width = this.chartWidth();
    if (!d || width <= 0) return null;
    const narrow = width < 420;
    const pad = narrow ? { ...CHART_PAD, right: 40, left: 26 } : CHART_PAD;
    return dailyChart(d.days, width, CHART_HEIGHT, pad);
  });

  protected readonly hoveredDay = computed(() => {
    const i = this.hover();
    return i === null ? null : (this.data()?.days[i] ?? null);
  });

  protected readonly services = computed(() => topSlices(this.data()?.byService ?? [], 5));
  protected readonly staff = computed(() => topSlices(this.data()?.byStaff ?? [], 6));
  protected readonly onlinePct = computed(() => {
    const d = this.data();
    return d ? sharePct(d.onlineBookings, d.onlineBookings + d.manualBookings) : 0;
  });
  protected readonly ratingText = computed(() => (Math.round((this.data()?.rating.average ?? 0) * 10) / 10).toFixed(1));

  protected readonly hours = computed(() => heatmapHours(this.data()?.heatmap ?? []));
  protected readonly hourLabelEvery = computed(() => (this.hours().length > 10 ? 3 : 2));
  protected readonly busiest = computed(() => busiestSlot(this.data()?.heatmap ?? []));
  protected readonly heatRows = computed(() => {
    const heatmap = this.data()?.heatmap ?? [];
    const max = heatMax(heatmap);
    const hours = this.hours();
    return WEEKDAYS.map((name, weekday) => ({
      weekday,
      name,
      short: name.slice(0, 3),
      cells: hours.map((hour) => {
        const count = heatmap[weekday]?.[hour] ?? 0;
        return { hour, count, fill: HEAT_FILL[heatLevel(count, max)] };
      }),
    }));
  });

  constructor() {
    const q = inject(ActivatedRoute).snapshot.queryParamMap;
    const range = q.get('range');
    const custom = range === 'custom' ? normaliseRange(q.get('from'), q.get('to')) : null;
    if (custom) {
      this.preset.set('custom');
      this.from.set(custom.from);
      this.to.set(custom.to);
    } else if (isPreset(range)) {
      this.setPreset(range);
    }

    effect((onCleanup) => {
      const from = this.from();
      const to = this.to();
      this.reloadTick();
      untracked(() => {
        const p = this.preset();
        this.url.replace({ range: p === 'last30' ? null : p, from: p === 'custom' ? from : null, to: p === 'custom' ? to : null });
        this.loading.set(true);
        this.hover.set(null);
      });
      const sub = this.api.get(from, to).subscribe({
        next: (d) => {
          this.data.set(d);
          this.error.set(null);
          this.forbidden.set(false);
          this.loading.set(false);
        },
        error: (err) => {
          const p = parseProblem(err);
          this.forbidden.set(p.status === 403);
          this.error.set(p.status === 403 ? null : problemMessage(p));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    // Size the SVG to its container so text stays crisp and the chart fits a 375px screen.
    effect((onCleanup) => {
      const el = this.chartBox()?.nativeElement;
      if (!el) return;
      this.chartWidth.set(Math.round(el.clientWidth));
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver((entries) => {
        const w = Math.round(entries[0]?.contentRect.width ?? 0);
        if (w > 0 && w !== this.chartWidth()) this.chartWidth.set(w);
      });
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    });
  }

  protected setPreset(p: AnalyticsPreset): void {
    const r = analyticsRange(p, this.today);
    this.preset.set(p);
    this.from.set(r.from);
    this.to.set(r.to);
  }

  protected setCustom(from: string, to: string): void {
    const r = normaliseRange(from, to);
    if (!r) return;
    this.preset.set('custom');
    this.from.set(r.from);
    this.to.set(r.to);
  }

  protected reload(): void {
    this.reloadTick.update((n) => n + 1);
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected money(amount: number): string {
    return formatMoney(Math.round(amount * 100) / 100, this.currency());
  }

  protected short(amount: number): string {
    return compactMoney(amount, this.currency());
  }

  protected axisMoney(amount: number): string {
    return compactMoney(amount, this.currency(), 1000);
  }

  private fmt(format: KpiFormat, value: number): string {
    if (format === 'money') return compactMoney(value, this.currency());
    if (format === 'rate') return formatRate(value);
    return value.toLocaleString('en-IN');
  }

  protected tick(iso: string): string {
    return shortDate(iso);
  }

  protected dayName(iso: string): string {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  }

  protected dayTitle(i: number): string {
    const day = this.data()?.days[i];
    if (!day) return '';
    const v = this.vocab();
    return `${this.dayName(day.date)}: ${day.bookings} ${day.bookings === 1 ? v.booking.toLowerCase() : v.bookingPlural.toLowerCase()}, ${this.money(day.collected)} collected`;
  }

  protected hourText(h: number): string {
    return hourLabel(h);
  }

  protected hourRange(h: number): string {
    return hourRangeLabel(h);
  }
}
