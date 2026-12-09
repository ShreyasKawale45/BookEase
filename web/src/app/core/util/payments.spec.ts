import { describe, expect, it } from 'vitest';
import type { PublicPaymentOptionsDto } from '../api/models';
import { amountNow, paymentRange, defaultMethod, formatCountdown, msUntil, paymentChoices, paymentErrorMessage, refundable, shareOf } from './payments';

const opts = (o: Partial<PublicPaymentOptionsDto> = {}): PublicPaymentOptionsDto => ({
  acceptCod: true,
  requireDeposit: false,
  onlineMethods: ['upi', 'card'],
  razorpayEnabled: true,
  manualUpi: false,
  holdMinutes: 10,
  ...o,
});

describe('paymentChoices', () => {
  it('offers pay at venue and the enabled online methods in display order', () => {
    const c = paymentChoices(opts({ onlineMethods: ['wallet', 'upi'] }), 500, 0);
    expect(c).toEqual({ payAtVenue: true, online: ['upi', 'wallet'], depositChoice: false, noChoice: false });
    expect(defaultMethod(c)).toBe('cash');
  });

  it('hides pay at venue when a deposit is required for a service that has one', () => {
    const c = paymentChoices(opts({ requireDeposit: true }), 1000, 200);
    expect(c.payAtVenue).toBe(false);
    expect(c.depositChoice).toBe(true);
    expect(defaultMethod(c)).toBe('upi');
    expect(paymentChoices(opts({ requireDeposit: true }), 1000, 0).payAtVenue).toBe(true);
  });

  it('has nothing to choose for free services or when nothing online is enabled', () => {
    expect(paymentChoices(opts(), 0, 0).noChoice).toBe(true);
    expect(paymentChoices(opts({ onlineMethods: [] }), 500, 100)).toMatchObject({ noChoice: true, depositChoice: false, payAtVenue: true });
  });

  it('only offers the deposit option when the deposit is below the price', () => {
    expect(paymentChoices(opts(), 500, 500).depositChoice).toBe(false);
  });

  it('respects acceptCod=false', () => {
    const c = paymentChoices(opts({ acceptCod: false }), 500, 0);
    expect(c.payAtVenue).toBe(false);
    expect(defaultMethod(paymentChoices(opts({ acceptCod: false, onlineMethods: [] }), 500, 0))).toBeNull();
  });
});

describe('amountNow', () => {
  it('charges nothing at the venue and the deposit or the full balance online', () => {
    expect(amountNow('cash', 'full', 1000, 200)).toBe(0);
    expect(amountNow('upi', 'deposit', 1000, 200)).toBe(200);
    expect(amountNow('card', 'full', 1000, 200)).toBe(1000);
  });

  it('accounts for what is already paid', () => {
    expect(amountNow('upi', 'deposit', 1000, 200, 200)).toBe(800);
    expect(amountNow('upi', 'deposit', 1000, 300, 100)).toBe(200);
    expect(amountNow('upi', 'full', 1000, 0, 1000)).toBe(0);
    expect(amountNow(null, 'full', 1000, 0)).toBe(0);
  });
});

describe('countdown', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(65_000)).toBe('1:05');
    expect(formatCountdown(599_001)).toBe('10:00');
    expect(formatCountdown(3_723_000)).toBe('1:02:03');
    expect(formatCountdown(-5)).toBe('0:00');
  });

  it('measures time left until an instant', () => {
    const now = Date.parse('2026-01-01T10:00:00Z');
    expect(msUntil('2026-01-01T10:05:00Z', now)).toBe(300_000);
    expect(msUntil('2026-01-01T09:00:00Z', now)).toBe(0);
    expect(msUntil(null, now)).toBe(0);
    expect(msUntil('nope', now)).toBe(0);
  });
});

describe('misc', () => {
  it('refundable is what is left of a settled payment', () => {
    expect(refundable({ status: 'succeeded', amount: 500, refundedAmount: 120.5 })).toBe(379.5);
    expect(refundable({ status: 'refunded', amount: 500, refundedAmount: 500 })).toBe(0);
    expect(refundable({ status: 'pending', amount: 500, refundedAmount: 0 })).toBe(0);
  });

  it('prefers server detail, then code copy, then fallback', () => {
    expect(paymentErrorMessage('hold_expired', 'Server says', 'x')).toBe('Server says');
    expect(paymentErrorMessage('nothing_due', null, 'x')).toBe('Nothing is left to pay.');
    expect(paymentErrorMessage('weird', null, 'x')).toBe('x');
  });

  it('computes bar widths and shares', () => {
    const rows = shareOf([{ amount: 300 }, { amount: 100 }, { amount: 0 }]);
    expect(rows[0].pct).toBe(100);
    expect(rows[1].pct).toBeCloseTo(33.33, 2);
    expect(rows[2].pct).toBe(0);
    expect(rows.map((r) => r.share)).toEqual([75, 25, 0]);
    expect(shareOf([{ amount: 0 }])[0]).toMatchObject({ pct: 0, share: 0 });
  });
});

describe('paymentRange', () => {
  it('builds inclusive local ranges', () => {
    expect(paymentRange('today', '2026-03-05')).toEqual({ from: '2026-03-05', to: '2026-03-05' });
    expect(paymentRange('last7', '2026-03-05')).toEqual({ from: '2026-02-27', to: '2026-03-05' });
    expect(paymentRange('last30', '2026-03-05')).toEqual({ from: '2026-02-04', to: '2026-03-05' });
    expect(paymentRange('thisMonth', '2026-03-05')).toEqual({ from: '2026-03-01', to: '2026-03-05' });
  });
});
