import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { PublicApi } from '../../core/api/api';
import { HoursRangeDto, SlotDto } from '../../core/api/models';
import { parseProblem } from '../../core/api/problem';
import { bookingDays, formatDay } from '../../core/util/booking-time';
import { Button } from '../../shared/ui/button';
import { DateScroller } from '../../shared/ui/date-scroller';
import { Icon } from '../../shared/ui/icon';
import { SlotGrid } from '../../shared/ui/slot-grid';

/** How many open days "next available" looks ahead before giving up. */
const SCAN_LIMIT = 21;

/**
 * Date scroller + slot grid wired to the availability API. Used by the booking wizard and by
 * reschedule on the manage page. `refreshKey` forces a reload (e.g. after a 409 conflict).
 */
@Component({
  selector: 'be-slot-picker',
  imports: [Button, DateScroller, Icon, SlotGrid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <be-date-scroller [days]="days()" [selected]="date()" (picked)="pickDate($event)" />

    <div class="mt-5" aria-live="polite">
      @if (availability.error(); as err) {
        <div class="card flex flex-col items-center gap-3 p-6 text-center">
          <be-icon name="alert-circle" class="text-rose-500" [size]="24" />
          <p class="text-sm text-muted">{{ errorText() }}</p>
          <button type="button" beBtn variant="outline" size="sm" (click)="availability.reload()">Try again</button>
        </div>
      } @else if (!loading() && !slots().length) {
        <div class="card flex flex-col items-center gap-3 px-6 py-8 text-center">
          <span class="grid size-12 place-items-center rounded-full bg-primary/10 text-primary-ink"><be-icon name="calendar-x" [size]="22" /></span>
          <div>
            <p class="font-semibold">No free times on {{ dayLabel() }}</p>
            <p class="mt-1 text-sm text-muted">
              @if (scanFailed()) {
                Nothing free in the next few weeks. Please contact the business.
              } @else {
                Try another day, or jump to the next opening.
              }
            </p>
          </div>
          @if (!scanFailed()) {
            <button type="button" beBtn variant="secondary" size="sm" [loading]="scanning()" (click)="findNextAvailable()">
              Next available <be-icon name="arrow-right" [size]="16" />
            </button>
          }
        </div>
      } @else {
        <be-slot-grid [slots]="slots()" [loading]="loading()" [selected]="selected()" (picked)="picked.emit($event)" />
      }
    </div>
  `,
})
export class SlotPicker {
  private readonly api = inject(PublicApi);

  readonly slug = input.required<string>();
  readonly serviceId = input.required<string>();
  /** null = any available. */
  readonly staffId = input<string | null>(null);
  /** Booking ref being rescheduled (its own time is then treated as free). */
  readonly rescheduleRef = input<string | null>(null);
  readonly timeZone = input.required<string>();
  readonly maxAdvanceDays = input(60);
  readonly openingHours = input<HoursRangeDto[]>([]);
  /** Selected slot's startAt. */
  readonly selected = input<string | null>(null);
  /** Bump to reload availability. */
  readonly refreshKey = input(0);
  /** Selected business-local date (yyyy-MM-dd). Two-way bindable. */
  readonly date = model<string | null>(null);

  readonly picked = output<SlotDto>();

  protected readonly days = computed(() => bookingDays(this.timeZone(), this.maxAdvanceDays(), this.openingHours()));
  protected readonly scanning = signal(false);
  protected readonly scanFailed = signal(false);
  /** After the first empty day, jump ahead automatically once (e.g. late evening → tomorrow). */
  private autoJumped = false;

  protected readonly availability = rxResource({
    params: () => {
      const date = this.date();
      if (!date) return undefined;
      return { slug: this.slug(), serviceId: this.serviceId(), staffId: this.staffId(), rescheduleRef: this.rescheduleRef(), date, key: this.refreshKey() };
    },
    stream: ({ params }) => this.api.availability(params.slug, params.serviceId, params.date, params.staffId, params.rescheduleRef),
  });

  protected readonly slots = computed(() => (this.availability.hasValue() ? this.availability.value().slots : []));
  protected readonly loading = computed(() => this.availability.isLoading() || this.scanning());
  protected readonly dayLabel = computed(() => (this.date() ? formatDay(this.date()!) : ''));
  protected readonly errorText = computed(() => {
    const p = parseProblem(this.availability.error());
    return p.detail || p.title;
  });

  constructor() {
    // Default to the first open day.
    effect(() => {
      const days = this.days();
      if (untracked(this.date)) return;
      const first = days.find((d) => d.open) ?? days[0];
      if (first) this.date.set(first.iso);
    });
    // Today often has nothing left — move on to the next day with times, once.
    effect(() => {
      if (this.availability.isLoading() || !this.availability.hasValue()) return;
      if (this.availability.value().slots.length || this.autoJumped) return;
      this.autoJumped = true;
      untracked(() => void this.findNextAvailable());
    });
  }

  protected pickDate(iso: string): void {
    this.autoJumped = true;
    this.scanFailed.set(false);
    this.date.set(iso);
  }

  /** Walk forward through open days until one has free times. */
  async findNextAvailable(): Promise<void> {
    const from = this.date();
    const candidates = this.days().filter((d) => d.open && (!from || d.iso > from)).slice(0, SCAN_LIMIT);
    this.scanning.set(true);
    this.scanFailed.set(false);
    try {
      for (const d of candidates) {
        const res = await firstValueFrom(this.api.availability(this.slug(), this.serviceId(), d.iso, this.staffId(), this.rescheduleRef()));
        if (res.slots.length) {
          this.date.set(d.iso);
          return;
        }
      }
      this.scanFailed.set(true);
    } catch {
      this.scanFailed.set(true);
    } finally {
      this.scanning.set(false);
    }
  }
}
