import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../../shared/ui/icon';

export interface FaqItem {
  q: string;
  a: string;
}

/** Accessible FAQ built on native <details>/<summary> (keyboard and screen-reader friendly). */
@Component({
  selector: 'be-faq-list',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="divide-y divide-border overflow-hidden rounded-theme border border-border bg-surface-alt shadow-theme">
      @for (item of items(); track item.q) {
        <details class="group">
          <summary
            class="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold text-text transition hover:bg-primary/5 focus-visible:outline-offset-[-2px] [&::-webkit-details-marker]:hidden"
          >
            <span>{{ item.q }}</span>
            <be-icon name="chevron-down" [size]="18" class="shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <p class="px-5 pb-5 text-sm leading-relaxed text-muted">{{ item.a }}</p>
        </details>
      }
    </div>
  `,
})
export class FaqList {
  readonly items = input.required<readonly FaqItem[]>();
}
