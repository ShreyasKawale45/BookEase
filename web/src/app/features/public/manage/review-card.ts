import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ReviewsApi } from '../../../core/api/api';
import { PublicBookingDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';
import { Stars } from '../../../shared/ui/stars';
import { PHONE_PATTERN } from '../booking/booking.store';
import { RATING_WORDS, REVIEW_COMMENT_MAX, reviewDateLabel } from '../reviews/review-utils';
import { StarPicker } from '../reviews/star-picker';

/**
 * Review card on the manage page: the form once a booking is completed (confirmed with the phone
 * number used to book), then "Your review". `focusOnLoad` (?review=1 from the review-request email)
 * scrolls the card into view and focuses the star picker.
 */
@Component({
  selector: 'be-review-card',
  imports: [ReactiveFormsModule, VocabPipe, Button, Field, Icon, Stars, StarPicker],
  // Reactive-form state is not signal-based (same reason as be-field).
  changeDetection: ChangeDetectionStrategy.Default,
  host: { class: 'block' },
  template: `
    @let b = booking();
    <section id="review" class="card mt-6 scroll-mt-4 overflow-hidden" aria-labelledby="review-h" #card>
      @if (b.review; as r) {
        <div class="p-5">
          @if (thanked()) {
            <div class="mb-4 flex items-center gap-3" animate.enter="fade-up">
              <span class="grid size-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary-ink"><be-icon name="sparkles" [size]="20" /></span>
              <div>
                <h2 id="review-h" class="font-display text-lg font-bold" tabindex="-1" #thanksHeading>Thank you for your review!</h2>
                <p class="text-sm text-muted">It helps {{ b.business.name }} and other {{ 'client' | vocab: 'plural' : 'lower' }}.</p>
              </div>
            </div>
          } @else {
            <h2 id="review-h" class="mb-3 font-display text-lg font-bold">Your review</h2>
          }
          <div class="rounded-theme-sm bg-primary/6 p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="flex items-center gap-2">
                <be-stars [rating]="r.rating" [size]="18" />
                <span class="text-sm font-semibold">{{ words[r.rating] }}</span>
              </span>
              <span class="text-xs text-muted">{{ dateLabel(r.createdAt) }}</span>
            </div>
            @if (r.comment) {
              <p class="mt-2 text-sm leading-relaxed break-words whitespace-pre-line">{{ r.comment }}</p>
            }
          </div>
        </div>
      } @else if (b.canReview) {
        <form class="p-5" [formGroup]="form" (submit)="$event.preventDefault(); submit()" novalidate>
          <h2 id="review-h" class="font-display text-lg font-bold">How was your {{ 'booking' | vocab: 'singular' : 'lower' }}?</h2>
          <p class="mt-1 text-sm text-muted">Rate {{ b.serviceName }} with {{ b.staffName }}. Your first name and initial are shown with your review.</p>

          <div class="mt-4">
            <p id="rv-rating-label" class="label">Your rating</p>
            <be-star-picker
              [value]="rating()"
              (valueChange)="setRating($event)"
              labelledBy="rv-rating-label"
              [describedBy]="ratingError() ? 'rv-rating-error' : ''"
              [invalid]="!!ratingError()"
              [disabled]="saving()"
            />
            @if (ratingError(); as e) {
              <p id="rv-rating-error" class="mt-1.5 text-xs font-medium text-rose-600" role="alert">{{ e }}</p>
            }
          </div>

          <be-field class="mt-4" label="Comment" for="rv-comment" [optional]="true" [control]="form.controls.comment">
            <textarea
              id="rv-comment"
              class="input min-h-24 resize-y !py-2.5"
              rows="3"
              formControlName="comment"
              [maxlength]="max"
              placeholder="What did you like? Anything to improve?"
              aria-describedby="rv-comment-count"
            ></textarea>
          </be-field>
          <p id="rv-comment-count" class="mt-1 text-right text-[11px] tabular-nums" [class]="commentLength() > max * 0.9 ? 'font-semibold text-amber-600' : 'text-muted'">
            {{ commentLength() }}/{{ max }}
          </p>

          <be-field class="mt-2" label="Mobile number you booked with" for="rv-phone" [control]="form.controls.phone" [messages]="{ pattern: 'Enter a valid phone number' }" hint="Only used to check it's you. It isn't shown.">
            <input id="rv-phone" class="input" type="tel" inputmode="tel" autocomplete="tel" formControlName="phone" placeholder="+91 98765 43210" />
          </be-field>

          @if (error()) {
            <p class="mt-4 rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
          }

          <button type="submit" beBtn [block]="true" size="lg" class="mt-5" [loading]="saving()"><be-icon name="star" [size]="17" /> Post review</button>
        </form>
      }
    </section>
  `,
})
export class ReviewCard {
  readonly booking = input.required<PublicBookingDto>();
  /** ?review=1: scroll here and focus the first control. */
  readonly focusOnLoad = input(false);
  /** The booking (with its review) after a review is posted. */
  readonly updated = output<PublicBookingDto>();

  private readonly api = inject(ReviewsApi);
  private readonly document = inject(DOCUMENT);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly picker = viewChild(StarPicker);
  private readonly thanksHeading = viewChild<ElementRef<HTMLElement>>('thanksHeading');

  protected readonly max = REVIEW_COMMENT_MAX;
  protected readonly words = RATING_WORDS;
  protected readonly rating = signal(0);
  protected readonly ratingError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly thanked = signal(false);
  private readonly comment = signal('');
  protected readonly commentLength = computed(() => this.comment().length);

  protected readonly form = inject(NonNullableFormBuilder).group({
    comment: ['', [Validators.maxLength(REVIEW_COMMENT_MAX)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });

  constructor() {
    this.form.controls.comment.valueChanges.subscribe((v) => this.comment.set(v ?? ''));
    afterNextRender(() => {
      if (!this.focusOnLoad()) return;
      this.card()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (this.booking().canReview && !this.booking().review) this.picker()?.focus({ preventScroll: true });
    });
  }

  protected setRating(n: number): void {
    this.rating.set(n);
    this.ratingError.set(null);
  }

  protected dateLabel(iso: string): string {
    return reviewDateLabel(iso, this.booking().business.timeZoneId);
  }

  protected submit(): void {
    const b = this.booking();
    this.form.markAllAsTouched();
    if (!this.rating()) this.ratingError.set('Choose a rating from 1 to 5 stars.');
    if (!this.rating() || this.form.invalid || this.saving()) {
      if (!this.rating()) this.picker()?.focus();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const { phone, comment } = this.form.getRawValue();
    this.api.submit(b.ref, { phone: phone.trim(), rating: this.rating(), comment: comment.trim() || null }).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.thanked.set(true);
        this.updated.emit(updated);
        setTimeout(() => this.thanksHeading()?.nativeElement.focus({ preventScroll: true }));
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const p = parseProblem(err);
        const { rating, ...fields } = p.fieldErrors;
        if (rating) this.ratingError.set(rating);
        // 400: phone doesn't match the booking (or comment too long) → under the field.
        const unmatched = applyFieldErrors(this.form, fields);
        if (Object.keys(fields).length && !unmatched.length) {
          if (fields['phone']) this.document.getElementById('rv-phone')?.focus();
          return;
        }
        if (rating && !unmatched.length) return;
        // 409 already_reviewed / not_completed and anything else: the API's own words.
        this.error.set(unmatched[0] ?? problemMessage(p));
      },
    });
  }
}

