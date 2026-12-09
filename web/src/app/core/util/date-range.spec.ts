import { describe, expect, it } from 'vitest';
import { lastVisitParams, presetRange, rangeToInstants, weekStart } from './date-range';

// 20:00 UTC on 9 Dec is already 10 Dec (01:30) in India.
const NOW = new Date('2026-12-09T20:00:00Z');
const TZ = 'Asia/Kolkata';

describe('date range presets (business time zone)', () => {
  it('today is the business date, not the UTC date', () => {
    expect(presetRange('today', TZ, NOW)).toEqual({ from: '2026-12-10', to: '2026-12-11' });
  });

  it('next 7 days, this month, past 30 days and all time', () => {
    expect(presetRange('next7', TZ, NOW)).toEqual({ from: '2026-12-10', to: '2026-12-17' });
    expect(presetRange('thisMonth', TZ, NOW)).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(presetRange('past30', TZ, NOW)).toEqual({ from: '2026-11-10', to: '2026-12-11' });
    expect(presetRange('all', TZ, NOW)).toEqual({ from: null, to: null });
  });

  it('turns local dates into local-midnight instants', () => {
    expect(rangeToInstants({ from: '2026-12-10', to: '2026-12-11' }, TZ)).toEqual({
      from: '2026-12-10T00:00:00+05:30',
      to: '2026-12-11T00:00:00+05:30',
    });
    expect(rangeToInstants({ from: null, to: null }, TZ)).toEqual({ from: null, to: null });
  });

  it('maps last-visit filters', () => {
    expect(lastVisitParams('recent', TZ, NOW)).toEqual({ lastVisitFrom: '2026-11-10T00:00:00+05:30', lastVisitTo: null, neverVisited: null });
    expect(lastVisitParams('lapsing', TZ, NOW)).toEqual({
      lastVisitFrom: '2026-09-11T00:00:00+05:30',
      lastVisitTo: '2026-11-10T00:00:00+05:30',
      neverVisited: null,
    });
    expect(lastVisitParams('lapsed', TZ, NOW).lastVisitTo).toBe('2026-09-11T00:00:00+05:30');
    expect(lastVisitParams('never', TZ, NOW)).toEqual({ lastVisitFrom: null, lastVisitTo: null, neverVisited: true });
    expect(lastVisitParams('any', TZ, NOW)).toEqual({ lastVisitFrom: null, lastVisitTo: null, neverVisited: null });
  });
});

describe('weekStart', () => {
  it('returns the Monday of the week (Monday-first weeks)', () => {
    expect(weekStart('2026-12-09')).toBe('2026-12-07'); // Wednesday
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // Monday itself
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday belongs to the week before
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // across a year boundary
  });
});
