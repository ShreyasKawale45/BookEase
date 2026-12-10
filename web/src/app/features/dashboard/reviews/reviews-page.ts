import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReviewsApi } from '../../../core/api/api';
import { ReviewItemDto, ReviewListDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { AuthService } from '../../../core/auth/auth.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { Stars } from '../../../shared/ui/stars';
import { UrlState } from '../shared/url-state';
import { ZonedPipe } from '../shared/zoned.pipe';
import {
  DEFAULT_REVIEWS_FILTER,
  REVIEWS_PAGE_SIZE,
  ReviewsFilter,
  adjustSummary,
  breakdownRows,
  pageRange,
  paramsToReviewsFilter,
  reviewsFilterToParams,
  reviewsQuery,
} from './reviews-filter';

/** /app/reviews — what clients said after completed bookings; the owner hides / shows them on the public page. */
@Component({
  selector: 'be-reviews-page',
  imports: [
    FormsModule,
    RouterLink,
    Button,
    Chip,
    EmptyState,
    Icon,
    PageHeader,
    Stars,
    VocabPipe,
    ZonedPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <be-page-header
      title="Reviews"
      [subtitle]="
        'Ratings ' +
        ('client' | vocab: 'plural' : 'lower') +
        ' leave after a completed ' +
        ('booking' | vocab: 'singular' : 'lower') +
        '.'
      "
    />

    @if (error()) {
      <p
        class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        role="alert"
      >
        {{ error() }}
      </p>
    }

    @if (data(); as d) {
      @if (noReviewsAtAll()) {
        <be-empty-state
          icon="star"
          title="No reviews yet"
          [message]="
            'After a ' +
            ('booking' | vocab: 'singular' : 'lower') +
            ' is marked completed, the ' +
            ('client' | vocab: 'singular' : 'lower') +
            ' is asked to rate it. Their stars and comments arrive here and on your public page.'
          "
        />
      } @else {
        <!-- Summary -->
        <section
          class="card mb-6 grid gap-6 p-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:p-6"
          aria-labelledby="rv-sum"
        >
          <div
            class="flex flex-col items-start justify-center gap-1.5 sm:border-r sm:border-border sm:pr-6"
          >
            <h2 id="rv-sum" class="eyebrow">Average rating</h2>
            <p class="flex items-baseline gap-1.5">
              <span class="font-display text-5xl leading-none font-bold text-text tabular-nums">{{
                d.summary.count ? d.summary.average.toFixed(1) : '–'
              }}</span>
              <span class="text-sm text-muted">/ 5</span>
            </p>
            <be-stars [rating]="d.summary.average" [size]="20" />
            <p class="text-xs text-muted">
              {{ d.summary.count }} {{ d.summary.count === 1 ? 'review' : 'reviews' }} on your
              public page
            </p>
          </div>
          <div>
            <h3 class="sr-only">Ratings breakdown (choose one to filter)</h3>
            <ul class="grid gap-1">
              @for (r of breakdown(); track r.stars) {
                @let on = filter().rating === r.stars;
                <li>
                  <button
                    type="button"
                    class="grid min-h-11 w-full grid-cols-[3.25rem_minmax(0,1fr)_3.5rem] items-center gap-3 rounded-theme-sm px-2 text-sm transition hover:bg-primary/5 sm:min-h-9"
                    [class]="on ? 'bg-primary/8' : ''"
                    [attr.aria-pressed]="on"
                    [attr.aria-label]="r.stars + ' stars: ' + r.count + ' reviews (' + r.pct + '%)'"
                    (click)="setRating(on ? null : r.stars)"
                  >
                    <span class="flex items-center gap-1 font-semibold text-text"
                      >{{ r.stars }} <be-icon name="star" [size]="13" class="text-amber-400"
                    /></span>
                    <span class="h-2 overflow-hidden rounded-full bg-muted/12" aria-hidden="true">
                      <span
                        class="block h-full rounded-full bg-amber-400 transition-[width] duration-500"
                        [style.width.%]="r.pct"
                      ></span>
                    </span>
                    <span class="text-right text-xs text-muted tabular-nums">{{ r.count }}</span>
                  </button>
                </li>
              }
            </ul>
            <p class="mt-2 px-2 text-[11px] text-muted">Hidden reviews aren’t counted.</p>
          </div>
        </section>

        <!-- Filters + list -->
        <section class="card overflow-hidden" aria-labelledby="rv-list">
          <div class="flex flex-wrap items-center gap-2 border-b border-border p-4 sm:p-5">
            <h2 id="rv-list" class="mr-auto font-display text-lg font-bold">All reviews</h2>
            <label class="sr-only" for="rv-rating">Rating</label>
            <select
              id="rv-rating"
              class="input !h-11 !w-auto"
              [ngModel]="filter().rating ?? ''"
              (ngModelChange)="setRating($event ? +$event : null)"
            >
              <option value="">Any rating</option>
              @for (s of [5, 4, 3, 2, 1]; track s) {
                <option [value]="s">{{ s }} {{ s === 1 ? 'star' : 'stars' }}</option>
              }
            </select>
            <label class="sr-only" for="rv-shown">Visibility</label>
            <select
              id="rv-shown"
              class="input !h-11 !w-auto"
              [ngModel]="shownValue()"
              (ngModelChange)="setShown($event)"
            >
              <option value="">Shown and hidden</option>
              <option value="shown">Shown on public page</option>
              <option value="hidden">Hidden</option>
            </select>
          </div>

          @if (d.page.items.length) {
            <ul class="divide-y divide-border" [attr.aria-busy]="loading() || null">
              @for (r of d.page.items; track r.id) {
                <li
                  class="flex flex-col gap-3 p-4 sm:flex-row sm:gap-5 sm:p-5"
                  [class]="r.isPublished ? '' : 'bg-muted/5'"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <be-stars [rating]="r.rating" [size]="16" />
                      <span class="text-xs text-muted">{{ r.createdAt | zoned: 'dateYear' }}</span>
                      @if (!r.isPublished) {
                        <be-chip tone="warning"
                          ><be-icon name="eye-off" [size]="12" /> Hidden from your public
                          page</be-chip
                        >
                      }
                    </div>
                    @if (r.comment) {
                      <p class="mt-2 text-sm break-words whitespace-pre-line text-text">
                        “{{ r.comment }}”
                      </p>
                    } @else {
                      <p class="mt-2 text-sm text-muted italic">No comment, just a rating.</p>
                    }
                    <p
                      class="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted"
                    >
                      <a
                        [routerLink]="['/app/clients', r.clientId]"
                        class="inline-flex min-h-6 items-center font-semibold text-text hover:text-primary-ink hover:underline"
                        >{{ r.clientName }}</a
                      >
                      <span aria-hidden="true">·</span>
                      <span>{{ r.serviceName }}</span>
                      <span aria-hidden="true">·</span>
                      <span>with {{ r.staffName }}</span>
                    </p>
                    <p class="mt-0.5 text-xs text-muted">
                      {{ 'booking' | vocab }} {{ r.bookingStartAt | zoned: 'dateYear' }} ·
                      <span class="font-mono">{{ r.bookingRef }}</span>
                    </p>
                  </div>
                  @if (isOwner()) {
                    <div class="shrink-0 sm:self-center">
                      <button
                        type="button"
                        beBtn
                        size="sm"
                        variant="outline"
                        class="!h-11 w-full sm:w-auto"
                        [loading]="busyId() === r.id"
                        [attr.aria-label]="
                          (r.isPublished ? 'Hide review by ' : 'Show review by ') + r.clientName
                        "
                        (click)="togglePublished(r)"
                      >
                        <be-icon [name]="r.isPublished ? 'eye-off' : 'eye'" [size]="15" />
                        {{ r.isPublished ? 'Hide' : 'Show' }}
                      </button>
                    </div>
                  }
                </li>
              }
            </ul>
            <div
              class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted sm:px-5"
            >
              <span>{{ range() }}</span>
              <div class="flex gap-2">
                <button
                  type="button"
                  beBtn
                  variant="outline"
                  size="sm"
                  class="!h-11"
                  [disabled]="d.page.page <= 1 || loading()"
                  (click)="setPage(d.page.page - 1)"
                >
                  <be-icon name="chevron-left" [size]="16" /> Prev
                </button>
                <button
                  type="button"
                  beBtn
                  variant="outline"
                  size="sm"
                  class="!h-11"
                  [disabled]="d.page.page * d.page.pageSize >= d.page.total || loading()"
                  (click)="setPage(d.page.page + 1)"
                >
                  Next <be-icon name="chevron-right" [size]="16" />
                </button>
              </div>
            </div>
          } @else {
            <div class="p-4 sm:p-6">
              <be-empty-state
                icon="search-x"
                title="No reviews match"
                message="Try another rating or show both shown and hidden reviews."
              >
                <button type="button" beBtn variant="outline" (click)="clearFilters()">
                  Clear filters
                </button>
              </be-empty-state>
            </div>
          }
        </section>
      }
    } @else if (!error()) {
      <div class="grid gap-4" aria-busy="true" aria-label="Loading">
        <div class="card h-44 animate-pulse"></div>
        <div class="card h-80 animate-pulse"></div>
      </div>
    }
  `,
})
export class ReviewsPage {
  private readonly api = inject(ReviewsApi);
  private readonly toast = inject(ToastService);
  private readonly url = inject(UrlState);
  protected readonly isOwner = inject(AuthService).isOwner;

  protected readonly filter = signal<ReviewsFilter>(
    paramsToReviewsFilter(inject(ActivatedRoute).snapshot.queryParams),
  );
  protected readonly data = signal<ReviewListDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busyId = signal<string | null>(null);

  protected readonly breakdown = computed(() => breakdownRows(this.data()?.summary.breakdown));
  protected readonly shownValue = computed(() => {
    const p = this.filter().published;
    return p === null ? '' : p ? 'shown' : 'hidden';
  });
  protected readonly range = computed(() => {
    const p = this.data()?.page;
    return p ? pageRange(p.page, p.pageSize, p.items.length, p.total) : '';
  });
  /** Nothing at all yet (not just filtered out). */
  protected readonly noReviewsAtAll = computed(() => {
    const d = this.data();
    const f = this.filter();
    return (
      !!d &&
      d.page.total === 0 &&
      d.summary.count === 0 &&
      f.rating === null &&
      f.published === null
    );
  });

  constructor() {
    effect((onCleanup) => {
      const f = this.filter();
      untracked(() => {
        this.url.replace(reviewsFilterToParams(f));
        this.loading.set(true);
      });
      const sub = this.api.list(reviewsQuery(f)).subscribe({
        next: (d) => {
          // A page past the end (e.g. after hiding reviews) → go to the last real page.
          const last = Math.max(1, Math.ceil(d.page.total / REVIEWS_PAGE_SIZE));
          if (!d.page.items.length && f.page > last) {
            this.filter.set({ ...f, page: last });
            return;
          }
          this.data.set(d);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(problemMessage(parseProblem(err)));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected setRating(rating: number | null): void {
    this.filter.update((f) => ({ ...f, rating, page: 1 }));
  }

  protected setShown(value: string): void {
    this.filter.update((f) => ({
      ...f,
      published: value === 'shown' ? true : value === 'hidden' ? false : null,
      page: 1,
    }));
  }

  protected setPage(page: number): void {
    this.filter.update((f) => ({ ...f, page }));
  }

  protected clearFilters(): void {
    this.filter.set(DEFAULT_REVIEWS_FILTER);
  }

  protected togglePublished(r: ReviewItemDto): void {
    if (this.busyId()) return;
    const next = !r.isPublished;
    this.busyId.set(r.id);
    this.api.setPublished(r.id, next).subscribe({
      next: (saved) => {
        this.busyId.set(null);
        // Keep it in place (no jump) and move it in / out of the public summary.
        this.data.update(
          (d) =>
            d && {
              summary:
                saved.isPublished !== r.isPublished
                  ? adjustSummary(d.summary, saved.rating, saved.isPublished)
                  : d.summary,
              page: { ...d.page, items: d.page.items.map((x) => (x.id === saved.id ? saved : x)) },
            },
        );
        this.toast.success(
          saved.isPublished
            ? 'Review shown on your public page'
            : 'Review hidden from your public page',
        );
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.error(problemMessage(parseProblem(err)));
      },
    });
  }
}
