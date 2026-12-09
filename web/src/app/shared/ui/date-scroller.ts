import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, input, output, viewChild } from '@angular/core';
import { BookingDay } from '../../core/util/booking-time';
import { Icon } from './icon';

/** Horizontally scrolling day picker (mobile-first). Closed days are shown but not selectable. */
@Component({
  selector: 'be-date-scroller',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block' },
  template: `
    <div class="mb-3 flex items-center justify-between gap-2">
      <p class="font-display text-base font-semibold">{{ monthLabel() }}</p>
      <div class="hidden gap-1 sm:flex">
        <button type="button" class="nav-btn" (click)="scrollBy(-1)" aria-label="Earlier dates"><be-icon name="arrow-left" [size]="16" /></button>
        <button type="button" class="nav-btn" (click)="scrollBy(1)" aria-label="Later dates"><be-icon name="arrow-right" [size]="16" /></button>
      </div>
    </div>
    <div
      #track
      class="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="listbox"
      aria-label="Choose a date"
    >
      @for (d of days(); track d.iso) {
        <button
          type="button"
          role="option"
          class="day group"
          [attr.data-iso]="d.iso"
          [attr.aria-selected]="d.iso === selected()"
          [attr.aria-label]="d.weekdayShort + ' ' + d.dayOfMonth + ' ' + d.monthShort + (d.open ? '' : ', closed')"
          [disabled]="!d.open"
          (click)="picked.emit(d.iso)"
        >
          <span class="text-[11px] font-semibold uppercase tracking-wider opacity-75">{{ d.isToday ? 'Today' : d.weekdayShort }}</span>
          <span class="font-display text-xl leading-none font-bold">{{ d.dayOfMonth }}</span>
          <span class="text-[11px] opacity-70">{{ d.open ? d.monthShort : 'Closed' }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    .nav-btn {
      display: grid;
      place-items: center;
      width: 2rem;
      height: 2rem;
      border-radius: 9999px;
      border: 1px solid var(--border);
      color: var(--muted);
      background: var(--surface-alt);
    }
    .nav-btn:hover { color: var(--text); border-color: color-mix(in oklab, var(--primary) 40%, var(--border)); }
    .day {
      display: flex;
      flex: 0 0 auto;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.3rem;
      width: 4.25rem;
      height: 5.25rem;
      scroll-snap-align: start;
      border-radius: calc(var(--radius) * 0.8);
      border: 1px solid var(--border);
      background: var(--surface-alt);
      color: var(--text);
      transition: transform 150ms ease, background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
    }
    .day:hover:not(:disabled) { border-color: color-mix(in oklab, var(--primary) 45%, var(--border)); }
    .day:active:not(:disabled) { transform: scale(0.96); }
    .day[aria-selected='true'] {
      background: var(--primary);
      border-color: var(--primary);
      color: var(--primary-fg);
      box-shadow: 0 10px 24px -12px var(--primary);
    }
    .day:disabled { opacity: 0.4; cursor: not-allowed; background: transparent; }
  `,
})
export class DateScroller {
  readonly days = input.required<BookingDay[]>();
  readonly selected = input<string | null>(null);
  readonly picked = output<string>();

  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
  protected readonly monthLabel = computed(() => monthLabel(this.selected() ?? this.days()[0]?.iso));

  constructor() {
    // Keep the selected day in view (e.g. after "next available" jumps ahead).
    afterRenderEffect(() => {
      const iso = this.selected();
      if (!iso) return;
      const el = this.track().nativeElement.querySelector<HTMLElement>(`[data-iso="${iso}"]`);
      el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    });
  }

  protected scrollBy(dir: 1 | -1): void {
    const el = this.track().nativeElement;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  }
}

function monthLabel(iso: string | undefined): string {
  if (!iso) return '';
  const [y, m] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)));
}
