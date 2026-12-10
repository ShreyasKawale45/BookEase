import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PageHeader } from '../../../shared/ui/page-header';

const TABS = [
  { path: 'profile', label: 'Business profile' },
  { path: 'theme', label: 'Theme & branding' },
  { path: 'hours', label: 'Opening hours' },
  { path: 'payments', label: 'Payments & policies' },
  { path: 'billing', label: 'Plan & billing' },
];

/** Settings with tabbed sub-pages. */
@Component({
  selector: 'be-settings-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-page-header title="Settings" subtitle="How your business appears, when it's open and how you get paid." />
    <nav class="mb-6 flex gap-0.5 overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Settings sections">
      @for (t of tabs; track t.path) {
        <a
          [routerLink]="t.path"
          #tab
          routerLinkActive="!border-primary !text-primary-ink"
          (isActiveChange)="$event && reveal(tab)"
          class="-mb-px flex h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold whitespace-nowrap text-muted transition hover:text-text"
          >{{ t.label }}</a
        >
      }
    </nav>
    <router-outlet />
  `,
})
export class SettingsLayout {
  protected readonly tabs = TABS;

  /** Keep the open tab visible when the row scrolls (narrow screens). */
  protected reveal(tab: HTMLElement): void {
    queueMicrotask(() => tab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
  }
}
