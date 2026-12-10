import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { BookingsApi, PackagesApi } from '../../../core/api/api';
import { BookingPaymentsDto, BookingStatus, ClientPackageDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { ThemeService } from '../../../core/theme/theme.service';
import { ToastService } from '../../../core/toast/toast.service';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';
import { ZonedPipe } from '../shared/zoned.pipe';
import { DashboardData } from '../shared/dashboard-data';
import { canUsePackage } from '../packages/package-labels';

/**
 * Booking drawer section under Payments: "Paid with a package session" (with Undo), or — for an
 * unpaid booking whose client holds a matching package — "Use a package session".
 * Emits the booking's updated payments so the drawer can refresh its payment view.
 */
@Component({
  selector: 'be-booking-package',
  imports: [FormsModule, Button, Icon, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (payments(); as p) {
      @if (p.clientPackageId) {
        <div
          class="mt-3 flex flex-wrap items-center gap-3 rounded-theme border border-primary/30 bg-primary/6 p-3.5"
        >
          <span
            class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary-ink"
            ><be-icon name="package" [size]="17"
          /></span>
          <p class="min-w-0 flex-1 text-sm">
            <span class="block font-semibold text-text">Paid with a package session</span>
            <span class="block break-words text-xs text-muted">{{
              p.packageName ?? 'Package'
            }}</span>
          </p>
          <button
            type="button"
            beBtn
            size="sm"
            variant="outline"
            class="!h-11"
            [loading]="busy()"
            (click)="undo()"
          >
            <be-icon name="rotate-ccw" [size]="15" /> Undo
          </button>
        </div>
      } @else if (options().length) {
        <div class="mt-3 rounded-theme border border-dashed border-primary/40 p-3.5">
          <div class="flex items-start gap-3">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary-ink"
              ><be-icon name="package" [size]="17"
            /></span>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-semibold text-text">Use a package session</p>
              <p class="text-xs text-muted">
                @if (options().length === 1) {
                  {{ options()[0].name }} · {{ options()[0].sessionsLeft }} of
                  {{ options()[0].sessionsTotal }} left
                } @else {
                  This {{ clientWord() }} has {{ options().length }} packages that cover it.
                }
              </p>
            </div>
          </div>
          @if (options().length > 1) {
            <label class="sr-only" for="bp-pick">Package to use</label>
            <select
              id="bp-pick"
              class="input mt-3"
              [ngModel]="picked()"
              (ngModelChange)="picked.set($event)"
            >
              @for (o of options(); track o.id) {
                <option [value]="o.id">
                  {{ o.name }} · {{ o.sessionsLeft }}/{{ o.sessionsTotal }} left{{
                    o.expiresAt ? ' · until ' + (o.expiresAt | zoned: 'dateYear') : ''
                  }}
                </option>
              }
            </select>
          }
          <button
            type="button"
            beBtn
            size="sm"
            class="mt-3 !h-11 w-full sm:w-auto"
            [loading]="busy()"
            (click)="redeem()"
          >
            <be-icon name="check" [size]="15" /> Use 1 session
          </button>
        </div>
      }
      @if (error()) {
        <p
          class="mt-2 rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300"
          role="alert"
        >
          {{ error() }}
        </p>
      }
    }
  `,
})
export class BookingPackage {
  readonly bookingId = input.required<string>();
  /** Re-checked whenever the booking's status changes (e.g. cancelled → no offer). */
  readonly bookingStatus = input.required<BookingStatus>();
  readonly changed = output<BookingPaymentsDto>();

  private readonly bookings = inject(BookingsApi);
  private readonly api = inject(PackagesApi);
  private readonly toast = inject(ToastService);
  private readonly theme = inject(ThemeService);
  private readonly data = inject(DashboardData);

  protected readonly payments = signal<BookingPaymentsDto | null>(null);
  protected readonly options = signal<ClientPackageDto[]>([]);
  protected readonly picked = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly clientWord = computed(() => this.theme.word('client').toLowerCase());

  private sub?: Subscription;

  constructor() {
    effect(() => {
      const id = this.bookingId();
      this.bookingStatus();
      untracked(() => this.reload(id));
    });
  }

  /** Re-read the booking's payments (call after payments changed elsewhere, e.g. Mark paid). */
  reload(id = this.bookingId()): void {
    this.sub?.unsubscribe();
    this.sub = this.bookings
      .payments(id)
      .subscribe({ next: (p) => this.show(p), error: () => undefined });
  }

  /** Show a payments state; look for usable packages when it could be paid with one. */
  private show(p: BookingPaymentsDto): void {
    this.payments.set(p);
    if (!canUsePackage(p)) {
      this.options.set([]);
      return;
    }
    this.api.optionsForBooking(p.bookingId).subscribe({
      next: (list) => {
        this.options.set(list);
        if (!list.some((o) => o.id === this.picked())) this.picked.set(list[0]?.id ?? null);
      },
      error: () => this.options.set([]),
    });
  }

  protected redeem(): void {
    const cpId = this.picked() ?? this.options()[0]?.id;
    if (!cpId || this.busy()) return;
    this.run(this.api.redeem(this.bookingId(), cpId), 'Paid with a package session');
  }

  protected undo(): void {
    if (this.busy()) return;
    this.run(this.api.undoRedeem(this.bookingId()), 'Session returned to the package');
  }

  private run(req: ReturnType<PackagesApi['redeem']>, done: string): void {
    this.busy.set(true);
    this.error.set(null);
    req.subscribe({
      next: (p) => {
        this.busy.set(false);
        this.show(p);
        this.toast.success(done);
        this.changed.emit(p);
        this.data.bookingsChanged();
      },
      error: (err) => {
        this.busy.set(false);
        // 409s (already_redeemed, already_paid, wrong_service, package_unusable, plan_limit…) carry a readable detail.
        this.error.set(problemMessage(parseProblem(err)));
        this.reload();
      },
    });
  }
}
