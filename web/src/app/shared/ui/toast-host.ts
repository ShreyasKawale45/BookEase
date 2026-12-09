import { ChangeDetectionStrategy, Component, ElementRef, effect, inject } from '@angular/core';
import { ToastService } from '../../core/toast/toast.service';
import { Icon } from './icon';

@Component({
  selector: 'be-toast-host',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'pointer-events-none fixed inset-x-0 bottom-4 z-[2000] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end',
    'aria-live': 'polite',
    popover: 'manual',
  },
  styles: `
    /* Reset the UA popover box; positioning comes from the host classes. */
    :host:popover-open {
      top: auto;
      width: auto;
      height: auto;
      margin: 0;
      border: 0;
      background: transparent;
      color: inherit;
      overflow: visible;
    }
  `,
  template: `
    @for (t of toasts.toasts(); track t.id) {
      <div
        class="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-black/5 bg-slate-900 px-4 py-3 text-sm text-white shadow-2xl"
        animate.enter="fade-up"
        animate.leave="toast-leave"
        role="status"
      >
        <span
          class="mt-0.5"
          [class.text-emerald-400]="t.kind === 'success'"
          [class.text-rose-400]="t.kind === 'error'"
          [class.text-sky-300]="t.kind === 'info'"
        >
          <be-icon [name]="t.kind === 'success' ? 'check-circle' : t.kind === 'error' ? 'alert-circle' : 'info'" />
        </span>
        <p class="flex-1 leading-5">{{ t.message }}</p>
        <button type="button" class="text-white/60 hover:text-white" (click)="toasts.dismiss(t.id)" aria-label="Dismiss">
          <be-icon name="x" [size]="16" />
        </button>
      </div>
    }
  `,
})
export class ToastHost {
  protected readonly toasts = inject(ToastService);

  constructor() {
    // Dialogs live in the browser's top layer (CDK overlays use the Popover API), where z-index
    // can't reach. The host is a manual popover too; re-showing it on each new toast moves it to
    // the top of the top layer, so toasts stay visible above open drawers and modals.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let count = 0;
    effect(() => {
      const n = this.toasts.toasts().length;
      if (n > count && typeof host.showPopover === 'function') {
        if (host.matches(':popover-open')) host.hidePopover();
        host.showPopover();
      }
      count = n;
    });
  }
}
