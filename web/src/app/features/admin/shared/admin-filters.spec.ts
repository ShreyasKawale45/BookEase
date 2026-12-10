import {
  EMPTY_BUSINESS_FILTER,
  businessFilterFromParams,
  businessFilterToParams,
  businessQuery,
  isFiltered,
  subscriptionFilterFromParams,
  subscriptionFilterToParams,
} from './admin-filters';

describe('admin business filter ↔ URL', () => {
  it('reads valid params', () => {
    expect(businessFilterFromParams({ q: ' glow ', trade: 'salon', plan: 'pro', status: 'suspended', page: '3' })).toEqual({
      search: 'glow',
      trade: 'salon',
      plan: 'pro',
      status: 'suspended',
      page: 3,
    });
  });

  it('drops unknown or malformed values', () => {
    expect(businessFilterFromParams({ trade: 'bakery', plan: 'gold', status: 'yes', page: '-2' })).toEqual(EMPTY_BUSINESS_FILTER);
    expect(businessFilterFromParams({ page: 'abc' }).page).toBe(1);
    expect(businessFilterFromParams({ page: '0' }).page).toBe(1);
    expect(businessFilterFromParams({ trade: ['pet', 'salon'] }).trade).toBe('pet');
    expect(businessFilterFromParams({})).toEqual(EMPTY_BUSINESS_FILTER);
  });

  it('writes only non-default params', () => {
    expect(businessFilterToParams(EMPTY_BUSINESS_FILTER)).toEqual({ q: null, trade: null, plan: null, status: null, page: null });
    expect(businessFilterToParams({ search: 'x ', trade: 'pet', plan: 'free', status: 'active', page: 2 })).toEqual({
      q: 'x',
      trade: 'pet',
      plan: 'free',
      status: 'active',
      page: '2',
    });
  });

  it('round-trips', () => {
    const f = { search: 'tutor', trade: 'tutor' as const, plan: 'pro' as const, status: 'active' as const, page: 4 };
    const params = Object.fromEntries(Object.entries(businessFilterToParams(f)).filter(([, v]) => v !== null));
    expect(businessFilterFromParams(params)).toEqual(f);
  });

  it('maps to the API query', () => {
    expect(businessQuery({ ...EMPTY_BUSINESS_FILTER, status: 'suspended' }, 10)).toEqual({
      search: null,
      trade: null,
      plan: null,
      active: false,
      page: 1,
      pageSize: 10,
    });
    expect(businessQuery({ ...EMPTY_BUSINESS_FILTER, status: 'active', search: '  ' }).active).toBe(true);
    expect(businessQuery(EMPTY_BUSINESS_FILTER).active).toBeNull();
  });

  it('knows when a filter is applied', () => {
    expect(isFiltered(EMPTY_BUSINESS_FILTER)).toBe(false);
    expect(isFiltered({ ...EMPTY_BUSINESS_FILTER, page: 5 })).toBe(false);
    expect(isFiltered({ ...EMPTY_BUSINESS_FILTER, plan: 'free' })).toBe(true);
  });
});

describe('admin subscription filter ↔ URL', () => {
  it('reads and writes status and page', () => {
    expect(subscriptionFilterFromParams({ status: 'halted', page: '2' })).toEqual({ status: 'halted', page: 2 });
    expect(subscriptionFilterFromParams({ status: 'paused' })).toEqual({ status: null, page: 1 });
    expect(subscriptionFilterToParams({ status: null, page: 1 })).toEqual({ status: null, page: null });
    expect(subscriptionFilterToParams({ status: 'active', page: 3 })).toEqual({ status: 'active', page: '3' });
  });
});
