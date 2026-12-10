import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { BookingsApi, ClientsApi, PublicApi } from '../../../core/api/api';
import { BookingDetailDto, ClientListItemDto, SlotDto } from '../../../core/api/models';
import { problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { formatDuration, todayInZone } from '../../../core/util/booking-time';
import { hhmmToMinutes, toOffsetIso, zonedParts, zonedToInstant } from '../../../core/util/zoned-time';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { Icon } from '../../../shared/ui/icon';
import { BookingActions } from '../shared/booking-actions';
import { DashboardData } from '../shared/dashboard-data';
import { timeOptions } from '../shared/time-options';

export interface NewBookingData {
  /** ISO instant to prefill date/time (calendar click). */
  startAt?: string | null;
  staffId?: string | null;
  serviceId?: string | null;
  client?: Pick<ClientListItemDto, 'id' | 'name' | 'phone'> | null;
}

const PHONE = /^\+?[0-9][0-9 \-]{6,18}$/;

/** Manual booking (phone / walk-in / calendar click). Closes with the created BookingDetailDto. */
@Component({
  selector: 'be-new-booking-dialog',
  imports: [FormsModule, Avatar, Button, DrawerShell, Icon, MoneyPipe, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-drawer-shell [title]="'New ' + ('booking' | vocab: 'singular' : 'lower')" [eyebrow]="'booking' | vocab: 'plural'" (closed)="ref.close()">
      @if (error()) {
        <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <form id="new-booking-form" class="grid gap-6" (ngSubmit)="submit()" novalidate>
        <!-- Service -->
        <div>
          <label class="label" for="nb-service">{{ 'service' | vocab }}</label>
          <select id="nb-service" name="service" class="input" [ngModel]="serviceId()" (ngModelChange)="pickService($event)" required>
            <option value="" disabled>Choose a {{ 'service' | vocab: 'singular' : 'lower' }}</option>
            @for (s of lookups.activeServices(); track s.id) {
              <option [value]="s.id">{{ s.name }} · {{ duration(s.durationMin) }} · {{ s.price | money }}</option>
            }
          </select>
          @if (submitted() && !serviceId()) {
            <p class="mt-1.5 text-xs font-medium text-rose-600" role="alert">Choose a {{ 'service' | vocab: 'singular' : 'lower' }}</p>
          }
        </div>

        <!-- Staff -->
        <fieldset>
          <legend class="label">{{ 'staff' | vocab }}</legend>
          <div class="flex flex-wrap gap-2" role="radiogroup">
            @for (s of staffOptions(); track s.id) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="staffId() === s.id"
                class="flex h-11 items-center gap-2 rounded-full border pr-4 pl-1.5 text-sm font-medium transition"
                [class]="staffId() === s.id ? 'border-primary bg-primary/10 text-text' : 'border-border text-muted hover:text-text'"
                (click)="staffId.set(s.id)"
              >
                <be-avatar [name]="s.name" [color]="s.color" [photoUrl]="s.photoUrl" [size]="30" /> {{ s.name }}
              </button>
            } @empty {
              <p class="text-sm text-muted">Nobody offers this {{ 'service' | vocab: 'singular' : 'lower' }} yet.</p>
            }
          </div>
        </fieldset>

        <!-- When -->
        <div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="label" for="nb-date">Date</label>
              <input id="nb-date" name="date" type="date" class="input" [ngModel]="date()" (ngModelChange)="date.set($event)" required />
            </div>
            <div>
              <label class="label" for="nb-time">Time</label>
              <select id="nb-time" name="time" class="input" [ngModel]="time()" (ngModelChange)="time.set($event)">
                @for (t of times(); track t) {
                  <option [value]="t">{{ t }}</option>
                }
              </select>
            </div>
          </div>
          @if (serviceId() && staffId() && date()) {
            <div class="mt-3" aria-live="polite">
              <p class="mb-2 text-xs font-medium text-muted">Free times for {{ staffName() }}</p>
              @if (slotsLoading()) {
                <div class="flex gap-2">
                  @for (i of [1, 2, 3, 4, 5]; track i) {
                    <span class="h-9 w-16 animate-pulse rounded-full bg-muted/10"></span>
                  }
                </div>
              } @else if (slots().length) {
                <div class="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  @for (s of slots(); track s.startAt) {
                    <button
                      type="button"
                      class="h-9 rounded-full border px-3 text-xs font-semibold transition"
                      [class]="time() === s.time ? 'border-primary bg-primary text-primary-fg' : 'border-border text-text hover:border-primary/50'"
                      (click)="time.set(s.time)"
                    >
                      {{ s.time }}
                    </button>
                  }
                </div>
              } @else {
                <p class="text-xs text-muted">No free online slots that day — you can still pick any time above.</p>
              }
            </div>
          }
        </div>

        <!-- Client -->
        <fieldset>
          <legend class="label">{{ 'client' | vocab }}</legend>
          <div class="mb-3 grid grid-cols-2 gap-1 rounded-theme-sm bg-muted/10 p-1" role="tablist">
            <button type="button" role="tab" [attr.aria-selected]="mode() === 'existing'" class="h-10 rounded-[inherit] text-sm font-semibold transition" [class]="mode() === 'existing' ? 'bg-surface-alt text-text shadow-sm' : 'text-muted'" (click)="mode.set('existing')">Existing</button>
            <button type="button" role="tab" [attr.aria-selected]="mode() === 'new'" class="h-10 rounded-[inherit] text-sm font-semibold transition" [class]="mode() === 'new' ? 'bg-surface-alt text-text shadow-sm' : 'text-muted'" (click)="mode.set('new')">New {{ 'client' | vocab: 'singular' : 'lower' }}</button>
          </div>

          @if (mode() === 'existing') {
            @if (client(); as c) {
              <div class="flex items-center gap-3 rounded-theme-sm border border-primary/40 bg-primary/5 p-3">
                <be-avatar [name]="c.name" [size]="36" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-semibold text-text">{{ c.name }}</p>
                  <p class="truncate text-xs text-muted">{{ c.phone }}</p>
                </div>
                <button type="button" beBtn size="sm" variant="ghost" (click)="client.set(null)">Change</button>
              </div>
            } @else {
              <div class="relative">
                <be-icon name="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
                <input
                  class="input !pl-10"
                  name="clientSearch"
                  [ngModel]="search()"
                  (ngModelChange)="search.set($event)"
                  [placeholder]="'Search ' + ('client' | vocab: 'plural' : 'lower') + ' by name or phone'"
                  autocomplete="off"
                  aria-label="Search"
                  role="combobox"
                  [attr.aria-expanded]="results().length > 0"
                  aria-controls="nb-results"
                />
              </div>
              <ul id="nb-results" class="mt-2 max-h-56 overflow-y-auto rounded-theme-sm border border-border empty:hidden" role="listbox">
                @for (c of results(); track c.id) {
                  <li role="option" [attr.aria-selected]="false">
                    <button type="button" class="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-primary/6" (click)="client.set(c)">
                      <be-avatar [name]="c.name" [size]="32" />
                      <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm font-semibold text-text">{{ c.name }}</span>
                        <span class="block truncate text-xs text-muted">{{ c.phone }} · {{ c.visits }} visits</span>
                      </span>
                    </button>
                  </li>
                }
              </ul>
              @if (search().trim().length >= 2 && !searching() && !results().length) {
                <p class="mt-2 text-xs text-muted">No match. <button type="button" class="font-semibold text-primary-ink hover:underline" (click)="startNewFromSearch()">Add as new {{ 'client' | vocab: 'singular' : 'lower' }}</button></p>
              }
              @if (submitted()) {
                <p class="mt-1.5 text-xs font-medium text-rose-600" role="alert">Choose a {{ 'client' | vocab: 'singular' : 'lower' }}</p>
              }
            }
          } @else {
            <div class="grid gap-3">
              <div>
                <label class="label" for="nb-name">Name</label>
                <input id="nb-name" name="newName" class="input" [(ngModel)]="newName" autocomplete="off" />
                @if (submitted() && !newName.trim()) {
                  <p class="mt-1.5 text-xs font-medium text-rose-600" role="alert">Name is required</p>
                }
              </div>
              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <label class="label" for="nb-phone">Phone</label>
                  <input id="nb-phone" name="newPhone" type="tel" class="input" [(ngModel)]="newPhone" placeholder="+91 98200 12345" autocomplete="off" />
                  @if (submitted() && !phoneValid()) {
                    <p class="mt-1.5 text-xs font-medium text-rose-600" role="alert">Enter a valid phone number</p>
                  }
                </div>
                <div>
                  <label class="label" for="nb-email">Email <span class="font-normal text-muted">(optional)</span></label>
                  <input id="nb-email" name="newEmail" type="email" class="input" [(ngModel)]="newEmail" autocomplete="off" />
                </div>
              </div>
            </div>
          }
        </fieldset>

        <div>
          <label class="label" for="nb-notes">Notes <span class="font-normal text-muted">(optional)</span></label>
          <textarea id="nb-notes" name="notes" class="input" rows="2" [(ngModel)]="notes"></textarea>
        </div>

        <label class="flex cursor-pointer items-center justify-between gap-4 rounded-theme-sm border border-border p-4">
          <span>
            <span class="block text-sm font-semibold text-text">Confirmed</span>
            <span class="block text-xs text-muted">Turn off to keep it pending</span>
          </span>
          <button type="button" role="switch" class="switch" [attr.aria-checked]="confirmed()" (click)="confirmed.set(!confirmed())"></button>
        </label>
      </form>

      <ng-container footer>
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" form="new-booking-form" beBtn [loading]="saving()">Create {{ 'booking' | vocab: 'singular' : 'lower' }}</button>
      </ng-container>
    </be-drawer-shell>
  `,
})
export class NewBookingDialog {
  private readonly input = inject<NewBookingData | null>(DIALOG_DATA) ?? {};
  protected readonly ref = inject<DialogRef<BookingDetailDto>>(DialogRef);
  protected readonly lookups = inject(DashboardData);
  private readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly bookingsApi = inject(BookingsApi);
  private readonly clientsApi = inject(ClientsApi);
  private readonly publicApi = inject(PublicApi);
  private readonly actions = inject(BookingActions);
  private readonly toast = inject(ToastService);

  protected readonly serviceId = signal<string>(this.input.serviceId ?? '');
  protected readonly staffId = signal<string>(this.input.staffId ?? '');
  protected readonly date = signal<string>('');
  protected readonly time = signal<string>('10:00');
  protected readonly mode = signal<'existing' | 'new'>('existing');
  protected readonly client = signal<Pick<ClientListItemDto, 'id' | 'name' | 'phone'> | null>(this.input.client ?? null);
  protected readonly search = signal('');
  protected readonly results = signal<ClientListItemDto[]>([]);
  protected readonly searching = signal(false);
  protected readonly slots = signal<SlotDto[]>([]);
  protected readonly slotsLoading = signal(false);
  protected readonly confirmed = signal(true);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<string | null>(null);
  protected newName = '';
  protected newPhone = '';
  protected newEmail = '';
  protected notes = '';

  protected readonly duration = formatDuration;
  protected readonly staffOptions = computed(() => this.lookups.staffFor(this.serviceId()));
  protected readonly staffName = computed(() => this.lookups.staffById().get(this.staffId())?.name ?? '');
  protected readonly times = computed(() => timeOptions(15, 6 * 60, 22 * 60 + 45, this.time()));

  constructor() {
    void this.lookups.ensure();
    const tz = this.tenant.timeZone();
    if (this.input.startAt) {
      const z = zonedParts(this.input.startAt, tz);
      this.date.set(z.date);
      this.time.set(z.time);
    } else {
      this.date.set(todayInZone(tz));
    }

    // Keep the staff choice valid for the chosen service.
    effect(() => {
      const options = this.staffOptions();
      const current = this.staffId();
      if (options.length && !options.some((s) => s.id === current)) this.staffId.set(options[0].id);
    });

    const destroyRef = inject(DestroyRef);
    toObservable(this.search)
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) => {
          if (q.trim().length < 2) {
            this.searching.set(false);
            return of([] as ClientListItemDto[]);
          }
          this.searching.set(true);
          return this.clientsApi.list({ search: q.trim(), pageSize: 6, sort: 'lastVisitDesc' }).pipe(
            switchMap((page) => of(page.items)),
            catchError(() => of([] as ClientListItemDto[])),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((items) => {
        this.results.set(items);
        this.searching.set(false);
      });

    // Suggested free times (the public availability engine) for the chosen service/staff/date.
    const slotKey = computed(() => ({ service: this.serviceId(), staff: this.staffId(), date: this.date() }));
    toObservable(slotKey)
      .pipe(
        debounceTime(150),
        switchMap(({ service, staff, date }) => {
          const slug = this.tenant.business()?.slug;
          if (!slug || !service || !staff || !date) return of([] as SlotDto[]);
          this.slotsLoading.set(true);
          return this.publicApi.availability(slug, service, date, staff).pipe(
            switchMap((a) => of(a.slots)),
            catchError(() => of([] as SlotDto[])),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((slots) => {
        this.slots.set(slots);
        this.slotsLoading.set(false);
      });
  }

  protected pickService(id: string): void {
    this.serviceId.set(id);
  }

  protected phoneValid(): boolean {
    return PHONE.test(this.newPhone.trim());
  }

  protected startNewFromSearch(): void {
    const q = this.search().trim();
    if (/^[+0-9 \-]+$/.test(q)) this.newPhone = q;
    else this.newName = q;
    this.mode.set('new');
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    const existing = this.mode() === 'existing' ? this.client() : null;
    if (!this.serviceId() || !this.staffId() || !this.date() || !this.time()) return;
    if (this.mode() === 'existing' && !existing) return;
    if (this.mode() === 'new' && (!this.newName.trim() || !this.phoneValid())) return;

    const tz = this.tenant.timeZone();
    const startAt = toOffsetIso(zonedToInstant(this.date(), hhmmToMinutes(this.time()), tz), tz);
    this.saving.set(true);
    const result = await this.actions.withHoursOverride((allowOutsideHours) =>
      this.bookingsApi.create({
        serviceId: this.serviceId(),
        staffId: this.staffId(),
        startAt,
        clientId: existing?.id ?? null,
        newClient: existing ? null : { name: this.newName.trim(), phone: this.newPhone.trim(), email: this.newEmail.trim() || null },
        notes: this.notes.trim() || null,
        intake: null,
        status: this.confirmed() ? 'confirmed' : 'pending',
        allowOutsideHours,
      }),
    );
    this.saving.set(false);
    if (result.ok) {
      this.toast.success(`${this.theme.word('booking')} created for ${result.value.booking.clientName}`);
      this.lookups.bookingsChanged();
      this.ref.close(result.value);
    } else if (result.problem) {
      const p = result.problem;
      const field = p.fieldErrors['newClient.phone'] ?? p.fieldErrors['phone'];
      this.error.set(field ?? problemMessage(p));
    }
  }
}
