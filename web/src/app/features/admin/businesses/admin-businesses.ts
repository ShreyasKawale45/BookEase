import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, debounceTime, distinctUntilChanged, skip } from 'rxjs';
import { AdminApi } from '../../../core/api/api';
import { AdminBusinessPage } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { ALL_THEMES } from '../../../themes/registry';
import { UrlState } from '../../dashboard/shared/url-state';
import { PLAN_LABEL, formatDate, hasNextPage, pageRange, relativeDay, tradeMeta } from '../shared/admin-format';
import {
  ADMIN_PAGE_SIZE,
  BusinessFilter,
  EMPTY_BUSINESS_FILTER,
  businessFilterFromParams,
  businessFilterToParams,
  businessQuery,
  isFiltered,
} from '../shared/admin-filters';

/** /admin/businesses — every business on the platform, searchable and filterable (state kept in the URL). */
@Component({
  selector: 'be-admin-businesses',
  imports: [FormsModule, RouterLink, Button, Chip, EmptyState, Icon, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <be-page-header title="Businesses" eyebrow="Platform" [subtitle]="subtitle()" />

    <section class="card mb-4 grid gap-2 p-3 sm:p-4 md:flex md:flex-wrap md:items-center" aria-label="Filters">
      <div class="relative min-w-0 md:min-w-[240px] md:flex-1">
        <be-icon name="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
        <input
          class="input !pl-10"
          type="search"
          [ngModel]="searchText()"
          (ngModelChange)="searchText.set($event)"
          placeholder="Search name, slug, city or owner email"
          aria-label="Search businesses"
        />
      </div>
      <div class="grid grid-cols-2 gap-2 md:flex">
        <select class="input col-span-2 md:!w-auto" [ngModel]="filter().trade ?? ''" (ngModelChange)="patch({ trade: $event || null })" aria-label="Trade">
          <option value="">All trades</option>
          @for (t of trades; track t.id) {
            <option [value]="t.id">{{ t.label }}</option>
          }
        </select>
        <select class="input md:!w-auto" [ngModel]="filter().plan ?? ''" (ngModelChange)="patch({ plan: $event || null })" aria-label="Plan">
          <option value="">All plans</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
        </select>
        <select class="input md:!w-auto" [ngModel]="filter().status ?? ''" (ngModelChange)="patch({ status: $event || null })" aria-label="Status">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>
      @if (filtered()) {
        <button type="button" beBtn variant="ghost" (click)="clear()"><be-icon name="x" [size]="16" /> Clear</button>
      }
    </section>

    @if (error(); as e) {
      <div class="mb-4 flex flex-wrap items-center gap-3 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
        <be-icon name="alert-circle" [size]="18" />
        <span class="min-w-0 flex-1">{{ e }}</span>
        <button type="button" beBtn size="sm" variant="outline" (click)="reload()">Try again</button>
      </div>
    }

    @if (page(); as p) {
      @if (p.items.length) {
        <!-- Desktop / tablet table -->
        <div class="card hidden overflow-hidden md:block" [class.opacity-60]="loading()">
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <caption class="sr-only">Businesses</caption>
              <thead class="text-xs text-muted">
                <tr class="border-b border-border">
                  <th scope="col" class="px-5 py-2.5 text-left font-semibold">Business</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold">Trade</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold">Plan</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold">Status</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold">Owner</th>
                  <th scope="col" class="px-3 py-2.5 text-right font-semibold">Staff</th>
                  <th scope="col" class="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Bookings 30d</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold whitespace-nowrap">Last booking</th>
                  <th scope="col" class="px-5 py-2.5 text-left font-semibold">Created</th>
                </tr>
              </thead>
              <tbody>
                @for (b of p.items; track b.id) {
                  @let t = trade(b.trade);
                  <tr class="cursor-pointer border-b border-border/60 transition last:border-0 hover:bg-primary/4" (click)="rowClick($event, b.id)">
                    <td class="max-w-[240px] px-5 py-3">
                      <a [routerLink]="['/admin/businesses', b.id]" class="block truncate font-semibold text-text hover:text-primary-ink">{{ b.name }}</a>
                      <p class="truncate font-mono text-[11px] text-muted">/b/{{ b.slug }}</p>
                    </td>
                    <td class="px-3 py-3">
                      <p class="flex items-center gap-1.5 whitespace-nowrap"><be-icon [name]="t.icon" [size]="15" class="text-muted" /> {{ t.label }}</p>
                      <p class="truncate text-[11px] text-muted">{{ b.city || '—' }}</p>
                    </td>
                    <td class="px-3 py-3">
                      <be-chip [tone]="b.plan === 'pro' ? 'primary' : 'neutral'">
                        @if (b.plan === 'pro') {
                          <be-icon name="crown" [size]="12" />
                        }
                        {{ planLabel[b.plan] }}
                      </be-chip>
                    </td>
                    <td class="px-3 py-3">
                      <be-chip [tone]="b.isActive ? 'success' : 'danger'">{{ b.isActive ? 'Active' : 'Suspended' }}</be-chip>
                    </td>
                    <td class="max-w-[200px] px-3 py-3"><p class="truncate text-muted" [attr.title]="b.ownerEmail">{{ b.ownerEmail || '—' }}</p></td>
                    <td class="px-3 py-3 text-right tabular-nums">{{ b.staff }}</td>
                    <td class="px-3 py-3 text-right font-semibold tabular-nums">{{ b.bookings30d.toLocaleString('en-IN') }}</td>
                    <td class="px-3 py-3 whitespace-nowrap text-muted">{{ relative(b.lastBookingAt) }}</td>
                    <td class="px-5 py-3 whitespace-nowrap text-muted">{{ date(b.createdAt) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>

        <!-- Mobile cards -->
        <ul class="space-y-3 md:hidden" role="list" [class.opacity-60]="loading()">
          @for (b of p.items; track b.id) {
            @let t = trade(b.trade);
            <li>
              <a [routerLink]="['/admin/businesses', b.id]" class="card block p-4 transition active:scale-[0.99]">
                <div class="flex items-start gap-3">
                  <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary-ink"><be-icon [name]="t.icon" [size]="18" /></span>
                  <div class="min-w-0 flex-1">
                    <p class="truncate font-semibold text-text">{{ b.name }}</p>
                    <p class="truncate text-xs text-muted">{{ t.label }}{{ b.city ? ' · ' + b.city : '' }}</p>
                  </div>
                  <be-icon name="chevron-right" [size]="16" class="mt-1 shrink-0 text-muted" />
                </div>
                <div class="mt-3 flex flex-wrap gap-1.5">
                  <be-chip [tone]="b.plan === 'pro' ? 'primary' : 'neutral'">{{ planLabel[b.plan] }}</be-chip>
                  <be-chip [tone]="b.isActive ? 'success' : 'danger'">{{ b.isActive ? 'Active' : 'Suspended' }}</be-chip>
                </div>
                <p class="mt-2 truncate text-xs text-muted">{{ b.ownerEmail || 'No owner email' }}</p>
                <dl class="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
                  <div><dt class="text-muted">Bookings 30d</dt><dd class="font-semibold text-text tabular-nums">{{ b.bookings30d }}</dd></div>
                  <div><dt class="text-muted">Last booking</dt><dd class="font-semibold text-text">{{ relative(b.lastBookingAt) }}</dd></div>
                  <div><dt class="text-muted">Staff</dt><dd class="font-semibold text-text tabular-nums">{{ b.staff }}</dd></div>
                </dl>
                <p class="mt-2 text-[11px] text-muted">Created {{ date(b.createdAt) }}</p>
              </a>
            </li>
          }
        </ul>

        <nav class="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pagination">
          <p class="text-muted" aria-live="polite">{{ range() }}</p>
          <div class="flex gap-2">
            <button type="button" beBtn variant="outline" [disabled]="p.page <= 1" (click)="patch({ page: p.page - 1 })">
              <be-icon name="chevron-left" [size]="16" /> Previous<span class="sr-only"> page</span>
            </button>
            <button type="button" beBtn variant="outline" [disabled]="!hasNext(p)" (click)="patch({ page: p.page + 1 })">
              Next<span class="sr-only"> page</span> <be-icon name="chevron-right" [size]="16" />
            </button>
          </div>
        </nav>
      } @else if (p.total > 0 && filter().page > 1) {
        <be-empty-state icon="search-x" title="This page is empty" message="There are fewer results than this page number.">
          <button type="button" beBtn variant="outline" (click)="patch({ page: 1 })">Back to page 1</button>
        </be-empty-state>
      } @else {
        <be-empty-state
          icon="building"
          [title]="filtered() ? 'No businesses match' : 'No businesses yet'"
          [message]="filtered() ? 'Try a different search or clear the filters.' : 'Businesses appear here as soon as an owner finishes onboarding.'"
        >
          @if (filtered()) {
            <button type="button" beBtn variant="outline" (click)="clear()">Clear filters</button>
          }
        </be-empty-state>
      }
    } @else if (!error()) {
      <div class="card space-y-px overflow-hidden" aria-busy="true" aria-label="Loading businesses">
        @for (i of [1, 2, 3, 4, 5, 6]; track i) {
          <div class="h-16 animate-pulse bg-muted/6"></div>
        }
      </div>
    }
  `,
})
export class AdminBusinesses {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly url = inject(UrlState);

  protected readonly trades = ALL_THEMES;
  protected readonly planLabel = PLAN_LABEL;
  protected readonly trade = tradeMeta;
  protected readonly date = (iso: string | null) => formatDate(iso);
  protected readonly relative = (iso: string | null) => (iso ? relativeDay(iso) : 'Never');
  protected readonly hasNext = hasNextPage;

  protected readonly filter = signal<BusinessFilter>(businessFilterFromParams(inject(ActivatedRoute).snapshot.queryParams));
  protected readonly searchText = signal(this.filter().search);
  protected readonly page = signal<AdminBusinessPage | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private request?: Subscription;

  protected readonly filtered = computed(() => isFiltered(this.filter()));
  protected readonly range = computed(() => pageRange(this.page()));
  protected readonly subtitle = computed(() => {
    const p = this.page();
    if (!p) return this.error() ? 'Every business on the platform' : 'Loading…';
    return `${p.total.toLocaleString('en-IN')} ${p.total === 1 ? 'business' : 'businesses'}${this.filtered() ? ' match' : ''}`;
  });

  constructor() {
    effect(() => {
      const f = this.filter();
      untracked(() => {
        this.url.replace(businessFilterToParams(f));
        this.load(f);
      });
    });
    toObservable(this.searchText)
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((search) => this.patch({ search }));
  }

  protected patch(changes: Partial<BusinessFilter>): void {
    const current = this.filter();
    const next: BusinessFilter = { ...current, ...changes, page: changes.page ?? 1 };
    if (JSON.stringify(next) !== JSON.stringify(current)) this.filter.set(next);
  }

  protected clear(): void {
    this.searchText.set('');
    this.patch({ ...EMPTY_BUSINESS_FILTER });
  }

  protected reload(): void {
    this.load(this.filter());
  }

  protected rowClick(event: MouseEvent, id: string): void {
    if ((event.target as HTMLElement | null)?.closest('a, button')) return;
    void this.router.navigate(['/admin/businesses', id]);
  }

  private load(f: BusinessFilter): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.businesses(businessQuery(f, ADMIN_PAGE_SIZE)).subscribe({
      next: (p) => {
        this.page.set(p);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }
}
