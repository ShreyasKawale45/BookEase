import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import classicTheme from '@fullcalendar/angular/themes/classic';
import interactionPlugin from '@fullcalendar/angular/interaction';
import timeGridPlugin from '@fullcalendar/angular/timegrid';
import type { CalendarOptions, DateClickInfo, EventClickInfo, EventDropInfo, EventInput } from 'fullcalendar';
import { firstValueFrom } from 'rxjs';
import { BookingsApi } from '../../../core/api/api';
import { BookingListItemDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { STATUS_COLORS } from '../../../core/util/booking-status';
import { addDays, todayInZone } from '../../../core/util/booking-time';
import { weekStart } from '../../../core/util/date-range';
import { minutesToHhmm, parseWallOrInstant, shiftInstant, toOffsetIso, zonedToInstant } from '../../../core/util/zoned-time';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { DialogService } from '../../../shared/ui/dialog';
import { Icon } from '../../../shared/ui/icon';
import { BookingDrawer, BookingDrawerData } from '../bookings/booking-drawer';
import { NewBookingData, NewBookingDialog } from '../bookings/new-booking-dialog';
import { BookingActions } from '../shared/booking-actions';
import { DashboardData } from '../shared/dashboard-data';
import { UrlState } from '../shared/url-state';
import { axisBounds, readableText, workingIntervals } from './staff-layout';
import { ColorMode, StaffCreateEvent, StaffMoveEvent, StaffView } from './staff-view';

export type CalendarView = 'day' | 'week' | 'staff';

const VIEWS: { key: CalendarView; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'staff', label: 'Staff' },
];

/**
 * Calendar. Day/Week use FullCalendar 7 (MIT) with `timeZone` set to the business's IANA zone —
 * v7 handles named zones natively through Temporal, so event instants and clicks are interpreted in
 * business time regardless of the browser's zone. The Staff view is our own component.
 */
@Component({
  selector: 'be-calendar-page',
  imports: [FullCalendarModule, Avatar, Button, Icon, StaffView, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <!-- Toolbar -->
    <div class="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div class="flex items-center gap-2">
        <button type="button" beBtn variant="outline" size="sm" (click)="goToday()">Today</button>
        <div class="flex">
          <button type="button" class="grid size-9 place-items-center rounded-l-theme-sm border border-border bg-surface-alt text-muted hover:text-text" (click)="step(-1)" aria-label="Previous"><be-icon name="chevron-left" [size]="18" /></button>
          <button type="button" class="-ml-px grid size-9 place-items-center rounded-r-theme-sm border border-border bg-surface-alt text-muted hover:text-text" (click)="step(1)" aria-label="Next"><be-icon name="chevron-right" [size]="18" /></button>
        </div>
        <h1 class="ml-1 font-display text-lg font-bold text-text sm:text-xl" aria-live="polite">{{ title() }}</h1>
        @if (loading()) {
          <span class="size-4 animate-spin rounded-full border-2 border-primary border-r-transparent" aria-label="Loading"></span>
        }
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex rounded-theme-sm bg-muted/10 p-1" role="tablist" aria-label="Calendar view">
          @for (v of views; track v.key) {
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="view() === v.key"
              class="h-9 rounded-[inherit] px-3.5 text-sm font-semibold transition"
              [class]="view() === v.key ? 'bg-surface-alt text-text shadow-sm' : 'text-muted hover:text-text'"
              (click)="setView(v.key)"
            >
              {{ v.key === 'staff' ? ('staff' | vocab) : v.label }}
            </button>
          }
        </div>
        <button type="button" beBtn size="sm" (click)="newBooking()"><be-icon name="plus" [size]="16" /> New</button>
      </div>
    </div>

    <!-- Filters -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      @for (s of lookups.activeStaff(); track s.id) {
        @let on = !hidden().has(s.id);
        <button
          type="button"
          class="flex h-9 items-center gap-1.5 rounded-full border pr-3 pl-1 text-xs font-semibold transition"
          [class]="on ? 'border-transparent bg-surface-alt text-text shadow-sm' : 'border-border text-muted opacity-60'"
          [attr.aria-pressed]="on"
          (click)="toggleStaff(s.id)"
        >
          <be-avatar [name]="s.name" [color]="s.color" [size]="26" /> {{ s.name }}
        </button>
      }
      <span class="mx-1 hidden h-6 w-px bg-border sm:block"></span>
      <div class="flex rounded-full bg-muted/10 p-0.5 text-xs font-semibold" role="group" aria-label="Colour by">
        <button type="button" class="h-8 rounded-full px-3 transition" [class]="colorMode() === 'staff' ? 'bg-surface-alt text-text shadow-sm' : 'text-muted'" [attr.aria-pressed]="colorMode() === 'staff'" (click)="colorMode.set('staff')">Colour by {{ 'staff' | vocab: 'singular' : 'lower' }}</button>
        <button type="button" class="h-8 rounded-full px-3 transition" [class]="colorMode() === 'status' ? 'bg-surface-alt text-text shadow-sm' : 'text-muted'" [attr.aria-pressed]="colorMode() === 'status'" (click)="colorMode.set('status')">By status</button>
      </div>
      <label class="flex h-9 cursor-pointer items-center gap-2 px-2 text-xs font-semibold text-muted">
        <input type="checkbox" class="size-4 accent-[var(--primary)]" [checked]="showCancelled()" (change)="showCancelled.set(!showCancelled())" /> Show cancelled
      </label>
    </div>

    @if (error()) {
      <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
        {{ error() }} <button type="button" class="ml-2 font-semibold underline" (click)="load()">Retry</button>
      </p>
    }

    @if (view() === 'staff') {
      @if (visibleStaff().length) {
        <be-staff-view
          [date]="date()"
          [timeZone]="tz()"
          [staff]="visibleStaff()"
          [bookings]="visibleBookings()"
          [colorMode]="colorMode()"
          [now]="now()"
          (open)="open($event)"
          (create)="createAt($event)"
          (move)="moveFromStaffView($event)"
        />
      } @else {
        <p class="card px-6 py-12 text-center text-sm text-muted">Select at least one {{ 'staff' | vocab: 'singular' : 'lower' }} above.</p>
      }
    } @else {
      <div class="card be-fc overflow-hidden p-2 sm:p-3">
        <full-calendar [options]="options()">
          <ng-template #eventContent let-arg>
            @let b = arg.event.extendedProps.booking;
            @if (isShort(b)) {
              <div class="truncate px-1 text-[11px] leading-tight font-semibold" [class.line-through]="b.status === 'cancelled'">{{ arg.timeText }} · {{ arg.event.title }}</div>
            } @else {
              <div class="flex h-full flex-col overflow-hidden px-1 py-0.5 leading-tight" [class.line-through]="b.status === 'cancelled'">
                <span class="truncate text-[11px] font-semibold opacity-90">{{ arg.timeText }}</span>
                <span class="truncate text-xs font-bold">{{ arg.event.title }}</span>
                <span class="truncate text-[11px] opacity-90">{{ b.serviceName }}</span>
              </div>
            }
          </ng-template>
        </full-calendar>
      </div>
    }
    <p class="mt-3 text-xs text-muted">
      Tip: drag to move{{ view() === 'staff' ? ' (also between columns)' : '' }}; click an empty slot to add a new one. Times are in {{ tz() }}.
    </p>
  `,
})
export class CalendarPage {
  protected readonly lookups = inject(DashboardData);
  private readonly tenant = inject(TenantService);
  private readonly api = inject(BookingsApi);
  private readonly dialogs = inject(DialogService);
  private readonly actions = inject(BookingActions);
  private readonly route = inject(ActivatedRoute);
  private readonly url = inject(UrlState);

  private readonly calendar = viewChild(FullCalendarComponent);

  protected readonly views = VIEWS;
  protected readonly tz = this.tenant.timeZone;
  protected readonly view = signal<CalendarView>('week');
  /** Anchor date (business-local yyyy-MM-dd). */
  protected readonly date = signal(todayInZone(this.tenant.timeZone()));
  protected readonly bookings = signal<BookingListItemDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly hidden = signal<Set<string>>(new Set());
  protected readonly colorMode = signal<ColorMode>('staff');
  protected readonly showCancelled = signal(false);
  protected readonly now = signal(new Date());
  private readonly narrow = typeof window !== 'undefined' && window.innerWidth < 640;

  /** [from, to) local dates loaded for the current view. */
  protected readonly range = computed(() => {
    const d = this.date();
    if (this.view() === 'week') {
      const from = weekStart(d);
      return { from, to: addDays(from, 7) };
    }
    return { from: d, to: addDays(d, 1) };
  });

  protected readonly title = computed(() => {
    const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
    };
    const { from, to } = this.range();
    if (this.view() !== 'week') return fmt(from, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const last = addDays(to, -1);
    const sameMonth = from.slice(0, 7) === last.slice(0, 7);
    return `${fmt(from, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${fmt(last, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  });

  protected readonly visibleStaff = computed(() => this.lookups.activeStaff().filter((s) => !this.hidden().has(s.id)));

  protected readonly visibleBookings = computed(() => {
    const hidden = this.hidden();
    const showCancelled = this.showCancelled();
    return this.bookings().filter((b) => !hidden.has(b.staffId) && (showCancelled || b.status !== 'cancelled'));
  });

  private readonly events = computed<EventInput[]>(() => {
    const mode = this.colorMode();
    return this.visibleBookings().map((b) => {
      const color = mode === 'status' ? STATUS_COLORS[b.status] : b.staffColor;
      const movable = b.status !== 'cancelled' && b.status !== 'completed';
      return {
        id: b.id,
        title: b.clientName,
        start: b.startAt,
        end: b.endAt,
        color,
        contrastColor: readableText(color),
        startEditable: movable,
        durationEditable: false,
        className: b.status === 'cancelled' ? 'be-ev-cancelled' : '',
        extendedProps: { booking: b },
      };
    });
  });

  /** Visible hours: union of business + staff hours on any day, widened to fit loaded bookings. */
  private readonly slotBounds = computed(() => {
    const ranges = [...this.lookups.businessHours(), ...this.lookups.activeStaff().flatMap((s) => s.hours)];
    const intervals = [0, 1, 2, 3, 4, 5, 6].flatMap((w) => workingIntervals(ranges, w));
    const { start, end } = axisBounds(intervals);
    return { start: minutesToHhmm(start), end: end >= 1440 ? '24:00' : minutesToHhmm(end) };
  });

  protected readonly options = computed<CalendarOptions>(() => {
    const bounds = this.slotBounds();
    return {
      plugins: [classicTheme, timeGridPlugin, interactionPlugin],
      initialView: this.view() === 'week' ? 'timeGridWeek' : 'timeGridDay',
      initialDate: untracked(this.date),
      timeZone: this.tz(),
      headerToolbar: false,
      firstDay: 1,
      allDaySlot: false,
      nowIndicator: true,
      height: 'auto',
      expandRows: true,
      slotDuration: '00:30',
      snapDuration: '00:15',
      slotMinTime: bounds.start,
      slotMaxTime: bounds.end,
      slotHeaderFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
      eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
      dayHeaderFormat: { weekday: 'short', day: 'numeric' },
      businessHours: this.lookups.businessHours().map((h) => ({ daysOfWeek: [h.weekday], startTime: h.start, endTime: h.end })),
      editable: true,
      eventDurationEditable: false,
      events: this.events(),
      eventClick: (info: EventClickInfo) => {
        info.jsEvent.preventDefault();
        this.open(info.event.extendedProps['booking'] as BookingListItemDto);
      },
      dateClick: (info: DateClickInfo) => this.createAtInstant(parseWallOrInstant(info.dateStr, this.tz()), null),
      eventDrop: (info: EventDropInfo) => void this.onEventDrop(info),
    };
  });

  constructor() {
    void this.lookups.ensure();

    // View/date from the URL (?view=staff&date=2026-12-10) so reloads keep the place.
    const q = this.route.snapshot.queryParamMap;
    const v = q.get('view');
    if (v === 'day' || v === 'week' || v === 'staff') this.view.set(v);
    else if (typeof window !== 'undefined' && window.innerWidth < 640) this.view.set('day'); // a week is unreadable on a phone
    const d = q.get('date');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) this.date.set(d);

    effect(() => {
      this.range();
      this.lookups.bookingsVersion();
      void this.load();
    });

    // Keep FullCalendar's own view/date in step with ours.
    effect(() => {
      const cal = this.calendar();
      const view = this.view();
      const date = this.date();
      if (!cal || view === 'staff') return;
      const api = cal.getApi();
      const fcView = view === 'week' ? 'timeGridWeek' : 'timeGridDay';
      if (api.view.type !== fcView) api.changeView(fcView, date);
      else api.gotoDate(date);
    });

    effect(() => {
      const params = { view: this.view() === 'week' && !this.narrow ? null : this.view(), date: this.date() === todayInZone(this.tz()) ? null : this.date() };
      this.url.replace(params);
    });

    const timer = setInterval(() => this.now.set(new Date()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async load(): Promise<void> {
    const { from, to } = this.range();
    const tz = untracked(this.tz);
    this.loading.set(true);
    this.error.set(null);
    try {
      const page = await firstValueFrom(
        this.api.list({
          from: toOffsetIso(zonedToInstant(from, 0, tz), tz),
          to: toOffsetIso(zonedToInstant(to, 0, tz), tz),
          sort: 'startAsc',
          pageSize: 500,
        }),
      );
      this.bookings.set(page.items);
    } catch (err) {
      this.error.set(problemMessage(parseProblem(err)));
    } finally {
      this.loading.set(false);
    }
  }

  /** 30 minutes or less: one line, or the block text overlaps. */
  protected isShort(b: BookingListItemDto): boolean {
    return new Date(b.endAt).getTime() - new Date(b.startAt).getTime() <= 30 * 60_000;
  }

  protected setView(v: CalendarView): void {
    this.view.set(v);
  }

  protected step(dir: 1 | -1): void {
    this.date.update((d) => addDays(d, dir * (this.view() === 'week' ? 7 : 1)));
  }

  protected goToday(): void {
    this.date.set(todayInZone(this.tz()));
  }

  protected toggleStaff(id: string): void {
    this.hidden.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected open(b: BookingListItemDto): void {
    this.dialogs.drawer<BookingDrawer, BookingDrawerData, boolean>(BookingDrawer, { id: b.id });
  }

  protected newBooking(): void {
    this.dialogs.drawer<NewBookingDialog, NewBookingData, unknown>(NewBookingDialog, {});
  }

  protected createAt(e: StaffCreateEvent): void {
    this.createAtInstant(e.startAt, e.staffId);
  }

  private createAtInstant(startAt: Date, staffId: string | null): void {
    this.dialogs.drawer<NewBookingDialog, NewBookingData, unknown>(NewBookingDialog, { startAt: startAt.toISOString(), staffId });
  }

  protected async moveFromStaffView(e: StaffMoveEvent): Promise<void> {
    // Optimistic: show it in the new place; reload restores the truth either way.
    const tz = this.tz();
    const startAt = toOffsetIso(e.startAt, tz);
    const length = new Date(e.booking.endAt).getTime() - new Date(e.booking.startAt).getTime();
    const staff = this.lookups.staffById().get(e.staffId);
    this.bookings.update((list) =>
      list.map((b) =>
        b.id === e.booking.id
          ? { ...b, startAt, endAt: toOffsetIso(new Date(e.startAt.getTime() + length), tz), staffId: e.staffId, staffName: staff?.name ?? b.staffName, staffColor: staff?.color ?? b.staffColor }
          : b,
      ),
    );
    const moved = await this.actions.move(e.booking, startAt, e.staffId);
    if (!moved) void this.load();
  }

  private async onEventDrop(info: EventDropInfo): Promise<void> {
    const b = info.event.extendedProps['booking'] as BookingListItemDto;
    const tz = this.tz();
    const days = info.delta.days + info.delta.months * 30 + info.delta.years * 365;
    const startAt = toOffsetIso(shiftInstant(b.startAt, days, info.delta.milliseconds, tz), tz);
    const moved = await this.actions.move(b, startAt, b.staffId);
    if (!moved) info.revert();
  }
}
