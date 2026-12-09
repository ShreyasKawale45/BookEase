import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDragPlaceholder, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { ServicesApi, StaffApi } from '../../../core/api/api';
import { ServiceDto, ServiceUpsert, StaffDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { ServiceDialog, ServiceDialogData } from './service-dialog';

interface Group {
  category: string;
  items: ServiceDto[];
}

const UNCATEGORISED = 'Other';

@Component({
  selector: 'be-services-page',
  imports: [CdkDropList, CdkDrag, CdkDragHandle, CdkDragPlaceholder, Avatar, Button, Chip, EmptyState, Icon, PageHeader, MoneyPipe, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-page-header
      [title]="'service' | vocab: 'plural'"
      [subtitle]="'Prices, durations and deposits shown on your booking page. Drag to reorder.'"
    >
      <button type="button" beBtn (click)="openEditor(null)"><be-icon name="plus" [size]="18" /> New {{ 'service' | vocab: 'singular' : 'lower' }}</button>
    </be-page-header>

    @if (loading()) {
      <div class="space-y-3">
        @for (i of [1, 2, 3]; track i) {
          <div class="card h-20 animate-pulse"></div>
        }
      </div>
    } @else if (!services().length) {
      <be-empty-state
        icon="tag"
        [title]="'No ' + ('service' | vocab: 'plural' : 'lower') + ' yet'"
        [message]="'Add what you offer with price and duration so ' + ('client' | vocab: 'plural' : 'lower') + ' can book.'"
      >
        <button type="button" beBtn (click)="openEditor(null)"><be-icon name="plus" [size]="18" /> Add {{ 'service' | vocab: 'singular' : 'lower' }}</button>
      </be-empty-state>
    } @else {
      <div class="space-y-6">
        @for (group of groups(); track group.category) {
          <section>
            <h2 class="eyebrow mb-2 px-1">{{ group.category }} · {{ group.items.length }}</h2>
            <ul class="card divide-y divide-border overflow-hidden" cdkDropList [cdkDropListData]="group" (cdkDropListDropped)="drop($event)">
              @for (s of group.items; track s.id) {
                <li class="flex items-center gap-3 bg-surface-alt px-3 py-3.5 sm:px-4" cdkDrag [cdkDragData]="s" cdkDragLockAxis="y">
                  <div class="h-16 rounded-theme border-2 border-dashed border-primary/40 bg-primary/5" *cdkDragPlaceholder></div>
                  <button
                    type="button"
                    cdkDragHandle
                    class="grid size-9 shrink-0 cursor-grab place-items-center rounded-lg text-muted hover:bg-primary/8 hover:text-text active:cursor-grabbing"
                    [attr.aria-label]="'Drag to reorder ' + s.name"
                  >
                    <be-icon name="grip" [size]="18" />
                  </button>

                  <button type="button" class="min-w-0 flex-1 text-left" (click)="openEditor(s)">
                    <span class="flex flex-wrap items-center gap-2">
                      <span class="truncate font-semibold text-text" [class.opacity-50]="!s.active">{{ s.name }}</span>
                      @if (s.depositType !== 'none' && s.depositValue > 0) {
                        <be-chip tone="accent">
                          Deposit {{ s.depositType === 'percent' ? s.depositValue + '%' : (s.depositValue | money) }}
                        </be-chip>
                      }
                      @if (!s.active) {
                        <be-chip>Hidden</be-chip>
                      }
                    </span>
                    <span class="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                      <be-icon name="clock" [size]="12" />
                      {{ formatDuration(s.durationMin) }}
                      @if (s.bufferMin) {
                        <span>+ {{ s.bufferMin }} min buffer</span>
                      }
                      @if (s.description) {
                        <span class="hidden truncate sm:inline">· {{ s.description }}</span>
                      }
                    </span>
                  </button>

                  <div class="hidden -space-x-2 md:flex">
                    @for (st of staffFor(s); track st.id) {
                      <be-avatar [name]="st.name" [color]="st.color" [photoUrl]="st.photoUrl" [size]="28" />
                    }
                  </div>

                  <span class="w-20 text-right font-display text-base font-bold text-text sm:w-24">{{ s.price | money }}</span>

                  <button
                    type="button"
                    role="switch"
                    class="switch hidden sm:inline-flex"
                    [attr.aria-checked]="s.active"
                    [attr.aria-label]="(s.active ? 'Hide ' : 'Show ') + s.name"
                    (click)="toggleActive(s)"
                  ></button>

                  <div class="flex items-center">
                    <button type="button" class="grid size-9 place-items-center rounded-lg text-muted hover:bg-primary/8 hover:text-text" (click)="openEditor(s)" [attr.aria-label]="'Edit ' + s.name">
                      <be-icon name="edit" [size]="16" />
                    </button>
                    <button type="button" class="grid size-9 place-items-center rounded-lg text-muted hover:bg-rose-500/10 hover:text-rose-600" (click)="remove(s)" [attr.aria-label]="'Delete ' + s.name">
                      <be-icon name="trash" [size]="16" />
                    </button>
                  </div>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    }
  `,
  styles: `
    .cdk-drag-preview {
      box-shadow: var(--shadow);
      border-radius: var(--radius);
      border: 1px solid var(--border);
    }
    .cdk-drag-animating,
    .cdk-drop-list-dragging .cdk-drag:not(.cdk-drag-placeholder) {
      transition: transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  `,
})
export class ServicesPage implements OnInit {
  private readonly api = inject(ServicesApi);
  private readonly staffApi = inject(StaffApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly theme = inject(ThemeService);

  protected readonly loading = signal(true);
  protected readonly services = signal<ServiceDto[]>([]);
  protected readonly staff = signal<StaffDto[]>([]);

  protected readonly groups = computed<Group[]>(() => {
    const map = new Map<string, ServiceDto[]>();
    for (const s of [...this.services()].sort((a, b) => a.sortOrder - b.sortOrder)) {
      const key = s.category?.trim() || UNCATEGORISED;
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return [...map.entries()].map(([category, items]) => ({ category, items }));
  });

  private readonly staffById = computed(() => new Map(this.staff().map((s) => [s.id, s])));

  ngOnInit(): void {
    forkJoin({ services: this.api.list(), staff: this.staffApi.list() }).subscribe({
      next: ({ services, staff }) => {
        this.services.set(services);
        this.staff.set(staff);
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }

  protected staffFor(s: ServiceDto): StaffDto[] {
    return s.staffIds.map((id) => this.staffById().get(id)).filter((x): x is StaffDto => !!x).slice(0, 4);
  }

  protected formatDuration(min: number): string {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  openEditor(service: ServiceDto | null): void {
    const categories = [...new Set(this.services().map((s) => s.category).filter((c): c is string => !!c))];
    const ref = this.dialogs.drawer<ServiceDialog, ServiceDialogData, ServiceDto>(ServiceDialog, { service, staff: this.staff(), categories });
    ref.closed.subscribe((saved) => {
      if (!saved) return;
      this.services.update((list) => (service ? list.map((s) => (s.id === saved.id ? saved : s)) : [...list, saved]));
      this.toast.success(`${saved.name} ${service ? 'updated' : 'added'}`);
    });
  }

  toggleActive(s: ServiceDto): void {
    const next = { ...s, active: !s.active };
    this.services.update((list) => list.map((x) => (x.id === s.id ? next : x)));
    this.api.update(s.id, toUpsert(next)).subscribe({
      error: (err) => {
        this.services.update((list) => list.map((x) => (x.id === s.id ? s : x)));
        this.toast.error(problemMessage(parseProblem(err)));
      },
    });
  }

  remove(s: ServiceDto): void {
    this.dialogs
      .confirm({
        title: `Delete ${s.name}?`,
        message: `It will be removed from your booking page. Existing ${this.theme.word('booking', true).toLowerCase()} are not affected.`,
        confirmLabel: 'Delete',
        danger: true,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.api.delete(s.id).subscribe({
          next: () => {
            this.services.update((list) => list.filter((x) => x.id !== s.id));
            this.toast.success(`${s.name} deleted`);
          },
          error: (err) => {
            const p = parseProblem(err);
            this.toast.error(p.status === 409 ? `${s.name} has ${this.theme.word('booking', true).toLowerCase()} — hide it instead.` : problemMessage(p));
          },
        });
      });
  }

  drop(event: CdkDragDrop<Group>): void {
    if (event.previousIndex === event.currentIndex) return;
    const group = event.container.data;
    const items = [...group.items];
    moveItemInArray(items, event.previousIndex, event.currentIndex);

    // New global order = groups in display order, with this group's items rearranged.
    const ordered = this.groups().flatMap((g) => (g.category === group.category ? items : g.items));
    const previous = this.services();
    const sortById = new Map(ordered.map((s, i) => [s.id, i]));
    this.services.set(previous.map((s) => ({ ...s, sortOrder: sortById.get(s.id) ?? s.sortOrder })));

    this.api.reorder(ordered.map((s) => s.id)).subscribe({
      error: (err) => {
        this.services.set(previous);
        this.toast.error(problemMessage(parseProblem(err)));
      },
    });
  }
}

function toUpsert(s: ServiceDto): ServiceUpsert {
  const { id: _id, sortOrder: _sortOrder, ...rest } = s;
  return rest;
}
