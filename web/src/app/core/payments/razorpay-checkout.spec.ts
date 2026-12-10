import type { BillingCheckoutDto } from '../api/models';
import { subscriptionCheckoutOptions, toVerifySubscription } from './razorpay-checkout';

const dto = (o: Partial<BillingCheckoutDto> = {}): BillingCheckoutDto => ({
  keyId: 'rzp_test_abc12345',
  subscriptionId: 'sub_123',
  name: 'BookEase Pro',
  description: 'Pro, billed monthly',
  amount: 499,
  currency: 'INR',
  prefillName: 'Meera Iyer',
  prefillEmail: 'owner@example.com',
  prefillContact: null,
  ...o,
});

describe('subscription checkout', () => {
  it('uses subscription_id instead of order_id and no amount', () => {
    const opts = subscriptionCheckoutOptions(dto(), '#4F46E5');
    expect(opts).toEqual({
      key: 'rzp_test_abc12345',
      subscription_id: 'sub_123',
      name: 'BookEase Pro',
      description: 'Pro, billed monthly',
      prefill: { name: 'Meera Iyer', email: 'owner@example.com' },
      theme: { color: '#4F46E5' },
    });
    expect(opts).not.toHaveProperty('order_id');
    expect(opts).not.toHaveProperty('amount');
  });

  it('leaves out empty prefill values and the theme', () => {
    const opts = subscriptionCheckoutOptions(dto({ prefillName: null, prefillEmail: null, prefillContact: '9876543210' }));
    expect(opts['prefill']).toEqual({ contact: '9876543210' });
    expect(opts['theme']).toBeUndefined();
  });

  it('maps the success payload to the verify request', () => {
    expect(
      toVerifySubscription({ razorpay_payment_id: 'pay_1', razorpay_subscription_id: 'sub_123', razorpay_signature: 'sig' }),
    ).toEqual({ razorpayPaymentId: 'pay_1', razorpaySubscriptionId: 'sub_123', razorpaySignature: 'sig' });
  });
});
