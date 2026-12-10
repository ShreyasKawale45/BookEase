import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { barLayout, labelIndices, niceTicks, shortDay, tickPositions } from './chart-scale';

const VIEW_W = 600;

/**
 * Daily bar chart (hand-rolled SVG). Bars stretch to the container width; axis labels are HTML so
 * text never distorts. Hover shows the day's value; a visually hidden table carries the data for
 * screen readers.
 */
@Component({
  selector: 'be-admin-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex items-baseline justify-between gap-3">
      <p class="flex items-center gap-2 text-sm font-semibold text-text">
        <span class="size-2.5 rounded-full" [style.background]="color()" aria-hidden="true"></span>
        {{ label() }}
      </p>
      <p class="text-right text-xs text-muted tabular-nums" aria-hidden="true">
        @if (hovered(); as h) {
          <span class="font-semibold text-text">{{ h.value }}</span> on {{ h.day }}
        } @else {
          <span class="font-semibold text-text">{{ total() }}</span> in {{ values().length }} days
        }
      </p>
    </div>

    <div class="mt-3 flex gap-2" aria-hidden="true">
      <div class="relative w-7 shrink-0 text-right text-[10px] leading-none text-muted tabular-nums" [style.height.px]="height()">
        @for (t of ticks(); track t.value) {
          <span class="absolute right-0 translate-y-1/2" [style.bottom.%]="t.pct">{{ t.value }}</span>
        }
      </div>
      <div class="relative min-w-0 flex-1">
        <svg
          [attr.viewBox]="'0 0 ' + viewW + ' ' + height()"
          preserveAspectRatio="none"
          class="block w-full overflow-visible"
          [style.height.px]="height()"
          (mouseleave)="hover.set(null)"
        >
          @for (t of ticks(); track t.value) {
            <line
              x1="0"
              [attr.x2]="viewW"
              [attr.y1]="height() - (t.pct / 100) * height()"
              [attr.y2]="height() - (t.pct / 100) * height()"
              stroke="var(--border)"
              [attr.stroke-dasharray]="t.value === 0 ? null : '3 4'"
              vector-effect="non-scaling-stroke"
            />
          }
          @for (b of bars(); track $index) {
            <rect
              [attr.x]="b.x"
              [attr.y]="b.y"
              [attr.width]="b.width"
              [attr.height]="b.height"
              [attr.fill]="color()"
              [attr.opacity]="hover() === null || hover() === $index ? 1 : 0.45"
              class="transition-opacity duration-150"
            />
          }
          <!-- Full-height hit areas so thin or empty days are easy to hover. -->
          @for (b of bars(); track $index) {
            <rect [attr.x]="$index * slot()" y="0" [attr.width]="slot()" [attr.height]="height()" fill="transparent" (mouseenter)="hover.set($index)" />
          }
        </svg>
        <div class="relative mt-2 h-3 text-[10px] leading-none text-muted">
          @for (i of xLabels(); track i; let first = $first; let last = $last) {
            <span
              class="absolute whitespace-nowrap"
              [style.left.%]="first ? 0 : last ? null : ((i + 0.5) / values().length) * 100"
              [style.right.%]="last && !first ? 0 : null"
              [style.transform]="first || last ? null : 'translateX(-50%)'"
              >{{ day(i) }}</span
            >
          }
        </div>
      </div>
    </div>

    <div class="sr-only"><table>
      <caption>{{ label() }} per day</caption>
      <thead>
        <tr><th scope="col">Day</th><th scope="col">{{ label() }}</th></tr>
      </thead>
      <tbody>
        @for (v of values(); track $index) {
          <tr><th scope="row">{{ day($index) }}</th><td>{{ v }}</td></tr>
        }
      </tbody>
    </table></div>
  `,
})
export class AdminBarChart {
  readonly label = input.required<string>();
  /** One value per day, oldest first. */
  readonly values = input.required<readonly number[]>();
  /** yyyy-MM-dd per value. */
  readonly dates = input.required<readonly string[]>();
  readonly color = input('var(--primary)');
  readonly height = input(132);

  protected readonly viewW = VIEW_W;
  protected readonly hover = signal<number | null>(null);

  protected readonly ticks = computed(() => tickPositions(niceTicks(Math.max(0, ...this.values()), 3)));
  protected readonly bars = computed(() =>
    barLayout(this.values(), this.ticks().at(-1)?.value ?? 1, { width: VIEW_W, height: this.height(), gap: 0.28, minHeight: 2 }),
  );
  protected readonly slot = computed(() => VIEW_W / Math.max(1, this.values().length));
  protected readonly xLabels = computed(() => labelIndices(this.values().length, 4));
  protected readonly total = computed(() => this.values().reduce((a, b) => a + b, 0));
  protected readonly hovered = computed(() => {
    const i = this.hover();
    return i === null || i >= this.values().length ? null : { value: this.values()[i], day: this.day(i) };
  });

  protected day(i: number): string {
    return shortDay(this.dates()[i] ?? '');
  }
}
