import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AdminApi } from '../../../core/api/api';
import { AdminBusinessDetailDto, SubscriptionPlan } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { ToastService } from '../../../core/toast/toast.service';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { Stars } from '../../../shared/ui/stars';
import { BusinessChange, changeToast } from '../shared/admin-actions';
import { INTERVAL_LABEL, PLAN_LABEL, SUBSCRIPTION_STATUS, auditMeta, auditSummary, formatDate, relativeDay, tradeMeta } from '../shared/admin-format';
import { AdminChangeDialog, ChangeDialogData } from './admin-change-dialog';

const PLANS: SubscriptionPlan[] = ['free', 'pro'];

/** /admin/businesses/:id — profile, plan and access controls, subscriptions and platform actions. */
@Component({
  selector: 'be-admin-business-detail',
  imports: [RouterLink, Button, Chip, EmptyState, Icon, Stars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/businesses" class="-ml-2 mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-theme-sm px-2 text-sm font-semibold text-muted transition hover:text-text">
      <be-icon name="arrow-left" [size]="16" /> Businesses
    </a>

    @if (detail(); as d) {
      @let b = d.business;
      @let t = trade();
      <header class="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div class="flex min-w-0 items-start gap-4">
          <span
            class="grid size-12 shrink-0 place-items-center rounded-2xl"
            [style.background]="'color-mix(in oklab, ' + t.color + ' 16%, transparent)'"
            [style.color]="'color-mix(in oklab, ' + t.color + ' 75%, var(--text))'"
          >
            <be-icon [name]="t.icon" [size]="22" />
          </span>
          <div class="min-w-0">
            <h1 class="font-display text-2xl font-bold break-words text-text sm:text-[28px]">{{ b.name }}</h1>
            <p class="mt-1 text-sm text-muted">{{ t.label }}{{ b.city ? ' · ' + b.city : '' }} · Joined {{ date(b.createdAt) }}</p>
            <div class="mt-2 flex flex-wrap gap-1.5">
              <be-chip [tone]="b.plan === 'pro' ? 'primary' : 'neutral'">
                @if (b.plan === 'pro') {
                  <be-icon name="crown" [size]="12" />
                }
                {{ planLabel[b.plan] }}
              </be-chip>
              <be-chip [tone]="b.isActive ? 'success' : 'danger'">{{ b.isActive ? 'Active' : 'Suspended' }}</be-chip>
            </div>
          </div>
        </div>
        <a beBtn variant="outline" [href]="'/b/' + b.slug" target="_blank" rel="noopener" class="self-start" aria-label="Open public page (opens in a new tab)">
          <be-icon name="external-link" [size]="16" /> Open public page
        </a>
      </header>

      @if (!b.isActive) {
        <div class="mb-6 flex items-start gap-3 rounded-theme border border-rose-500/30 bg-rose-500/8 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="status">
          <be-icon name="alert-circle" [size]="18" class="mt-0.5 shrink-0" />
          <p>This business is suspended: its booking page is offline and its team can't open their dashboard.</p>
        </div>
      }

      <div class="grid gap-4 lg:grid-cols-3">
        <div class="min-w-0 space-y-4 lg:col-span-2">
          <!-- Numbers -->
          <section class="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]" aria-label="Activity">
            @for (s of numbers(); track s.label) {
              <div class="card p-4">
                <p class="text-xs font-semibold text-muted">{{ s.label }}</p>
                <p class="mt-1 truncate font-display text-xl font-bold text-text tabular-nums" [attr.title]="s.value">{{ s.value }}</p>
              </div>
            }
            <div class="card p-4">
              <p class="text-xs font-semibold text-muted">Rating</p>
              @if (d.reviewCount) {
                <p class="mt-1 font-display text-xl font-bold text-text tabular-nums">{{ d.reviewAverage.toFixed(1) }}</p>
                <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted">
                  <be-stars [rating]="d.reviewAverage" [size]="12" />
                  {{ d.reviewCount }} {{ d.reviewCount === 1 ? 'review' : 'reviews' }}
                </p>
              } @else {
                <p class="mt-1 font-display text-xl font-bold text-muted">—</p>
                <p class="mt-0.5 text-[11px] text-muted">No reviews yet</p>
              }
            </div>
          </section>

          <!-- Subscriptions -->
          <section class="card overflow-hidden" aria-labelledby="bd-subs">
            <h2 id="bd-subs" class="px-5 pt-5 font-display text-lg font-bold">Subscriptions</h2>
            @if (d.subscriptions.length) {
              <div class="mt-3 overflow-x-auto">
                <table class="w-full text-sm">
                  <caption class="sr-only">Subscriptions of {{ b.name }}</caption>
                  <thead class="text-xs text-muted">
                    <tr class="border-y border-border">
                      <th scope="col" class="px-5 py-2.5 text-left font-semibold">Interval</th>
                      <th scope="col" class="px-3 py-2.5 text-right font-semibold">Amount</th>
                      <th scope="col" class="px-3 py-2.5 text-left font-semibold">Status</th>
                      <th scope="col" class="px-3 py-2.5 text-left font-semibold whitespace-nowrap">Period end</th>
                      <th scope="col" class="px-5 py-2.5 text-left font-semibold">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (s of d.subscriptions; track s.id) {
                      <tr class="border-b border-border/60 last:border-0">
                        <td class="px-5 py-3 font-medium">{{ intervalLabel[s.interval] }}</td>
                        <td class="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{{ money(s.amount, s.currency) }}</td>
                        <td class="px-3 py-3">
                          <be-chip [tone]="subStatus[s.status].tone">{{ subStatus[s.status].label }}</be-chip>
                          @if (s.cancelAtPeriodEnd) {
                            <p class="mt-1 text-[11px] whitespace-nowrap text-amber-700 dark:text-amber-300">Cancels at period end</p>
                          }
                        </td>
                        <td class="px-3 py-3 whitespace-nowrap text-muted">{{ date(s.currentPeriodEnd) }}</td>
                        <td class="px-5 py-3 whitespace-nowrap text-muted">{{ date(s.createdAt) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <p class="px-5 pt-1 pb-5 text-sm text-muted">
                No subscriptions. {{ b.plan === 'pro' ? 'Pro was given without a paid subscription.' : 'This business has never started Pro checkout.' }}
              </p>
            }
          </section>

          <!-- Platform actions -->
          <section class="card p-5" aria-labelledby="bd-audit">
            <h2 id="bd-audit" class="font-display text-lg font-bold">Platform actions</h2>
            <p class="text-xs text-muted">Plan, access and subscription changes (latest 20)</p>
            @if (d.platformActions.length) {
              <ol class="mt-4 space-y-4">
                @for (a of d.platformActions; track $index) {
                  @let m = audit(a.action);
                  <li class="flex gap-3">
                    <span class="grid size-9 shrink-0 place-items-center rounded-full" [class]="toneClass[m.tone]"><be-icon [name]="m.icon" [size]="16" /></span>
                    <div class="min-w-0 flex-1">
                      <p class="text-sm font-semibold text-text">{{ m.label }}</p>
                      @if (summary(a.action, a.data); as s) {
                        <p class="text-sm break-words text-muted">{{ s }}</p>
                      }
                      <p class="mt-0.5 text-[11px] text-muted"><time [attr.datetime]="a.createdAt">{{ date(a.createdAt, true) }}</time></p>
                    </div>
                  </li>
                }
              </ol>
            } @else {
              <p class="mt-3 text-sm text-muted">Nothing yet. Plan changes, suspensions and subscription events show up here.</p>
            }
          </section>
        </div>

        <div class="min-w-0 space-y-4">
          <!-- Plan & access -->
          <section class="card p-5" aria-labelledby="bd-ctl">
            <h2 id="bd-ctl" class="font-display text-lg font-bold">Plan &amp; access</h2>
            <p id="bd-plan-label" class="mt-4 text-xs font-semibold text-muted">Plan</p>
            <div class="mt-1.5 grid grid-cols-2 gap-1 rounded-theme-sm bg-muted/10 p-1" role="radiogroup" aria-labelledby="bd-plan-label">
              @for (p of plans; track p) {
                @let on = b.plan === p;
                <button
                  type="button"
                  role="radio"
                  class="flex h-11 items-center justify-center gap-1.5 rounded-[inherit] text-sm font-semibold transition"
                  [class]="on ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
                  [attr.aria-checked]="on"
                  (click)="!on && change({ kind: 'plan', plan: p })"
                >
                  @if (p === 'pro') {
                    <be-icon name="crown" [size]="15" />
                  }
                  {{ planLabel[p] }}
                </button>
              }
            </div>
            <p class="mt-4 text-xs font-semibold text-muted">Access</p>
            <div class="mt-1.5 flex flex-wrap items-center justify-between gap-3">
              <p class="flex items-center gap-2 text-sm font-medium text-text">
                <span class="size-2 rounded-full" [class]="b.isActive ? 'bg-emerald-500' : 'bg-rose-500'" aria-hidden="true"></span>
                {{ b.isActive ? 'Active' : 'Suspended' }}
              </p>
              @if (b.isActive) {
                <button type="button" beBtn variant="outline" class="!text-rose-600 hover:!border-rose-500/40 hover:!bg-rose-500/8" (click)="change({ kind: 'active', isActive: false })">
                  <be-icon name="user-x" [size]="16" /> Suspend
                </button>
              } @else {
                <button type="button" beBtn (click)="change({ kind: 'active', isActive: true })"><be-icon name="rotate-ccw" [size]="16" /> Reactivate</button>
              }
            </div>
          </section>

          <!-- Contact -->
          <section class="card p-5" aria-labelledby="bd-contact">
            <h2 id="bd-contact" class="font-display text-lg font-bold">Contact</h2>
            <dl class="mt-3 space-y-3 text-sm">
              <div>
                <dt class="text-xs text-muted">Owner</dt>
                <dd class="break-all">
                  @if (b.ownerEmail) {
                    <a [href]="'mailto:' + b.ownerEmail" class="font-medium text-primary-ink hover:underline">{{ b.ownerEmail }}</a>
                  } @else {
                    <span class="text-muted">—</span>
                  }
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">Business email</dt>
                <dd class="break-all">
                  @if (d.email) {
                    <a [href]="'mailto:' + d.email" class="font-medium text-primary-ink hover:underline">{{ d.email }}</a>
                  } @else {
                    <span class="text-muted">—</span>
                  }
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">Phone</dt>
                <dd>
                  @if (d.phone) {
                    <a [href]="'tel:' + tel(d.phone)" class="font-medium text-primary-ink hover:underline">{{ d.phone }}</a>
                  } @else {
                    <span class="text-muted">—</span>
                  }
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">Address</dt>
                <dd class="text-text">{{ address(d) }}</dd>
              </div>
              <div>
                <dt class="text-xs text-muted">Booking page</dt>
                <dd class="font-mono text-xs break-all text-text">/b/{{ b.slug }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    } @else if (notFound()) {
      <be-empty-state icon="search-x" title="Business not found" message="It may have been removed, or the link is wrong.">
        <a beBtn variant="outline" routerLink="/admin/businesses">All businesses</a>
      </be-empty-state>
    } @else if (error(); as e) {
      <be-empty-state icon="alert-circle" title="Couldn't load this business" [message]="e">
        <button type="button" beBtn variant="outline" (click)="load(id())">Try again</button>
      </be-empty-state>
    } @else {
      <div aria-busy="true" aria-label="Loading business">
        <div class="mb-8 flex items-start gap-4">
          <div class="size-12 animate-pulse rounded-2xl bg-muted/15"></div>
          <div class="flex-1 space-y-2">
            <div class="h-7 w-56 max-w-full animate-pulse rounded bg-muted/15"></div>
            <div class="h-4 w-40 animate-pulse rounded bg-muted/10"></div>
          </div>
        </div>
        <div class="grid gap-4 lg:grid-cols-3">
          <div class="space-y-4 lg:col-span-2">
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
              @for (i of [1, 2, 3, 4, 5, 6]; track i) {
                <div class="h-20 animate-pulse rounded-theme bg-muted/10"></div>
              }
            </div>
            <div class="h-48 animate-pulse rounded-theme bg-muted/10"></div>
          </div>
          <div class="space-y-4">
            <div class="h-44 animate-pulse rounded-theme bg-muted/10"></div>
            <div class="h-56 animate-pulse rounded-theme bg-muted/10"></div>
          </div>
        </div>
      </div>
    }
  `,
})
export class AdminBusinessDetail {
  /** Route param (component input binding). */
  readonly id = input.required<string>();

  private readonly api = inject(AdminApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly title = inject(Title);

  protected readonly plans = PLANS;
  protected readonly planLabel = PLAN_LABEL;
  protected readonly intervalLabel = INTERVAL_LABEL;
  protected readonly subStatus = SUBSCRIPTION_STATUS;
  protected readonly audit = auditMeta;
  protected readonly summary = auditSummary;
  protected readonly toneClass: Record<string, string> = {
    neutral: 'bg-muted/12 text-muted',
    primary: 'bg-primary/12 text-primary-ink',
    accent: 'bg-accent/20 text-text',
    success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    warning: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    danger: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  };

  protected readonly detail = signal<AdminBusinessDetailDto | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly notFound = signal(false);
  private request?: Subscription;

  protected readonly trade = computed(() => tradeMeta(this.detail()?.business.trade));
  protected readonly numbers = computed(() => {
    const d = this.detail();
    if (!d) return [];
    const n = (v: number) => v.toLocaleString('en-IN');
    return [
      { label: 'Bookings 30d', value: n(d.business.bookings30d) },
      { label: 'Bookings total', value: n(d.bookingsTotal) },
      { label: 'Collected 30d', value: formatMoney(d.collected30d, d.currency) },
      { label: 'Last booking', value: d.business.lastBookingAt ? relativeDay(d.business.lastBookingAt) : 'Never' },
      { label: 'Clients', value: n(d.clients) },
      { label: 'Services', value: n(d.services) },
      { label: 'Staff', value: n(d.business.staff) },
    ];
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.load(id));
    });
    effect(() => {
      const name = this.detail()?.business.name;
      if (name) this.title.setTitle(`${name} · BookEase Admin`);
    });
  }

  protected date(iso: string | null, withTime = false): string {
    return formatDate(iso, withTime);
  }

  protected tel(phone: string): string {
    return phone.replace(/[^\d+]/g, '');
  }

  protected address(d: AdminBusinessDetailDto): string {
    return [d.address, d.business.city].filter((x) => !!x?.trim()).join(', ') || '—';
  }

  protected money(amount: number, currency: string): string {
    return formatMoney(amount, currency);
  }

  protected load(id: string): void {
    this.request?.unsubscribe();
    this.detail.set(null);
    this.error.set(null);
    this.notFound.set(false);
    this.request = this.api.business(id).subscribe({
      next: (d) => this.detail.set(d),
      error: (err) => {
        const p = parseProblem(err);
        if (p.status === 404 || p.status === 400) this.notFound.set(true);
        else this.error.set(problemMessage(p));
      },
    });
  }

  protected change(change: BusinessChange): void {
    const d = this.detail();
    if (!d) return;
    const name = d.business.name;
    this.dialogs
      .modal<AdminChangeDialog, ChangeDialogData, AdminBusinessDetailDto>(AdminChangeDialog, { businessId: d.business.id, businessName: name, change }, { role: 'alertdialog' })
      .closed.subscribe((updated) => {
        if (!updated) return;
        this.detail.set(updated);
        this.toast.success(changeToast(change, name));
      });
  }
}
