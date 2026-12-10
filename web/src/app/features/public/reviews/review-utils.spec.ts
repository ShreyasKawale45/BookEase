import { PublicReviewDto } from '../../../core/api/models';
import { breakdownRows, formatAverage, mergeReviews, nextRating, reviewCountLabel, reviewDateLabel } from './review-utils';

const review = (id: string): PublicReviewDto => ({ id, rating: 5, comment: null, clientName: 'Asha K.', serviceName: 'Haircut', createdAt: '2026-12-01T10:00:00+05:30' });

describe('review helpers', () => {
  it('labels counts and averages', () => {
    expect(reviewCountLabel(1)).toBe('1 review');
    expect(reviewCountLabel(258)).toBe('258 reviews');
    expect(formatAverage(4.333)).toBe('4.3');
    expect(formatAverage(5)).toBe('5.0');
    expect(formatAverage(Number.NaN)).toBe('0.0');
  });

  describe('reviewDateLabel', () => {
    const tz = 'Asia/Kolkata';
    const now = new Date('2026-12-10T12:00:00+05:30');

    it('uses relative words for recent reviews', () => {
      expect(reviewDateLabel('2026-12-10T09:00:00+05:30', tz, now)).toBe('Today');
      expect(reviewDateLabel('2026-12-09T23:30:00+05:30', tz, now)).toBe('Yesterday');
      expect(reviewDateLabel('2026-12-07T10:00:00+05:30', tz, now)).toBe('3 days ago');
      expect(reviewDateLabel('2026-12-02T10:00:00+05:30', tz, now)).toBe('1 week ago');
      expect(reviewDateLabel('2026-11-20T10:00:00+05:30', tz, now)).toBe('2 weeks ago');
    });

    it('counts days in the business time zone', () => {
      // 00:30 IST on the 10th is still the 9th in UTC.
      expect(reviewDateLabel('2026-12-09T19:00:00Z', tz, now)).toBe('Today');
    });

    it('falls back to a short date, with the year when it differs', () => {
      expect(reviewDateLabel('2026-03-12T10:00:00+05:30', tz, now)).toBe('12 Mar');
      expect(reviewDateLabel('2025-03-12T10:00:00+05:30', tz, now)).toBe('12 Mar 2025');
    });

    it('treats future timestamps as today', () => {
      expect(reviewDateLabel('2026-12-11T10:00:00+05:30', tz, now)).toBe('Today');
    });
  });

  it('appends loaded pages without duplicates', () => {
    const merged = mergeReviews([review('a'), review('b')], [review('b'), review('c'), review('c'), review('d')]);
    expect(merged.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('builds 5 → 1 star breakdown rows', () => {
    expect(breakdownRows({ breakdown: [0, 1, 1, 2, 6], count: 10 })).toEqual([
      { stars: 5, count: 6, pct: 60 },
      { stars: 4, count: 2, pct: 20 },
      { stars: 3, count: 1, pct: 10 },
      { stars: 2, count: 1, pct: 10 },
      { stars: 1, count: 0, pct: 0 },
    ]);
    expect(breakdownRows({ breakdown: [], count: 0 }).every((r) => r.pct === 0)).toBe(true);
  });

  describe('nextRating (star picker keys)', () => {
    it('moves with the arrow keys and wraps', () => {
      expect(nextRating(3, 'ArrowRight')).toBe(4);
      expect(nextRating(3, 'ArrowUp')).toBe(4);
      expect(nextRating(3, 'ArrowLeft')).toBe(2);
      expect(nextRating(3, 'ArrowDown')).toBe(2);
      expect(nextRating(5, 'ArrowRight')).toBe(1);
      expect(nextRating(1, 'ArrowLeft')).toBe(5);
    });

    it('starts from nothing chosen', () => {
      expect(nextRating(0, 'ArrowRight')).toBe(1);
      expect(nextRating(0, 'ArrowLeft')).toBe(5);
    });

    it('supports Home, End and digits', () => {
      expect(nextRating(3, 'Home')).toBe(1);
      expect(nextRating(3, 'End')).toBe(5);
      expect(nextRating(0, '4')).toBe(4);
      expect(nextRating(2, '0')).toBeNull();
      expect(nextRating(2, '6')).toBeNull();
      expect(nextRating(2, 'Tab')).toBeNull();
      expect(nextRating(2, ' ')).toBeNull();
    });
  });
});
