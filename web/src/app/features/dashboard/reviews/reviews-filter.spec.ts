import {
  DEFAULT_REVIEWS_FILTER,
  adjustSummary,
  breakdownRows,
  pageRange,
  paramsToReviewsFilter,
  reviewsFilterToParams,
  reviewsQuery,
} from './reviews-filter';

describe('reviews filter', () => {
  it('keeps defaults out of the URL', () => {
    expect(reviewsFilterToParams(DEFAULT_REVIEWS_FILTER)).toEqual({});
  });

  it('round-trips through query params', () => {
    const f = { rating: 4, published: false, page: 3 };
    const params = reviewsFilterToParams(f);
    expect(params).toEqual({ rating: '4', shown: 'hidden', page: '3' });
    expect(paramsToReviewsFilter(params)).toEqual(f);
    expect(paramsToReviewsFilter({ shown: 'shown' }).published).toBe(true);
  });

  it('ignores junk params', () => {
    expect(paramsToReviewsFilter({ rating: '9', shown: 'maybe', page: '-2' })).toEqual(
      DEFAULT_REVIEWS_FILTER,
    );
    expect(paramsToReviewsFilter({ rating: 'abc', page: 'x' })).toEqual(DEFAULT_REVIEWS_FILTER);
  });

  it('builds the API query', () => {
    expect(reviewsQuery({ rating: null, published: true, page: 2 }, 10)).toEqual({
      rating: null,
      published: true,
      page: 2,
      pageSize: 10,
    });
  });
});

describe('rating breakdown', () => {
  it('orders 5 → 1 stars with shares', () => {
    const rows = breakdownRows([0, 20, 18, 51, 92]);
    expect(rows.map((r) => r.stars)).toEqual([5, 4, 3, 2, 1]);
    expect(rows.map((r) => r.count)).toEqual([92, 51, 18, 20, 0]);
    expect(rows[0].pct).toBe(51); // 92 / 181
    expect(rows[4].pct).toBe(0);
  });

  it('handles empty and short arrays', () => {
    expect(breakdownRows([]).every((r) => r.count === 0 && r.pct === 0)).toBe(true);
    expect(breakdownRows(null)).toHaveLength(5);
    expect(breakdownRows([2]).find((r) => r.stars === 1)).toEqual({ stars: 1, count: 2, pct: 100 });
  });
});

describe('summary after hide / show', () => {
  const summary = { average: 4.2, count: 181, breakdown: [0, 20, 18, 51, 92], recent: [] };

  it('removes a hidden review from the counts', () => {
    const s = adjustSummary(summary, 5, false);
    expect(s.count).toBe(180);
    expect(s.breakdown).toEqual([0, 20, 18, 51, 91]);
    expect(s.average).toBe(4.2);
    expect(s.recent).toEqual([]);
  });

  it('adds a shown review back and recomputes the average', () => {
    const s = adjustSummary({ average: 5, count: 1, breakdown: [0, 0, 0, 0, 1] }, 1, true);
    expect(s).toEqual({ average: 3, count: 2, breakdown: [1, 0, 0, 0, 1] });
  });

  it('never goes negative', () => {
    const s = adjustSummary({ average: 0, count: 0, breakdown: [] }, 3, false);
    expect(s).toEqual({ average: 0, count: 0, breakdown: [0, 0, 0, 0, 0] });
  });
});

describe('page range', () => {
  it('describes the visible slice', () => {
    expect(pageRange(1, 20, 20, 182)).toBe('1–20 of 182');
    expect(pageRange(10, 20, 2, 182)).toBe('181–182 of 182');
    expect(pageRange(1, 20, 0, 0)).toBe('0 of 0');
  });
});
