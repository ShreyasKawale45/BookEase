import {
  canUsePackage,
  clientPackageStatus,
  deletePackageError,
  perSessionPrice,
  sessionsLabel,
  sessionsLeftPercent,
  validityLabel,
} from './package-labels';

describe('package labels', () => {
  it('describes validity', () => {
    expect(validityLabel(0)).toBe('Never expires');
    expect(validityLabel(-3)).toBe('Never expires');
    expect(validityLabel(365)).toBe('Valid 1 year');
    expect(validityLabel(730)).toBe('Valid 2 years');
    expect(validityLabel(30)).toBe('Valid 1 month');
    expect(validityLabel(180)).toBe('Valid 6 months');
    expect(validityLabel(14)).toBe('Valid 2 weeks');
    expect(validityLabel(1)).toBe('Valid 1 day');
    expect(validityLabel(45)).toBe('Valid 45 days');
  });

  it('pluralises sessions', () => {
    expect(sessionsLabel(1)).toBe('1 session');
    expect(sessionsLabel(10)).toBe('10 sessions');
  });

  it('prices one session', () => {
    expect(perSessionPrice(6800, 10)).toBe(680);
    expect(perSessionPrice(1000, 3)).toBe(333.33);
    expect(perSessionPrice(500, 0)).toBe(0);
  });

  it('computes the share of sessions left, clamped', () => {
    expect(sessionsLeftPercent(3, 10)).toBe(30);
    expect(sessionsLeftPercent(0, 5)).toBe(0);
    expect(sessionsLeftPercent(12, 10)).toBe(100);
    expect(sessionsLeftPercent(-1, 10)).toBe(0);
    expect(sessionsLeftPercent(1, 0)).toBe(0);
  });

  it('maps client package status', () => {
    expect(clientPackageStatus('active')).toEqual({ label: 'Active', tone: 'success' });
    expect(clientPackageStatus('used_up').label).toBe('Used up');
    expect(clientPackageStatus('expired').tone).toBe('warning');
    expect(clientPackageStatus('weird')).toEqual({ label: 'weird', tone: 'neutral' });
  });

  it('offers a package only for an unpaid, payable booking', () => {
    expect(canUsePackage({ clientPackageId: null, paid: 0, bookingStatus: 'confirmed' })).toBe(
      true,
    );
    expect(canUsePackage({ clientPackageId: null, paid: 0, bookingStatus: 'completed' })).toBe(
      true,
    );
    expect(canUsePackage({ clientPackageId: 'x', paid: 0, bookingStatus: 'confirmed' })).toBe(
      false,
    );
    expect(canUsePackage({ clientPackageId: null, paid: 100, bookingStatus: 'confirmed' })).toBe(
      false,
    );
    expect(canUsePackage({ clientPackageId: null, paid: 0, bookingStatus: 'cancelled' })).toBe(
      false,
    );
    expect(canUsePackage({ clientPackageId: null, paid: 0, bookingStatus: 'pendingPayment' })).toBe(
      false,
    );
  });

  it('explains a blocked delete', () => {
    expect(deletePackageError('in_use', 'x')).toContain('Turn it off');
    expect(deletePackageError(null, 'Server error')).toBe('Server error');
  });
});
