import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';

/** Sticky header for the marketing pages (landing, pricing, demos). Colours follow the page theme. */
@Component({
  selector: 'be-marketing-header',
  imports: [RouterLink, RouterLinkActive, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticky top-0 z-40 block' },
  template: `
    <header class="border-b border-border/70 bg-surface/80 backdrop-blur-xl supports-[backdrop-filter]:bg-surface/70">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <a routerLink="/" class="flex min-h-11 items-center gap-2 rounded-theme-sm font-display text-lg font-extrabold text-text" aria-label="BookEase home">
          <span class="grid size-9 place-items-center rounded-xl bg-primary text-primary-fg shadow-md"><be-icon name="calendar" [size]="18" /></span>
          BookEase
        </a>

        <nav aria-label="Main" class="hidden items-center gap-1 md:flex">
          @for (l of links; track l.path) {
            <a
              [routerLink]="l.path"
              routerLinkActive="!text-text bg-primary/8"
              ariaCurrentWhenActive="page"
              class="inline-flex min-h-11 items-center rounded-theme-sm px-3 text-sm font-semibold text-muted transition hover:text-text"
              >{{ l.label }}</a
            >
          }
        </nav>

        <div class="flex items-center gap-2">
          @if (auth.isAuthenticated()) {
            <a beBtn [routerLink]="auth.homeUrl()" class="max-sm:hidden">Open dashboard <be-icon name="arrow-right" [size]="16" /></a>
            <a beBtn [routerLink]="auth.homeUrl()" class="sm:hidden" size="md">Dashboard</a>
          } @else {
            <a beBtn variant="ghost" routerLink="/auth/login" class="max-sm:hidden">Log in</a>
            <a beBtn routerLink="/auth/register">Get started</a>
          }
          <button
            type="button"
            class="grid size-11 place-items-center rounded-theme-sm text-text transition hover:bg-primary/8 md:hidden"
            [attr.aria-expanded]="open()"
            aria-controls="marketing-menu"
            [attr.aria-label]="open() ? 'Close menu' : 'Open menu'"
            (click)="open.set(!open())"
          >
            <be-icon [name]="open() ? 'x' : 'menu'" [size]="22" />
          </button>
        </div>
      </div>

      @if (open()) {
        <nav id="marketing-menu" aria-label="Main" class="fade-up border-t border-border/70 px-4 pt-2 pb-4 md:hidden">
          <ul class="space-y-1">
            @for (l of links; track l.path) {
              <li>
                <a
                  [routerLink]="l.path"
                  routerLinkActive="bg-primary/8"
                  ariaCurrentWhenActive="page"
                  class="flex min-h-11 items-center justify-between rounded-theme-sm px-3 font-semibold text-text"
                  (click)="open.set(false)"
                  >{{ l.label }} <be-icon name="chevron-right" [size]="16" class="text-muted"
                /></a>
              </li>
            }
            @if (!auth.isAuthenticated()) {
              <li>
                <a routerLink="/auth/login" class="flex min-h-11 items-center justify-between rounded-theme-sm px-3 font-semibold text-text" (click)="open.set(false)"
                  >Log in <be-icon name="chevron-right" [size]="16" class="text-muted"
                /></a>
              </li>
            }
          </ul>
        </nav>
      }
    </header>
  `,
})
export class MarketingHeader {
  protected readonly auth = inject(AuthService);
  protected readonly open = signal(false);
  protected readonly links = [
    { path: '/pricing', label: 'Pricing' },
    { path: '/demo', label: 'Demos' },
  ];
}
