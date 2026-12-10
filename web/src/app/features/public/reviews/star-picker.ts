import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, signal, viewChildren } from '@angular/core';
import { RATING_WORDS, nextRating } from './review-utils';

/**
 * 1–5 star rating picker: a radio group with a roving tab stop. Arrow keys move and choose,
 * Home/End jump, digits 1–5 pick directly; hovering previews the rating.
 */
@Component({
  selector: 'be-star-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap items-center gap-x-3 gap-y-1' },
  template: `
    <div
      class="flex items-center"
      role="radiogroup"
      [attr.aria-labelledby]="labelledBy() || null"
      [attr.aria-describedby]="describedBy() || null"
      [attr.aria-invalid]="invalid() || null"
      [attr.aria-required]="true"
      (mouseleave)="hover.set(0)"
    >
      @for (n of stars; track n) {
        <button
          #star
          type="button"
          role="radio"
          class="star-btn"
          [class.on]="n <= shown()"
          [attr.aria-checked]="value() === n"
          [attr.aria-label]="n + (n === 1 ? ' star' : ' stars') + ', ' + words[n]"
          [tabindex]="n === tabStop() ? 0 : -1"
          [disabled]="disabled()"
          (click)="choose(n)"
          (mouseenter)="hover.set(n)"
          (keydown)="onKey($event)"
        >
          <svg viewBox="0 0 24 24" class="size-8" fill="currentColor" aria-hidden="true"><path [attr.d]="path" /></svg>
        </button>
      }
    </div>
    <span class="min-w-20 text-sm font-semibold" [class.text-muted]="!shown()" aria-hidden="true">{{ shown() ? words[shown()] : 'Tap a star' }}</span>
  `,
  styles: `
    .star-btn {
      display: grid;
      place-items: center;
      width: 2.75rem;
      height: 2.75rem;
      border-radius: 9999px;
      color: var(--border);
      transition: color 120ms ease, transform 120ms ease;
    }
    .star-btn.on {
      color: #fbbf24;
    }
    .star-btn:hover:not(:disabled) {
      transform: scale(1.08);
    }
    .star-btn:active:not(:disabled) {
      transform: scale(0.94);
    }
    .star-btn:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 1px;
    }
    .star-btn:disabled {
      cursor: default;
      opacity: 0.6;
    }
  `,
})
export class StarPicker {
  /** Chosen rating, 0 = none yet. */
  readonly value = model(0);
  readonly labelledBy = input<string>('');
  readonly describedBy = input<string>('');
  readonly invalid = input(false);
  readonly disabled = input(false);

  protected readonly stars = [1, 2, 3, 4, 5];
  protected readonly words = RATING_WORDS;
  protected readonly hover = signal(0);
  protected readonly shown = computed(() => this.hover() || this.value());
  /** The one star reachable with Tab: the chosen one, else the first. */
  protected readonly tabStop = computed(() => this.value() || 1);
  protected readonly path =
    'M11.5 2.3a.5.5 0 0 1 1 0l2.3 4.7a2 2 0 0 0 1.5 1.1l5.2.8a.5.5 0 0 1 .3.9l-3.8 3.7a2 2 0 0 0-.6 1.8l.9 5.1a.5.5 0 0 1-.8.6l-4.6-2.4a2 2 0 0 0-1.9 0l-4.6 2.4a.5.5 0 0 1-.8-.6l.9-5.1a2 2 0 0 0-.6-1.8L1.5 9.8a.5.5 0 0 1 .3-.9l5.2-.8a2 2 0 0 0 1.5-1.1z';

  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('star');

  /** Focus the group's tab stop (used when arriving from the review-request email). */
  focus(options?: FocusOptions): void {
    this.buttons()[this.tabStop() - 1]?.nativeElement.focus(options);
  }

  protected choose(n: number): void {
    this.value.set(n);
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const next = nextRating(this.value(), e.key);
    if (next === null) return;
    e.preventDefault();
    this.hover.set(0);
    this.value.set(next);
    this.buttons()[next - 1]?.nativeElement.focus();
  }
}
