import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Fill (0–1) of each of the five stars for a rating such as 4.3 → [1, 1, 1, 1, 0.3]. */
export function starFills(rating: number): number[] {
  const r = Math.max(0, Math.min(5, Number.isFinite(rating) ? rating : 0));
  return [0, 1, 2, 3, 4].map((i) => Math.max(0, Math.min(1, r - i)));
}

/** Read-only star rating (decimals shown as partly filled stars). The label is for screen readers. */
@Component({
  selector: 'be-stars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-0.5 align-middle', role: 'img', '[attr.aria-label]': 'label()' },
  template: `
    @for (fill of fills(); track $index) {
      <span class="relative inline-block" [style.width.px]="size()" [style.height.px]="size()" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="absolute inset-0 size-full text-border" fill="currentColor"><path [attr.d]="path" /></svg>
        @if (fill > 0) {
          <span class="absolute inset-y-0 left-0 overflow-hidden" [style.width.%]="fill * 100">
            <svg viewBox="0 0 24 24" class="text-amber-400" [style.width.px]="size()" [style.height.px]="size()" fill="currentColor"><path [attr.d]="path" /></svg>
          </span>
        }
      </span>
    }
  `,
})
export class Stars {
  readonly rating = input.required<number>();
  readonly size = input(16);

  protected readonly path =
    'M11.5 2.3a.5.5 0 0 1 1 0l2.3 4.7a2 2 0 0 0 1.5 1.1l5.2.8a.5.5 0 0 1 .3.9l-3.8 3.7a2 2 0 0 0-.6 1.8l.9 5.1a.5.5 0 0 1-.8.6l-4.6-2.4a2 2 0 0 0-1.9 0l-4.6 2.4a.5.5 0 0 1-.8-.6l.9-5.1a2 2 0 0 0-.6-1.8L1.5 9.8a.5.5 0 0 1 .3-.9l5.2-.8a2 2 0 0 0 1.5-1.1z';
  protected readonly fills = computed(() => starFills(this.rating()));
  protected readonly label = computed(() => `${Math.round(this.rating() * 10) / 10} out of 5 stars`);
}
