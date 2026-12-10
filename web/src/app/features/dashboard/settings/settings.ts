import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PageHeader } from '../../../shared/ui/page-header';

const TABS = [
  { path: 'profile', label: 'Business profile' },
  { path: 'theme', label: 'Theme & branding' },
  { path: 'hours', label: 'Opening hours' },
  { path: 'payments', label: 'Payments & policies' },
];

/** Settings with tabbed sub-pages. */
@Component({
  selector: 'be-settings-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-page-header title="Settings" subtitle="How your business appears, when it's open and how you get paid." />
    <nav class="mb-6 flex gap-1 overflow-x-auto border-b border-border" aria-label="Settings sections">
      @for (t of tabs; track t.path) {
        <a
          [routerLink]="t.path"
          routerLinkActive="!border-primary !text-primary-ink"
          class="-mb-px flex h-11 items-center border-b-2 border-transparent px-4 text-sm font-semibold whitespace-nowrap text-muted transition hover:text-text"
          >{{ t.label }}</a
        >
      }
    </nav>
    <router-outlet />
  `,
})
export class SettingsLayout {
  protected readonly tabs = TABS;
}
