import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { catchError, forkJoin, of } from 'rxjs';
import { ServicesApi, SettingsApi, StaffApi } from '../../../core/api/api';
import { HoursRangeDto, ServiceDto, StaffDto, StaffUpsert } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { WEEKDAYS, summariseHours } from '../../../core/util/hours';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { StaffDialog, StaffDialogData } from './staff-dialog';
import { StaffHoursDialog, StaffHoursDialogData } from './staff-hours-dialog';

@Component({
  selector: 'be-staff-page',
  imports: [Avatar, Button, Chip, EmptyState, Icon, PageHeader, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-page-header [title]="'staff' | vocab: 'plural'" subtitle="Profiles, the work they do and when they're available.">
      <button type="button" beBtn (click)="openEditor(null)"><be-icon name="plus" [size]="18" /> Add {{ 'staff' | vocab: 'singular' : 'lower' }}</button>
    </be-page-header>

    @if (loading()) {
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (i of [1, 2, 3]; track i) {
          <div class="card h-56 animate-pulse"></div>
        }
      </div>
    } @else if (!staff().length) {
      <be-empty-state
        icon="users"
        [title]="'Add your first ' + ('staff' | vocab: 'singular' : 'lower')"
        [message]="'Each ' + ('staff' | vocab: 'singular' : 'lower') + ' gets their own hours and calendar column.'"
      >
        <button type="button" beBtn (click)="openEditor(null)"><be-icon name="plus" [size]="18" /> Add {{ 'staff' | vocab: 'singular' : 'lower' }}</button>
      </be-empty-state>
    } @else {
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (s of staff(); track s.id; let i = $index) {
          <article class="card fade-up flex flex-col overflow-hidden" [style.animation-delay.ms]="i * 40">
            <div class="h-1.5" [style.background]="s.color"></div>
            <div class="flex flex-1 flex-col p-5">
              <div class="flex items-start gap-3">
                <be-avatar [name]="s.name" [color]="s.color" [photoUrl]="s.photoUrl" [size]="52" />
                <div class="min-w-0 flex-1">
                  <h2 class="truncate font-display text-base font-bold text-text">{{ s.name }}</h2>
                  <p class="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                    <span class="size-2 rounded-full" [style.background]="s.color"></span>
                    {{ 'staff' | vocab }}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  class="switch"
                  [attr.aria-checked]="s.active"
                  [attr.aria-label]="(s.active ? 'Deactivate ' : 'Activate ') + s.name"
                  (click)="toggleActive(s)"
                ></button>
              </div>

              @if (s.bio) {
                <p class="mt-3 line-clamp-2 text-sm text-muted">{{ s.bio }}</p>
              }

              <div class="mt-4 flex flex-wrap gap-1.5">
                @for (name of serviceNames(s); track name) {
                  <be-chip tone="primary">{{ name }}</be-chip>
                } @empty {
                  <be-chip>All {{ 'service' | vocab: 'plural' : 'lower' }}</be-chip>
                }
              </div>

              <div class="mt-4 rounded-theme-sm bg-surface p-3">
                <div class="flex items-center justify-between">
                  <span class="flex items-center gap-1.5 text-xs font-semibold text-text"><be-icon name="clock" [size]="14" /> {{ hoursSummary(s.hours) }}</span>
                </div>
                <div class="mt-2 grid grid-cols-7 gap-1" aria-hidden="true">
                  @for (d of weekdays; track d.value) {
                    @let open = isOpen(s.hours, d.value);
                    <div class="flex flex-col items-center gap-1">
                      <span class="h-1.5 w-full rounded-full" [class.bg-primary]="open" [class.bg-border]="!open"></span>
                      <span class="text-[10px] font-medium text-muted">{{ d.short.charAt(0) }}</span>
                    </div>
                  }
                </div>
              </div>

              <div class="mt-auto flex items-center gap-2 pt-4">
                <button type="button" beBtn variant="secondary" size="sm" class="flex-1" (click)="openHours(s)"><be-icon name="clock" [size]="16" /> Hours</button>
                <button type="button" beBtn variant="outline" size="sm" class="flex-1" (click)="openEditor(s)"><be-icon name="edit" [size]="16" /> Edit</button>
                <button
                  type="button"
                  class="grid size-9 place-items-center rounded-lg text-muted hover:bg-rose-500/10 hover:text-rose-600"
                  (click)="remove(s)"
                  [attr.aria-label]="'Delete ' + s.name"
                >
                  <be-icon name="trash" [size]="16" />
                </button>
              </div>
            </div>
          </article>
        }
      </div>
    }
  `,
})
export class StaffPage implements OnInit {
  private readonly api = inject(StaffApi);
  private readonly servicesApi = inject(ServicesApi);
  private readonly settingsApi = inject(SettingsApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly theme = inject(ThemeService);

  protected readonly weekdays = WEEKDAYS;
  protected readonly loading = signal(true);
  protected readonly staff = signal<StaffDto[]>([]);
  protected readonly services = signal<ServiceDto[]>([]);
  private readonly businessHours = signal<HoursRangeDto[]>([]);
  private readonly serviceById = computed(() => new Map(this.services().map((s) => [s.id, s.name])));

  ngOnInit(): void {
    forkJoin({
      staff: this.api.list(),
      services: this.servicesApi.list(),
      hours: this.settingsApi.getHours().pipe(catchError(() => of<HoursRangeDto[]>([]))),
    }).subscribe({
      next: ({ staff, services, hours }) => {
        this.staff.set(staff);
        this.services.set(services);
        this.businessHours.set(hours);
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }

  protected serviceNames(s: StaffDto): string[] {
    return s.serviceIds.map((id) => this.serviceById().get(id)).filter((n): n is string => !!n);
  }

  protected hoursSummary(hours: HoursRangeDto[]): string {
    return summariseHours(hours ?? []);
  }

  protected isOpen(hours: HoursRangeDto[], weekday: number): boolean {
    return (hours ?? []).some((h) => h.weekday === weekday);
  }

  openEditor(member: StaffDto | null): void {
    const ref = this.dialogs.drawer<StaffDialog, StaffDialogData, StaffDto>(StaffDialog, { staff: member, services: this.services() });
    ref.closed.subscribe((saved) => {
      if (!saved) return;
      this.staff.update((list) => (member ? list.map((s) => (s.id === saved.id ? saved : s)) : [...list, saved]));
      this.toast.success(`${saved.name} ${member ? 'updated' : 'added'}`);
      if (!member && !saved.hours?.length) this.openHours(saved);
    });
  }

  openHours(member: StaffDto): void {
    const ref = this.dialogs.drawer<StaffHoursDialog, StaffHoursDialogData, HoursRangeDto[]>(StaffHoursDialog, {
      staff: member,
      businessHours: this.businessHours(),
    });
    ref.closed.subscribe((hours) => {
      if (!hours) return;
      this.staff.update((list) => list.map((s) => (s.id === member.id ? { ...s, hours } : s)));
      this.toast.success(`Hours saved for ${member.name}`);
    });
  }

  toggleActive(s: StaffDto): void {
    const next = { ...s, active: !s.active };
    this.staff.update((list) => list.map((x) => (x.id === s.id ? next : x)));
    const body: StaffUpsert = { name: s.name, bio: s.bio, photoUrl: s.photoUrl, color: s.color, active: next.active, serviceIds: s.serviceIds };
    this.api.update(s.id, body).subscribe({
      error: (err) => {
        this.staff.update((list) => list.map((x) => (x.id === s.id ? s : x)));
        this.toast.error(problemMessage(parseProblem(err)));
      },
    });
  }

  remove(s: StaffDto): void {
    this.dialogs
      .confirm({
        title: `Remove ${s.name}?`,
        message: `Their hours and ${this.theme.word('service').toLowerCase()} assignments will be deleted.`,
        confirmLabel: 'Remove',
        danger: true,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.api.delete(s.id).subscribe({
          next: () => {
            this.staff.update((list) => list.filter((x) => x.id !== s.id));
            this.toast.success(`${s.name} removed`);
          },
          error: (err) => {
            const p = parseProblem(err);
            this.toast.error(
              p.status === 409 ? `${s.name} has ${this.theme.word('booking', true).toLowerCase()} — deactivate instead.` : problemMessage(p),
            );
          },
        });
      });
  }
}
