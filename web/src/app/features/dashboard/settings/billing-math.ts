import type { BillingDto, BillingInterval, SubscriptionDto } from '../../../core/api/models';

type BillingPricesDto = BillingDto['prices'];

/** What paying yearly saves compared with 12 monthly payments. */
export interface YearlySaving {
  /** Currency amount saved a year (never negative). */
  amount: number;
  /** Whole-number percentage of 12 × monthly. */
  pct: number;
  /** Whole months free, e.g. ₹4,990 vs 12 × ₹499 → 2. */
  freeMonths: number;
  /** Yearly price spread over 12 months, rounded to the unit. */
  perMonth: number;
}

export function yearlySaving(prices: Pick<BillingPricesDto, 'monthly' | 'yearly'>): YearlySaving {
  const twelve = prices.monthly * 12;
  const amount = Math.max(0, twelve - prices.yearly);
  return {
    amount,
    pct: twelve > 0 ? Math.round((amount / twelve) * 100) : 0,
    freeMonths: prices.monthly > 0 ? Math.floor(amount / prices.monthly) : 0,
    perMonth: Math.round(prices.yearly / 12),
  };
}

export function priceFor(prices: Pick<BillingPricesDto, 'monthly' | 'yearly'>, interval: BillingInterval): number {
  return interval === 'yearly' ? prices.yearly : prices.monthly;
}

export interface UsageMeter {
  /** Fill 0–100. */
  pct: number;
  /** At or past the Free allowance. */
  reached: boolean;
  /** 80 % or more of the allowance. */
  near: boolean;
}

export function usageMeter(count: number, limit: number): UsageMeter {
  if (!(limit > 0)) return { pct: 0, reached: false, near: false };
  const ratio = Math.max(0, count) / limit;
  return { pct: Math.min(100, Math.round(ratio * 100)), reached: ratio >= 1, near: ratio >= 0.8 };
}

/**
 * - free: on the Free plan (possibly after a subscription ended or a payment failed)
 * - active: paying, renews on currentPeriodEnd
 * - cancelling: cancelled, Pro until currentPeriodEnd
 * - halted: Razorpay couldn't charge the renewal; still Pro for now
 * - granted: Pro without a live subscription (demo businesses, or set by the platform admin)
 */
export type BillingState = 'free' | 'active' | 'cancelling' | 'halted' | 'granted';

export function billingState(dto: Pick<BillingDto, 'plan' | 'subscription'>, now: number = Date.now()): BillingState {
  if (dto.plan !== 'pro') return 'free';
  const s = dto.subscription;
  if (!s) return 'granted';
  if (s.status === 'halted') return 'halted';
  const periodLeft = !!s.currentPeriodEnd && Date.parse(s.currentPeriodEnd) > now;
  if (s.status === 'active') return s.cancelAtPeriodEnd ? 'cancelling' : 'active';
  if (s.status === 'cancelled' && periodLeft) return 'cancelling';
  return 'granted';
}

/** The last subscription's renewal failed (shown on Free too, after Pro lapsed). */
export function paymentFailed(sub: SubscriptionDto | null | undefined): boolean {
  return sub?.status === 'halted';
}

/** Upgrade is possible right now: only on Free. While a cancelled plan is still paid up the API refuses a new subscription
 *  (it would charge again for time already paid for); a halted one is retried by Razorpay, not replaced. */
export function canSubscribe(dto: Pick<BillingDto, 'plan' | 'subscription' | 'onlineUpgradeAvailable'>, now: number = Date.now()): boolean {
  if (!dto.onlineUpgradeAvailable) return false;
  const state = billingState(dto, now);
  return state === 'free';
}

/** Copy for the billing API's problem codes; the server's detail wins when present. */
export const BILLING_ERRORS: Record<string, string> = {
  billing_unavailable: "Online upgrades aren't switched on yet. Contact BookEase support to upgrade.",
  already_subscribed: "You're already on BookEase Pro.",
  not_subscribed: "There's no active subscription to cancel.",
  gateway_error: "The payment provider didn't respond. Please try again in a moment.",
};

export function billingErrorMessage(code: string | null, detail: string | null, fallback: string): string {
  return detail || (code ? BILLING_ERRORS[code] : undefined) || fallback;
}
