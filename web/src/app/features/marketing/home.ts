import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { ALL_THEMES } from '../../themes/registry';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';

/** Phase 0 marketing placeholder (full landing + pricing arrive in Phase 6). */
@Component({
  selector: 'be-marketing-home',
  imports: [RouterLink, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative min-h-dvh overflow-hidden">
      <div
        class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(60%_60%_at_50%_0%,color-mix(in_oklab,var(--primary)_16%,transparent),transparent)]"
      ></div>

      <header class="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <a routerLink="/" class="flex items-center gap-2 font-display text-lg font-extrabold text-text">
          <span class="grid size-9 place-items-center rounded-xl bg-primary text-primary-fg shadow-md"><be-icon name="calendar" [size]="18" /></span>
          BookEase
        </a>
        <nav class="flex items-center gap-2">
          @if (auth.isAuthenticated()) {
            <a beBtn [routerLink]="auth.homeUrl()">Open dashboard <be-icon name="arrow-right" [size]="16" /></a>
          } @else {
            <a beBtn variant="ghost" routerLink="/auth/login">Log in</a>
            <a beBtn routerLink="/auth/register">Get started</a>
          }
        </nav>
      </header>

      <main class="mx-auto max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-16">
        <section class="mx-auto max-w-3xl text-center fade-up">
          <p class="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface-alt px-3 py-1 text-xs font-semibold text-muted shadow-sm">
            <span class="size-1.5 rounded-full bg-emerald-500"></span> Free to start · UPI, cards &amp; pay-at-venue
          </p>
          <h1 class="font-display text-4xl leading-[1.08] font-extrabold tracking-tight text-text sm:text-6xl">
            Booking pages that look like <span class="text-primary">your</span> business.
          </h1>
          <p class="mx-auto mt-5 max-w-2xl text-base text-muted sm:text-lg">
            BookEase gives salons, clinics, tutors, driving schools, detailing studios and pet groomers a branded booking
            link and a calm dashboard for clients, staff and payments.
          </p>
          <div class="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <a beBtn size="lg" routerLink="/auth/register">Create your booking page <be-icon name="arrow-right" [size]="18" /></a>
            <a beBtn size="lg" variant="outline" routerLink="/auth/login">I already have an account</a>
          </div>
        </section>

        <section class="mt-16 sm:mt-24" aria-labelledby="trades-heading">
          <h2 id="trades-heading" class="eyebrow mb-6 text-center">One platform · six trade-ready themes</h2>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            @for (t of themes; track t.id; let i = $index) {
              <article
                class="group fade-up overflow-hidden border shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl"
                [style.animation-delay.ms]="i * 60"
                [style.background]="t.tokens.surface"
                [style.border-color]="t.tokens.border"
                [style.border-radius]="t.tokens.radius"
                [style.color]="t.tokens.text"
              >
                <div class="relative h-24 p-5" [style.background]="'linear-gradient(135deg,' + t.tokens.primary + ',' + t.tokens.primary + 'cc 60%,' + t.tokens.accent + ')'">
                  <span
                    class="grid size-11 place-items-center rounded-xl bg-white/20 backdrop-blur"
                    [style.color]="t.tokens.primaryFg"
                  >
                    <be-icon [name]="t.icon" [size]="22" />
                  </span>
                </div>
                <div class="p-5">
                  <h3 class="text-xl font-bold" [style.font-family]="fontOf(t.fonts.display)">{{ t.label }}</h3>
                  <p class="mt-1 text-sm" [style.color]="t.tokens.muted">{{ t.copy.heroTagline }}</p>
                  <div class="mt-4 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span class="rounded-full px-2.5 py-1" [style.background]="t.tokens.primary + '1f'" [style.color]="t.tokens.primary">
                      {{ t.vocab.staffPlural }}
                    </span>
                    <span class="rounded-full px-2.5 py-1" [style.background]="t.tokens.primary + '1f'" [style.color]="t.tokens.primary">
                      {{ t.vocab.clientPlural }}
                    </span>
                    <span class="rounded-full px-2.5 py-1" [style.background]="t.tokens.primary + '1f'" [style.color]="t.tokens.primary">
                      {{ t.vocab.servicePlural }}
                    </span>
                  </div>
                </div>
              </article>
            }
          </div>
        </section>
      </main>
    </div>
  `,
})
export class MarketingHome implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly theme = inject(ThemeService);
  protected readonly themes = ALL_THEMES;

  protected fontOf(family: string): string {
    return `"${family}", sans-serif`;
  }

  ngOnInit(): void {
    this.theme.reset();
    // Preview each trade's display font on its card.
    for (const t of this.themes) this.theme.loadFonts(t);
  }
}
