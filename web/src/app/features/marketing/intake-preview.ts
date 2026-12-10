import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { scaleBounds } from '../../core/util/intake-form';
import { FieldDef } from '../../themes/types';

/**
 * Display-only rendering of a trade's intake form (FieldDef[] from the theme), as the customer
 * sees it in the booking flow. Every control is disabled: this is a preview, nothing is submitted.
 */
@Component({
  selector: 'be-intake-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="space-y-3.5">
      @for (f of fields(); track f.key) {
        @let id = idPrefix() + '-' + f.key;
        @switch (f.type) {
          @case ('boolean') {
            <div class="flex items-center justify-between gap-3 rounded-theme-sm border border-border bg-surface-alt px-3 py-2.5">
              <span class="text-[13px] font-medium" [id]="id">{{ f.label }}@if (f.required) {<span class="text-rose-600" aria-hidden="true"> *</span>}</span>
              <span role="switch" class="switch pointer-events-none" aria-checked="false" aria-disabled="true" [attr.aria-labelledby]="id"></span>
            </div>
          }
          @case ('select') {
            <div role="group" [attr.aria-labelledby]="id">
              <p class="label" [id]="id">{{ f.label }}@if (f.required) {<span class="text-rose-600" aria-hidden="true"> *</span>}</p>
              <div class="flex flex-wrap gap-1.5">
                @for (o of f.options ?? []; track o; let first = $first) {
                  <span
                    class="rounded-full border px-2.5 py-1 text-xs font-semibold"
                    [class]="first ? 'border-primary bg-primary/10 text-primary-ink' : 'border-border bg-surface-alt text-muted'"
                    >{{ o }}</span
                  >
                }
              </div>
            </div>
          }
          @case ('scale') {
            <div role="group" [attr.aria-labelledby]="id">
              <p class="label" [id]="id">{{ f.label }}</p>
              <div class="grid grid-cols-5 gap-1">
                @for (n of scale(f); track n) {
                  <span
                    class="grid h-8 place-items-center rounded-md border text-xs font-semibold"
                    [class]="n === 4 ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface-alt text-muted'"
                    >{{ n }}</span
                  >
                }
              </div>
            </div>
          }
          @case ('textarea') {
            <div>
              <label class="label" [for]="id">{{ f.label }}@if (f.required) {<span class="text-rose-600" aria-hidden="true"> *</span>}</label>
              <textarea [id]="id" class="input preview-input" rows="2" disabled [placeholder]="f.placeholder ?? ''"></textarea>
            </div>
          }
          @default {
            <div>
              <label class="label" [for]="id">{{ f.label }}@if (f.required) {<span class="text-rose-600" aria-hidden="true"> *</span>}</label>
              <input
                [id]="id"
                class="input preview-input"
                disabled
                [type]="inputType(f)"
                [placeholder]="f.placeholder ?? (f.type === 'phone' ? '+91 98765 43210' : '')"
              />
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    .preview-input {
      min-height: 40px;
      padding: 0.5rem 0.75rem;
      font-size: 0.8125rem;
      cursor: default;
    }
    textarea.preview-input {
      min-height: 64px;
      resize: none;
    }
  `,
})
export class IntakePreview {
  readonly fields = input.required<readonly FieldDef[]>();
  /** Keeps element ids unique when several previews are on one page. */
  readonly idPrefix = input('intake');

  protected scale(f: FieldDef): number[] {
    const { min, max } = scaleBounds(f);
    return Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
  }

  protected inputType(f: FieldDef): string {
    switch (f.type) {
      case 'number':
        return 'number';
      case 'date':
        return 'date';
      case 'phone':
        return 'tel';
      default:
        return 'text';
    }
  }
}
