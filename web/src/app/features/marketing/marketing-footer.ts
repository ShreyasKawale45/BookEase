import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ALL_THEMES } from '../../themes/registry';
import { Icon } from '../../shared/ui/icon';

/** Footer for the marketing pages. */
@Component({
  selector: 'be-marketing-footer',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <footer class="border-t border-border bg-surface-alt">
      <div class="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <a routerLink="/" class="inline-flex min-h-11 items-center gap-2 font-display text-lg font-extrabold text-text">
            <span class="grid size-9 place-items-center rounded-xl bg-primary text-primary-fg"><be-icon name="calendar" [size]="18" /></span>
            BookEase
          </a>
          <p class="mt-3 max-w-xs text-sm text-muted">Branded booking pages, payments and reminders for appointment businesses in India.</p>
        </div>
        <nav aria-label="Product">
          <h2 class="eyebrow">Product</h2>
          <ul class="mt-3 space-y-1 text-sm">
            <li><a routerLink="/pricing" class="inline-flex min-h-11 items-center text-text hover:text-primary-ink">Pricing</a></li>
            <li><a routerLink="/auth/register" class="inline-flex min-h-11 items-center text-text hover:text-primary-ink">Create your page</a></li>
            <li><a routerLink="/auth/login" class="inline-flex min-h-11 items-center text-text hover:text-primary-ink">Log in</a></li>
          </ul>
        </nav>
        <nav aria-label="Demos">
          <h2 class="eyebrow">Demos</h2>
          <ul class="mt-3 grid grid-cols-2 gap-x-4 text-sm md:grid-cols-1">
            @for (t of themes; track t.id) {
              <li><a [routerLink]="['/demo', t.id]" class="inline-flex min-h-11 items-center text-text hover:text-primary-ink">{{ t.label }}</a></li>
            }
          </ul>
        </nav>
      </div>
      <div class="border-t border-border">
        <p class="mx-auto max-w-6xl px-4 py-5 text-xs text-muted sm:px-6">© {{ year }} BookEase. Prices in INR.</p>
      </div>
    </footer>
  `,
})
export class MarketingFooter {
  protected readonly themes = ALL_THEMES;
  protected readonly year = new Date().getFullYear();
}
