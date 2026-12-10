import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { PackagesApi } from '../../../core/api/api';
import { ClientPackageDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Button } from '../../../shared/ui/button';
import { Card, Chip } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { Icon } from '../../../shared/ui/icon';
import { BookingDrawer, BookingDrawerData } from '../bookings/booking-drawer';
import { clientPackageStatus, sessionsLeftPercent } from '../packages/package-labels';
import { DashboardData } from '../shared/dashboard-data';
import { StatusChip } from '../shared/status-chip';
import { ZonedPipe } from '../shared/zoned.pipe';
import { SellPackageData, SellPackageDialog } from './sell-package-dialog';

/** Client profile card: the client's packages, sessions left, what each session paid for, and "Sell package". */
@Component({
  selector: 'be-client-packages',
  imports: [Button, Card, Chip, Icon, MoneyPipe, StatusChip, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-card>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-display text-base font-bold text-text">Packages</h2>
        <button type="button" beBtn size="sm" variant="secondary" (click)="sell()">
          <be-icon name="plus" [size]="16" /> Sell package
        </button>
      </div>

      @if (items(); as list) {
        @if (list.length) {
          <ul class="mt-3 grid gap-3">
            @for (cp of list; track cp.id) {
              @let st = status(cp.status);
              <li
                class="rounded-theme-sm border border-border p-3.5"
                [class.opacity-75]="cp.status !== 'active'"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-sm font-semibold break-words text-text">{{ cp.name }}</p>
                    <p class="text-xs text-muted">
                      {{ cp.serviceName ?? 'Any ' + ('service' | vocab: 'singular' : 'lower') }}
                    </p>
                  </div>
                  <be-chip [tone]="st.tone">{{ st.label }}</be-chip>
                </div>

                <div class="mt-3">
                  <div class="mb-1 flex items-baseline justify-between gap-2 text-xs">
                    <span class="font-semibold text-text"
                      ><span class="tabular-nums">{{ cp.sessionsLeft }}</span> of
                      {{ cp.sessionsTotal }} sessions left</span
                    >
                    <span class="text-muted tabular-nums"
                      >{{ cp.sessionsTotal - cp.sessionsLeft }} used</span
                    >
                  </div>
                  <div
                    class="h-2 overflow-hidden rounded-full bg-muted/12"
                    role="progressbar"
                    [attr.aria-valuenow]="cp.sessionsLeft"
                    aria-valuemin="0"
                    [attr.aria-valuemax]="cp.sessionsTotal"
                    [attr.aria-label]="'Sessions left in ' + cp.name"
                  >
                    <div
                      class="h-full rounded-full transition-[width] duration-500"
                      [class]="cp.status === 'active' ? 'bg-primary' : 'bg-muted/40'"
                      [style.width.%]="percent(cp)"
                    ></div>
                  </div>
                </div>

                <p class="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                  <span class="inline-flex items-center gap-1">
                    <be-icon name="hourglass" [size]="12" />
                    @if (!cp.expiresAt) {
                      Never expires
                    } @else if (cp.status === 'expired') {
                      Expired {{ cp.expiresAt | zoned: 'dateYear' }}
                    } @else {
                      Expires {{ cp.expiresAt | zoned: 'dateYear' }}
                    }
                  </span>
                  <span class="inline-flex items-center gap-1"
                    ><be-icon name="wallet" [size]="12" /> {{ cp.pricePaid | money }} paid ·
                    {{ cp.purchasedAt | zoned: 'dateYear' }}</span
                  >
                </p>

                @if (cp.redemptions.length) {
                  <details class="group mt-2.5 border-t border-border pt-1.5">
                    <summary
                      class="flex h-11 cursor-pointer list-none items-center gap-1 text-xs font-semibold text-primary-ink [&::-webkit-details-marker]:hidden"
                    >
                      <be-icon
                        name="chevron-right"
                        [size]="14"
                        class="transition group-open:rotate-90"
                      />
                      {{ cp.redemptions.length }}
                      {{ cp.redemptions.length === 1 ? 'session' : 'sessions' }} used
                    </summary>
                    <ul class="divide-y divide-border">
                      @for (r of cp.redemptions; track r.bookingId) {
                        <li>
                          <button
                            type="button"
                            class="flex min-h-11 w-full items-center gap-3 py-2 text-left transition hover:opacity-80"
                            (click)="open(r.bookingId)"
                            [attr.aria-label]="
                              'Open ' + ('booking' | vocab: 'singular' : 'lower') + ' ' + r.ref
                            "
                          >
                            <span class="w-20 shrink-0 text-xs font-semibold text-text">{{
                              r.startAt | zoned: 'date'
                            }}</span>
                            <span class="min-w-0 flex-1">
                              <span class="block truncate text-xs text-text">{{
                                r.serviceName
                              }}</span>
                              <span class="block font-mono text-[11px] text-muted">{{
                                r.ref
                              }}</span>
                            </span>
                            <be-status-chip [status]="r.status" />
                          </button>
                        </li>
                      }
                    </ul>
                  </details>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="mt-3 text-sm text-muted">
            No packages yet. Sell a bundle of sessions up front; each
            {{ 'booking' | vocab: 'singular' : 'lower' }} can then use one session.
          </p>
        }
      } @else if (error()) {
        <p class="mt-3 text-sm text-rose-600" role="alert">{{ error() }}</p>
      } @else {
        <div
          class="mt-3 h-24 animate-pulse rounded-theme-sm bg-muted/10"
          aria-busy="true"
          aria-label="Loading packages"
        ></div>
      }
    </be-card>
  `,
})
export class ClientPackages {
  readonly clientId = input.required<string>();
  readonly clientName = input.required<string>();

  private readonly api = inject(PackagesApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly data = inject(DashboardData);

  protected readonly items = signal<ClientPackageDto[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly status = clientPackageStatus;

  constructor() {
    // Reload when the client changes or any booking/payment changed (sessions used, undo, a sale).
    effect((onCleanup) => {
      const id = this.clientId();
      this.data.bookingsVersion();
      const sub = this.api.forClient(id).subscribe({
        next: (list) => {
          this.items.set(list);
          this.error.set(null);
        },
        error: (err) => this.error.set(problemMessage(parseProblem(err))),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected percent(cp: ClientPackageDto): number {
    return sessionsLeftPercent(cp.sessionsLeft, cp.sessionsTotal);
  }

  protected sell(): void {
    this.dialogs
      .modal<SellPackageDialog, SellPackageData, ClientPackageDto>(
        SellPackageDialog,
        { clientId: this.clientId(), clientName: this.clientName() },
        { width: 'min(480px, calc(100vw - 32px))' },
      )
      .closed.subscribe((cp) => {
        if (!cp) return;
        this.items.update((list) => [cp, ...(list ?? []).filter((x) => x.id !== cp.id)]);
        this.toast.success(`${cp.name} sold to ${this.clientName()}`);
        // A sale is a payment: refresh the profile stats, payments page and this list.
        this.data.bookingsChanged();
      });
  }

  protected open(bookingId: string): void {
    this.dialogs
      .drawer<BookingDrawer, BookingDrawerData, boolean>(BookingDrawer, { id: bookingId })
      .closed.subscribe((changed) => {
        if (changed) this.data.bookingsChanged();
      });
  }
}
