import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme/theme.service';
import { Button } from '../../shared/ui/button';
import { Chip } from '../../shared/ui/card';
import { Icon } from '../../shared/ui/icon';
import { FaqItem, FaqList } from './faq-list';
import { MarketingFooter } from './marketing-footer';
import { MarketingHeader } from './marketing-header';
import { BillingCycle, PLANS, PLAN_FEATURES, Plan, freeMonths, getPlan, monthlyEquivalent, periodLabel, planPrice, priceFor } from './plans';

const FAQ: FaqItem[] = [
  {
    q: 'Do I need a card to start?',
    a: 'No. Sign up and create your page on the Free plan. You only pay when you choose Pro.',
  },
  {
    q: 'Can I switch plans later?',
    a: 'Yes. Your booking page, services, clients and bookings stay exactly as they are when you move between Free and Pro.',
  },
  {
    q: 'Does BookEase take a commission on payments?',
    a: 'No commission today. Online payments go through your own Razorpay account at Razorpay’s standard fees, and UPI and pay-at-venue payments come to you directly.',
  },
  {
    q: 'How does yearly billing work?',
    a: 'Pay for the year up front and you get two months free compared with paying monthly.',
  },
  {
    q: 'What does “Coming soon” mean?',
    a: 'Packages and custom domains are being built now. They will be part of Pro when they launch.',
  },
];

/** `/pricing` — Free vs Pro (plan data lives in plans.ts). */
@Component({
  selector: 'be-pricing',
  imports: [RouterLink, Button, Chip, Icon, FaqList, MarketingFooter, MarketingHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styleUrl: './marketing.css',
  template: `
    <be-marketing-header />

    <main id="main">
      <section class="relative isolate overflow-hidden" aria-labelledby="pricing-heading">
        <div class="pricing-glow pointer-events-none absolute inset-0 -z-10" aria-hidden="true"></div>
        <div class="mx-auto max-w-5xl px-4 pt-12 pb-10 text-center sm:px-6 sm:pt-20">
          <p class="eyebrow">Pricing</p>
          <h1 id="pricing-heading" class="mt-2 font-display text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">
            Simple pricing that grows with you
          </h1>
          <p class="mx-auto mt-4 max-w-xl text-muted sm:text-lg">Start free with everything you need to take bookings. Upgrade when your team and calendar grow.</p>

          <div class="mt-8 inline-flex rounded-full border border-border bg-surface-alt p-1 shadow-sm" role="group" aria-label="Billing period">
            @for (c of cycles; track c.id) {
              <button
                type="button"
                class="inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition"
                [class]="cycle() === c.id ? 'bg-primary text-primary-fg shadow-sm' : 'text-muted hover:text-text'"
                [attr.aria-pressed]="cycle() === c.id"
                (click)="cycle.set(c.id)"
              >
                {{ c.label }}
                @if (c.id === 'yearly') {
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-bold"
                    [class]="cycle() === 'yearly' ? 'bg-primary-fg/20 text-primary-fg' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'"
                    >{{ proFreeMonths }} months free</span
                  >
                }
              </button>
            }
          </div>
        </div>

        <div class="mx-auto grid max-w-4xl gap-5 px-4 pb-16 sm:px-6 md:grid-cols-2">
          @for (p of plans; track p.id) {
            <article class="card relative flex flex-col p-6 sm:p-8" [class.ring-2]="p.featured" [class.ring-primary]="p.featured" [attr.aria-labelledby]="'plan-' + p.id">
              @if (p.featured) {
                <span class="absolute -top-3 right-6 rounded-full bg-primary px-3 py-0.5 text-xs font-bold text-primary-fg">Most popular</span>
              }
              <h2 [id]="'plan-' + p.id" class="font-display text-xl font-bold">{{ p.name }}</h2>
              <p class="mt-1 text-sm text-muted">{{ p.tagline }}</p>

              <p class="mt-6 flex items-baseline gap-1">
                <span class="font-display text-5xl font-extrabold tracking-tight">{{ money(price(p)) }}</span>
                <span class="font-semibold text-muted">{{ p.price.monthly ? period(cycle()) : 'forever' }}</span>
              </p>
              <p class="mt-1 min-h-5 text-sm text-muted">
                @if (p.price.monthly && cycle() === 'yearly') {
                  About {{ money(monthlyEq(p)) }}/month, billed yearly
                } @else if (p.price.monthly) {
                  Or {{ money(p.price.yearly) }}/year with {{ proFreeMonths }} months free
                } @else {
                  No card needed
                }
              </p>

              <ul class="mt-6 flex-1 space-y-2.5 text-sm">
                @for (h of p.highlights; track h.text) {
                  <li class="flex gap-2.5">
                    <be-icon name="check" [size]="18" class="mt-px text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {{ h.text }}
                      @if (h.soon) {
                        <be-chip tone="warning" class="ml-1">Coming soon</be-chip>
                      }
                    </span>
                  </li>
                }
              </ul>

              <a beBtn size="lg" class="mt-8 w-full" [variant]="p.featured ? 'primary' : 'outline'" [routerLink]="p.cta.link">{{ p.cta.label }}</a>
              @if (p.featured) {
                <p class="mt-3 text-center text-xs text-muted">Pro billing opens soon. Start free today and upgrade when it does.</p>
              }
            </article>
          }
        </div>
      </section>

      <!-- Comparison -->
      <section class="border-t border-border bg-surface-alt/60 py-16 sm:py-20" aria-labelledby="compare-heading">
        <div class="mx-auto max-w-4xl px-4 sm:px-6">
          <h2 id="compare-heading" class="text-center font-display text-3xl font-extrabold tracking-tight">Compare plans</h2>
          <div class="card mt-10 overflow-x-auto p-0">
            <table class="w-full min-w-[22rem] border-collapse text-left text-sm">
              <caption class="sr-only">Features included in the Free and Pro plans</caption>
              <thead>
                <tr class="border-b border-border">
                  <th scope="col" class="px-4 py-4 font-semibold text-muted sm:px-6">Feature</th>
                  <th scope="col" class="w-24 px-3 py-4 text-center font-display font-bold sm:w-36">Free</th>
                  <th scope="col" class="w-24 px-3 py-4 text-center font-display font-bold text-primary-ink sm:w-36">Pro</th>
                </tr>
              </thead>
              <tbody>
                @for (f of features; track f.label) {
                  <tr class="border-b border-border last:border-0">
                    <th scope="row" class="px-4 py-3.5 font-medium sm:px-6">
                      <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {{ f.label }}
                        @if (f.soon) {
                          <be-chip tone="warning">Coming soon</be-chip>
                        }
                      </span>
                      @if (f.hint) {
                        <span class="mt-0.5 block text-xs font-normal text-muted">{{ f.hint }}</span>
                      }
                    </th>
                    @for (v of [f.free, f.pro]; track $index) {
                      <td class="px-3 py-3.5 text-center">
                        @if (v === true) {
                          <be-icon name="check" [size]="18" class="text-emerald-600 dark:text-emerald-400" /><span class="sr-only">Included</span>
                        } @else if (v === false) {
                          <be-icon name="minus" [size]="18" class="text-muted" /><span class="sr-only">Not included</span>
                        } @else {
                          <span class="font-semibold">{{ v }}</span>
                        }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="py-16 sm:py-20" aria-labelledby="pricing-faq-heading">
        <div class="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 id="pricing-faq-heading" class="text-center font-display text-3xl font-extrabold tracking-tight">Pricing questions</h2>
          <be-faq-list class="mt-10" [items]="faq" />
        </div>
      </section>

      <section class="px-4 pb-16 sm:px-6 sm:pb-24" aria-labelledby="pricing-cta-heading">
        <div class="cta-band mx-auto max-w-5xl overflow-hidden rounded-theme-lg px-6 py-12 text-center text-primary-fg shadow-theme sm:px-12 sm:py-14">
          <h2 id="pricing-cta-heading" class="font-display text-3xl font-extrabold tracking-tight text-balance">Take your first booking today</h2>
          <p class="mx-auto mt-3 max-w-xl">Set up takes a few minutes. Free forever for a solo professional.</p>
          <div class="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <a routerLink="/auth/register" class="cta-primary">Create your page <be-icon name="arrow-right" [size]="18" /></a>
            <a routerLink="/demo" class="cta-secondary">See a demo first</a>
          </div>
        </div>
      </section>
    </main>

    <be-marketing-footer />
  `,
  styles: `
    .pricing-glow {
      background: radial-gradient(60% 50% at 50% 0%, color-mix(in oklab, var(--primary) 14%, transparent), transparent 70%);
    }
  `,
})
export class Pricing implements OnInit {
  private readonly theme = inject(ThemeService);

  protected readonly plans: readonly Plan[] = PLANS;
  protected readonly features = PLAN_FEATURES;
  protected readonly faq = FAQ;
  protected readonly cycle = signal<BillingCycle>('monthly');
  protected readonly cycles: { id: BillingCycle; label: string }[] = [
    { id: 'monthly', label: 'Monthly' },
    { id: 'yearly', label: 'Yearly' },
  ];
  protected readonly proFreeMonths = freeMonths(getPlan('pro'));
  protected readonly money = planPrice;
  protected readonly period = periodLabel;
  protected readonly monthlyEq = monthlyEquivalent;

  protected price(p: Plan): number {
    return priceFor(p, this.cycle());
  }

  ngOnInit(): void {
    this.theme.reset();
  }
}
