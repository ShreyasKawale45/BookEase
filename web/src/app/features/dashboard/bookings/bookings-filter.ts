import { Params } from '@angular/router';
import { BookingQuery } from '../../../core/api/api';
import { BookingSort, BookingStatus } from '../../../core/api/models';
import { FILTER_STATUSES } from '../../../core/util/booking-status';
import { DateRange, RANGE_PRESETS, RangePreset, presetRange, rangeToInstants } from '../../../core/util/date-range';

/** Bookings table filters. Mirrored in the URL query string so views are shareable/back-button friendly. */
export interface BookingsFilter {
  range: RangePreset;
  /** Only for range = custom (yyyy-MM-dd, inclusive `to`). */
  from: string | null;
  to: string | null;
  status: BookingStatus[];
  staffId: string | null;
  serviceId: string | null;
  search: string;
  sort: BookingSort;
  page: number;
}

export const DEFAULT_FILTER: BookingsFilter = {
  range: 'next7',
  from: null,
  to: null,
  status: [],
  staffId: null,
  serviceId: null,
  search: '',
  sort: 'startAsc',
  page: 1,
};

const PRESETS = new Set<string>([...RANGE_PRESETS.map((p) => p.key), 'custom']);
const SORTS = new Set<string>(['startAsc', 'startDesc', 'createdDesc']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Only non-default values go in the URL. */
export function filterToParams(f: BookingsFilter): Params {
  const p: Params = {};
  if (f.range !== DEFAULT_FILTER.range) p['range'] = f.range;
  if (f.range === 'custom') {
    if (f.from) p['from'] = f.from;
    if (f.to) p['to'] = f.to;
  }
  if (f.status.length) p['status'] = f.status.join(',');
  if (f.staffId) p['staff'] = f.staffId;
  if (f.serviceId) p['service'] = f.serviceId;
  if (f.search.trim()) p['q'] = f.search.trim();
  if (f.sort !== DEFAULT_FILTER.sort) p['sort'] = f.sort;
  if (f.page > 1) p['page'] = String(f.page);
  return p;
}

/** Tolerant parse: unknown/invalid values fall back to defaults. */
export function paramsToFilter(p: Params): BookingsFilter {
  const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '');
  const range = PRESETS.has(str('range')) ? (str('range') as RangePreset) : DEFAULT_FILTER.range;
  const allowed = new Set<string>(FILTER_STATUSES);
  const page = parseInt(str('page'), 10);
  return {
    range,
    from: range === 'custom' && DATE.test(str('from')) ? str('from') : null,
    to: range === 'custom' && DATE.test(str('to')) ? str('to') : null,
    status: str('status')
      .split(',')
      .filter((s) => allowed.has(s)) as BookingStatus[],
    staffId: str('staff') || null,
    serviceId: str('service') || null,
    search: str('q'),
    sort: SORTS.has(str('sort')) ? (str('sort') as BookingSort) : DEFAULT_FILTER.sort,
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** Calendar dates of the filter (custom `to` is inclusive in the UI, exclusive for the API). */
export function filterRange(f: BookingsFilter, timeZone: string, now: Date = new Date()): DateRange {
  if (f.range !== 'custom') return presetRange(f.range, timeZone, now);
  return { from: f.from, to: f.to ? nextDay(f.to) : null };
}

export function filterToQuery(f: BookingsFilter, timeZone: string, pageSize: number, now: Date = new Date()): BookingQuery {
  const { from, to } = rangeToInstants(filterRange(f, timeZone, now), timeZone);
  return {
    from,
    to,
    status: f.status,
    staffId: f.staffId,
    serviceId: f.serviceId,
    search: f.search.trim() || null,
    sort: f.sort,
    page: f.page,
    pageSize,
  };
}

function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}
