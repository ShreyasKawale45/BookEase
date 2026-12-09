import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SlotDto } from '../../core/api/models';
import { groupSlots } from '../../core/util/booking-time';

/** Start times grouped into Morning / Afternoon / Evening. Presentational: the parent loads slots. */
@Component({
  selector: 'be-slot-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (loading()) {
      <div class="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-busy="true" aria-label="Loading times">
        @for (i of skeleton; track i) {
          <div class="h-11 animate-pulse rounded-theme-sm bg-primary/8"></div>
        }
      </div>
    } @else {
      <div class="space-y-5">
        @for (g of groups(); track g.period) {
          <section class="fade-up">
            <h3 class="eyebrow mb-2 flex items-center gap-2">
              {{ g.label }}
              <span class="font-medium tracking-normal normal-case opacity-70">· {{ g.slots.length }}</span>
            </h3>
            <div class="grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup" [attr.aria-label]="g.label + ' times'">
              @for (s of g.slots; track s.startAt) {
                <button
                  type="button"
                  role="radio"
                  class="slot"
                  [attr.aria-checked]="s.startAt === selected()"
                  (click)="picked.emit(s)"
                >
                  {{ s.time }}
                </button>
              }
            </div>
          </section>
        }
      </div>
    }
  `,
  styles: `
    .slot {
      height: 2.75rem;
      border-radius: calc(var(--radius) * 0.6);
      border: 1px solid var(--border);
      background: var(--surface-alt);
      color: var(--text);
      font-weight: 600;
      font-size: 0.9375rem;
      font-variant-numeric: tabular-nums;
      transition: transform 120ms ease, background-color 150ms ease, border-color 150ms ease, color 150ms ease;
    }
    .slot:hover { border-color: var(--primary); color: var(--primary); }
    .slot:active { transform: scale(0.96); }
    .slot[aria-checked='true'] {
      background: var(--primary);
      border-color: var(--primary);
      color: var(--primary-fg);
      box-shadow: 0 8px 20px -12px var(--primary);
    }
  `,
})
export class SlotGrid {
  readonly slots = input<SlotDto[]>([]);
  readonly selected = input<string | null>(null);
  readonly loading = input(false);
  readonly picked = output<SlotDto>();

  protected readonly skeleton = Array.from({ length: 9 }, (_, i) => i);
  protected readonly groups = computed(() => groupSlots(this.slots()));
}
