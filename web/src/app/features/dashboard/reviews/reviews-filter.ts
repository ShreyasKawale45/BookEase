import { Params } from '@angular/router';
import { ReviewQuery } from '../../../core/api/api';

/** Reviews page filters, mirrored in the query string (?rating=5&shown=hidden&page=2). */
export interface ReviewsFilter {
  /** 1–5, or null for any rating. */
  rating: number | null;
  /** true = shown on the public page, false = hidden, null = all. */
  published: boolean | null;
  page: number;
}

export const DEFAULT_REVIEWS_FILTER: ReviewsFilter = { rating: null, published: null, page: 1 };
export const REVIEWS_PAGE_SIZE = 20;

/** Only non-default values go in the URL. */
export function reviewsFilterToParams(f: ReviewsFilter): Params {
  const p: Params = {};
  if (f.rating) p['rating'] = String(f.rating);
  if (f.published !== null) p['shown'] = f.published ? 'shown' : 'hidden';
  if (f.page > 1) p['page'] = String(f.page);
  return p;
}

/** Tolerant parse: unknown/invalid values fall back to defaults. */
export function paramsToReviewsFilter(p: Params): ReviewsFilter {
  const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '');
  const rating = parseInt(str('rating'), 10);
  const page = parseInt(str('page'), 10);
  const shown = str('shown');
  return {
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
    published: shown === 'shown' ? true : shown === 'hidden' ? false : null,
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export function reviewsQuery(f: ReviewsFilter, pageSize = REVIEWS_PAGE_SIZE): ReviewQuery {
  return { rating: f.rating, published: f.published, page: f.page, pageSize };
}

export interface BreakdownRow {
  stars: number;
  count: number;
  /** Share of all reviews, 0–100 (rounded). */
  pct: number;
}

/** 5★ → 1★ rows from `breakdown[i]` = count of (i+1)-star reviews (missing entries count as 0). */
export function breakdownRows(breakdown: readonly number[] | null | undefined): BreakdownRow[] {
  const counts = [1, 2, 3, 4, 5].map((s) => Math.max(0, Number(breakdown?.[s - 1]) || 0));
  const total = counts.reduce((a, b) => a + b, 0);
  return [5, 4, 3, 2, 1].map((stars) => {
    const count = counts[stars - 1];
    return { stars, count, pct: total ? Math.round((count / total) * 100) : 0 };
  });
}

export interface SummaryCounts {
  average: number;
  count: number;
  breakdown: number[];
}

/**
 * The summary covers published reviews only: after hiding / showing one review, move it out of /
 * into the counts and recompute the average (1 decimal), without reloading the page.
 */
export function adjustSummary<T extends SummaryCounts>(
  s: T,
  rating: number,
  nowPublished: boolean,
): T {
  const idx = Math.min(5, Math.max(1, Math.round(rating))) - 1;
  const breakdown = [0, 1, 2, 3, 4].map((i) => Math.max(0, Number(s.breakdown[i]) || 0));
  breakdown[idx] = Math.max(0, breakdown[idx] + (nowPublished ? 1 : -1));
  const count = breakdown.reduce((a, b) => a + b, 0);
  const sum = breakdown.reduce((a, b, i) => a + b * (i + 1), 0);
  return { ...s, breakdown, count, average: count ? Math.round((sum / count) * 10) / 10 : 0 };
}

/** "Showing 21–40 of 182". */
export function pageRange(page: number, pageSize: number, shown: number, total: number): string {
  if (!total || !shown) return `0 of ${total}`;
  const from = (page - 1) * pageSize + 1;
  return `${from}–${from + shown - 1} of ${total}`;
}
