import { isPackageSale, paymentBookingId, paymentItemLabel, refundableAmount } from './payment-row';

describe('payment rows', () => {
  const booking = {
    bookingId: 'b1',
    bookingRef: 'BE-ABC123',
    clientPackageId: null,
    serviceName: 'Haircut',
    status: 'succeeded' as const,
    amount: 500,
    refundedAmount: 100,
  };
  const pkg = { ...booking, bookingId: null, bookingRef: null, clientPackageId: 'cp1', serviceName: 'Glow 5-pack', refundedAmount: 0 };

  it('tells package sales from booking payments', () => {
    expect(isPackageSale(booking)).toBe(false);
    expect(isPackageSale(pkg)).toBe(true);
  });

  it('labels package sales with the package name', () => {
    expect(paymentItemLabel(booking)).toBe('Haircut');
    expect(paymentItemLabel(pkg)).toBe('Package sale · Glow 5-pack');
    expect(paymentItemLabel({ ...pkg, serviceName: '' })).toBe('Package sale');
  });

  it('only opens bookings for booking payments', () => {
    expect(paymentBookingId(booking)).toBe('b1');
    expect(paymentBookingId(pkg)).toBeNull();
  });

  it('never offers a refund for a package sale', () => {
    expect(refundableAmount(booking)).toBe(400);
    expect(refundableAmount(pkg)).toBe(0);
    expect(refundableAmount({ ...booking, status: 'pending' })).toBe(0);
  });
});
