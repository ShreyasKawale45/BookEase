import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { PackagesApi, ServicesApi } from '../../../core/api/api';
import { PackageDto, ServiceDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { PackageDialog, PackageDialogData } from './package-dialog';
import {
  deletePackageError,
  perSessionPrice,
  sessionsLabel,
  validityLabel,
} from './package-labels';

/** /app/packages — session bundles sold up front (e.g. "10 lessons"). Owners edit; the team sees them read-only. */
@Component({
  selector: 'be-packages-page',
  imports: [Button, Chip, EmptyState, Icon, MoneyPipe, PageHeader, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <be-page-header
      title="Packages"
      [subtitle]="
        'Bundles of sessions ' +
        ('client' | vocab: 'plural' : 'lower') +
        ' pay for up front. Sell them from a ' +
        ('client' | vocab: 'singular' : 'lower') +
        '’s profile.'
      "
    >
      @if (isOwner() && packages().length) {
        <button type="button" beBtn (click)="openEditor(null)">
          <be-icon name="plus" [size]="18" /> New package
        </button>
      }
    </be-page-header>

    @if (error()) {
      <p
        class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        role="alert"
      >
        {{ error() }}
      </p>
    }

    @if (loading()) {
      <div class="space-y-3" aria-busy="true" aria-label="Loading">
        @for (i of [1, 2, 3]; track i) {
          <div class="card h-24 animate-pulse"></div>
        }
      </div>
    } @else if (!packages().length && !error()) {
      <be-empty-state
        icon="package"
        title="No packages yet"
        [message]="
          'Sell a bundle of sessions up front, like 10 ' +
          ('service' | vocab: 'plural' : 'lower') +
          ' for the price of 9. ' +
          'Each ' +
          ('booking' | vocab: 'singular' : 'lower') +
          ' then uses one session instead of being paid for separately.'
        "
      >
        @if (isOwner()) {
          <button type="button" beBtn (click)="openEditor(null)">
            <be-icon name="plus" [size]="18" /> Create a package
          </button>
        } @else {
          <p class="text-sm text-muted">Ask the owner to set up packages.</p>
        }
      </be-empty-state>
    } @else if (packages().length) {
      @if (!isOwner()) {
        <p class="mb-3 flex items-center gap-2 text-xs text-muted">
          <be-icon name="lock" [size]="14" /> Only the owner can change packages.
        </p>
      }
      <ul class="grid gap-3" aria-label="Packages">
        @for (p of sorted(); track p.id) {
          <li class="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
            <div class="flex min-w-0 flex-1 items-start gap-3">
              <span
                class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary-ink"
                [class.opacity-50]="!p.active"
              >
                <be-icon name="package" [size]="20" />
              </span>
              <div class="min-w-0">
                <p class="flex flex-wrap items-center gap-2">
                  <span
                    class="font-semibold break-words text-text"
                    [class.opacity-60]="!p.active"
                    >{{ p.name }}</span
                  >
                  @if (!p.active) {
                    <be-chip>Off sale</be-chip>
                  }
                </p>
                <p class="mt-0.5 text-sm text-muted">
                  {{ p.serviceName ?? 'Any ' + ('service' | vocab: 'singular' : 'lower') }}
                </p>
                <p class="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                  <span class="inline-flex items-center gap-1"
                    ><be-icon name="check-check" [size]="13" />
                    {{ sessionsLabel(p.sessions) }}</span
                  >
                  <span class="inline-flex items-center gap-1"
                    ><be-icon name="hourglass" [size]="13" />
                    {{ validityLabel(p.validityDays) }}</span
                  >
                  <span class="inline-flex items-center gap-1"
                    ><be-icon name="users" [size]="13" /> {{ p.soldCount }} sold</span
                  >
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2 border-t border-border pt-3 sm:border-0 sm:pt-0">
              <div class="mr-auto sm:mr-2 sm:text-right">
                <p class="font-display text-lg font-bold text-text tabular-nums">
                  {{ p.price | money }}
                </p>
                <p class="text-[11px] text-muted tabular-nums">
                  {{ perSession(p) | money }} / session
                </p>
              </div>
              @if (isOwner()) {
                <button
                  type="button"
                  role="switch"
                  class="switch"
                  [attr.aria-checked]="p.active"
                  [attr.aria-label]="'On sale: ' + p.name"
                  [disabled]="busyId() === p.id"
                  (click)="toggleActive(p)"
                ></button>
                <button
                  type="button"
                  class="grid size-11 place-items-center rounded-lg text-muted hover:bg-primary/8 hover:text-text"
                  (click)="openEditor(p)"
                  [attr.aria-label]="'Edit ' + p.name"
                >
                  <be-icon name="edit" [size]="17" />
                </button>
                <button
                  type="button"
                  class="grid size-11 place-items-center rounded-lg text-muted hover:bg-rose-500/10 hover:text-rose-600"
                  (click)="remove(p)"
                  [attr.aria-label]="'Delete ' + p.name"
                >
                  <be-icon name="trash" [size]="17" />
                </button>
              } @else {
                <be-chip [tone]="p.active ? 'success' : 'neutral'">{{
                  p.active ? 'On sale' : 'Off sale'
                }}</be-chip>
              }
            </div>
          </li>
        }
      </ul>

      <aside
        class="mt-6 flex gap-3 rounded-theme border border-border bg-primary/4 p-4 text-sm text-muted"
      >
        <be-icon name="info" [size]="18" class="mt-0.5 shrink-0 text-primary-ink" />
        <p>
          To sell one, open a {{ 'client' | vocab: 'singular' : 'lower' }}’s profile and choose
          <strong class="text-text">Sell package</strong>. Then, on any of their unpaid
          {{ 'booking' | vocab: 'plural' : 'lower' }}, choose
          <strong class="text-text">Use a package session</strong>.
        </p>
      </aside>
    }
  `,
})
export class PackagesPage implements OnInit {
  private readonly api = inject(PackagesApi);
  private readonly servicesApi = inject(ServicesApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly theme = inject(ThemeService);
  protected readonly isOwner = inject(AuthService).isOwner;

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly packages = signal<PackageDto[]>([]);
  protected readonly services = signal<ServiceDto[]>([]);
  protected readonly busyId = signal<string | null>(null);

  /** On-sale first, then by name. */
  protected readonly sorted = computed(() =>
    [...this.packages()].sort(
      (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
    ),
  );

  protected readonly sessionsLabel = sessionsLabel;
  protected readonly validityLabel = validityLabel;

  ngOnInit(): void {
    forkJoin({ packages: this.api.list(), services: this.servicesApi.list() }).subscribe({
      next: ({ packages, services }) => {
        this.packages.set(packages);
        this.services.set(services);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }

  protected perSession(p: PackageDto): number {
    return perSessionPrice(p.price, p.sessions);
  }

  protected openEditor(pkg: PackageDto | null): void {
    if (!this.isOwner()) return;
    this.dialogs
      .drawer<PackageDialog, PackageDialogData, PackageDto>(PackageDialog, {
        pkg,
        services: this.services(),
      })
      .closed.subscribe((saved) => {
        if (!saved) return;
        this.packages.update((list) =>
          pkg ? list.map((x) => (x.id === saved.id ? saved : x)) : [...list, saved],
        );
        this.toast.success(`${saved.name} ${pkg ? 'updated' : 'created'}`);
      });
  }

  protected toggleActive(p: PackageDto): void {
    if (this.busyId()) return;
    const next = { ...p, active: !p.active };
    this.busyId.set(p.id);
    this.packages.update((list) => list.map((x) => (x.id === p.id ? next : x))); // optimistic
    const { name, serviceId, sessions, price, validityDays, active } = next;
    this.api.update(p.id, { name, serviceId, sessions, price, validityDays, active }).subscribe({
      next: (saved) => {
        this.packages.update((list) => list.map((x) => (x.id === saved.id ? saved : x)));
        this.toast.success(saved.active ? `${saved.name} is on sale` : `${saved.name} is off sale`);
        this.busyId.set(null);
      },
      error: (err) => {
        this.packages.update((list) => list.map((x) => (x.id === p.id ? p : x)));
        this.toast.error(problemMessage(parseProblem(err)));
        this.busyId.set(null);
      },
    });
  }

  protected async remove(p: PackageDto): Promise<void> {
    if (p.soldCount > 0) {
      await this.offerTurnOff(p);
      return;
    }
    const ok = await firstValueFrom(
      this.dialogs.confirm({
        title: `Delete ${p.name}?`,
        message: `It has never been sold, so nothing else changes. ${this.theme.word('client', true)} won’t be able to buy it any more.`,
        confirmLabel: 'Delete',
        danger: true,
      }),
    );
    if (!ok) return;
    try {
      await firstValueFrom(this.api.delete(p.id));
      this.packages.update((list) => list.filter((x) => x.id !== p.id));
      this.toast.success(`${p.name} deleted`);
    } catch (err) {
      const pr = parseProblem(err);
      if (pr.code === 'in_use')
        await this.offerTurnOff({ ...p, soldCount: Math.max(1, p.soldCount) });
      else this.toast.error(problemMessage(pr));
    }
  }

  /** A sold package can't be deleted (409 in_use): offer to take it off sale instead. */
  private async offerTurnOff(p: PackageDto): Promise<void> {
    if (!p.active) {
      this.toast.info(deletePackageError('in_use', ''));
      return;
    }
    const ok = await firstValueFrom(
      this.dialogs.confirm({
        title: `${p.name} can’t be deleted`,
        message: deletePackageError('in_use', ''),
        confirmLabel: 'Turn it off',
      }),
    );
    if (ok) this.toggleActive(p);
  }
}
