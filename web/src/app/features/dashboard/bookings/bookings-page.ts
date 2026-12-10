import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, skip } from 'rxjs';
import { BookingsApi } from '../../../core/api/api';
import { BookingListItemDto, BookingPage, BookingStatus } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { FILTER_STATUSES, STATUS_LABELS } from '../../../core/util/booking-status';
import { RANGE_PRESETS, RangePreset } from '../../../core/util/date-range';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Button } from '../../../shared/ui/button';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { BookingActions } from '../shared/booking-actions';
import { DashboardData } from '../shared/dashboard-data';
import { UrlState } from '../shared/url-state';
import { StatusChip } from '../shared/status-chip';
import { ZonedPipe } from '../shared/zoned.pipe';
import { BookingDrawer, BookingDrawerData } from './booking-drawer';
import { BookingsFilter, filterToParams, filterToQuery, paramsToFilter } from './bookings-filter';
import { NewBookingData, NewBookingDialog } from './new-booking-dialog';

const PAGE_SIZE = 25;

const BULK: { status: BookingStatus; label: string; icon: string }[] = [
  { status: 'confirmed', label: 'Confirm', icon: 'check' },
  { status: 'completed', label: 'Completed', icon: 'check-circle' },
  { status: 'noShow', label: 'No-show', icon: 'user-x' },
  { status: 'cancelled', label: 'Cancel', icon: 'calendar-x' },
];

@Component({
  selector: 'be-bookings-page',
  imports: [FormsModule, Button, EmptyState, Icon, MoneyPipe, PageHeader, StatusChip, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <be-page-header [title]="'booking' | vocab: 'plural'" [subtitle]="subtitle()">
      <button type="button" beBtn (click)="newBooking()"><be-icon name="plus" [size]="18" /> New {{ 'booking' | vocab: 'singular' : 'lower' }}</button>
    </be-page-header>

    <!-- Filters -->
    <section class="card mb-4 grid gap-3 p-4" aria-label="Filters">
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative min-w-[220px] flex-1">
          <be-icon name="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input class="input !pl-10" type="search" [ngModel]="searchText()" (ngModelChange)="searchText.set($event)" placeholder="Search by name, phone or reference" aria-label="Search" />
        </div>
        <select class="input !w-auto" [ngModel]="filter().range" (ngModelChange)="setRange($event)" aria-label="Date range">
          @for (p of presets; track p.key) {
            <option [value]="p.key">{{ p.label }}</option>
          }
          <option value="custom">Custom…</option>
        </select>
        @if (filter().range === 'custom') {
          <input type="date" class="input !w-auto" [ngModel]="filter().from" (ngModelChange)="patch({ from: $event || null })" aria-label="From" />
          <span class="text-xs text-muted">to</span>
          <input type="date" class="input !w-auto" [ngModel]="filter().to" (ngModelChange)="patch({ to: $event || null })" aria-label="To (inclusive)" />
        }
        <select class="input !w-auto" [ngModel]="filter().staffId ?? ''" (ngModelChange)="patch({ staffId: $event || null })" [attr.aria-label]="'staff' | vocab">
          <option value="">All {{ 'staff' | vocab: 'plural' : 'lower' }}</option>
          @for (s of lookups.staff(); track s.id) {
            <option [value]="s.id">{{ s.name }}</option>
          }
        </select>
        <select class="input !w-auto max-w-[220px]" [ngModel]="filter().serviceId ?? ''" (ngModelChange)="patch({ serviceId: $event || null })" [attr.aria-label]="'service' | vocab">
          <option value="">All {{ 'service' | vocab: 'plural' : 'lower' }}</option>
          @for (s of lookups.services(); track s.id) {
            <option [value]="s.id">{{ s.name }}</option>
          }
        </select>
      </div>
      <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Status">
        @for (s of statuses; track s) {
          @let on = filter().status.includes(s);
          <button
            type="button"
            class="h-9 rounded-full border px-3.5 text-xs font-semibold transition"
            [class]="on ? 'border-primary bg-primary/10 text-primary-ink' : 'border-border text-muted hover:text-text'"
            [attr.aria-pressed]="on"
            (click)="toggleStatus(s)"
          >
            {{ statusLabel(s) }}
          </button>
        }
        @if (hasFilters()) {
          <button type="button" class="ml-auto h-9 px-2 text-xs font-semibold text-primary-ink hover:underline" (click)="reset()">Clear filters</button>
        }
      </div>
    </section>

    <!-- Bulk bar -->
    @if (selected().size) {
      <div class="sticky top-16 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-theme border border-primary/30 bg-surface-alt p-3 shadow-theme lg:top-4" animate.enter="fade-up" role="region" aria-label="Bulk actions">
        <span class="mr-2 text-sm font-semibold text-text">{{ selected().size }} selected</span>
        @for (a of bulk; track a.status) {
          <button type="button" beBtn size="sm" [variant]="a.status === 'cancelled' ? 'danger' : 'outline'" [loading]="bulkBusy() === a.status" [disabled]="!!bulkBusy()" (click)="applyBulk(a.status)">
            <be-icon [name]="a.icon" [size]="15" /> {{ a.label }}
          </button>
        }
        <button type="button" class="ml-auto text-xs font-semibold text-muted hover:text-text" (click)="clearSelection()">Clear</button>
      </div>
    }

    @if (error()) {
      <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
    }

    @if (page(); as p) {
      @if (p.items.length) {
        <!-- Desktop table -->
        <div class="card hidden overflow-x-auto xl:block">
          <table class="w-full min-w-[860px] text-sm">
            <thead class="border-b border-border bg-muted/5 text-left text-xs font-semibold text-muted">
              <tr>
                <th class="w-10 py-3 pl-4"><input type="checkbox" class="size-4 accent-[var(--primary)]" [checked]="allSelected()" [indeterminate]="someSelected()" (change)="toggleAll()" aria-label="Select all on this page" /></th>
                <th class="py-3 pr-3">
                  <button type="button" class="inline-flex items-center gap-1 hover:text-text" (click)="toggleSort()" [attr.aria-sort]="filter().sort === 'startAsc' ? 'ascending' : filter().sort === 'startDesc' ? 'descending' : 'none'">
                    When <be-icon [name]="filter().sort === 'startDesc' ? 'chevron-down' : 'chevron-up'" [size]="14" />
                  </button>
                </th>
                <th class="py-3 pr-3">{{ 'client' | vocab }}</th>
                <th class="py-3 pr-3">{{ 'service' | vocab }}</th>
                <th class="py-3 pr-3">{{ 'staff' | vocab }}</th>
                <th class="py-3 pr-3">Status</th>
                <th class="py-3 pr-3 text-right">Amount</th>
                <th class="py-3 pr-4"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              @for (b of p.items; track b.id) {
                <tr class="cursor-pointer transition hover:bg-primary/4" [class.bg-primary/5]="selected().has(b.id)" (click)="open(b)">
                  <td class="py-3 pl-4" (click)="$event.stopPropagation()">
                    <input type="checkbox" class="size-4 accent-[var(--primary)]" [checked]="selected().has(b.id)" (change)="toggle(b.id)" [attr.aria-label]="'Select ' + b.clientName" />
                  </td>
                  <td class="py-3 pr-3 whitespace-nowrap">
                    <span class="block font-semibold text-text">{{ b.startAt | zoned: 'date' }}</span>
                    <span class="text-xs text-muted">{{ b.startAt | zoned: 'time' }}–{{ b.endAt | zoned: 'time' }}</span>
                  </td>
                  <td class="max-w-[200px] py-3 pr-3">
                    <span class="block truncate font-semibold text-text">{{ b.clientName }}</span>
                    <span class="block truncate text-xs text-muted">{{ b.clientPhone }}</span>
                  </td>
                  <td class="max-w-[200px] truncate py-3 pr-3 text-text">{{ b.serviceName }}</td>
                  <td class="py-3 pr-3">
                    <span class="inline-flex items-center gap-2 whitespace-nowrap text-text"><span class="size-2.5 rounded-full" [style.background]="b.staffColor"></span>{{ b.staffName }}</span>
                  </td>
                  <td class="py-3 pr-3"><be-status-chip [status]="b.status" /></td>
                  <td class="py-3 pr-3 text-right font-semibold whitespace-nowrap text-text">{{ b.totalAmount | money }}</td>
                  <td class="py-3 pr-4 text-right" (click)="$event.stopPropagation()">
                    <a [href]="actions.reminderLink(b)" (click)="actions.logWhatsApp(b)" target="_blank" rel="noopener" class="inline-grid size-9 place-items-center rounded-full text-muted transition hover:bg-emerald-500/10 hover:text-emerald-600" [attr.aria-label]="'WhatsApp reminder to ' + b.clientName" title="WhatsApp reminder">
                      <be-icon name="message-circle" [size]="17" />
                    </a>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Mobile cards -->
        <ul class="grid gap-2 md:grid-cols-2 xl:hidden">
          @for (b of p.items; track b.id) {
            <li class="card flex items-stretch gap-3 p-3" [class.ring-2]="selected().has(b.id)" [class.ring-primary]="selected().has(b.id)">
              <input type="checkbox" class="mt-1 size-5 shrink-0 accent-[var(--primary)]" [checked]="selected().has(b.id)" (change)="toggle(b.id)" [attr.aria-label]="'Select ' + b.clientName" />
              <button type="button" class="min-w-0 flex-1 text-left" (click)="open(b)">
                <span class="flex items-center justify-between gap-2">
                  <span class="truncate text-sm font-semibold text-text">{{ b.clientName }}</span>
                  <be-status-chip [status]="b.status" />
                </span>
                <span class="mt-0.5 block truncate text-xs text-muted">{{ b.serviceName }} · {{ b.staffName }}</span>
                <span class="mt-1.5 flex items-center justify-between text-xs">
                  <span class="font-semibold text-text">{{ b.startAt | zoned: 'dateTime' }}</span>
                  <span class="font-semibold text-text">{{ b.totalAmount | money }}</span>
                </span>
              </button>
              <a [href]="actions.reminderLink(b)" (click)="actions.logWhatsApp(b)" target="_blank" rel="noopener" class="grid w-11 shrink-0 place-items-center rounded-theme-sm text-muted hover:text-emerald-600" [attr.aria-label]="'WhatsApp reminder to ' + b.clientName">
                <be-icon name="message-circle" [size]="18" />
              </a>
            </li>
          }
        </ul>

        <!-- Pagination -->
        <nav class="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pagination">
          <p class="text-muted">{{ rangeLabel() }}</p>
          <div class="flex gap-2">
            <button type="button" beBtn variant="outline" size="sm" [disabled]="p.page <= 1" (click)="goPage(p.page - 1)"><be-icon name="chevron-left" [size]="16" /> Prev</button>
            <button type="button" beBtn variant="outline" size="sm" [disabled]="p.page * p.pageSize >= p.total" (click)="goPage(p.page + 1)">Next <be-icon name="chevron-right" [size]="16" /></button>
          </div>
        </nav>
      } @else {
        <be-empty-state icon="calendar" [title]="'No ' + ('booking' | vocab: 'plural' : 'lower') + ' found'" message="Try a different date range or clear the filters.">
          @if (hasFilters()) {
            <button type="button" beBtn variant="outline" (click)="reset()">Clear filters</button>
          }
          <button type="button" beBtn (click)="newBooking()">New {{ 'booking' | vocab: 'singular' : 'lower' }}</button>
        </be-empty-state>
      }
    } @else {
      <div class="card space-y-px overflow-hidden" aria-busy="true" aria-label="Loading">
        @for (i of [1, 2, 3, 4, 5, 6]; track i) {
          <div class="h-14 animate-pulse bg-muted/6"></div>
        }
      </div>
    }
  `,
})
export class BookingsPage {
  protected readonly lookups = inject(DashboardData);
  protected readonly actions = inject(BookingActions);
  private readonly tenant = inject(TenantService);
  private readonly api = inject(BookingsApi);
  private readonly dialogs = inject(DialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly url = inject(UrlState);

  protected readonly presets = RANGE_PRESETS;
  protected readonly statuses = FILTER_STATUSES;
  protected readonly bulk = BULK;

  protected readonly filter = signal<BookingsFilter>(paramsToFilter(this.route.snapshot.queryParams));
  protected readonly searchText = signal(this.filter().search);
  protected readonly page = signal<BookingPage | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly selected = signal<Set<string>>(new Set());
  protected readonly bulkBusy = signal<BookingStatus | null>(null);

  protected readonly hasFilters = computed(() => Object.keys(filterToParams({ ...this.filter(), page: 1, sort: 'startAsc' })).length > 0);
  protected readonly subtitle = computed(() => {
    const p = this.page();
    return p ? `${p.total} ${p.total === 1 ? 'result' : 'results'}` : 'Loading…';
  });
  protected readonly rangeLabel = computed(() => {
    const p = this.page();
    if (!p || !p.total) return '';
    const first = (p.page - 1) * p.pageSize + 1;
    return `${first}–${Math.min(p.total, first + p.items.length - 1)} of ${p.total}`;
  });
  protected readonly allSelected = computed(() => {
    const items = this.page()?.items ?? [];
    return items.length > 0 && items.every((b) => this.selected().has(b.id));
  });
  protected readonly someSelected = computed(() => !this.allSelected() && (this.page()?.items ?? []).some((b) => this.selected().has(b.id)));

  constructor() {
    void this.lookups.ensure();

    effect(() => {
      const f = this.filter();
      this.lookups.bookingsVersion();
      untracked(() => {
        this.url.replace(filterToParams(f));
        void this.load(f);
      });
    });

    toObservable(this.searchText)
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((search) => this.patch({ search }));
  }

  private async load(f: BookingsFilter): Promise<void> {
    this.error.set(null);
    try {
      const page = await firstValueFrom(this.api.list(filterToQuery(f, this.tenant.timeZone(), PAGE_SIZE)));
      this.page.set(page);
      // Drop selections that are no longer visible.
      const ids = new Set(page.items.map((b) => b.id));
      this.selected.update((s) => new Set([...s].filter((id) => ids.has(id))));
    } catch (err) {
      this.error.set(problemMessage(parseProblem(err)));
      this.page.set({ items: [], total: 0, page: 1, pageSize: PAGE_SIZE });
    }
  }

  protected patch(changes: Partial<BookingsFilter>): void {
    this.filter.update((f) => ({ ...f, ...changes, page: 'page' in changes ? (changes.page ?? 1) : 1 }));
  }

  protected setRange(range: RangePreset): void {
    this.patch({ range, from: null, to: null });
  }

  protected toggleStatus(s: BookingStatus): void {
    const list = this.filter().status;
    this.patch({ status: list.includes(s) ? list.filter((x) => x !== s) : [...list, s] });
  }

  protected toggleSort(): void {
    this.patch({ sort: this.filter().sort === 'startAsc' ? 'startDesc' : 'startAsc' });
  }

  protected goPage(page: number): void {
    this.patch({ page });
  }

  protected reset(): void {
    this.searchText.set('');
    this.filter.set(paramsToFilter({}));
  }

  protected statusLabel(s: BookingStatus): string {
    return STATUS_LABELS[s];
  }

  protected toggle(id: string): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected clearSelection(): void {
    this.selected.set(new Set());
  }

  protected toggleAll(): void {
    const items = this.page()?.items ?? [];
    this.selected.set(this.allSelected() ? new Set() : new Set(items.map((b) => b.id)));
  }

  protected async applyBulk(status: BookingStatus): Promise<void> {
    const ids = [...this.selected()];
    if (!ids.length) return;
    this.bulkBusy.set(status);
    await this.actions.bulkStatus(ids, status);
    this.bulkBusy.set(null);
    this.selected.set(new Set());
  }

  protected open(b: BookingListItemDto): void {
    this.dialogs.drawer<BookingDrawer, BookingDrawerData, boolean>(BookingDrawer, { id: b.id });
  }

  protected newBooking(): void {
    this.dialogs.drawer<NewBookingDialog, NewBookingData, unknown>(NewBookingDialog, {});
  }
}
