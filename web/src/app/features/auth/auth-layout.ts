import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { ThemeService } from '../../core/theme/theme.service';
import { ALL_THEMES } from '../../themes/registry';
import { Icon } from '../../shared/ui/icon';

/** Split layout: brand showcase on the left (desktop), form on the right. */
@Component({
  selector: 'be-auth-layout',
  imports: [RouterOutlet, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside
        class="relative hidden overflow-hidden bg-[linear-gradient(150deg,#1e1b4b_0%,#312e81_45%,#4f46e5_100%)] p-10 text-white lg:flex lg:flex-col"
      >
        <div class="pointer-events-none absolute -top-32 -right-24 size-[28rem] rounded-full bg-fuchsia-500/25 blur-3xl"></div>
        <div class="pointer-events-none absolute -bottom-40 -left-20 size-[26rem] rounded-full bg-cyan-400/20 blur-3xl"></div>

        <a routerLink="/" class="relative flex items-center gap-2 font-display text-lg font-extrabold">
          <span class="grid size-9 place-items-center rounded-xl bg-white/15 backdrop-blur"><be-icon name="calendar" [size]="18" /></span>
          BookEase
        </a>

        <div class="relative mt-auto max-w-md">
          <h2 class="font-display text-4xl leading-tight font-extrabold">Your calendar, your brand, your clients — in one place.</h2>
          <p class="mt-4 text-white/70">Set up in five minutes. Share one link. Get booked while you work.</p>

          <div class="mt-10 grid grid-cols-3 gap-3">
            @for (t of themes; track t.id) {
              <div class="rounded-2xl border border-white/10 bg-white/8 p-3 backdrop-blur-sm">
                <span class="mb-2 grid size-8 place-items-center rounded-lg" [style.background]="t.tokens.primary" [style.color]="t.tokens.primaryFg">
                  <be-icon [name]="t.icon" [size]="16" />
                </span>
                <p class="text-xs font-semibold">{{ t.label }}</p>
              </div>
            }
          </div>
        </div>
        <p class="relative mt-10 text-xs text-white/50">© BookEase · Free tier friendly</p>
      </aside>

      <main class="flex items-center justify-center px-4 py-10 sm:px-8">
        <div class="w-full max-w-md fade-up">
          <a routerLink="/" class="mb-8 flex items-center gap-2 font-display text-lg font-extrabold text-text lg:hidden">
            <span class="grid size-9 place-items-center rounded-xl bg-primary text-primary-fg"><be-icon name="calendar" [size]="18" /></span>
            BookEase
          </a>
          <router-outlet />
        </div>
      </main>
    </div>
  `,
})
export class AuthLayout implements OnInit {
  private readonly theme = inject(ThemeService);
  protected readonly themes = ALL_THEMES;

  ngOnInit(): void {
    this.theme.reset();
  }
}
