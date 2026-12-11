import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, distinctUntilChanged, skip } from 'rxjs';
import { PaymentsApi } from '../../../core/api/api';
import { BookingDueDto, PaymentListItemDto, PaymentMethod, PaymentPage, PaymentProviderType, PaymentStatus, PaymentsSummaryDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { TenantService } from '../../../core/tenant/tenant.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { todayInZone } from '../../../core/util/booking-time';
import { rangeToInstants } from '../../../core/util/date-range';
import {
  METHOD_META,
  PAYMENT_RANGES,
  PAYMENT_STATUS,
  PROVIDER_LABEL,
  PaymentRangePreset,
  paymentRange,
  shareOf,
  shiftDate,
} from '../../../core/util/payments';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { BookingDrawer, BookingDrawerData } from '../bookings/booking-drawer';
import { DashboardData } from '../shared/dashboard-data';
import { UrlState } from '../shared/url-state';
import { ZonedPipe } from '../shared/zoned.pipe';
import { PaymentActions } from './payment-actions';
import { isPackageSale, paymentBookingId, paymentItemLabel, refundableAmount } from './payment-row';

const PAGE_SIZE = 25;
const TX_STATUSES: PaymentStatus[] = ['succeeded', 'pending', 'refunded', 'failed'];
const METHODS: PaymentMethod[] = ['cash', 'upi', 'card', 'netbanking', 'wallet', 'other'];
const PROVIDERS: PaymentProviderType[] = ['cash', 'upiManual', 'razorpay'];
/** Bar colours for the method breakdown (theme primary first, then fixed accents). */
const BAR_COLORS = ['var(--primary)', '#10b981', '#f59e0b', '#6366f1', '#ec4899', '#64748b'];

/** /app/payments — money in, refunds, balances to collect and the transaction log. */
@Component({
  selector: 'be-payments-page',
  imports: [FormsModule, Button, Chip, EmptyState, Icon, MoneyPipe, PageHeader, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <be-page-header title="Payments" [subtitle]="rangeLabel()">
      <div class="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
        <div class="flex w-full gap-1 rounded-theme-sm bg-muted/10 p-1 sm:w-auto" role="radiogroup" aria-label="Period">
          @for (r of ranges; track r.key) {
            <button
              type="button"
              role="radio"
              class="h-11 flex-1 rounded-[inherit] px-1.5 text-xs font-semibold whitespace-nowrap transition sm:h-9 sm:flex-none sm:px-3"
              [class]="preset() === r.key ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
              [attr.aria-checked]="preset() === r.key"
              (click)="setPreset(r.key)"
            >
              {{ r.label }}
            </button>
          }
          <button
            type="button"
            role="radio"
            class="h-9 rounded-[inherit] px-3 text-xs font-semibold transition"
            [class]="preset() === 'custom' ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
            [attr.aria-checked]="preset() === 'custom'"
            (click)="preset.set('custom')"
          >
            Custom
          </button>
        </div>
        @if (preset() === 'custom') {
          <input type="date" class="input !h-10 !w-auto" [ngModel]="from()" (ngModelChange)="setCustom($event, to())" aria-label="From" />
          <span class="text-xs text-muted">to</span>
          <input type="date" class="input !h-10 !w-auto" [ngModel]="to()" (ngModelChange)="setCustom(from(), $event)" aria-label="To (inclusive)" />
        }
      </div>
    </be-page-header>

    @if (error()) {
      <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
    }

    <!-- Stats -->
    <section class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Totals">
      @for (s of stats(); track s.label) {
        <div class="card p-4 sm:p-5">
          <p class="flex items-center gap-2 text-xs font-semibold text-muted"><be-icon [name]="s.icon" [size]="15" /> {{ s.label }}</p>
          @if (summary()) {
            <p class="mt-2 font-display text-2xl font-bold tabular-nums" [class.text-rose-600]="s.negative && s.value > 0">
              {{ s.money ? (s.value | money: currency()) : s.value }}
            </p>
          } @else {
            <div class="mt-2 h-8 w-24 animate-pulse rounded bg-muted/15"></div>
          }
        </div>
      }
    </section>

    <div class="mb-6 grid gap-4 lg:grid-cols-5">
      <!-- Method breakdown -->
      <section class="card p-5 lg:col-span-2" aria-labelledby="mb-h">
        <h2 id="mb-h" class="font-display text-lg font-bold">By method</h2>
        @if (breakdown().length) {
          <div class="mt-4 flex h-3 overflow-hidden rounded-full bg-muted/10" aria-hidden="true">
            @for (m of breakdown(); track m.method; let i = $index) {
              <span class="h-full" [style.width.%]="m.share" [style.background]="colors[i % colors.length]"></span>
            }
          </div>
          <ul class="mt-4 space-y-3">
            @for (m of breakdown(); track m.method; let i = $index) {
              <li>
                <div class="mb-1 flex items-center justify-between gap-3 text-sm">
                  <span class="flex items-center gap-2 font-medium">
                    <span class="size-2.5 rounded-full" [style.background]="colors[i % colors.length]"></span>
                    {{ meta[m.method].short }}
                    <span class="text-xs text-muted">· {{ m.count }}</span>
                  </span>
                  <span class="font-semibold tabular-nums">{{ m.amount | money: currency() }} <span class="text-xs font-medium text-muted">{{ m.share }}%</span></span>
                </div>
                <div class="h-1.5 rounded-full bg-muted/10">
                  <div class="h-full rounded-full transition-[width] duration-500" [style.width.%]="m.pct" [style.background]="colors[i % colors.length]"></div>
                </div>
              </li>
            }
          </ul>
        } @else if (summary()) {
          <p class="mt-4 text-sm text-muted">No payments in this period yet.</p>
        } @else {
          <div class="mt-4 h-32 animate-pulse rounded-theme bg-muted/10"></div>
        }
      </section>

      <!-- Daily cash summary -->
      <section class="card overflow-hidden lg:col-span-3" aria-labelledby="ds-h">
        <h2 id="ds-h" class="px-5 pt-5 font-display text-lg font-bold">Daily summary</h2>
        <div class="mt-3 max-h-80 overflow-auto">
          <table class="w-full text-sm">
            <thead class="sticky top-0 bg-surface-alt text-xs text-muted">
              <tr class="border-b border-border">
                <th class="px-5 py-2 text-left font-semibold">Day</th>
                <th class="px-3 py-2 text-right font-semibold">Cash</th>
                <th class="px-3 py-2 text-right font-semibold">UPI</th>
                <th class="px-3 py-2 text-right font-semibold">Online</th>
                <th class="px-3 py-2 text-right font-semibold">Refunds</th>
                <th class="px-5 py-2 text-right font-semibold">Net</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              @for (d of daily(); track d.date) {
                <tr class="border-b border-border/60 last:border-0" [class.text-muted]="d.net === 0">
                  <td class="px-5 py-2 font-medium whitespace-nowrap">{{ dayLabel(d.date) }}</td>
                  <td class="px-3 py-2 text-right">{{ d.cash ? (d.cash | money: currency()) : '–' }}</td>
                  <td class="px-3 py-2 text-right">{{ d.upi ? (d.upi | money: currency()) : '–' }}</td>
                  <td class="px-3 py-2 text-right">{{ d.online ? (d.online | money: currency()) : '–' }}</td>
                  <td class="px-3 py-2 text-right" [class.text-rose-600]="d.refunds > 0">{{ d.refunds ? '−' + (d.refunds | money: currency()) : '–' }}</td>
                  <td class="px-5 py-2 text-right font-semibold">{{ d.net | money: currency() }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <div class="mb-6 grid gap-4 lg:grid-cols-2">
      <!-- To collect -->
      <section class="card overflow-hidden" aria-labelledby="tc-h">
        <div class="flex items-center justify-between gap-3 px-5 pt-5">
          <h2 id="tc-h" class="font-display text-lg font-bold">To collect</h2>
          @if (summary(); as s) {
            <be-chip [tone]="s.toCollectAmount > 0 ? 'warning' : 'success'">{{ s.toCollectAmount | money: currency() }}</be-chip>
          }
        </div>
        <p class="px-5 text-xs text-muted">Pay-at-venue balances up to today</p>
        @if (summary()?.toCollect?.length) {
          <ul class="mt-3 max-h-96 divide-y divide-border overflow-auto border-t border-border">
            @for (d of summary()!.toCollect; track d.bookingId) {
              <li class="flex items-center gap-3 px-5 py-3">
                <button type="button" class="min-w-0 flex-1 text-left" (click)="openBooking(d.bookingId)">
                  <p class="truncate text-sm font-semibold hover:text-primary-ink">{{ d.clientName }} <span class="font-normal text-muted">· {{ d.serviceName }}</span></p>
                  <p class="text-xs text-muted">{{ d.startAt | zoned: 'dateTime' }} · {{ d.ref }}@if (d.paid > 0) { · {{ d.paid | money: currency() }} paid }</p>
                </button>
                <span class="text-sm font-bold tabular-nums">{{ d.due | money: currency() }}</span>
                <button type="button" beBtn size="sm" variant="outline" (click)="markPaid(d)"><be-icon name="banknote" [size]="15" /> Mark paid</button>
              </li>
            }
          </ul>
        } @else if (summary()) {
          <div class="p-5"><be-empty-state icon="check-circle" title="All settled" message="Nothing left to collect." /></div>
        }
      </section>

      <!-- Awaiting UPI confirmation -->
      <section class="card overflow-hidden" aria-labelledby="aw-h">
        <div class="flex items-center justify-between gap-3 px-5 pt-5">
          <h2 id="aw-h" class="font-display text-lg font-bold">UPI to confirm</h2>
          @if (summary()?.awaitingConfirmation?.length) {
            <be-chip tone="warning">{{ summary()!.awaitingConfirmation.length }}</be-chip>
          }
        </div>
        <p class="px-5 text-xs text-muted">Paid straight to your UPI ID — confirm once the money shows in your bank</p>
        @if (summary()?.awaitingConfirmation?.length) {
          <ul class="mt-3 max-h-96 divide-y divide-border overflow-auto border-t border-border">
            @for (p of summary()!.awaitingConfirmation; track p.id) {
              <li class="flex items-center gap-3 px-5 py-3">
                <button type="button" class="min-w-0 flex-1 text-left" (click)="openBooking(bookingIdOf(p))">
                  <p class="truncate text-sm font-semibold hover:text-primary-ink">{{ p.clientName }} <span class="font-normal text-muted">· {{ p.bookingRef ?? itemLabel(p) }}</span></p>
                  <p class="text-xs text-muted">
                    {{ p.createdAt | zoned: 'dateTime' }}
                    @if (p.reference) { · UTR <span class="font-mono">{{ p.reference }}</span> } @else { · no UTR yet }
                  </p>
                </button>
                <span class="text-sm font-bold tabular-nums">{{ p.amount | money: currency() }}</span>
                <button type="button" beBtn size="sm" (click)="confirmUpi(p)"><be-icon name="check" [size]="15" /> Confirm</button>
              </li>
            }
          </ul>
        } @else if (summary()) {
          <div class="p-5"><be-empty-state icon="smartphone" title="Nothing waiting" message="Direct UPI payments appear here for you to confirm." /></div>
        }
      </section>
    </div>

    <!-- Transactions -->
    <section class="card overflow-hidden" aria-labelledby="tx-h">
      <div class="grid gap-3 border-b border-border p-4 sm:p-5">
        <div class="flex flex-wrap items-center gap-2">
          <h2 id="tx-h" class="mr-auto font-display text-lg font-bold">Transactions</h2>
          <div class="relative min-w-[220px] flex-1 sm:flex-none">
            <be-icon name="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input class="input !h-10 !pl-10" type="search" [ngModel]="searchText()" (ngModelChange)="searchText.set($event)" placeholder="Ref, name, phone, UTR, gateway id" aria-label="Search transactions" />
          </div>
          <select class="input !h-10 !w-auto" [ngModel]="method() ?? ''" (ngModelChange)="method.set($event || null); txPage.set(1)" aria-label="Method">
            <option value="">All methods</option>
            @for (m of methods; track m) {
              <option [value]="m">{{ meta[m].short }}</option>
            }
          </select>
          <select class="input !h-10 !w-auto" [ngModel]="provider() ?? ''" (ngModelChange)="provider.set($event || null); txPage.set(1)" aria-label="Channel">
            <option value="">All channels</option>
            @for (p of providers; track p) {
              <option [value]="p">{{ providerLabel[p] }}</option>
            }
          </select>
        </div>
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Status">
          @for (s of txStatuses; track s) {
            @let on = statuses().includes(s);
            <button
              type="button"
              class="h-8 rounded-full border px-3 text-xs font-semibold transition"
              [class]="on ? 'border-primary bg-primary/10 text-primary-ink' : 'border-border text-muted hover:text-text'"
              [attr.aria-pressed]="on"
              (click)="toggleStatus(s)"
            >
              {{ statusMeta[s].label }}
            </button>
          }
        </div>
      </div>

      @if (tx(); as page) {
        @if (page.items.length) {
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="text-xs text-muted">
                <tr class="border-b border-border">
                  <th class="px-5 py-2.5 text-left font-semibold">When</th>
                  <th class="px-3 py-2.5 text-left font-semibold">{{ 'client' | vocab }}</th>
                  <th class="px-3 py-2.5 text-left font-semibold">Method</th>
                  <th class="px-3 py-2.5 text-right font-semibold">Amount</th>
                  <th class="px-3 py-2.5 text-left font-semibold">Status</th>
                  <th class="px-5 py-2.5"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (p of page.items; track p.id) {
                  @let pkg = isPackage(p);
                  <tr class="border-b border-border/60 transition last:border-0" class="cursor-pointer hover:bg-primary/4" (click)="openRow(p)">
                    <td class="px-5 py-3 whitespace-nowrap">
                      <p class="font-medium">{{ p.paidAt ?? p.createdAt | zoned: 'dateTime' }}</p>
                      @if (pkg) {
                        <p class="flex items-center gap-1 text-[11px] text-muted"><be-icon name="package" [size]="12" /> Package</p>
                      } @else {
                        <p class="font-mono text-[11px] text-muted">{{ p.bookingRef }}</p>
                      }
                    </td>
                    <td class="max-w-[220px] px-3 py-3">
                      <p class="truncate font-medium">{{ p.clientName }}</p>
                      <p class="truncate text-xs text-muted" [title]="itemLabel(p)">{{ itemLabel(p) }}</p>
                    </td>
                    <td class="px-3 py-3 whitespace-nowrap">
                      <p class="flex items-center gap-1.5"><be-icon [name]="meta[p.method].icon" [size]="15" class="text-muted" /> {{ meta[p.method].short }}</p>
                      <p class="text-[11px] text-muted">{{ providerLabel[p.provider] }}@if (p.reference) { · {{ p.reference }} }</p>
                    </td>
                    <td class="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      <p class="font-semibold">{{ p.amount | money: currency() }}</p>
                      @if (p.refundedAmount > 0) {
                        <p class="text-[11px] text-rose-600">−{{ p.refundedAmount | money: currency() }}</p>
                      }
                    </td>
                    <td class="px-3 py-3">
                      <be-chip [tone]="statusMeta[p.status].tone">{{ p.status === 'pending' && p.provider === 'upiManual' ? 'To confirm' : statusMeta[p.status].label }}</be-chip>
                    </td>
                    <td class="px-5 py-3 text-right whitespace-nowrap" (click)="$event.stopPropagation()">
                      @if (p.status === 'pending' && p.provider === 'upiManual' && !pkg) {
                        <button type="button" beBtn size="sm" variant="outline" (click)="confirmUpi(p)">Confirm</button>
                      } @else if (isOwner() && refundableOf(p) > 0) {
                        <button type="button" beBtn size="sm" variant="ghost" (click)="refund(p)"><be-icon name="undo-2" [size]="14" /> Refund</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-muted">
            <span>{{ (page.page - 1) * page.pageSize + 1 }}–{{ (page.page - 1) * page.pageSize + page.items.length }} of {{ page.total }}</span>
            <div class="flex gap-2">
              <button type="button" beBtn variant="outline" size="sm" [disabled]="page.page <= 1" (click)="txPage.set(page.page - 1)"><be-icon name="chevron-left" [size]="16" /> Prev</button>
              <button type="button" beBtn variant="outline" size="sm" [disabled]="page.page * page.pageSize >= page.total" (click)="txPage.set(page.page + 1)">Next <be-icon name="chevron-right" [size]="16" /></button>
            </div>
          </div>
        } @else {
          <div class="p-6"><be-empty-state icon="receipt" title="No transactions" message="Nothing matches these filters in this period." /></div>
        }
      } @else {
        <div class="space-y-2 p-5" aria-busy="true">
          @for (i of [1, 2, 3, 4, 5]; track i) {
            <div class="h-12 animate-pulse rounded bg-muted/10"></div>
          }
        </div>
      }
    </section>
  `,
})
export class PaymentsPage {
  private readonly api = inject(PaymentsApi);
  private readonly tenant = inject(TenantService);
  private readonly dialogs = inject(DialogService);
  private readonly actions = inject(PaymentActions);
  private readonly data = inject(DashboardData);
  private readonly url = inject(UrlState);
  private readonly router = inject(Router);
  protected readonly isOwner = inject(AuthService).isOwner;

  protected readonly ranges = PAYMENT_RANGES;
  protected readonly meta = METHOD_META;
  protected readonly statusMeta = PAYMENT_STATUS;
  protected readonly providerLabel = PROVIDER_LABEL;
  protected readonly txStatuses = TX_STATUSES;
  protected readonly methods = METHODS;
  protected readonly providers = PROVIDERS;
  protected readonly colors = BAR_COLORS;
  protected readonly refundableOf = refundableAmount;
  protected readonly isPackage = isPackageSale;
  protected readonly itemLabel = paymentItemLabel;
  protected readonly bookingIdOf = paymentBookingId;
  protected readonly currency = this.tenant.currency;

  private readonly today = todayInZone(this.tenant.timeZone());
  protected readonly preset = signal<PaymentRangePreset | 'custom'>('last7');
  protected readonly from = signal(paymentRange('last7', this.today).from);
  protected readonly to = signal(this.today);

  protected readonly searchText = signal('');
  private readonly search = signal('');
  protected readonly statuses = signal<PaymentStatus[]>([]);
  protected readonly method = signal<PaymentMethod | null>(null);
  protected readonly provider = signal<PaymentProviderType | null>(null);
  protected readonly txPage = signal(1);

  protected readonly summary = signal<PaymentsSummaryDto | null>(null);
  protected readonly tx = signal<PaymentPage | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly rangeLabel = computed(() => {
    const f = this.from();
    const t = this.to();
    return f === t ? this.dayLabel(f) : `${this.dayLabel(f)} – ${this.dayLabel(t)}`;
  });

  protected readonly stats = computed(() => {
    const s = this.summary();
    return [
      { label: 'Collected', icon: 'wallet', value: s?.collected ?? 0, money: true, negative: false },
      { label: 'Refunded', icon: 'undo-2', value: s?.refunded ?? 0, money: true, negative: true },
      { label: 'Net', icon: 'trending-up', value: s?.net ?? 0, money: true, negative: false },
      { label: 'Payments', icon: 'receipt', value: s?.paymentsCount ?? 0, money: false, negative: false },
    ];
  });

  protected readonly breakdown = computed(() => shareOf((this.summary()?.byMethod ?? []).filter((m) => m.amount !== 0 || m.count > 0)));
  protected readonly daily = computed(() =>
    [...(this.summary()?.daily ?? [])].reverse().map((d) => ({ ...d, net: d.cash + d.upi + d.online })),
  );

  constructor() {
    const q = inject(ActivatedRoute).snapshot.queryParamMap;
    const p = q.get('range') as PaymentRangePreset | 'custom' | null;
    if (p === 'custom' && q.get('from') && q.get('to')) {
      this.preset.set('custom');
      this.from.set(q.get('from')!);
      this.to.set(q.get('to')!);
    } else if (p && this.ranges.some((r) => r.key === p)) {
      this.setPreset(p as PaymentRangePreset);
    }

    toObservable(this.searchText)
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((v) => {
        this.search.set(v.trim());
        this.txPage.set(1);
      });

    // Summary: range + any change made elsewhere (mark paid, refunds, drawer edits).
    effect((onCleanup) => {
      const from = this.from();
      const to = this.to();
      this.data.bookingsVersion();
      untracked(() => this.url.replace({ range: this.preset(), from: this.preset() === 'custom' ? from : null, to: this.preset() === 'custom' ? to : null }));
      const sub = this.api.summary(from, to).subscribe({
        next: (s) => {
          this.summary.set(s);
          this.error.set(null);
        },
        error: (err) => this.error.set(problemMessage(parseProblem(err))),
      });
      onCleanup(() => sub.unsubscribe());
    });

    // Transactions in the same period (CreatedAt, local midnight → next local midnight).
    effect((onCleanup) => {
      const range = rangeToInstants({ from: this.from(), to: shiftDate(this.to(), 1) }, this.tenant.timeZone());
      const query = {
        ...range,
        status: this.statuses(),
        method: this.method(),
        provider: this.provider(),
        search: this.search() || null,
        page: this.txPage(),
        pageSize: PAGE_SIZE,
      };
      this.data.bookingsVersion();
      const sub = this.api.list(query).subscribe({
        next: (page) => this.tx.set(page),
        error: (err) => this.error.set(problemMessage(parseProblem(err))),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected setPreset(p: PaymentRangePreset): void {
    const r = paymentRange(p, this.today);
    this.preset.set(p);
    this.from.set(r.from);
    this.to.set(r.to);
    this.txPage.set(1);
  }

  protected setCustom(from: string, to: string): void {
    if (!from || !to) return;
    this.preset.set('custom');
    if (from > to) [from, to] = [to, from];
    this.from.set(from);
    this.to.set(to);
    this.txPage.set(1);
  }

  protected toggleStatus(s: PaymentStatus): void {
    this.statuses.update((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]));
    this.txPage.set(1);
  }

  protected dayLabel(iso: string): string {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  }

  /** Booking payments open the booking; package sales open the buyer's profile. */
  protected openRow(p: PaymentListItemDto): void {
    if (isPackageSale(p)) {
      if (p.clientId) void this.router.navigate(['/app/clients', p.clientId]);
    } else {
      this.openBooking(this.bookingIdOf(p));
    }
  }

  protected openBooking(id: string | null): void {
    if (!id) return; // package sale: no booking to open
    this.dialogs.drawer<BookingDrawer, BookingDrawerData, boolean>(BookingDrawer, { id }).closed.subscribe((changed) => {
      if (changed) this.data.bookingsChanged();
    });
  }

  protected async markPaid(d: BookingDueDto): Promise<void> {
    await this.actions.markPaid({ bookingId: d.bookingId, due: d.due, currency: this.currency(), subtitle: `${d.clientName} · ${d.serviceName}` });
  }

  protected async confirmUpi(p: PaymentListItemDto): Promise<void> {
    await this.actions.confirmUpi(p, this.currency());
  }

  protected async refund(p: PaymentListItemDto): Promise<void> {
    await this.actions.refund(p, this.currency());
  }
}
