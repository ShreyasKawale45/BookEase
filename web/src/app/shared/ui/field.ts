import { Component, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';

const MESSAGES: Record<string, (e: unknown) => string> = {
  required: () => 'This field is required',
  email: () => 'Enter a valid email address',
  minlength: (e) => `Must be at least ${(e as { requiredLength: number }).requiredLength} characters`,
  maxlength: (e) => `Must be at most ${(e as { requiredLength: number }).requiredLength} characters`,
  min: (e) => `Must be at least ${(e as { min: number }).min}`,
  max: (e) => `Must be at most ${(e as { max: number }).max}`,
  pattern: () => 'Invalid format',
  mismatch: () => 'Values do not match',
};

/**
 * Label + projected control + hint/error. Errors come from the control's validators or
 * `{ server: message }` set by applyFieldErrors(). (Default change detection on purpose:
 * reactive-form state is not signal-based, so it must refresh with its parent.)
 */
@Component({
  selector: 'be-field',
  host: { class: 'block' },
  template: `
    @if (label()) {
      <label class="label" [attr.for]="for() || null">
        {{ label() }}
        @if (optional()) {
          <span class="font-normal text-muted">(optional)</span>
        }
      </label>
    }
    <ng-content />
    @if (error(); as message) {
      <p class="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600" role="alert">{{ message }}</p>
    } @else if (hint()) {
      <p class="mt-1.5 text-xs text-muted">{{ hint() }}</p>
    }
  `,
})
export class Field {
  readonly label = input<string>('');
  readonly for = input<string>('');
  readonly hint = input<string>('');
  readonly optional = input(false);
  readonly control = input<AbstractControl | null>(null);
  /** Per-field overrides, e.g. { pattern: 'Use letters and numbers' }. */
  readonly messages = input<Record<string, string>>({});

  protected error(): string | null {
    const c = this.control();
    if (!c || !c.errors || !(c.touched || c.dirty)) return null;
    const [key, value] = Object.entries(c.errors)[0];
    if (key === 'server' && typeof value === 'string') return value;
    const custom = this.messages()[key];
    if (custom) return custom;
    return MESSAGES[key]?.(value) ?? 'Invalid value';
  }
}
