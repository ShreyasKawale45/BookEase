import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from './icon';

/** Friendly empty state with an icon "illustration", text and projected actions. */
@Component({
  selector: 'be-empty-state',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="card flex flex-col items-center px-6 py-14 text-center">
      <div class="relative mb-5">
        <div class="absolute inset-0 -m-3 rounded-full bg-primary/8 blur-md"></div>
        <div class="relative grid size-16 place-items-center rounded-2xl bg-primary/10 text-primary-ink ring-8 ring-primary/5">
          <be-icon [name]="icon()" [size]="28" />
        </div>
      </div>
      <h2 class="font-display text-lg font-bold text-text">{{ title() }}</h2>
      @if (message()) {
        <p class="mt-1.5 max-w-sm text-sm text-muted">{{ message() }}</p>
      }
      <div class="mt-6 flex flex-wrap justify-center gap-2"><ng-content /></div>
    </div>
  `,
})
export class EmptyState {
  readonly icon = input('sparkles');
  readonly title = input.required<string>();
  readonly message = input('');
}
