import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { BillingApi } from '../../../core/api/api';
import { BillingDto, BillingInterval } from '../../../core/api/models';
import { parseProblem } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { RazorpayCheckout } from '../../../core/payments/razorpay-checkout';
import { TenantService, formatMoney } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { ToastService } from '../../../core/toast/toast.service';
import { Button } from '../../../shared/ui/button';
import { Chip, ChipTone } from '../../../shared/ui/card';
import { Confetti } from '../../../shared/ui/confetti';
import { DialogService } from '../../../shared/ui/dialog';
import { Icon } from '../../../shared/ui/icon';
import { getPlan } from '../../marketing/plans';
import { BillingState, billingErrorMessage, billingState, canSubscribe, paymentFailed, priceFor, usageMeter, yearlySaving } from './billing-math';

const STATE_CHIP: Record<BillingState, { label: string; tone: ChipTone }> = {
  free: { label: 'Free', tone: 'neutral' },
  active: { label: 'Active', tone: 'success' },
  cancelling: { label: 'Cancelled', tone: 'warning' },
  halted: { label: 'Payment failed', tone: 'danger' },
  granted: { label: 'Active', tone: 'success' },
};

const INTERVALS: { id: BillingInterval; label: string }[] = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
];

/** Settings → Plan & billing: the business's BookEase plan, Free usage, upgrade to Pro (Razorpay subscription) and cancel. */
@Component({
  selector: 'be-billing-settings',
  imports: [Button, Chip, Confetti, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (billing(); as b) {
      <div class="grid items-start gap-6" [class]="showUpgrade() ? 'xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]' : 'max-w-3xl'">
        <div class="grid gap-6">
          @if (justUpgraded()) {
            <section class="card relative overflow-hidden p-5 sm:p-7" aria-labelledby="bl-welcome" role="status">
              <be-confetti />
              <div class="relative flex items-start gap-4">
                <span class="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary-ink"><be-icon name="crown" [size]="22" /></span>
                <div>
                  <h2 id="bl-welcome" class="font-display text-lg font-bold text-text">Welcome to BookEase Pro</h2>
                  <p class="mt-1 text-sm text-muted">Your upgrade is confirmed. Everything in Pro is switched on for {{ businessName() }} right away.</p>
                </div>
              </div>
            </section>
          }

          <!-- Current plan -->
          <section class="card p-5 sm:p-7" aria-labelledby="bl-plan">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="grid size-11 shrink-0 place-items-center rounded-2xl" [class]="b.plan === 'pro' ? 'bg-primary text-primary-fg' : 'bg-primary/10 text-primary-ink'">
                  <be-icon [name]="b.plan === 'pro' ? 'crown' : 'store'" [size]="20" />
                </span>
                <div>
                  <p class="text-xs font-semibold text-muted">Your plan</p>
                  <h2 id="bl-plan" class="font-display text-xl font-bold text-text">BookEase {{ b.plan === 'pro' ? 'Pro' : 'Free' }}</h2>
                </div>
              </div>
              <be-chip [tone]="chip().tone">{{ chip().label }}</be-chip>
            </div>

            @switch (state()) {
              @case ('active') {
                <dl class="mt-5 grid gap-4 sm:grid-cols-3">
                  <div>
                    <dt class="text-xs text-muted">Billing</dt>
                    <dd class="mt-0.5 text-sm font-semibold text-text">{{ money(b.subscription!.amount, b.subscription!.currency) }} {{ b.subscription!.interval === 'yearly' ? 'a year' : 'a month' }}</dd>
                  </div>
                  <div>
                    <dt class="text-xs text-muted">Next renewal</dt>
                    <dd class="mt-0.5 text-sm font-semibold text-text">{{ periodEnd() || 'With your next payment' }}</dd>
                  </div>
                  <div>
                    <dt class="text-xs text-muted">Paid with</dt>
                    <dd class="mt-0.5 text-sm font-semibold text-text">Razorpay</dd>
                  </div>
                </dl>
              }
              @case ('cancelling') {
                <p class="mt-5 text-sm text-text">
                  <strong>Pro until {{ periodEnd() || 'the end of this billing period' }}.</strong>
                  <span class="text-muted"> You won't be charged again, and you can subscribe again after that date. Then your business moves to Free; your {{ vocab().bookingPlural.toLowerCase() }} and {{ vocab().clientPlural.toLowerCase() }} stay as they are.</span>
                </p>
              }
              @case ('halted') {
                <div class="mt-5 flex gap-3 rounded-theme-sm bg-rose-500/10 p-4 text-sm text-rose-800 dark:text-rose-200" role="alert">
                  <be-icon name="alert-circle" [size]="18" class="mt-0.5 shrink-0" />
                  <p>
                    <strong>Your last renewal payment didn't go through.</strong>
                    Razorpay will try again. Check the card or UPI mandate from Razorpay's email, or contact BookEase support. Pro stays on for now.
                  </p>
                </div>
              }
              @case ('granted') {
                <p class="mt-5 flex items-center gap-2 text-sm text-text">
                  <be-icon name="check-circle" [size]="17" class="text-emerald-600 dark:text-emerald-400" />
                  Pro is active for {{ businessName() }}. There's nothing to pay here.
                </p>
              }
              @default {
                <p class="mt-5 text-sm text-muted">
                  Free includes {{ b.usage.staffLimit }} {{ (b.usage.staffLimit === 1 ? vocab().staff : vocab().staffPlural).toLowerCase() }} and
                  {{ b.usage.bookingsLimit }} {{ vocab().bookingPlural.toLowerCase() }} a month, with your booking page, payments and calendar.
                </p>
                @if (lapsed()) {
                  <p class="mt-3 flex gap-2 rounded-theme-sm bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200" role="note">
                    <be-icon name="info" [size]="17" class="mt-0.5 shrink-0" />
                    Your Pro subscription ended because a renewal payment didn't go through. Upgrade again any time.
                  </p>
                }
              }
            }

            <!-- Usage -->
            <div class="mt-6 grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
              @for (m of meters(); track m.label) {
                <div>
                  <div class="flex items-baseline justify-between gap-3 text-sm">
                    <span id="bl-m-{{ $index }}" class="font-medium text-text">{{ m.label }}</span>
                    <span class="font-semibold text-text tabular-nums">
                      {{ m.count }}@if (b.plan === 'free') {<span class="font-medium text-muted"> of {{ m.limit }}</span>}
                    </span>
                  </div>
                  @if (b.plan === 'free') {
                    <div
                      class="mt-2 h-2 rounded-full bg-muted/12"
                      role="meter"
                      [attr.aria-labelledby]="'bl-m-' + $index"
                      aria-valuemin="0"
                      [attr.aria-valuemax]="m.limit"
                      [attr.aria-valuenow]="m.count"
                      [attr.aria-valuetext]="m.count + ' of ' + m.limit + ' included'"
                    >
                      <div class="h-full rounded-full transition-[width] duration-500" [style.width.%]="m.meter.pct" [class]="m.meter.near ? 'bg-amber-500' : 'bg-primary'"></div>
                    </div>
                    <p class="mt-1.5 text-xs text-muted">{{ m.hint }}</p>
                  } @else {
                    <p class="mt-1 text-xs text-muted">Unlimited on Pro</p>
                  }
                </div>
              }
            </div>

            @if (state() === 'active' && isOwner()) {
              <div class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                <p class="text-xs text-muted">Cancel any time. Pro stays on until the period you've paid for ends.</p>
                <button type="button" beBtn variant="outline" [loading]="cancelling()" (click)="cancel()">Cancel subscription</button>
              </div>
            }
          </section>

          @if (actionError()) {
            <p class="rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ actionError() }}</p>
          }

          @if (!isOwner() && !showUpgrade()) {
            <p class="rounded-theme-sm border border-border bg-surface p-4 text-sm text-muted" role="note">
              <be-icon name="lock" [size]="15" class="mr-1 inline-block align-[-2px]" /> Only the business owner can change the plan.
            </p>
          }
        </div>

        <!-- Upgrade -->
        @if (showUpgrade()) {
          <section class="card relative overflow-hidden p-5 sm:p-7 xl:sticky xl:top-6" aria-labelledby="bl-pro">
            <div class="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-primary/10 blur-2xl" aria-hidden="true"></div>
            <div class="relative">
              <p class="eyebrow mb-1.5">{{ state() === 'cancelling' ? 'Keep Pro' : 'Upgrade' }}</p>
              <h2 id="bl-pro" class="font-display text-xl font-bold text-text">BookEase Pro</h2>
              <p class="mt-1 text-sm text-muted">{{ pro.tagline }}</p>

              <div class="mt-5 inline-flex rounded-theme-sm border border-border bg-surface p-1" role="radiogroup" aria-label="Billing period">
                @for (i of intervals; track i.id) {
                  <button
                    type="button"
                    role="radio"
                    class="flex min-h-11 items-center gap-2 rounded-theme-sm px-4 text-sm font-semibold transition"
                    [class]="interval() === i.id ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
                    [attr.aria-checked]="interval() === i.id"
                    (click)="interval.set(i.id)"
                  >
                    {{ i.label }}
                    @if (i.id === 'yearly' && saving().pct > 0) {
                      <span class="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">−{{ saving().pct }}%</span>
                    }
                  </button>
                }
              </div>

              <p class="mt-5 flex items-baseline gap-1">
                <span class="font-display text-4xl font-bold text-text tabular-nums">{{ money(price(), b.prices.currency) }}</span>
                <span class="text-sm text-muted">{{ interval() === 'yearly' ? '/year' : '/month' }}</span>
              </p>
              <p class="mt-1 min-h-5 text-xs text-muted" aria-live="polite">
                @if (interval() === 'yearly') {
                  {{ money(saving().perMonth, b.prices.currency) }} a month · save {{ money(saving().amount, b.prices.currency) }} a year
                  @if (saving().freeMonths > 0) { ({{ saving().freeMonths }} months free) }
                } @else {
                  Billed monthly. Switch to yearly to save {{ money(saving().amount, b.prices.currency) }}.
                }
              </p>

              <ul class="mt-5 grid gap-2.5">
                @for (h of pro.highlights; track h.text) {
                  <li class="flex items-start gap-2.5 text-sm text-text">
                    <span class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/12 text-primary-ink"><be-icon name="check" [size]="13" /></span>
                    <span>
                      {{ h.text }}
                      @if (h.soon) {
                        <be-chip class="ml-1">Coming soon</be-chip>
                      }
                    </span>
                  </li>
                }
              </ul>

              <div class="mt-6">
                @if (!isOwner()) {
                  <p class="text-sm text-muted">Ask the business owner to upgrade.</p>
                } @else if (!b.onlineUpgradeAvailable) {
                  <div class="flex gap-3 rounded-theme-sm border border-border bg-surface p-4 text-sm" role="note">
                    <be-icon name="info" [size]="18" class="mt-0.5 shrink-0 text-primary-ink" />
                    <p class="text-muted">
                      <strong class="text-text">Online upgrade isn't switched on yet.</strong>
                      Contact BookEase support and we'll move {{ businessName() }} to Pro for you.
                    </p>
                  </div>
                } @else {
                  <button type="button" beBtn size="lg" [block]="true" [loading]="upgrading()" (click)="upgrade()">
                    <be-icon name="zap" [size]="18" />
                    {{ state() === 'cancelling' ? 'Keep Pro' : 'Upgrade to Pro' }} · {{ money(price(), b.prices.currency) }}{{ interval() === 'yearly' ? '/year' : '/month' }}
                  </button>
                  <p class="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
                    <be-icon name="lock" [size]="13" /> Secure payment by Razorpay · UPI AutoPay or card · cancel any time
                  </p>
                }
              </div>
            </div>
          </section>
        }
      </div>
    } @else if (loadError()) {
      <div class="rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
        {{ loadError() }} <button type="button" class="ml-2 min-h-11 font-semibold underline" (click)="load()">Retry</button>
      </div>
    } @else {
      <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]" aria-busy="true" aria-label="Loading plan">
        <div class="card h-80 animate-pulse"></div>
        <div class="card h-[28rem] animate-pulse"></div>
      </div>
    }
  `,
})
export class BillingSettingsPage {
  private readonly api = inject(BillingApi);
  private readonly checkout = inject(RazorpayCheckout);
  private readonly tenant = inject(TenantService);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  protected readonly isOwner = inject(AuthService).isOwner;
  protected readonly vocab = inject(ThemeService).vocab;

  protected readonly pro = getPlan('pro');
  protected readonly intervals = INTERVALS;

  protected readonly billing = signal<BillingDto | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly interval = signal<BillingInterval>('yearly');
  protected readonly upgrading = signal(false);
  protected readonly cancelling = signal(false);
  protected readonly justUpgraded = signal(false);

  protected readonly businessName = computed(() => this.tenant.business()?.name ?? 'your business');
  protected readonly state = computed<BillingState>(() => {
    const b = this.billing();
    return b ? billingState(b) : 'free';
  });
  protected readonly chip = computed(() => {
    const s = this.state();
    const end = this.periodEnd();
    return s === 'cancelling' && end ? { label: `Ends ${end}`, tone: STATE_CHIP.cancelling.tone } : STATE_CHIP[s];
  });
  protected readonly lapsed = computed(() => this.state() === 'free' && paymentFailed(this.billing()?.subscription));
  protected readonly showUpgrade = computed(() => {
    const b = this.billing();
    if (!b) return false;
    const s = this.state();
    // Free: always show what Pro adds. A cancelled plan runs to its end date first (no double charge).
    return s === 'free';
  });
  protected readonly saving = computed(() => yearlySaving(this.billing()?.prices ?? { monthly: 0, yearly: 0 }));
  protected readonly price = computed(() => priceFor(this.billing()?.prices ?? { monthly: 0, yearly: 0 }, this.interval()));

  protected readonly periodEnd = computed(() => {
    const iso = this.billing()?.subscription?.currentPeriodEnd;
    if (!iso) return '';
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: this.tenant.timeZone() }).format(new Date(iso));
  });

  protected readonly meters = computed(() => {
    const b = this.billing();
    if (!b) return [];
    const v = this.vocab();
    const u = b.usage;
    const staff = usageMeter(u.staffCount, u.staffLimit);
    const bookings = usageMeter(u.bookingsThisMonth, u.bookingsLimit);
    return [
      {
        label: v.staffPlural,
        count: u.staffCount,
        limit: u.staffLimit,
        meter: staff,
        hint: staff.reached ? `Pro adds more ${v.staffPlural.toLowerCase()} to your team.` : `Free includes ${u.staffLimit}.`,
      },
      {
        label: `${v.bookingPlural} this month`,
        count: u.bookingsThisMonth,
        limit: u.bookingsLimit,
        meter: bookings,
        hint: bookings.reached
          ? `You've used this month's Free allowance. Pro has no monthly cap.`
          : `Free includes ${u.bookingsLimit} a month. Resets on the 1st.`,
      },
    ];
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.billing.set(await firstValueFrom(this.api.get()));
    } catch (err) {
      const p = parseProblem(err);
      this.loadError.set(billingErrorMessage(p.code, p.detail, p.status === 403 ? "You don't have access to the plan details." : p.title));
    }
  }

  protected async upgrade(): Promise<void> {
    if (this.upgrading() || !this.isOwner()) return;
    this.upgrading.set(true);
    this.actionError.set(null);
    try {
      const dto = await firstValueFrom(this.api.subscribe(this.interval()));
      const result = await this.checkout.openSubscription(dto, this.checkout.themeColor());
      if (result.kind === 'dismissed') {
        this.toast.info("Upgrade not finished. You haven't been charged.");
        return;
      }
      const billing = await firstValueFrom(this.api.verify(result.verify));
      this.billing.set(billing);
      if (billing.plan === 'pro') {
        this.justUpgraded.set(true);
        this.toast.success("You're on BookEase Pro");
      } else {
        this.toast.info("Payment received. We're confirming it with Razorpay; this page will show Pro in a minute.");
        setTimeout(() => void this.load(), 15_000);
      }
    } catch (err) {
      const p = parseProblem(err);
      this.actionError.set(billingErrorMessage(p.code, p.detail, "Couldn't start the upgrade. Please try again."));
      if (p.code === 'already_subscribed' || p.code === 'billing_unavailable') void this.load();
    } finally {
      this.upgrading.set(false);
    }
  }

  protected cancel(): void {
    if (this.cancelling() || !this.isOwner()) return;
    const end = this.periodEnd();
    this.dialogs
      .confirm({
        title: 'Cancel BookEase Pro?',
        message: `You won't be charged again. Pro stays on ${end ? `until ${end}` : 'until the end of this billing period'}, then your business moves to Free.`,
        confirmLabel: 'Yes, cancel Pro',
        danger: true,
      })
      .subscribe(async (ok) => {
        if (!ok) return;
        this.cancelling.set(true);
        this.actionError.set(null);
        try {
          this.billing.set(await firstValueFrom(this.api.cancel()));
          this.justUpgraded.set(false);
          const until = this.periodEnd();
          this.toast.success(until ? `Subscription cancelled. Pro stays on until ${until}.` : 'Subscription cancelled.');
        } catch (err) {
          const p = parseProblem(err);
          this.actionError.set(billingErrorMessage(p.code, p.detail, "Couldn't cancel the subscription. Please try again."));
          if (p.code === 'not_subscribed') void this.load();
        } finally {
          this.cancelling.set(false);
        }
      });
  }

  protected money(amount: number, currency?: string): string {
    return formatMoney(amount, currency ?? this.tenant.currency());
  }
}
