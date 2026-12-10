import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PackagesApi } from '../../../core/api/api';
import { ClientPackageDto, PackageDto, PaymentMethod } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { METHOD_META } from '../../../core/util/payments';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';
import { SELL_METHODS, sessionsLabel, validityLabel } from '../packages/package-labels';

export interface SellPackageData {
  clientId: string;
  clientName: string;
}

/** Sell a package to a client and record the money taken. Closes with the new ClientPackageDto. */
@Component({
  selector: 'be-sell-package-dialog',
  imports: [FormsModule, RouterLink, Button, Icon, MoneyPipe, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'block max-h-[92dvh] overflow-y-auto rounded-3xl bg-surface-alt p-6 text-text shadow-2xl',
  },
  template: `
    <div class="flex gap-4">
      <div
        class="grid size-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary-ink"
      >
        <be-icon name="package" />
      </div>
      <div class="min-w-0">
        <h2 class="font-display text-lg font-bold">Sell package</h2>
        <p class="mt-1 text-sm break-words text-muted">to {{ data.clientName }}</p>
      </div>
    </div>

    @if (packages() === null) {
      <div class="mt-5 space-y-2" aria-busy="true" aria-label="Loading packages">
        <div class="h-16 animate-pulse rounded-theme-sm bg-muted/10"></div>
        <div class="h-16 animate-pulse rounded-theme-sm bg-muted/10"></div>
      </div>
    } @else if (!available().length && error()) {
      <p
        class="mt-5 rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300"
        role="alert"
      >
        {{ error() }}
      </p>
      <div class="mt-5 flex justify-end">
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Close</button>
      </div>
    } @else if (!available().length) {
      <div class="mt-5 rounded-theme-sm border border-dashed border-border p-4 text-sm text-muted">
        <p class="font-semibold text-text">No packages on sale</p>
        <p class="mt-1">
          @if (isOwner()) {
            Create one on the Packages page first.
          } @else {
            Ask the owner to create or turn on a package first.
          }
        </p>
        @if (isOwner()) {
          <a
            routerLink="/app/packages"
            beBtn
            variant="outline"
            size="sm"
            class="mt-3"
            (click)="ref.close()"
            ><be-icon name="arrow-right" [size]="15" /> Go to Packages</a
          >
        }
      </div>
      <div class="mt-5 flex justify-end">
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Close</button>
      </div>
    } @else {
      <form class="mt-5 space-y-5" (submit)="$event.preventDefault(); submit()" novalidate>
        <fieldset>
          <legend class="label">Package</legend>
          <div class="grid gap-2" role="radiogroup" aria-label="Package">
            @for (p of available(); track p.id) {
              @let on = packageId() === p.id;
              <button
                type="button"
                role="radio"
                class="flex min-h-14 w-full items-center gap-3 rounded-theme-sm border px-3 py-2.5 text-left transition"
                [class]="
                  on ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40'
                "
                [attr.aria-checked]="on"
                (click)="packageId.set(p.id)"
              >
                <span
                  class="grid size-5 shrink-0 place-items-center rounded-full border-2"
                  [class]="on ? 'border-primary' : 'border-border'"
                  aria-hidden="true"
                >
                  @if (on) {
                    <span class="size-2.5 rounded-full bg-primary"></span>
                  }
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-semibold break-words text-text">{{
                    p.name
                  }}</span>
                  <span class="block text-xs text-muted">
                    {{ p.serviceName ?? 'Any ' + ('service' | vocab: 'singular' : 'lower') }} ·
                    {{ sessionsLabel(p.sessions) }} · {{ validityLabel(p.validityDays) }}
                  </span>
                </span>
                <span class="text-sm font-bold tabular-nums">{{ p.price | money }}</span>
              </button>
            }
          </div>
        </fieldset>

        <fieldset>
          <legend class="label">Paid by</legend>
          <div role="radiogroup" aria-label="Paid by" class="grid grid-cols-4 gap-1.5">
            @for (m of methods; track m) {
              <button
                type="button"
                role="radio"
                class="flex min-h-14 flex-col items-center justify-center gap-1 rounded-theme-sm border px-1 py-2 text-xs font-semibold transition"
                [class]="
                  method() === m
                    ? 'border-primary bg-primary/10 text-primary-ink'
                    : 'border-border text-muted hover:text-text'
                "
                [attr.aria-checked]="method() === m"
                (click)="method.set(m)"
              >
                <be-icon [name]="meta[m].icon" [size]="18" /> {{ meta[m].short }}
              </button>
            }
          </div>
        </fieldset>

        <div>
          <label class="label" for="sp-ref"
            >Reference <span class="font-normal text-muted">(optional)</span></label
          >
          <input
            id="sp-ref"
            name="reference"
            class="input"
            maxlength="100"
            autocomplete="off"
            [ngModel]="reference()"
            (ngModelChange)="reference.set($event)"
          />
          <p class="mt-1.5 text-xs text-muted">UPI transaction ID or receipt number</p>
        </div>

        @if (error()) {
          <p
            class="rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300"
            role="alert"
          >
            {{ error() }}
          </p>
        }

        <div class="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
          <button type="submit" beBtn [loading]="saving()" [disabled]="!selected()">
            @if (selected(); as p) {
              Sell for {{ p.price | money }}
            } @else {
              Choose a package
            }
          </button>
        </div>
      </form>
    }
  `,
})
export class SellPackageDialog {
  protected readonly data = inject<SellPackageData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ClientPackageDto>>(DialogRef);
  private readonly api = inject(PackagesApi);
  protected readonly isOwner = inject(AuthService).isOwner;

  protected readonly meta = METHOD_META;
  protected readonly methods = SELL_METHODS;
  protected readonly sessionsLabel = sessionsLabel;
  protected readonly validityLabel = validityLabel;

  protected readonly packages = signal<PackageDto[] | null>(null);
  protected readonly available = computed(() => (this.packages() ?? []).filter((p) => p.active));
  protected readonly packageId = signal<string | null>(null);
  protected readonly selected = computed(
    () => this.available().find((p) => p.id === this.packageId()) ?? null,
  );
  protected readonly method = signal<PaymentMethod>('cash');
  protected readonly reference = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.api.list().subscribe({
      next: (list) => {
        this.packages.set(list);
        const active = list.filter((p) => p.active);
        if (active.length === 1) this.packageId.set(active[0].id);
      },
      error: (err) => {
        this.packages.set([]);
        this.error.set(problemMessage(parseProblem(err)));
      },
    });
  }

  protected submit(): void {
    const p = this.selected();
    if (!p || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api
      .sell(this.data.clientId, {
        packageId: p.id,
        method: this.method(),
        reference: this.reference().trim() || null,
      })
      .subscribe({
        next: (cp) => this.ref.close(cp),
        error: (err) => {
          this.saving.set(false);
          this.error.set(problemMessage(parseProblem(err)));
        },
      });
  }
}
