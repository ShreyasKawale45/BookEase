import { Dialog, DialogConfig, DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { ComponentType } from '@angular/cdk/portal';
import { ChangeDetectionStrategy, Component, Injectable, inject, input, output } from '@angular/core';
import { Observable } from 'rxjs';
import { Button } from './button';
import { Icon } from './icon';

/** Opens CDK dialogs as a right-side drawer (desktop) / bottom sheet (mobile), or a centred modal. */
@Injectable({ providedIn: 'root' })
export class DialogService {
  private readonly dialog = inject(Dialog);

  drawer<C, D, R>(component: ComponentType<C>, data?: D, config: DialogConfig<D, DialogRef<R, C>> = {}): DialogRef<R, C> {
    return this.dialog.open<R, D, C>(component, {
      data,
      panelClass: 'be-drawer',
      backdropClass: 'be-backdrop',
      ariaModal: true,
      autoFocus: 'first-tabbable',
      ...config,
    });
  }

  modal<C, D, R>(component: ComponentType<C>, data?: D, config: DialogConfig<D, DialogRef<R, C>> = {}): DialogRef<R, C> {
    return this.dialog.open<R, D, C>(component, {
      data,
      panelClass: 'be-modal',
      backdropClass: 'be-backdrop',
      ariaModal: true,
      width: 'min(440px, calc(100vw - 32px))',
      ...config,
    });
  }

  /** Resolves true when the user confirms. */
  confirm(data: ConfirmData): Observable<boolean | undefined> {
    return this.modal<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, data, { role: 'alertdialog' }).closed;
  }
}

/** Layout shell for drawer dialogs: header with close, scrollable body, sticky footer. */
@Component({
  selector: 'be-drawer-shell',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl bg-surface-alt text-text shadow-2xl md:h-dvh md:max-h-dvh md:rounded-none md:rounded-l-3xl',
  },
  template: `
    <header class="flex items-start justify-between gap-4 border-b border-border px-6 pt-6 pb-4">
      <div>
        @if (eyebrow()) {
          <p class="eyebrow mb-1">{{ eyebrow() }}</p>
        }
        <h2 class="font-display text-xl font-bold">{{ title() }}</h2>
      </div>
      <button
        type="button"
        class="grid size-10 place-items-center rounded-full text-muted transition hover:bg-primary/10 hover:text-text"
        (click)="closed.emit()"
        aria-label="Close"
      >
        <be-icon name="x" />
      </button>
    </header>
    <div class="flex-1 overflow-y-auto px-6 py-5"><ng-content /></div>
    <footer class="flex items-center justify-end gap-2 border-t border-border bg-surface-alt px-6 py-4">
      <ng-content select="[footer]" />
    </footer>
  `,
})
export class DrawerShell {
  readonly title = input.required<string>();
  readonly eyebrow = input('');
  readonly closed = output<void>();
}

export interface ConfirmData {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

@Component({
  selector: 'be-confirm-dialog',
  imports: [Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block rounded-3xl bg-surface-alt p-6 text-text shadow-2xl' },
  template: `
    <div class="flex gap-4">
      <div
        class="grid size-11 shrink-0 place-items-center rounded-full"
        [class]="data.danger ? 'bg-rose-500/12 text-rose-600' : 'bg-primary/12 text-primary-ink'"
      >
        <be-icon [name]="data.danger ? 'alert-circle' : 'info'" />
      </div>
      <div>
        <h2 class="font-display text-lg font-bold">{{ data.title }}</h2>
        <p class="mt-1 text-sm text-muted">{{ data.message }}</p>
      </div>
    </div>
    <div class="mt-6 flex justify-end gap-2">
      <button type="button" beBtn variant="ghost" (click)="ref.close(false)">Cancel</button>
      <button type="button" beBtn [variant]="data.danger ? 'danger' : 'primary'" (click)="ref.close(true)">
        {{ data.confirmLabel ?? 'Confirm' }}
      </button>
    </div>
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}
