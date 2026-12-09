import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../../core/theme/theme.service';
import { Button } from '../../../shared/ui/button';
import { EmptyState } from '../../../shared/ui/empty-state';
import { PageHeader } from '../../../shared/ui/page-header';

type Feature = 'calendar' | 'bookings' | 'clients' | 'payments';

/** Placeholder for dashboard areas delivered in later phases. */
@Component({
  selector: 'be-coming-soon',
  imports: [RouterLink, Button, EmptyState, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-page-header [title]="title()" [subtitle]="subtitle()" />
    <be-empty-state [icon]="icon()" [title]="'Coming in Phase ' + phase()" [message]="message()">
      <a beBtn variant="outline" routerLink="/app/services">Set up {{ services() }}</a>
      <a beBtn routerLink="/app">Back to dashboard</a>
    </be-empty-state>
  `,
})
export class ComingSoon {
  private readonly theme = inject(ThemeService);

  /** From route data. */
  readonly feature = input<Feature>('calendar');
  readonly phase = input<number>(2);

  protected readonly services = computed(() => this.theme.word('service', true).toLowerCase());

  protected readonly title = computed(() => {
    switch (this.feature()) {
      case 'calendar':
        return 'Calendar';
      case 'bookings':
        return this.theme.word('booking', true);
      case 'clients':
        return this.theme.word('client', true);
      case 'payments':
        return 'Payments';
    }
  });

  protected readonly icon = computed(() => ({ calendar: 'calendar', bookings: 'list', clients: 'users', payments: 'wallet' })[this.feature()]);

  protected readonly subtitle = computed(() => {
    const clients = this.theme.word('client', true).toLowerCase();
    const bookings = this.theme.word('booking', true).toLowerCase();
    switch (this.feature()) {
      case 'calendar':
        return `Day, week and ${this.theme.word('staff').toLowerCase()} views with drag-to-reschedule.`;
      case 'bookings':
        return `Every ${this.theme.word('booking').toLowerCase()} with filters, status chips and quick actions.`;
      case 'clients':
        return `Profiles, visit history and trade-specific details for your ${clients}.`;
      case 'payments':
        return `UPI, cards, netbanking and pay-at-venue for your ${bookings}.`;
    }
  });

  protected readonly message = computed(
    () => `This screen is on the roadmap. Meanwhile, finish setting up your ${this.services()} and team so ${this.theme.word('client', true).toLowerCase()} can book as soon as booking goes live.`,
  );
}
