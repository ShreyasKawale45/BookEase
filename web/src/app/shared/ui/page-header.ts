import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Page title row: eyebrow, title, subtitle on the left; projected actions on the right. */
@Component({
  selector: 'be-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between' },
  template: `
    <div class="min-w-0">
      @if (eyebrow()) {
        <p class="eyebrow mb-1.5">{{ eyebrow() }}</p>
      }
      <h1 class="font-display text-2xl font-bold text-text sm:text-[28px]">{{ title() }}</h1>
      @if (subtitle()) {
        <p class="mt-1 text-sm text-muted">{{ subtitle() }}</p>
      }
    </div>
    <div class="flex flex-wrap items-center gap-2"><ng-content /></div>
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly eyebrow = input<string>('');
}
