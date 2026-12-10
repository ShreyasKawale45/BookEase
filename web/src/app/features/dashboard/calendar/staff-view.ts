import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { BookingListItemDto, StaffDto } from '../../../core/api/models';
import { STATUS_COLORS, STATUS_LABELS } from '../../../core/util/booking-status';
import { minutesToHhmm, zonedParts, zonedToInstant } from '../../../core/util/zoned-time';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { assignLanes, axisBounds, clamp, columnAt, minutesToPx, offIntervals, readableText, snapMinutes, workingIntervals } from './staff-layout';

export type ColorMode = 'staff' | 'status';

export interface StaffMoveEvent {
  booking: BookingListItemDto;
  staffId: string;
  startAt: Date;
}

export interface StaffCreateEvent {
  staffId: string;
  startAt: Date;
}

interface Block {
  booking: BookingListItemDto;
  top: number;
  height: number;
  leftPct: number;
  widthPct: number;
  color: string;
  text: string;
  movable: boolean;
  timeLabel: string;
}

interface Column {
  staff: StaffDto;
  off: { top: number; height: number }[];
  blocks: Block[];
}

interface DragState {
  booking: BookingListItemDto;
  pointerId: number;
  startX: number;
  startY: number;
  /** Minutes of the booking start when the drag began. */
  origin: number;
  originColumn: number;
  duration: number;
  moved: boolean;
}

const PX_PER_MIN = 1.6;
const STEP = 15;

/**
 * Staff-column day view (our own component — FullCalendar's resource views are a paid add-on).
 * One column per staff member, working hours unshaded, bookings positioned by business-local time.
 * Drag a booking (pointer events, 15-min snap, across columns) to move it; click empty space to create.
 */
@Component({
  selector: 'be-staff-view',
  imports: [Avatar, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="card overflow-hidden" [style.--cols]="columns().length">
      <div class="overflow-x-auto">
        <div class="min-w-full" [style.min-width.px]="56 + columns().length * 150">
          <!-- Header -->
          <div class="sticky top-0 z-20 grid border-b border-border bg-surface-alt" [style.grid-template-columns]="gridCols()">
            <div></div>
            @for (c of columns(); track c.staff.id) {
              <div class="flex items-center gap-2 border-l border-border px-3 py-3">
                <be-avatar [name]="c.staff.name" [color]="c.staff.color" [photoUrl]="c.staff.photoUrl" [size]="32" />
                <div class="min-w-0">
                  <p class="truncate text-sm font-semibold text-text">{{ c.staff.name }}</p>
                  <p class="text-[11px] text-muted">{{ c.blocks.length }} {{ c.blocks.length === 1 ? ('booking' | vocab: 'singular' : 'lower') : ('booking' | vocab: 'plural' : 'lower') }}</p>
                </div>
              </div>
            }
          </div>

          <!-- Body -->
          <div class="relative flex pt-3 pb-2 select-none" [style.height.px]="bodyHeight() + 20">
            <!-- Time gutter -->
            <div class="relative w-14 shrink-0">
              @for (h of hourMarks(); track h.minutes) {
                <span class="absolute right-2 -translate-y-1/2 text-[11px] font-medium text-muted tabular-nums" [style.top.px]="h.top">{{ h.label }}</span>
              }
            </div>

            <div #grid class="relative grid flex-1" [style.grid-template-columns]="'repeat(' + columns().length + ', minmax(150px, 1fr))'">
              <!-- Hour lines -->
              @for (h of hourMarks(); track h.minutes) {
                <div class="pointer-events-none absolute inset-x-0 border-t border-border/70" [style.top.px]="h.top"></div>
              }

              @for (c of columns(); track c.staff.id; let ci = $index) {
                <div
                  class="relative border-l border-border"
                  (click)="onColumnClick($event, ci)"
                  role="presentation"
                >
                  @for (o of c.off; track o.top) {
                    <div class="off pointer-events-none absolute inset-x-0" [style.top.px]="o.top" [style.height.px]="o.height"></div>
                  }
                  @for (b of c.blocks; track b.booking.id) {
                    <button
                      type="button"
                      class="block-btn absolute flex flex-col items-stretch justify-start overflow-hidden rounded-lg px-2 py-1 text-left shadow-sm transition-shadow focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      [class.cancelled]="b.booking.status === 'cancelled'"
                      [class.locked]="!b.movable"
                      [class.dragging]="dragId() === b.booking.id"
                      [style.top.px]="b.top"
                      [style.height.px]="b.height"
                      [style.left]="'calc(' + b.leftPct + '% + 3px)'"
                      [style.width]="'calc(' + b.widthPct + '% - 6px)'"
                      [style.background]="b.color"
                      [style.color]="b.text"
                      [attr.aria-label]="b.timeLabel + ', ' + b.booking.clientName + ', ' + b.booking.serviceName + ', ' + statusLabel(b.booking)"
                      (pointerdown)="onPointerDown($event, b.booking, ci)"
                      (pointermove)="onPointerMove($event)"
                      (pointerup)="onPointerUp($event)"
                      (pointercancel)="cancelDrag()"
                      (click)="$event.stopPropagation()"
                      (keydown.enter)="open.emit(b.booking)"
                    >
                      <span class="block truncate text-[11px] font-semibold opacity-90">{{ b.timeLabel }}</span>
                      <span class="block truncate text-xs font-bold">{{ b.booking.clientName }}</span>
                      @if (b.height > 56) {
                        <span class="block truncate text-[11px] opacity-90">{{ b.booking.serviceName }}</span>
                      }
                    </button>
                  }
                </div>
              }

              <!-- Drag ghost -->
              @if (ghost(); as g) {
                <div
                  class="pointer-events-none absolute z-30 rounded-lg border-2 border-dashed border-primary bg-primary/15 px-2 py-1"
                  [style.top.px]="g.top"
                  [style.height.px]="g.height"
                  [style.left]="'calc(' + g.leftPct + '% + 3px)'"
                  [style.width]="'calc(' + g.widthPct + '% - 6px)'"
                >
                  <span class="text-xs font-bold text-primary-ink">{{ g.label }}</span>
                </div>
              }

              <!-- Now line -->
              @if (nowTop() !== null) {
                <div class="pointer-events-none absolute inset-x-0 z-10 flex items-center" [style.top.px]="nowTop()">
                  <span class="-ml-1 size-2.5 rounded-full bg-rose-500"></span>
                  <span class="h-0.5 flex-1 bg-rose-500"></span>
                </div>
              }
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: `
    .off {
      background: repeating-linear-gradient(135deg, color-mix(in oklab, var(--muted) 9%, transparent) 0 6px, color-mix(in oklab, var(--muted) 4%, transparent) 6px 12px);
    }
    .block-btn {
      touch-action: none;
      cursor: grab;
      border-left: 3px solid rgb(0 0 0 / 0.18);
    }
    .block-btn:hover {
      box-shadow: 0 6px 16px -6px rgb(0 0 0 / 0.35);
      z-index: 5;
    }
    .block-btn.locked {
      cursor: pointer;
    }
    .block-btn.dragging {
      opacity: 0.45;
      cursor: grabbing;
    }
    .block-btn.cancelled {
      opacity: 0.5;
      text-decoration: line-through;
      background-image: repeating-linear-gradient(135deg, rgb(255 255 255 / 0.15) 0 6px, transparent 6px 12px);
    }
  `,
})
export class StaffView {
  /** Business-local day shown (yyyy-MM-dd). */
  readonly date = input.required<string>();
  readonly timeZone = input.required<string>();
  readonly staff = input.required<StaffDto[]>();
  readonly bookings = input.required<BookingListItemDto[]>();
  readonly colorMode = input<ColorMode>('staff');
  readonly now = input<Date>(new Date());

  readonly open = output<BookingListItemDto>();
  readonly create = output<StaffCreateEvent>();
  readonly move = output<StaffMoveEvent>();

  private readonly gridEl = viewChild<ElementRef<HTMLElement>>('grid');
  protected readonly dragId = signal<string | null>(null);
  protected readonly ghost = signal<{ top: number; height: number; leftPct: number; widthPct: number; label: string } | null>(null);
  private drag: DragState | null = null;
  private pending: { column: number; minutes: number } | null = null;

  private readonly weekday = computed(() => {
    const [y, m, d] = this.date().split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  });

  /** Bookings on this local day, in local minutes. */
  private readonly timed = computed(() => {
    const tz = this.timeZone();
    return this.bookings()
      .map((b) => {
        const s = zonedParts(b.startAt, tz);
        const e = zonedParts(b.endAt, tz);
        const end = e.date === s.date ? e.minutes : 24 * 60;
        return { booking: b, date: s.date, start: s.minutes, end: Math.max(end, s.minutes + 15) };
      })
      .filter((t) => t.date === this.date());
  });

  protected readonly axis = computed(() => {
    const intervals = [
      ...this.staff().flatMap((s) => workingIntervals(s.hours, this.weekday())),
      ...this.timed().map((t) => ({ start: t.start, end: t.end })),
    ];
    return axisBounds(intervals);
  });

  protected readonly bodyHeight = computed(() => (this.axis().end - this.axis().start) * PX_PER_MIN);
  protected readonly gridCols = computed(() => `56px repeat(${this.staff().length}, minmax(150px, 1fr))`);

  protected readonly hourMarks = computed(() => {
    const { start, end } = this.axis();
    const marks: { minutes: number; top: number; label: string }[] = [];
    for (let m = start; m <= end; m += 60) marks.push({ minutes: m, top: minutesToPx(m, start, PX_PER_MIN), label: minutesToHhmm(m) });
    return marks;
  });

  protected readonly columns = computed<Column[]>(() => {
    const { start, end } = this.axis();
    const mode = this.colorMode();
    return this.staff().map((staff) => {
      const mine = this.timed().filter((t) => t.booking.staffId === staff.id);
      const lanes = assignLanes(mine.filter((t) => t.booking.status !== 'cancelled').map((t) => ({ id: t.booking.id, start: t.start, end: t.end })));
      const off = offIntervals(workingIntervals(staff.hours, this.weekday()), start, end).map((o) => ({
        top: minutesToPx(o.start, start, PX_PER_MIN),
        height: (o.end - o.start) * PX_PER_MIN,
      }));
      const blocks = mine.map<Block>((t) => {
        const color = mode === 'status' ? STATUS_COLORS[t.booking.status] : staff.color || '#4f46e5';
        const lane = lanes.get(t.booking.id) ?? { lane: 0, lanes: 1 };
        return {
          booking: t.booking,
          top: minutesToPx(t.start, start, PX_PER_MIN) + 1,
          height: Math.max(22, (t.end - t.start) * PX_PER_MIN - 2),
          leftPct: (lane.lane / lane.lanes) * 100,
          widthPct: 100 / lane.lanes,
          color,
          text: readableText(color),
          movable: t.booking.status !== 'cancelled' && t.booking.status !== 'completed',
          timeLabel: `${minutesToHhmm(t.start)}–${minutesToHhmm(t.end)}`,
        };
      });
      return { staff, off, blocks };
    });
  });

  protected readonly nowTop = computed(() => {
    const z = zonedParts(this.now(), this.timeZone());
    const { start, end } = this.axis();
    if (z.date !== this.date() || z.minutes < start || z.minutes > end) return null;
    return minutesToPx(z.minutes, start, PX_PER_MIN);
  });

  protected statusLabel(b: BookingListItemDto): string {
    return STATUS_LABELS[b.status];
  }

  protected onColumnClick(e: MouseEvent, column: number): void {
    const el = e.currentTarget as HTMLElement;
    const y = e.clientY - el.getBoundingClientRect().top;
    const minutes = Math.floor((this.axis().start + y / PX_PER_MIN) / STEP) * STEP;
    this.create.emit({ staffId: this.staff()[column].id, startAt: zonedToInstant(this.date(), minutes, this.timeZone()) });
  }

  protected onPointerDown(e: PointerEvent, booking: BookingListItemDto, column: number): void {
    if (e.button !== 0) return;
    const t = this.timed().find((x) => x.booking.id === booking.id);
    if (!t) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.drag = {
      booking,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origin: t.start,
      originColumn: column,
      duration: t.end - t.start,
      moved: false,
    };
  }

  protected onPointerMove(e: PointerEvent): void {
    const d = this.drag;
    const grid = this.gridEl()?.nativeElement;
    if (!d || e.pointerId !== d.pointerId || !grid) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    if (d.booking.status === 'cancelled' || d.booking.status === 'completed') return; // not movable
    d.moved = true;
    this.dragId.set(d.booking.id);

    const rect = grid.getBoundingClientRect();
    const cols = this.staff().length;
    const column = columnAt(e.clientX - rect.left, rect.width / cols, cols);
    const { start, end } = this.axis();
    const minutes = clamp(snapMinutes(d.origin + dy / PX_PER_MIN, STEP), start, end - Math.min(d.duration, end - start));
    this.pending = { column, minutes };
    this.ghost.set({
      top: minutesToPx(minutes, start, PX_PER_MIN) + 1,
      height: Math.max(22, d.duration * PX_PER_MIN - 2),
      leftPct: (column / cols) * 100,
      widthPct: 100 / cols,
      label: `${minutesToHhmm(minutes)} · ${this.staff()[column].name}`,
    });
  }

  protected onPointerUp(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    const pending = this.pending;
    this.cancelDrag();
    if (!d.moved) {
      this.open.emit(d.booking);
      return;
    }
    if (!pending) return;
    const staffId = this.staff()[pending.column].id;
    if (staffId === d.booking.staffId && pending.minutes === d.origin) return;
    this.move.emit({ booking: d.booking, staffId, startAt: zonedToInstant(this.date(), pending.minutes, this.timeZone()) });
  }

  protected cancelDrag(): void {
    this.drag = null;
    this.pending = null;
    this.dragId.set(null);
    this.ghost.set(null);
  }
}
