import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { Avatar } from '../../shared/ui/avatar';
import { Icon } from '../../shared/ui/icon';

interface NavItem {
  path: string;
  icon: string;
  label: string;
  exact?: boolean;
}

const NAV: NavItem[] = [
  { path: '/admin', icon: 'layout-dashboard', label: 'Overview', exact: true },
  { path: '/admin/businesses', icon: 'building', label: 'Businesses' },
  { path: '/admin/subscriptions', icon: 'crown', label: 'Subscriptions' },
];

/** Platform super-admin layout: BookEase brand theme, compact sidebar (desktop) / top bar + drawer (mobile). */
@Component({
  selector: 'be-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'mobileOpen() && closeMenu()' },
  template: `
    <div class="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <!-- Mobile top bar -->
      <header class="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-surface-alt/90 px-4 py-3 backdrop-blur-md lg:hidden">
        <button
          #menuButton
          type="button"
          class="grid size-11 place-items-center rounded-xl text-text hover:bg-primary/10"
          (click)="openMenu()"
          aria-label="Open menu"
          aria-controls="admin-nav"
          [attr.aria-expanded]="mobileOpen()"
        >
          <be-icon name="menu" [size]="22" />
        </button>
        <a routerLink="/admin" class="flex min-h-11 min-w-0 items-center gap-2 font-display text-base font-extrabold text-text">
          <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-fg"><be-icon name="calendar" [size]="16" /></span>
          <span class="truncate">BookEase</span>
          <span class="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-bold tracking-wide text-primary-ink uppercase">Admin</span>
        </a>
        <be-avatar [name]="auth.user()?.fullName ?? ''" [size]="36" />
      </header>

      <!-- Backdrop (mobile) -->
      @if (mobileOpen()) {
        <div class="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px] lg:hidden" (click)="closeMenu()" animate.enter="fade-up"></div>
      }

      <!-- Sidebar -->
      <aside
        id="admin-nav"
        class="fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-border bg-surface-alt transition-transform duration-300 lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-auto lg:translate-x-0"
        [class.-translate-x-full]="!mobileOpen()"
        [class.translate-x-0]="mobileOpen()"
        [attr.inert]="mobileOpen() || isDesktop() ? null : ''"
        aria-label="Admin navigation"
      >
        <div class="flex items-center justify-between px-5 pt-6 pb-5">
          <a routerLink="/admin" class="flex min-h-11 items-center gap-2.5 font-display text-lg font-extrabold text-text" aria-label="BookEase Admin home">
            <span class="grid size-9 place-items-center rounded-xl bg-primary text-primary-fg shadow-md"><be-icon name="calendar" [size]="18" /></span>
            <span class="leading-tight">
              BookEase
              <span class="block text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">Platform admin</span>
            </span>
          </a>
          <button #closeButton type="button" class="grid size-11 place-items-center rounded-lg text-muted hover:text-text lg:hidden" (click)="closeMenu()" aria-label="Close menu">
            <be-icon name="x" />
          </button>
        </div>

        <nav class="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Admin">
          @for (item of nav; track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="!bg-primary/12 !text-primary-ink font-semibold"
              ariaCurrentWhenActive="page"
              [routerLinkActiveOptions]="{ exact: !!item.exact }"
              class="flex h-11 items-center gap-3 rounded-theme-sm px-3 text-sm font-medium text-muted transition-colors hover:bg-primary/6 hover:text-text"
            >
              <be-icon [name]="item.icon" [size]="18" />
              <span class="flex-1 truncate">{{ item.label }}</span>
            </a>
          }
        </nav>

        <div class="m-3 rounded-theme border border-border bg-surface p-3">
          <div class="flex items-center gap-3">
            <be-avatar [name]="auth.user()?.fullName ?? ''" [size]="36" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold text-text">{{ auth.user()?.fullName }}</p>
              <p class="truncate text-xs text-muted">{{ auth.user()?.email }}</p>
            </div>
            <button
              type="button"
              class="grid size-11 place-items-center rounded-lg text-muted transition hover:bg-rose-500/10 hover:text-rose-600"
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
export class AdminShell {
  protected readonly auth = inject(AuthService);
  protected readonly nav = NAV;
  protected readonly mobileOpen = signal(false);
  protected readonly isDesktop = signal(matchesDesktop());
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  constructor() {
    // Not a trade: the platform admin always wears the neutral BookEase brand (as marketing pages do).
    inject(ThemeService).reset();
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.mobileOpen.set(false));
    if (typeof matchMedia === 'function') {
      const mq = matchMedia('(min-width: 1024px)');
      const onChange = (e: MediaQueryListEvent) => this.isDesktop.set(e.matches);
      mq.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onChange));
    }
  }

  protected openMenu(): void {
    this.mobileOpen.set(true);
    // After the drawer stops being inert, move focus into it.
    setTimeout(() => this.closeButton()?.nativeElement.focus());
  }

  protected closeMenu(): void {
    this.mobileOpen.set(false);
    if (!this.isDesktop()) this.menuButton()?.nativeElement.focus();
  }
}

function matchesDesktop(): boolean {
  return typeof matchMedia === 'function' ? matchMedia('(min-width: 1024px)').matches : true;
}
