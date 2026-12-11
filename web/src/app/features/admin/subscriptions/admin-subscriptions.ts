import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AdminApi } from '../../../core/api/api';
import { AdminSubscriptionPage, SubscriptionStatus } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { UrlState } from '../../dashboard/shared/url-state';
import { INTERVAL_LABEL, SUBSCRIPTION_STATUS, SUBSCRIPTION_STATUSES, formatDate, hasNextPage, pageRange } from '../shared/admin-format';
import { ADMIN_PAGE_SIZE, SubscriptionFilter, subscriptionFilterFromParams, subscriptionFilterToParams } from '../shared/admin-filters';

/** /admin/subscriptions — every BookEase Pro subscription, newest first. */
@Component({
  selector: 'be-admin-subscriptions',
  imports: [RouterLink, Button, Chip, EmptyState, Icon, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <be-page-header title="Subscriptions" eyebrow="Platform" [subtitle]="subtitle()" />

    <div class="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div class="flex w-max gap-1.5" role="radiogroup" aria-label="Status">
        @for (s of statusOptions; track s.key) {
          @let on = filter().status === s.key;
          <button
            type="button"
            role="radio"
            class="h-11 rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition"
            [class]="on ? 'border-primary bg-primary/10 text-primary-ink' : 'border-border bg-surface-alt text-muted hover:text-text'"
            [attr.aria-checked]="on"
            (click)="patch({ status: s.key })"
          >
            {{ s.label }}
          </button>
        }
      </div>
    </div>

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
              <caption class="sr-only">Subscriptions</caption>
              <thead class="text-xs text-muted">
                <tr class="border-b border-border">
                  <th scope="col" class="px-5 py-2.5 text-left font-semibold">Business</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold">Interval</th>
                  <th scope="col" class="px-3 py-2.5 text-right font-semibold">Amount</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold">Status</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold whitespace-nowrap">Period end</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold whitespace-nowrap">Cancels at end</th>
                  <th scope="col" class="px-3 py-2.5 text-left font-semibold whitespace-nowrap">Provider id</th>
                  <th scope="col" class="px-5 py-2.5 text-left font-semibold">Created</th>
                </tr>
              </thead>
              <tbody>
                @for (s of p.items; track s.id) {
                  <tr class="border-b border-border/60 last:border-0">
                    <td class="max-w-[220px] px-5 py-3">
                      <a [routerLink]="['/admin/businesses', s.businessId]" class="block truncate font-semibold text-text hover:text-primary-ink">{{ s.businessName }}</a>
                      <p class="truncate font-mono text-[11px] text-muted">/b/{{ s.businessSlug }}</p>
                    </td>
                    <td class="px-3 py-3">{{ intervalLabel[s.interval] }}</td>
                    <td class="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{{ money(s.amount, s.currency) }}</td>
                    <td class="px-3 py-3"><be-chip [tone]="statusMeta[s.status].tone">{{ statusMeta[s.status].label }}</be-chip></td>
                    <td class="px-3 py-3 whitespace-nowrap text-muted">{{ date(s.currentPeriodEnd) }}</td>
                    <td class="px-3 py-3">
                      @if (s.cancelAtPeriodEnd) {
                        <be-chip tone="warning">Yes</be-chip>
                      } @else {
                        <span class="text-muted">No</span>
                      }
                    </td>
                    <td class="max-w-[180px] px-3 py-3"><p class="truncate font-mono text-xs text-muted" [attr.title]="s.providerSubscriptionId">{{ s.providerSubscriptionId }}</p></td>
                    <td class="px-5 py-3 whitespace-nowrap text-muted">{{ date(s.createdAt) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>

        <!-- Mobile cards -->
        <ul class="space-y-3 md:hidden" role="list" [class.opacity-60]="loading()">
          @for (s of p.items; track s.id) {
            <li class="card p-4">
              <div class="flex items-start justify-between gap-3">
                <a [routerLink]="['/admin/businesses', s.businessId]" class="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
                  <span class="truncate font-semibold text-text">{{ s.businessName }}</span>
                  <span class="truncate font-mono text-[11px] text-muted">/b/{{ s.businessSlug }}</span>
                </a>
                <be-chip [tone]="statusMeta[s.status].tone">{{ statusMeta[s.status].label }}</be-chip>
              </div>
              <dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border pt-3 text-xs">
                <div><dt class="text-muted">Amount</dt><dd class="font-semibold text-text tabular-nums">{{ money(s.amount, s.currency) }} · {{ intervalLabel[s.interval] }}</dd></div>
                <div><dt class="text-muted">Period end</dt><dd class="font-semibold text-text">{{ date(s.currentPeriodEnd) }}</dd></div>
                <div><dt class="text-muted">Cancels at end</dt><dd class="font-semibold" [class]="s.cancelAtPeriodEnd ? 'text-amber-800 dark:text-amber-300' : 'text-text'">{{ s.cancelAtPeriodEnd ? 'Yes' : 'No' }}</dd></div>
                <div><dt class="text-muted">Created</dt><dd class="font-semibold text-text">{{ date(s.createdAt) }}</dd></div>
                <div class="col-span-2 min-w-0"><dt class="text-muted">Provider id</dt><dd class="truncate font-mono text-text">{{ s.providerSubscriptionId }}</dd></div>
              </dl>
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
          icon="crown"
          [title]="filter().status ? 'No ' + statusMeta[filter().status!].label.toLowerCase() + ' subscriptions' : 'No subscriptions yet'"
          [message]="filter().status ? 'Try another status.' : 'Subscriptions appear here when a business starts BookEase Pro checkout.'"
        >
          @if (filter().status) {
            <button type="button" beBtn variant="outline" (click)="patch({ status: null })">Show all</button>
          }
        </be-empty-state>
      }
    } @else if (!error()) {
      <div class="card space-y-px overflow-hidden" aria-busy="true" aria-label="Loading subscriptions">
        @for (i of [1, 2, 3, 4, 5]; track i) {
          <div class="h-16 animate-pulse bg-muted/6"></div>
        }
      </div>
    }
  `,
})
export class AdminSubscriptions {
  private readonly api = inject(AdminApi);
  private readonly url = inject(UrlState);

  protected readonly statusMeta = SUBSCRIPTION_STATUS;
  protected readonly intervalLabel = INTERVAL_LABEL;
  protected readonly hasNext = hasNextPage;
  protected readonly statusOptions: { key: SubscriptionStatus | null; label: string }[] = [
    { key: null, label: 'All' },
    ...SUBSCRIPTION_STATUSES.map((s) => ({ key: s, label: SUBSCRIPTION_STATUS[s].label })),
  ];

  protected readonly filter = signal<SubscriptionFilter>(subscriptionFilterFromParams(inject(ActivatedRoute).snapshot.queryParams));
  protected readonly page = signal<AdminSubscriptionPage | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private request?: Subscription;

  protected readonly range = computed(() => pageRange(this.page()));
  protected readonly subtitle = computed(() => {
    const p = this.page();
    if (!p) return this.error() ? 'BookEase Pro subscriptions' : 'Loading…';
    return `${p.total.toLocaleString('en-IN')} ${p.total === 1 ? 'subscription' : 'subscriptions'}`;
  });

  constructor() {
    effect(() => {
      const f = this.filter();
      untracked(() => {
        this.url.replace(subscriptionFilterToParams(f));
        this.load(f);
      });
    });
  }

  protected date(iso: string | null): string {
    return formatDate(iso);
  }

  protected money(amount: number, currency: string): string {
    return formatMoney(amount, currency);
  }

  protected patch(changes: Partial<SubscriptionFilter>): void {
    const current = this.filter();
    const next: SubscriptionFilter = { ...current, ...changes, page: changes.page ?? 1 };
    if (next.status !== current.status || next.page !== current.page) this.filter.set(next);
  }

  protected reload(): void {
    this.load(this.filter());
  }

  private load(f: SubscriptionFilter): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.subscriptions(f.status, f.page, ADMIN_PAGE_SIZE).subscribe({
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
