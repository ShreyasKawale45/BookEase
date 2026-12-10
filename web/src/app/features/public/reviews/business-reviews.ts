import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { ReviewsApi } from '../../../core/api/api';
import { PublicReviewDto, ReviewSummaryDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';
import { Stars } from '../../../shared/ui/stars';
import { breakdownRows, formatAverage, mergeReviews, reviewCountLabel, reviewDateLabel } from './review-utils';

const PAGE_SIZE = 10;

/** Reviews section of the public business page: average + breakdown, recent reviews, "Show more". */
@Component({
  selector: 'be-business-reviews',
  imports: [VocabPipe, Avatar, Button, Icon, Stars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let s = summary();
    <section id="reviews" class="scroll-mt-6" aria-labelledby="reviews-h">
      <p class="eyebrow">Reviews</p>
      <h2 id="reviews-h" class="mb-4 font-display text-2xl font-bold outline-none" tabindex="-1">What {{ 'client' | vocab: 'plural' : 'lower' }} say</h2>

      <div class="grid gap-3 md:grid-cols-[17rem_1fr] md:items-start">
        <!-- Summary -->
        <div class="card p-5">
          <div class="flex items-center gap-4 md:block">
            <p class="font-display text-5xl leading-none font-bold tabular-nums">{{ average() }}</p>
            <div class="md:mt-2">
              <be-stars [rating]="s.average" [size]="18" />
              <p class="mt-1 text-sm text-muted">{{ countLabel() }}</p>
            </div>
          </div>
          <ul class="mt-4 space-y-1.5" aria-label="Rating breakdown">
            @for (row of rows(); track row.stars) {
              <li class="flex items-center gap-2 text-xs">
                <span class="flex flex-1 items-center gap-2" aria-hidden="true">
                  <span class="w-3 text-right font-semibold tabular-nums">{{ row.stars }}</span>
                  <be-icon name="star" [size]="12" class="text-amber-400" />
                  <span class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/12">
                    <span class="block h-full rounded-full bg-amber-400" [style.width.%]="row.pct"></span>
                  </span>
                  <span class="w-9 text-right text-muted tabular-nums">{{ row.pct }}%</span>
                </span>
                <span class="sr-only">{{ row.stars }} {{ row.stars === 1 ? 'star' : 'stars' }}: {{ row.count }} ({{ row.pct }}%)</span>
              </li>
            }
          </ul>
        </div>

        <!-- Reviews -->
        <div class="min-w-0">
          <ul id="reviews-list" class="grid gap-3">
            @for (r of items(); track r.id) {
              <li class="card p-4 sm:p-5">
                <div class="flex items-start gap-3">
                  <be-avatar [name]="r.clientName" [size]="38" />
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                      <p class="truncate text-sm font-semibold">{{ r.clientName }}</p>
                      <time class="shrink-0 text-xs text-muted" [attr.datetime]="r.createdAt">{{ dateLabel(r.createdAt) }}</time>
                    </div>
                    <div class="mt-0.5 flex min-w-0 items-center gap-2">
                      <be-stars [rating]="r.rating" [size]="14" />
                      <span class="truncate text-xs text-muted">{{ r.serviceName }}</span>
                    </div>
                  </div>
                </div>
                @if (r.comment) {
                  <p class="mt-3 text-[15px] leading-relaxed break-words whitespace-pre-line">{{ r.comment }}</p>
                }
              </li>
            }
          </ul>

          @if (error()) {
            <p class="mt-3 rounded-theme-sm bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
          }
          @if (hasMore()) {
            <div class="mt-4 flex justify-center">
              <button type="button" beBtn variant="outline" [loading]="loading()" aria-controls="reviews-list" (click)="loadMore()">
                {{ error() ? 'Try again' : 'Show more' }} <be-icon name="chevron-down" [size]="16" />
              </button>
            </div>
          }
          <p class="sr-only" aria-live="polite">{{ status() }}</p>
        </div>
      </div>
    </section>
  `,
})
export class BusinessReviews {
  readonly slug = input.required<string>();
  readonly summary = input.required<ReviewSummaryDto>();
  readonly timeZone = input.required<string>();

  private readonly api = inject(ReviewsApi);
  private sub: Subscription | null = null;

  protected readonly items = signal<PublicReviewDto[]>([]);
  private readonly total = signal(0);
  private readonly nextPage = signal(1);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly status = signal('');

  protected readonly average = computed(() => formatAverage(this.summary().average));
  protected readonly countLabel = computed(() => reviewCountLabel(this.summary().count));
  protected readonly rows = computed(() => breakdownRows(this.summary()));
  protected readonly hasMore = computed(() => this.items().length < this.total());

  constructor() {
    // Start from the summary's recent reviews; reset when the business changes.
    effect(() => {
      const s = this.summary();
      this.slug();
      untracked(() => {
        this.sub?.unsubscribe();
        this.items.set(s.recent ?? []);
        this.total.set(s.count);
        this.nextPage.set(1);
        this.loading.set(false);
        this.error.set(null);
      });
    });
  }

  protected dateLabel(iso: string): string {
    return reviewDateLabel(iso, this.timeZone());
  }

  protected loadMore(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    const before = this.items().length;
    this.sub = this.api.forBusiness(this.slug(), this.nextPage(), PAGE_SIZE).subscribe({
      next: (page) => {
        const merged = mergeReviews(this.items(), page.items);
        this.items.set(merged);
        this.nextPage.set(page.page + 1);
        // Stop when the server has nothing further, even if a few were already on screen.
        this.total.set(page.items.length && page.page * page.pageSize < page.total ? Math.max(page.total, merged.length) : merged.length);
        this.loading.set(false);
        this.status.set(`${merged.length - before} more ${merged.length - before === 1 ? 'review' : 'reviews'} shown`);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(problemMessage(parseProblem(err)));
      },
    });
  }
}
