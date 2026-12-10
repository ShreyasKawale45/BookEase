import { AdminStatsDto, BillingInterval, SubscriptionPlan, SubscriptionStatus } from '../../../core/api/models';
import { ChipTone } from '../../../shared/ui/card';
import { ALL_THEMES, THEME_REGISTRY, TradeId, isTradeId } from '../../../themes/registry';

type AdminTradeCountDto = AdminStatsDto['byTrade'][number];

// ---------- Platform actions (audit log) ----------

interface AuditMeta {
  label: string;
  icon: string;
  tone: ChipTone;
}

/** Readable labels for the audit actions the admin detail can show (business + subscription entries). */
export const AUDIT_META: Record<string, AuditMeta> = {
  business_suspended: { label: 'Business suspended', icon: 'user-x', tone: 'danger' },
  business_reactivated: { label: 'Business reactivated', icon: 'check-circle', tone: 'success' },
  plan_changed_by_admin: { label: 'Plan changed by admin', icon: 'crown', tone: 'primary' },
  plan_downgraded: { label: 'Plan downgraded to Free', icon: 'trending-down', tone: 'warning' },
  subscription_started: { label: 'Pro checkout started', icon: 'credit-card', tone: 'primary' },
  subscription_updated: { label: 'Subscription updated', icon: 'refresh-cw', tone: 'neutral' },
  subscription_cancel_requested: { label: 'Cancellation requested', icon: 'calendar-x', tone: 'warning' },
  reminder_settings_updated: { label: 'Reminder settings updated', icon: 'bell', tone: 'neutral' },
  payment_settings_updated: { label: 'Payment settings updated', icon: 'wallet', tone: 'neutral' },
};

/** "some_action_name" → "Some action name". */
export function humanize(value: string): string {
  const s = value.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

export function auditMeta(action: string): AuditMeta {
  return AUDIT_META[action] ?? { label: humanize(action) || 'Action', icon: 'activity', tone: 'neutral' };
}

const MAX_SUMMARY_PARTS = 4;

/**
 * One line describing an audit entry's JSON data, e.g. "Free → Pro · Reason: Trial extension".
 * Unknown shapes become "key: value" pairs of their simple values; unreadable data gives "".
 */
export function auditSummary(action: string, data: string | null | undefined): string {
  const obj = parseJsonObject(data);
  if (!obj) return '';
  const parts: string[] = [];
  const reason = text(obj['reason']);

  switch (action) {
    case 'plan_changed_by_admin':
      if (text(obj['from']) && text(obj['to'])) parts.push(`${humanize(text(obj['from']))} → ${humanize(text(obj['to']))}`);
      break;
    case 'subscription_updated': {
      if (text(obj['from']) && text(obj['to'])) parts.push(`${humanize(text(obj['from']))} → ${humanize(text(obj['to']))}`);
      const plan = text(obj['plan']);
      const before = text(obj['planBefore']);
      if (plan && before && plan !== before) parts.push(`plan ${humanize(before)} → ${humanize(plan)}`);
      else if (plan) parts.push(`plan ${humanize(plan)}`);
      if (text(obj['source'])) parts.push(`via ${humanize(text(obj['source'])).toLowerCase()}`);
      break;
    }
    case 'subscription_started':
      if (text(obj['interval'])) parts.push(humanize(text(obj['interval'])));
      break;
    case 'business_suspended':
    case 'business_reactivated':
    case 'subscription_cancel_requested':
      break;
    default:
      for (const [key, value] of Object.entries(obj)) {
        if (key === 'reason' || parts.length >= MAX_SUMMARY_PARTS) continue;
        const v = simpleValue(value);
        if (v !== null) parts.push(`${humanize(key)}: ${v}`);
      }
  }
  if (reason) parts.push(`Reason: ${reason}`);
  return parts.join(' · ');
}

function parseJsonObject(data: string | null | undefined): Record<string, unknown> | null {
  if (!data) return null;
  try {
    const v: unknown = JSON.parse(data);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}

function simpleValue(v: unknown): string | null {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string' && v.trim()) return v.trim().length > 40 ? `${v.trim().slice(0, 39)}…` : v.trim();
  if (Array.isArray(v) && v.every((x) => typeof x === 'number' || typeof x === 'string')) return v.join(', ') || null;
  return null;
}

// ---------- Plans and subscriptions ----------

export const PLAN_LABEL: Record<SubscriptionPlan, string> = { free: 'Free', pro: 'Pro' };

export const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['active', 'created', 'halted', 'cancelled', 'completed', 'expired'];

export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, { label: string; tone: ChipTone }> = {
  created: { label: 'Awaiting payment', tone: 'neutral' },
  active: { label: 'Active', tone: 'success' },
  halted: { label: 'Halted', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  completed: { label: 'Completed', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
};

export const INTERVAL_LABEL: Record<BillingInterval, string> = { monthly: 'Monthly', yearly: 'Yearly' };

// ---------- Trades (labels/icons always from the theme registry) ----------

export interface TradeMeta {
  id: TradeId | null;
  label: string;
  icon: string;
  color: string;
}

export function tradeMeta(trade: string | null | undefined): TradeMeta {
  if (!isTradeId(trade)) return { id: null, label: trade ? humanize(trade) : 'Unknown', icon: 'store', color: 'var(--muted)' };
  const t = THEME_REGISTRY[trade];
  return { id: t.id, label: t.label, icon: t.icon, color: t.tokens.primary };
}

export interface TradeShare extends TradeMeta {
  count: number;
  /** Share of all businesses, 0–100 (rounded). */
  share: number;
  /** Bar width relative to the largest trade, 0–100. */
  bar: number;
}

/** Every trade (zero counts included), most businesses first, ties in registry order. */
export function tradeBreakdown(byTrade: readonly AdminTradeCountDto[]): TradeShare[] {
  const counts = new Map<string, number>();
  for (const t of byTrade) counts.set(t.trade, (counts.get(t.trade) ?? 0) + t.businesses);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const max = Math.max(0, ...counts.values());
  return ALL_THEMES.map((theme, order) => ({ theme, order, count: counts.get(theme.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map(({ theme, count }) => ({
      ...tradeMeta(theme.id),
      count,
      share: total ? Math.round((count / total) * 100) : 0,
      bar: max ? (count / max) * 100 : 0,
    }));
}

// ---------- Dates and paging ----------

/** "9 Dec 2026" (or "9 Dec 2026, 1:05 pm" with time) in the viewer's (or the given) time zone. */
export function formatDate(iso: string | null | undefined, withTime = false, timeZone?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    timeZone,
  }).format(d);
}

/** "Today", "Yesterday", "3 days ago" (within a week), otherwise the date. Calendar days in `timeZone`. */
export function relativeDay(iso: string | null | undefined, now: Date = new Date(), timeZone?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const days = Math.round((dayNumber(now, timeZone) - dayNumber(d, timeZone)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return `${days} days ago`;
  return formatDate(iso, false, timeZone);
}

/** UTC midnight of the calendar day `d` falls on in `timeZone`. */
function dayNumber(d: Date, timeZone?: string): number {
  const ymd = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(d);
  return Date.parse(`${ymd}T00:00:00Z`);
}

/** "26–50 of 112" for a page of results ("" when empty). */
export function pageRange(p: { page: number; pageSize: number; total: number; items: readonly unknown[] } | null): string {
  if (!p || !p.total || !p.items.length) return '';
  const first = (p.page - 1) * p.pageSize + 1;
  return `${first}–${Math.min(p.total, first + p.items.length - 1)} of ${p.total}`;
}

export function hasNextPage(p: { page: number; pageSize: number; total: number }): boolean {
  return p.page * p.pageSize < p.total;
}
