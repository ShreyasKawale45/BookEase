import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Button } from '../../shared/ui/button';
import { EmptyState } from '../../shared/ui/empty-state';
import { Icon } from '../../shared/ui/icon';
import { PublicBusinessService } from './public-business.service';

/** Loads the business for /b/:slug, applies its theme, and hosts the home page and booking wizard. */
@Component({
  selector: 'be-public-shell',
  imports: [RouterOutlet, RouterLink, Button, EmptyState, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col bg-surface text-text' },
  template: `
    @switch (store.state()) {
      @case ('ready') {
        <div class="flex-1"><router-outlet /></div>
        <footer class="px-4 pt-6 pb-28 text-center md:pb-8">
          @if (store.business()?.showBadge) {
            <a routerLink="/" class="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-surface-alt px-4 text-xs font-medium text-muted shadow-sm transition hover:border-primary/40 hover:text-text"><be-icon name="calendar" [size]="13" class="text-primary-ink" /> Powered by <span class="font-bold text-text">BookEase</span></a>
          }
        </footer>
      }
      @case ('notFound') {
        <div class="grid flex-1 place-items-center p-6">
          <be-empty-state icon="search-x" title="We couldn't find this page" message="The booking link may be mistyped, or the business has moved.">
            <a beBtn variant="outline" routerLink="/">Go to BookEase</a>
          </be-empty-state>
        </div>
      }
      @case ('error') {
        <div class="grid flex-1 place-items-center p-6">
          <be-empty-state icon="alert-circle" title="Couldn't load this page" [message]="store.error() ?? 'Please try again.'">
            <button type="button" beBtn (click)="reload()">Try again</button>
          </be-empty-state>
        </div>
      }
      @default {
        <div class="mx-auto w-full max-w-3xl animate-pulse space-y-4 p-4" aria-busy="true" aria-label="Loading">
          <div class="h-56 rounded-theme-lg bg-primary/10"></div>
          <div class="h-6 w-2/3 rounded bg-muted/15"></div>
          <div class="h-4 w-1/2 rounded bg-muted/15"></div>
          <div class="h-24 rounded-theme bg-muted/10"></div>
          <div class="h-24 rounded-theme bg-muted/10"></div>
        </div>
      }
    }
  `,
})
export class PublicShell {
  readonly slug = input.required<string>();
  protected readonly store = inject(PublicBusinessService);
  private readonly title = inject(Title);
  private readonly attempt = signal(0);

  constructor() {
    effect((onCleanup) => {
      const slug = this.slug();
      this.attempt();
      const sub = this.store.load(slug).subscribe((b) => {
        if (b) this.title.setTitle(`${b.name} · Book online`);
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected reload(): void {
    this.attempt.update((n) => n + 1);
  }
}
