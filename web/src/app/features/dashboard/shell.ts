import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TenantService } from '../../core/tenant/tenant.service';
import { ThemeService } from '../../core/theme/theme.service';
import { parseThemeOverrides } from '../../core/theme/theme-overrides';
import { VocabPipe } from '../../core/theme/vocab.pipe';
import { VocabKey } from '../../themes/types';
import { Avatar } from '../../shared/ui/avatar';
import { Icon } from '../../shared/ui/icon';

interface NavItem {
  path: string;
  icon: string;
  /** Fixed label, or a vocab key (plural) so trade wording is never hard-coded. */
  label?: string;
  vocab?: VocabKey;
  exact?: boolean;
  soon?: boolean;
}

const NAV: NavItem[] = [
  { path: '/app', icon: 'home', label: 'Dashboard', exact: true },
  { path: '/app/calendar', icon: 'calendar', label: 'Calendar' },
  { path: '/app/bookings', icon: 'list', vocab: 'booking' },
  { path: '/app/clients', icon: 'users', vocab: 'client' },
  { path: '/app/services', icon: 'tag', vocab: 'service' },
  { path: '/app/staff', icon: 'user', vocab: 'staff' },
  { path: '/app/payments', icon: 'wallet', label: 'Payments' },
  { path: '/app/packages', icon: 'package', label: 'Packages' },
  { path: '/app/reviews', icon: 'star', label: 'Reviews' },
  { path: '/app/analytics', icon: 'bar-chart', label: 'Analytics' },
  { path: '/app/reminders', icon: 'bell', label: 'Reminders' },
  { path: '/app/settings', icon: 'settings', label: 'Settings' },
];

/** Owner dashboard shell: themed sidebar (desktop) / top bar + drawer (mobile). */
@Component({
  selector: 'be-dashboard-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Avatar, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-dvh lg:grid lg:grid-cols-[264px_1fr]">
      <!-- Mobile top bar -->
      <header class="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface-alt/90 px-4 py-3 backdrop-blur-md lg:hidden">
        <button
          type="button"
          class="grid size-11 place-items-center rounded-xl text-text hover:bg-primary/10"
          (click)="mobileOpen.set(true)"
          aria-label="Open menu"
          [attr.aria-expanded]="mobileOpen()"
        >
          <be-icon name="menu" [size]="22" />
        </button>
        <span class="truncate font-display text-base font-bold text-primary-ink">{{ business()?.name }}</span>
        <be-avatar [name]="auth.user()?.fullName ?? ''" [size]="36" />
      </header>

      <!-- Backdrop (mobile) -->
      @if (mobileOpen()) {
        <div class="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px] lg:hidden" (click)="mobileOpen.set(false)" animate.enter="fade-up"></div>
      }

      <!-- Sidebar -->
      <aside
        class="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-border bg-surface-alt transition-transform duration-300 lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-auto lg:translate-x-0"
        [class.-translate-x-full]="!mobileOpen()"
        [class.translate-x-0]="mobileOpen()"
        aria-label="Main navigation"
      >
        <div class="flex items-center justify-between px-6 pt-7 pb-6">
          <div class="min-w-0">
            <a routerLink="/app" class="block truncate font-display text-lg font-bold text-primary-ink">{{ business()?.name }}</a>
            <p class="mt-0.5 truncate text-xs text-muted">{{ tradeLabel() }}{{ business()?.city ? ' · ' + business()?.city : '' }}</p>
          </div>
          <button type="button" class="grid size-10 place-items-center rounded-lg text-muted hover:text-text lg:hidden" (click)="mobileOpen.set(false)" aria-label="Close menu">
            <be-icon name="x" />
          </button>
        </div>

        <nav class="flex-1 space-y-0.5 overflow-y-auto px-3">
          @for (item of nav; track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="!bg-primary/12 !text-primary-ink font-semibold"
              [routerLinkActiveOptions]="{ exact: !!item.exact }"
              class="group flex h-11 items-center gap-3 rounded-theme-sm px-3 text-sm font-medium text-muted transition-colors hover:bg-primary/6 hover:text-text"
              (click)="mobileOpen.set(false)"
            >
              <be-icon [name]="item.icon" [size]="18" />
              <span class="flex-1 truncate">{{ item.vocab ? (item.vocab | vocab: 'plural') : item.label }}</span>
              @if (item.soon) {
                <span class="rounded-full bg-muted/12 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">Soon</span>
              }
            </a>
          }
        </nav>

        <div class="m-3 rounded-theme border border-border bg-surface p-3">
          <div class="flex items-center gap-3">
            <be-avatar [name]="auth.user()?.fullName ?? ''" [size]="38" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold text-text">{{ auth.user()?.fullName }}</p>
              <p class="truncate text-xs text-muted">{{ auth.user()?.email }}</p>
            </div>
            <button
              type="button"
              class="grid size-9 place-items-center rounded-lg text-muted transition hover:bg-rose-500/10 hover:text-rose-600"
              (click)="auth.logout()"
              aria-label="Log out"
              title="Log out"
            >
              <be-icon name="log-out" [size]="18" />
            </button>
          </div>
        </div>
      </aside>

      <main class="min-w-0 px-4 py-6 sm:px-8 sm:py-10 lg:px-10">
        <div class="mx-auto max-w-6xl">
          <router-outlet />
        </div>
      </main>
    </div>
  `,
})
export class DashboardShell implements OnDestroy {
  protected readonly auth = inject(AuthService);
  private readonly tenant = inject(TenantService);
  private readonly themeService = inject(ThemeService);

  protected readonly nav = NAV;
  protected readonly business = this.tenant.business;
  protected readonly tradeLabel = computed(() => this.tenant.theme().label);
  protected readonly mobileOpen = signal(false);

  constructor() {
    // Re-apply whenever the business (trade, brand colour, appearance) changes.
    effect(() => {
      this.themeService.apply(this.tenant.theme(), undefined, parseThemeOverrides(this.business()?.themeOverrides));
    });
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.mobileOpen.set(false));
  }

  ngOnDestroy(): void {
    this.themeService.reset();
  }
}
