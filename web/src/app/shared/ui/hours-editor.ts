import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { HoursRangeDto } from '../../core/api/models';
import { WEEKDAYS, sortRanges, uniformHours, validateRanges } from '../../core/util/hours';
import { Icon } from './icon';

interface Preset {
  label: string;
  ranges: HoursRangeDto[];
}

const PRESETS: Preset[] = [
  { label: 'Mon–Sat · 10–7', ranges: uniformHours([1, 2, 3, 4, 5, 6], '10:00', '19:00') },
  { label: 'Mon–Fri · 9–6', ranges: uniformHours([1, 2, 3, 4, 5], '09:00', '18:00') },
  { label: 'Every day · 9–9', ranges: uniformHours([0, 1, 2, 3, 4, 5, 6], '09:00', '21:00') },
];

/**
 * Weekly hours editor. Two-way bind `[(ranges)]`. With `multi` a day can have several
 * ranges (e.g. 10–1 and 2–7 for a lunch break).
 */
@Component({
  selector: 'be-hours-editor',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block @container' },
  template: `
    @if (showPresets()) {
      <div class="mb-4 flex flex-wrap gap-2">
        <span class="mr-1 self-center text-xs font-semibold text-muted">Quick set:</span>
        @for (p of presets; track p.label) {
          <button
            type="button"
            class="h-9 rounded-full border border-border bg-surface-alt px-3.5 text-xs font-semibold text-text transition hover:border-primary/50 hover:text-primary-ink"
            (click)="ranges.set(p.ranges)"
          >
            {{ p.label }}
          </button>
        }
      </div>
    }
    <div class="divide-y divide-border overflow-hidden rounded-theme border border-border bg-surface-alt">
      @for (day of days; track day.value) {
        @let dayRanges = byDay().get(day.value) ?? [];
        @let open = dayRanges.length > 0;
        <div class="flex flex-col gap-3 px-4 py-3 @lg:flex-row @lg:items-start">
          <div class="flex w-full shrink-0 items-center gap-3 @lg:w-44 @lg:pt-2.5">
            <button
              type="button"
              class="switch"
              role="switch"
              [attr.aria-checked]="open"
              [attr.aria-label]="day.long + (open ? ' open' : ' closed')"
              (click)="toggle(day.value)"
            ></button>
            <span class="text-sm font-semibold" [class.text-text]="open" [class.text-muted]="!open">{{ day.long }}</span>
          </div>
          <div class="flex flex-1 flex-col gap-2">
            @if (open) {
              @for (r of dayRanges; track $index; let i = $index) {
                <div class="flex items-center gap-2">
                  <input
                    type="time"
                    class="input max-w-[8.5rem]"
                    [value]="r.start"
                    [attr.aria-label]="day.long + ' opens'"
                    (change)="setTime(day.value, i, 'start', $any($event.target).value)"
                  />
                  <span class="text-sm text-muted">to</span>
                  <input
                    type="time"
                    class="input max-w-[8.5rem]"
                    [value]="r.end"
                    [attr.aria-label]="day.long + ' closes'"
                    (change)="setTime(day.value, i, 'end', $any($event.target).value)"
                  />
                  @if (multi() && i > 0) {
                    <button
                      type="button"
                      class="grid size-9 place-items-center rounded-full text-muted hover:bg-rose-500/10 hover:text-rose-600"
                      (click)="removeRange(day.value, i)"
                      aria-label="Remove time range"
                    >
                      <be-icon name="x" [size]="16" />
                    </button>
                  }
                </div>
              }
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                @if (multi()) {
                  <button type="button" class="text-xs font-semibold text-primary-ink hover:underline" (click)="addRange(day.value)">
                    + Add break / second shift
                  </button>
                }
                @if (day.value !== 0 && !copyDisabled()) {
                  <button type="button" class="text-xs font-semibold text-muted hover:text-text" (click)="copyToAll(day.value)">
                    Copy to all open days
                  </button>
                }
              </div>
              @if (errors().get(day.value); as err) {
                <p class="text-xs font-medium text-rose-600">{{ err }}</p>
              }
            } @else {
              <p class="text-sm text-muted @lg:pt-2.5">Closed</p>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class HoursEditor {
  readonly ranges = model<HoursRangeDto[]>([]);
  readonly multi = input(false);
  readonly showPresets = input(true);
  readonly copyDisabled = input(false);

  protected readonly days = WEEKDAYS;
  protected readonly presets = PRESETS;

  protected readonly byDay = computed(() => {
    const map = new Map<number, HoursRangeDto[]>();
    for (const r of sortRanges(this.ranges())) {
      map.set(r.weekday, [...(map.get(r.weekday) ?? []), r]);
    }
    return map;
  });

  readonly errors = computed(() => validateRanges(this.ranges()));
  readonly valid = computed(() => this.errors().size === 0);

  toggle(weekday: number): void {
    const has = this.ranges().some((r) => r.weekday === weekday);
    if (has) {
      this.ranges.set(this.ranges().filter((r) => r.weekday !== weekday));
    } else {
      // Re-open with the most common hours so far, or 10–7.
      const template = this.ranges()[0];
      this.ranges.set([...this.ranges(), { weekday, start: template?.start ?? '10:00', end: template?.end ?? '19:00' }]);
    }
  }

  setTime(weekday: number, index: number, field: 'start' | 'end', value: string): void {
    if (!value) return;
    this.replaceDay(weekday, (list) => list.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  }

  addRange(weekday: number): void {
    this.replaceDay(weekday, (list) => {
      const last = list[list.length - 1];
      const start = last ? addHours(last.end, 1) : '14:00';
      return [...list, { weekday, start, end: addHours(start, 3) }];
    });
  }

  removeRange(weekday: number, index: number): void {
    this.replaceDay(weekday, (list) => list.filter((_, i) => i !== index));
  }

  copyToAll(weekday: number): void {
    const source = this.byDay().get(weekday) ?? [];
    const openDays = [...this.byDay().keys()];
    this.ranges.set(openDays.flatMap((d) => source.map((r) => ({ ...r, weekday: d }))));
  }

  private replaceDay(weekday: number, fn: (list: HoursRangeDto[]) => HoursRangeDto[]): void {
    const current = this.byDay().get(weekday) ?? [];
    const others = this.ranges().filter((r) => r.weekday !== weekday);
    this.ranges.set([...others, ...fn(current)]);
  }
}

function addHours(hhmm: string, hours: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + hours * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
