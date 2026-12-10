import { Params } from '@angular/router';
import { AdminBusinessQuery } from '../../../core/api/api';
import { SubscriptionPlan, SubscriptionStatus } from '../../../core/api/models';
import { TradeId, isTradeId } from '../../../themes/registry';
import { SUBSCRIPTION_STATUSES } from './admin-format';

export const ADMIN_PAGE_SIZE = 25;

export type ActiveFilter = 'active' | 'suspended';

/** /admin/businesses state, mirrored in the URL as ?q=&trade=&plan=&status=&page=. */
export interface BusinessFilter {
  search: string;
  trade: TradeId | null;
  plan: SubscriptionPlan | null;
  status: ActiveFilter | null;
  page: number;
}

export const EMPTY_BUSINESS_FILTER: BusinessFilter = { search: '', trade: null, plan: null, status: null, page: 1 };

export function businessFilterFromParams(params: Params): BusinessFilter {
  const trade = str(params['trade']);
  const plan = str(params['plan']);
  const status = str(params['status']);
  return {
    search: str(params['q']).trim(),
    trade: isTradeId(trade) ? trade : null,
    plan: plan === 'free' || plan === 'pro' ? plan : null,
    status: status === 'active' || status === 'suspended' ? status : null,
    page: pageOf(params['page']),
  };
}

export function businessFilterToParams(f: BusinessFilter): Record<string, string | null> {
  return {
    q: f.search.trim() || null,
    trade: f.trade,
    plan: f.plan,
    status: f.status,
    page: f.page > 1 ? String(f.page) : null,
  };
}

export function businessQuery(f: BusinessFilter, pageSize = ADMIN_PAGE_SIZE): AdminBusinessQuery {
  return {
    search: f.search.trim() || null,
    trade: f.trade,
    plan: f.plan,
    active: f.status === null ? null : f.status === 'active',
    page: f.page,
    pageSize,
  };
}

export function isFiltered(f: BusinessFilter): boolean {
  return !!(f.search.trim() || f.trade || f.plan || f.status);
}

/** /admin/subscriptions state: ?status=&page=. */
export interface SubscriptionFilter {
  status: SubscriptionStatus | null;
  page: number;
}

export function subscriptionFilterFromParams(params: Params): SubscriptionFilter {
  const status = str(params['status']);
  return {
    status: (SUBSCRIPTION_STATUSES as string[]).includes(status) ? (status as SubscriptionStatus) : null,
    page: pageOf(params['page']),
  };
}

export function subscriptionFilterToParams(f: SubscriptionFilter): Record<string, string | null> {
  return { status: f.status, page: f.page > 1 ? String(f.page) : null };
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '';
}

function pageOf(v: unknown): number {
  const s = str(v);
  if (!/^\d+$/.test(s)) return 1;
  const n = parseInt(s, 10);
  return n > 0 && n < 100_000 ? n : 1;
}
