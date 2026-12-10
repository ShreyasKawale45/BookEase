import type { SubscriptionDto } from '../../../core/api/models';
import { billingErrorMessage, billingState, canSubscribe, paymentFailed, priceFor, usageMeter, yearlySaving } from './billing-math';

const NOW = Date.parse('2026-12-10T10:00:00Z');
const sub = (s: Partial<SubscriptionDto> = {}): SubscriptionDto => ({
  id: 's1',
  interval: 'monthly',
  status: 'active',
  amount: 499,
  currency: 'INR',
  currentPeriodEnd: '2027-01-10T10:00:00Z',
  cancelAtPeriodEnd: false,
  createdAt: '2026-12-10T10:00:00Z',
  ...s,
});

describe('yearlySaving', () => {
  it('compares yearly with 12 monthly payments', () => {
    expect(yearlySaving({ monthly: 499, yearly: 4990 })).toEqual({ amount: 998, pct: 17, freeMonths: 2, perMonth: 416 });
  });

  it('never goes negative and handles a free price', () => {
    expect(yearlySaving({ monthly: 100, yearly: 1500 })).toMatchObject({ amount: 0, pct: 0, freeMonths: 0 });
    expect(yearlySaving({ monthly: 0, yearly: 0 })).toEqual({ amount: 0, pct: 0, freeMonths: 0, perMonth: 0 });
  });

  it('picks the price for an interval', () => {
    expect(priceFor({ monthly: 499, yearly: 4990 }, 'monthly')).toBe(499);
    expect(priceFor({ monthly: 499, yearly: 4990 }, 'yearly')).toBe(4990);
  });
});

describe('usageMeter', () => {
  it('fills against the allowance', () => {
    expect(usageMeter(10, 50)).toEqual({ pct: 20, reached: false, near: false });
    expect(usageMeter(42, 50)).toEqual({ pct: 84, reached: false, near: true });
    expect(usageMeter(58, 50)).toEqual({ pct: 100, reached: true, near: true });
    expect(usageMeter(1, 1)).toMatchObject({ reached: true });
    expect(usageMeter(3, 0)).toEqual({ pct: 0, reached: false, near: false });
  });
});

describe('billingState', () => {
  it('is free on the Free plan', () => {
    expect(billingState({ plan: 'free', subscription: null }, NOW)).toBe('free');
    expect(billingState({ plan: 'free', subscription: sub({ status: 'expired' }) }, NOW)).toBe('free');
  });

  it('reads the subscription on Pro', () => {
    expect(billingState({ plan: 'pro', subscription: sub() }, NOW)).toBe('active');
    expect(billingState({ plan: 'pro', subscription: sub({ cancelAtPeriodEnd: true }) }, NOW)).toBe('cancelling');
    expect(billingState({ plan: 'pro', subscription: sub({ status: 'cancelled' }) }, NOW)).toBe('cancelling');
    expect(billingState({ plan: 'pro', subscription: sub({ status: 'halted' }) }, NOW)).toBe('halted');
  });

  it('treats Pro without a live subscription as granted', () => {
    expect(billingState({ plan: 'pro', subscription: null }, NOW)).toBe('granted');
    expect(billingState({ plan: 'pro', subscription: sub({ status: 'cancelled', currentPeriodEnd: '2026-11-01T00:00:00Z' }) }, NOW)).toBe('granted');
  });

  it('flags a failed renewal', () => {
    expect(paymentFailed(sub({ status: 'halted' }))).toBe(true);
    expect(paymentFailed(sub())).toBe(false);
    expect(paymentFailed(null)).toBe(false);
  });
});

describe('canSubscribe', () => {
  it('needs online upgrades switched on', () => {
    expect(canSubscribe({ plan: 'free', subscription: null, onlineUpgradeAvailable: false }, NOW)).toBe(false);
    expect(canSubscribe({ plan: 'free', subscription: null, onlineUpgradeAvailable: true }, NOW)).toBe(true);
  });

  it('allows subscribing only on Free (not while a cancelled plan is still paid up)', () => {
    expect(canSubscribe({ plan: 'pro', subscription: sub(), onlineUpgradeAvailable: true }, NOW)).toBe(false);
    expect(canSubscribe({ plan: 'pro', subscription: sub({ cancelAtPeriodEnd: true }), onlineUpgradeAvailable: true }, NOW)).toBe(false);
    expect(canSubscribe({ plan: 'pro', subscription: sub({ status: 'halted' }), onlineUpgradeAvailable: true }, NOW)).toBe(false);
    expect(canSubscribe({ plan: 'pro', subscription: null, onlineUpgradeAvailable: true }, NOW)).toBe(false);
  });
});

describe('billingErrorMessage', () => {
  it('prefers the server detail, then our copy, then the fallback', () => {
    expect(billingErrorMessage('already_subscribed', 'Server says so.', 'x')).toBe('Server says so.');
    expect(billingErrorMessage('not_subscribed', null, 'x')).toBe("There's no active subscription to cancel.");
    expect(billingErrorMessage('unknown', null, 'Fallback')).toBe('Fallback');
    expect(billingErrorMessage(null, null, 'Fallback')).toBe('Fallback');
  });
});
