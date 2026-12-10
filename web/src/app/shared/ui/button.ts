import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'relative inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none ' +
  'rounded-theme-sm transition-all duration-150 active:scale-[0.98] ' +
  'disabled:opacity-50 disabled:pointer-events-none aria-disabled:opacity-50 aria-disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-fg shadow-sm hover:brightness-110 hover:shadow-md',
  secondary: 'bg-primary/10 text-primary-ink hover:bg-primary/15',
  outline: 'border border-border bg-surface-alt text-text hover:border-primary/40 hover:bg-primary/5',
  ghost: 'text-muted hover:text-text hover:bg-primary/8',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

/** `<button beBtn variant="primary">` / `<a beBtn>` — themed button with loading state. */
@Component({
  selector: 'button[beBtn], a[beBtn]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.aria-busy]': 'loading() || null',
    '[attr.disabled]': 'disabled() || loading() ? "" : null',
    '[attr.aria-disabled]': 'disabled() || loading() ? "true" : null',
  },
  template: `
    @if (loading()) {
      <span class="absolute inset-0 grid place-items-center">
        <span class="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"></span>
      </span>
    }
    <span class="inline-flex items-center gap-2" [class.invisible]="loading()"><ng-content /></span>
  `,
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');
  readonly size = input<ButtonSize>('md');
  readonly block = input(false);
  readonly loading = input(false);
  readonly disabled = input(false);

  protected readonly classes = computed(
    () => `${BASE} ${VARIANTS[this.variant()]} ${SIZES[this.size()]} ${this.block() ? 'w-full' : ''}`,
  );
}
