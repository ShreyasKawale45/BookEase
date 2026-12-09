import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTER, filterToParams, filterToQuery, paramsToFilter } from './bookings-filter';

const NOW = new Date('2026-12-09T20:00:00Z');

describe('bookings filter ↔ URL', () => {
  it('omits defaults and round-trips everything else', () => {
    expect(filterToParams(DEFAULT_FILTER)).toEqual({});
    const f = { ...DEFAULT_FILTER, range: 'custom' as const, from: '2026-12-01', to: '2026-12-05', status: ['confirmed', 'noShow'] as const, staffId: 's1', search: ' Riya ', page: 3 };
    const params = filterToParams({ ...f, status: [...f.status] });
    expect(params).toEqual({ range: 'custom', from: '2026-12-01', to: '2026-12-05', status: 'confirmed,noShow', staff: 's1', q: 'Riya', page: '3' });
    expect(paramsToFilter(params)).toEqual({ ...f, status: ['confirmed', 'noShow'], search: 'Riya' });
  });

  it('ignores junk in the URL', () => {
    expect(paramsToFilter({ range: 'yesterday', status: 'confirmed,bogus', page: '-2', sort: 'x', from: '2026-12-01' })).toEqual({
      ...DEFAULT_FILTER,
      status: ['confirmed'],
    });
  });

  it('builds the API query in the business zone (custom "to" is inclusive)', () => {
    const q = filterToQuery({ ...DEFAULT_FILTER, range: 'custom', from: '2026-12-01', to: '2026-12-05', status: ['completed'] }, 'Asia/Kolkata', 50, NOW);
    expect(q).toMatchObject({ from: '2026-12-01T00:00:00+05:30', to: '2026-12-06T00:00:00+05:30', status: ['completed'], pageSize: 50, page: 1 });
    expect(filterToQuery(DEFAULT_FILTER, 'Asia/Kolkata', 50, NOW)).toMatchObject({ from: '2026-12-10T00:00:00+05:30', to: '2026-12-17T00:00:00+05:30', search: null });
  });
});
