import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme/theme.service';
import { ALL_THEMES, THEME_REGISTRY } from '../../themes/registry';
import { TradeId, TradeTheme } from '../../themes/types';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { DemoDirectory } from './demo-directory';
import { DEFAULT_DEMO_TRADE, sampleBusinessName, themeStyle } from './demo-content';
import { FaqItem, FaqList } from './faq-list';
import { MarketingFooter } from './marketing-footer';
import { MarketingHeader } from './marketing-header';
import { PhonePreview } from './phone-preview';
import { freeMonths, getPlan, periodLabel, planPrice } from './plans';

const FAQ: FaqItem[] = [
  {
    q: 'Do my customers need an app or an account?',
    a: 'No. They open your booking link in any browser, pick a time and book. No download and no sign-up.',
  },
  {
    q: 'Which payment methods can I accept?',
    a: 'Pay at venue, UPI straight to your own UPI ID, and cards, UPI, netbanking and wallets through your own Razorpay account. You can ask for a deposit up front to cut no-shows, and refund from the dashboard.',
  },
  {
    q: 'Does BookEase hold my money?',
    a: 'No. UPI payments go to your UPI ID and online payments settle into your own Razorpay account.',
  },
  {
    q: 'How do reminders work?',
    a: 'BookEase emails reminders automatically at the times you choose. For WhatsApp, it prepares the message with the booking details and you send it in one tap.',
  },
  {
    q: 'Can I make the page look like my brand?',
    a: 'Yes. Your trade sets the look, wording and intake questions, and you can add your logo, a cover photo, your own brand colour and light or dark mode.',
  },
  {
    q: 'Is the Free plan really free?',
    a: 'Yes, with no time limit and no card needed. Upgrade to Pro when you add staff or need more bookings.',
  },
];

/** `/` — BookEase landing page. */
@Component({
  selector: 'be-marketing-home',
  imports: [RouterLink, Button, Icon, FaqList, MarketingFooter, MarketingHeader, PhonePreview],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let sel = selected();
    <be-marketing-header />

    <main id="main">
      <!-- Hero -->
      <section class="relative isolate overflow-hidden" aria-labelledby="hero-heading">
        <div class="hero-glow pointer-events-none absolute inset-0 -z-10" aria-hidden="true"></div>
        <div class="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:pb-24">
          <div class="fade-up text-center lg:text-left">
            <p class="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface-alt px-3 py-1.5 text-xs font-semibold text-muted shadow-sm lg:mx-0">
              <span class="size-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span> Free to start · UPI, cards &amp; pay at venue
            </p>
            <h1 id="hero-heading" class="font-display text-[2.5rem] leading-[1.05] font-extrabold tracking-tight text-balance text-text sm:text-6xl">
              Booking pages that look like <span class="text-primary-ink">your</span> business.
            </h1>
            <p class="mx-auto mt-5 max-w-xl text-base text-pretty text-muted sm:text-lg lg:mx-0">
              A branded booking link, payments and reminders, and a calm dashboard for your clients and staff. Ready-made for
              {{ tradeList }}.
            </p>
            <div class="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
              <a beBtn size="lg" routerLink="/auth/register">Create your booking page <be-icon name="arrow-right" [size]="18" /></a>
              <a beBtn size="lg" variant="outline" [routerLink]="['/demo', sel.id]">See the {{ sel.label }} demo</a>
            </div>
            <ul class="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted lg:justify-start">
              @for (p of promises; track p) {
                <li class="flex items-center gap-1.5"><be-icon name="check" [size]="16" class="text-emerald-700" /> {{ p }}</li>
              }
            </ul>
          </div>

          <div class="fade-up relative" style="animation-delay: 120ms">
            <p class="eyebrow mb-3 text-center" id="switcher-label">Tap a trade to re-theme the preview</p>
            <div class="mx-auto mb-6 grid max-w-md grid-cols-3 gap-2" role="group" aria-labelledby="switcher-label">
              @for (t of themes; track t.id) {
                @let on = t.id === sel.id;
                <button
                  type="button"
                  class="flex min-h-11 flex-col items-center justify-center gap-1 rounded-theme-sm border px-2 py-2 text-xs font-semibold transition duration-200"
                  [class]="on ? 'border-transparent shadow-md' : 'border-border bg-surface-alt text-text hover:-translate-y-0.5 hover:shadow-sm'"
                  [style.background]="on ? t.tokens.primary : null"
                  [style.color]="on ? t.tokens.primaryFg : null"
                  [attr.aria-pressed]="on"
                  (click)="trade.set(t.id)"
                >
                  <be-icon [name]="t.icon" [size]="18" />
                  <span class="leading-tight">{{ t.label }}</span>
                </button>
              }
            </div>

            <div class="relative mx-auto w-fit">
              <be-phone-preview [theme]="sel" [business]="business()" idPrefix="hero-phone" />

              <!-- Decorative notifications, themed with the selected trade -->
              <div class="float-card float-a hidden lg:flex" [style]="vars()" [class.dark]="sel.tokens.dark" aria-hidden="true">
                <span class="grid size-8 place-items-center rounded-full bg-primary text-primary-fg"><be-icon name="calendar-plus" [size]="16" /></span>
                <span>
                  <span class="block text-xs font-bold">New {{ sel.vocab.booking.toLowerCase() }}</span>
                  <span class="block text-[11px] text-muted">{{ sel.servicePresets[0]?.name }} · tomorrow</span>
                </span>
              </div>
              <div class="float-card float-b hidden lg:flex" [style]="vars()" [class.dark]="sel.tokens.dark" aria-hidden="true">
                <span class="grid size-8 place-items-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"><be-icon name="message-circle" [size]="16" /></span>
                <span>
                  <span class="block text-xs font-bold">Reminder ready</span>
                  <span class="block text-[11px] text-muted">WhatsApp · 24 h before</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Features -->
      <section id="features" class="border-t border-border bg-surface-alt/60 py-16 sm:py-24" aria-labelledby="features-heading">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <div class="mx-auto max-w-2xl text-center">
            <p class="eyebrow">Features</p>
            <h2 id="features-heading" class="mt-2 font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">Everything you need to fill your calendar</h2>
            <p class="mt-3 text-muted">From the first tap on your link to the reminder the day before.</p>
          </div>

          <div class="mt-12 grid gap-4 md:grid-cols-6">
            <article class="card feature md:col-span-4">
              <div class="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <span class="feature-icon"><be-icon name="link" [size]="20" /></span>
                  <h3 class="mt-4 font-display text-xl font-bold">Your own booking link and QR code</h3>
                  <p class="mt-2 text-sm text-muted">
                    A page with your name, logo and trade theme. Share it in your Instagram bio and WhatsApp status, or print the QR for your counter.
                  </p>
                </div>
                <div class="rounded-theme border border-border bg-surface p-4 text-center" aria-hidden="true">
                  <span class="mx-auto grid size-24 place-items-center rounded-theme-sm bg-surface-alt text-text shadow-sm"><be-icon name="qr-code" [size]="64" [stroke]="1.25" /></span>
                  <p class="mt-3 rounded-full bg-primary/10 px-3 py-1 font-mono text-[11px] text-primary-ink">{{ host }}/b/your-name</p>
                </div>
              </div>
            </article>

            <article class="card feature md:col-span-2">
              <span class="feature-icon"><be-icon name="calendar" [size]="20" /></span>
              <h3 class="mt-4 font-display text-xl font-bold">Calendar and clients</h3>
              <p class="mt-2 text-sm text-muted">Day, week and per-staff views. Client profiles with visit history, notes, tags and CSV export.</p>
            </article>

            <article class="card feature md:col-span-2">
              <span class="feature-icon"><be-icon name="wallet" [size]="20" /></span>
              <h3 class="mt-4 font-display text-xl font-bold">Get paid your way</h3>
              <ul class="mt-3 flex flex-wrap gap-1.5">
                @for (m of payMethods; track m.label) {
                  <li class="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-semibold">
                    <be-icon [name]="m.icon" [size]="14" class="text-primary-ink" /> {{ m.label }}
                  </li>
                }
              </ul>
              <p class="mt-3 text-sm text-muted">Take a deposit to cut no-shows, collect the rest at the venue, refund in a click.</p>
            </article>

            <article class="card feature md:col-span-2">
              <span class="feature-icon"><be-icon name="bell" [size]="20" /></span>
              <h3 class="mt-4 font-display text-xl font-bold">Reminders that get read</h3>
              <p class="mt-2 text-sm text-muted">
                Automatic email reminders on your schedule, and ready-to-send WhatsApp messages with the booking details and a manage link.
              </p>
            </article>

            <article class="card feature md:col-span-2" [style]="vars()" [class.dark]="sel.tokens.dark">
              <span class="feature-icon"><be-icon name="clipboard-list" [size]="20" /></span>
              <h3 class="mt-4 font-display text-xl font-bold">Intake forms per trade</h3>
              <p class="mt-2 text-sm text-muted">The questions your trade needs, asked at booking and saved to the client's profile. For {{ sel.label }}:</p>
              <ul class="mt-3 flex flex-wrap gap-1.5">
                @for (f of sel.intakeFields; track f.key) {
                  <li class="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary-ink">{{ f.label }}</li>
                }
              </ul>
            </article>
          </div>
        </div>
      </section>

      <!-- How it works -->
      <section id="how" class="py-16 sm:py-24" aria-labelledby="how-heading">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <div class="mx-auto max-w-2xl text-center">
            <p class="eyebrow">How it works</p>
            <h2 id="how-heading" class="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Live in three steps</h2>
          </div>
          <ol class="mt-12 grid gap-4 md:grid-cols-3">
            @for (s of steps; track s.title; let i = $index) {
              <li class="card relative p-6">
                <span class="font-display text-5xl font-extrabold text-primary-ink/75" aria-hidden="true">0{{ i + 1 }}</span>
                <h3 class="mt-2 flex items-center gap-2 font-display text-lg font-bold">
                  <be-icon [name]="s.icon" [size]="18" class="text-primary-ink" /> {{ s.title }}
                </h3>
                <p class="mt-2 text-sm text-muted">{{ s.text }}</p>
              </li>
            }
          </ol>
        </div>
      </section>

      <!-- Trades -->
      <section id="trades" class="border-y border-border bg-surface-alt/60 py-16 sm:py-24" aria-labelledby="trades-heading">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <div class="mx-auto max-w-2xl text-center">
            <p class="eyebrow">Trade themes</p>
            <h2 id="trades-heading" class="mt-2 font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
              {{ themes.length }} trades, each with its own personality
            </h2>
            <p class="mt-3 text-muted">Colours, fonts, wording and intake questions are set for your trade. Open a demo to see the full page.</p>
          </div>
          <ul class="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            @for (t of themes; track t.id; let i = $index) {
              <li class="fade-up" [style.animation-delay.ms]="i * 50">
                <a
                  [routerLink]="['/demo', t.id]"
                  class="trade-card group block h-full overflow-hidden rounded-theme border border-border bg-surface shadow-theme transition duration-300 hover:-translate-y-1 hover:shadow-xl"
                  [style]="tradeVars[t.id]"
                  [class.dark]="t.tokens.dark"
                >
                  <div class="trade-band relative flex h-24 items-start justify-between p-5 text-primary-fg">
                    <span class="grid size-11 place-items-center rounded-theme-sm bg-primary-fg/15 ring-1 ring-primary-fg/25"><be-icon [name]="t.icon" [size]="22" /></span>
                  </div>
                  <div class="p-5">
                    <h3 class="font-display text-xl font-bold">{{ t.label }}</h3>
                    <p class="mt-1 text-sm text-muted">{{ t.copy.heroTagline }}</p>
                    <ul class="mt-4 flex flex-wrap gap-1.5 text-[11px] font-semibold" [attr.aria-label]="t.label + ' wording'">
                      <li class="rounded-full bg-primary/10 px-2.5 py-1 text-primary-ink">{{ t.vocab.staffPlural }}</li>
                      <li class="rounded-full bg-primary/10 px-2.5 py-1 text-primary-ink">{{ t.vocab.clientPlural }}</li>
                      <li class="rounded-full bg-primary/10 px-2.5 py-1 text-primary-ink">{{ t.vocab.servicePlural }}</li>
                    </ul>
                    <p class="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-primary-ink">
                      See the {{ t.label }} demo <be-icon name="arrow-right" [size]="16" class="transition group-hover:translate-x-0.5" />
                    </p>
                  </div>
                </a>
              </li>
            }
          </ul>
        </div>
      </section>

      <!-- Pricing teaser -->
      <section id="pricing" class="py-16 sm:py-24" aria-labelledby="pricing-heading">
        <div class="mx-auto max-w-5xl px-4 sm:px-6">
          <div class="mx-auto max-w-2xl text-center">
            <p class="eyebrow">Pricing</p>
            <h2 id="pricing-heading" class="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Start free. Grow into Pro.</h2>
          </div>
          <div class="mt-10 grid gap-4 md:grid-cols-2">
            <article class="card p-6">
              <h3 class="font-display text-lg font-bold">{{ free.name }}</h3>
              <p class="mt-1 text-sm text-muted">{{ free.tagline }}</p>
              <p class="mt-4 font-display text-4xl font-extrabold">{{ money(free.price.monthly) }}<span class="text-base font-semibold text-muted"> forever</span></p>
              <ul class="mt-4 space-y-2 text-sm">
                @for (h of free.highlights.slice(0, 3); track h.text) {
                  <li class="flex gap-2"><be-icon name="check" [size]="16" class="mt-0.5 text-emerald-700" /> {{ h.text }}</li>
                }
              </ul>
            </article>
            <article class="card relative p-6 ring-2 ring-primary">
              <span class="absolute -top-3 right-5 rounded-full bg-primary px-3 py-0.5 text-xs font-bold text-primary-fg">Most popular</span>
              <h3 class="font-display text-lg font-bold">{{ pro.name }}</h3>
              <p class="mt-1 text-sm text-muted">{{ pro.tagline }}</p>
              <p class="mt-4 font-display text-4xl font-extrabold">
                {{ money(pro.price.monthly) }}<span class="text-base font-semibold text-muted">{{ period('monthly') }}</span>
              </p>
              <p class="mt-1 text-sm text-muted">or {{ money(pro.price.yearly) }}{{ period('yearly') }} ({{ proFreeMonths }} months free)</p>
              <ul class="mt-4 space-y-2 text-sm">
                @for (h of pro.highlights.slice(0, 3); track h.text) {
                  <li class="flex gap-2"><be-icon name="check" [size]="16" class="mt-0.5 text-emerald-700" /> {{ h.text }}</li>
                }
              </ul>
            </article>
          </div>
          <p class="mt-8 text-center">
            <a beBtn variant="outline" routerLink="/pricing">Compare plans <be-icon name="arrow-right" [size]="16" /></a>
          </p>
        </div>
      </section>

      <!-- FAQ -->
      <section id="faq" class="border-t border-border bg-surface-alt/60 py-16 sm:py-24" aria-labelledby="faq-heading">
        <div class="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 id="faq-heading" class="text-center font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Questions, answered</h2>
          <be-faq-list class="mt-10" [items]="faq" />
        </div>
      </section>

      <!-- Final CTA -->
      <section class="px-4 py-16 sm:px-6 sm:py-24" aria-labelledby="cta-heading">
        <div class="cta-band mx-auto max-w-5xl overflow-hidden rounded-theme-lg px-6 py-12 text-center text-primary-fg shadow-theme sm:px-12 sm:py-16">
          <h2 id="cta-heading" class="font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">Your booking page is five minutes away</h2>
          <p class="mx-auto mt-3 max-w-xl">Pick your trade, add your services and share the link. Free to start, no card needed.</p>
          <div class="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <a routerLink="/auth/register" class="cta-primary">Get started free <be-icon name="arrow-right" [size]="18" /></a>
            <a routerLink="/demo" class="cta-secondary">Explore the demos</a>
          </div>
        </div>
      </section>
    </main>

    <be-marketing-footer />
  `,
  styleUrl: './marketing.css',
  styles: `
    .hero-glow {
      background:
        radial-gradient(50% 45% at 85% 20%, color-mix(in oklab, var(--accent) 16%, transparent), transparent 70%),
        radial-gradient(60% 55% at 15% 0%, color-mix(in oklab, var(--primary) 16%, transparent), transparent 70%);
    }
    .float-card {
      position: absolute;
      align-items: center;
      gap: 0.6rem;
      padding: 0.6rem 0.85rem 0.6rem 0.6rem;
      border: 1px solid var(--border);
      border-radius: 1rem;
      background: var(--surface-alt);
      box-shadow: 0 16px 40px -16px rgb(15 23 42 / 0.35);
      white-space: nowrap;
      transition: background-color 300ms ease;
    }
    /* Sit mostly outside the phone so they never cover its text; shown from lg up where there's room. */
    .float-a {
      top: 34%;
      left: -10.5rem;
      animation: be-float 6s ease-in-out infinite;
    }
    .float-b {
      bottom: 12%;
      right: -10rem;
      animation: be-float 6s ease-in-out 1.5s infinite;
    }
    @keyframes be-float {
      0%,
      100% {
        transform: translateY(0);
      }
      50% {
        transform: translateY(-8px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .float-a,
      .float-b {
        animation: none;
      }
    }
    @media (max-width: 767px) {
      .float-a {
        left: -3.5rem;
      }
      .float-b {
        right: -3.5rem;
      }
    }
    .trade-band {
      background:
        radial-gradient(120% 120% at 100% 0%, color-mix(in oklab, var(--accent) 55%, transparent), transparent 60%),
        var(--primary);
    }
  `,
})
export class MarketingHome implements OnInit {
  private readonly theme = inject(ThemeService);
  private readonly demos = inject(DemoDirectory);

  protected readonly themes: readonly TradeTheme[] = ALL_THEMES;
  protected readonly tradeVars = Object.fromEntries(ALL_THEMES.map((t) => [t.id, themeStyle(t)])) as Record<TradeId, Record<string, string>>;
  protected readonly tradeList = listOf(ALL_THEMES.map((t) => t.label.toLowerCase()));
  protected readonly host = inject(DOCUMENT).location?.host || 'bookease.app';

  protected readonly trade = signal<TradeId>(DEFAULT_DEMO_TRADE);
  protected readonly selected = computed(() => THEME_REGISTRY[this.trade()]);
  protected readonly vars = computed(() => themeStyle(this.selected()));
  protected readonly business = computed(() => sampleBusinessName(this.demos.forTrade(this.trade())?.name));

  protected readonly promises = ['No card needed', 'Set up in minutes', 'INR, UPI and WhatsApp built in'];
  protected readonly payMethods = [
    { icon: 'banknote', label: 'Pay at venue' },
    { icon: 'smartphone', label: 'UPI' },
    { icon: 'credit-card', label: 'Cards via Razorpay' },
    { icon: 'shield-check', label: 'Deposits' },
  ];
  protected readonly steps = [
    { icon: 'palette', title: 'Pick your trade', text: 'Colours, fonts, wording and intake questions are set up for you. Make it yours with a logo and brand colour.' },
    { icon: 'list', title: 'Add your services', text: 'Start from ready-made services for your trade, then set prices, durations, deposits and staff.' },
    { icon: 'share', title: 'Share your link', text: 'Post it on Instagram and WhatsApp or print the QR. Bookings land in your calendar with reminders queued.' },
  ];

  protected readonly free = getPlan('free');
  protected readonly pro = getPlan('pro');
  protected readonly proFreeMonths = freeMonths(this.pro);
  protected readonly money = planPrice;
  protected readonly period = periodLabel;
  protected readonly faq = FAQ;

  ngOnInit(): void {
    this.theme.reset();
    // Each trade card previews its own display font.
    for (const t of this.themes) this.theme.loadFonts(t);
  }
}

/** "a, b and c". */
function listOf(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
