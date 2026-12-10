import { PublicReviewDto, ReviewSummaryDto } from '../../../core/api/models';
import { formatInZone, isoDateInZone } from '../../../core/util/booking-time';

/** Words for a 1–5 rating (index = rating). */
export const RATING_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'] as const;

export const REVIEW_COMMENT_MAX = 1000;

/** "1 review" / "258 reviews". */
export function reviewCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'review' : 'reviews'}`;
}

/** Average with one decimal: 4.333 → "4.3", 5 → "5.0". */
export function formatAverage(average: number): string {
  return (Math.round((Number.isFinite(average) ? average : 0) * 10) / 10).toFixed(1);
}

/**
 * Short date for a review, as seen in the business's time zone:
 * "Today", "Yesterday", "3 days ago", "2 weeks ago", then "12 Mar" (this year) or "12 Mar 2025".
 */
export function reviewDateLabel(iso: string, timeZone: string, now: Date = new Date()): string {
  const day = isoDateInZone(iso, timeZone);
  const today = isoDateInZone(now, timeZone);
  const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return `${diff} days ago`;
  if (diff < 28) {
    const weeks = Math.floor(diff / 7);
    return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`;
  }
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return formatInZone(iso, timeZone, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Append a newly loaded page to the reviews on screen, skipping ones already shown. */
export function mergeReviews(shown: PublicReviewDto[], incoming: PublicReviewDto[]): PublicReviewDto[] {
  const seen = new Set(shown.map((r) => r.id));
  return [...shown, ...incoming.filter((r) => !seen.has(r.id) && !!seen.add(r.id))];
}

/** Rows for the 5 → 1 star breakdown bars (pct of all reviews, 0–100). */
export function breakdownRows(summary: Pick<ReviewSummaryDto, 'breakdown' | 'count'>): { stars: number; count: number; pct: number }[] {
  const total = summary.count || summary.breakdown.reduce((a, b) => a + b, 0);
  return [5, 4, 3, 2, 1].map((stars) => {
    const count = summary.breakdown[stars - 1] ?? 0;
    return { stars, count, pct: total > 0 ? Math.round((count / total) * 100) : 0 };
  });
}

/**
 * Keyboard handling for the 1–5 star radio group (WAI-ARIA radio pattern, wrapping):
 * arrows move by one, Home/End jump to 1/5, digit keys pick that rating. Null = not handled.
 * `current` 0 means nothing chosen yet.
 */
export function nextRating(current: number, key: string): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return current >= 5 ? 1 : current + 1;
    case 'ArrowLeft':
    case 'ArrowDown':
      return current <= 1 ? 5 : current - 1;
    case 'Home':
      return 1;
    case 'End':
      return 5;
    default:
      return /^[1-5]$/.test(key) ? Number(key) : null;
  }
}
