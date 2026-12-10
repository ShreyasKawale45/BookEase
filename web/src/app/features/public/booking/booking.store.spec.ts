import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PublicBusinessDto } from '../../../core/api/models';
import { BookingStore } from './booking.store';

const A = 'aaaaaaaa-0000-0000-0000-000000000001';
const B = 'bbbbbbbb-0000-0000-0000-000000000002';

function business(): PublicBusinessDto {
  return {
    slug: 'pawfect',
    name: 'Pawfect Grooming',
    trade: 'pet',
    city: 'Hyderabad',
    address: null,
    phone: null,
    whatsApp: null,
    logoUrl: null,
    coverUrl: null,
    timeZoneId: 'Asia/Kolkata',
    currency: 'INR',
    themeOverrides: null,
    openingHours: [],
    rules: { leadTimeMinutes: 60, maxAdvanceDays: 60, slotStepMinutes: 15, freeCancellationHours: 24 },
    services: [
      { id: 's-any', name: 'Bath & Brush', description: null, category: 'Bath', durationMin: 60, price: 799, depositType: 'none', depositValue: 0, depositAmount: 0, imageUrl: null, staffIds: [] },
      { id: 's-one', name: 'Hand stripping', description: null, category: 'Groom', durationMin: 90, price: 1500, depositType: 'none', depositValue: 0, depositAmount: 0, imageUrl: null, staffIds: [B] },
    ],
    staff: [
      { id: A, name: 'Asha', bio: null, photoUrl: null, color: '#16A34A' },
      { id: B, name: 'Bilal', bio: null, photoUrl: null, color: '#F59E0B' },
    ],
    payments: { acceptCod: true, requireDeposit: false, onlineMethods: [], razorpayEnabled: false, manualUpi: false, holdMinutes: 10 },
    reviews: null,
    showBadge: false,
  };
}

function withOnline(requireDeposit = false): PublicBusinessDto {
  const b = business();
  b.payments = { ...b.payments, requireDeposit, onlineMethods: ['upi', 'card'], razorpayEnabled: true };
  b.services[0] = { ...b.services[0], depositType: 'fixed', depositValue: 200, depositAmount: 200 };
  return b;
}

const slot = { time: '11:30', startAt: '2026-12-10T11:30:00+05:30', staffIds: [A, B] };

describe('BookingStore', () => {
  let store: BookingStore;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [BookingStore] });
    store = TestBed.inject(BookingStore);
  });

  it('shows the staff step only when there is a choice', () => {
    store.init(business());
    store.selectService('s-any');
    expect(store.steps()).toEqual(['service', 'staff', 'time', 'details', 'review']);
    store.selectService('s-one');
    expect(store.steps()).toEqual(['service', 'time', 'details', 'review']);
    expect(store.queryStaffId()).toBe(B);
    expect(store.staffMember()?.name).toBe('Bilal');
  });

  it('starts on the next step when deep-linked to a service', () => {
    store.init(business(), 's-any');
    expect(store.step()).toBe('staff');
    store.selectStaff(null);
    store.next();
    expect(store.step()).toBe('time');
  });

  it('clears dependent choices when an earlier one changes', () => {
    store.init(business());
    store.selectService('s-any');
    store.selectStaff(A);
    store.selectSlot(slot);
    store.selectService('s-one');
    expect(store.staffId()).toBeNull();
    expect(store.slot()).toBeNull();

    store.selectSlot(slot);
    store.selectDate('2026-12-11');
    expect(store.slot()).toBeNull();
  });

  it('blocks moving on until the step is complete', () => {
    store.init(business());
    store.next();
    expect(store.step()).toBe('service');
    store.selectService('s-any');
    store.next();
    store.next();
    expect(store.step()).toBe('staff');
    expect(store.reachable('review')).toBe(false);
  });

  it('goes back to the time step with fresh slots after a conflict', () => {
    store.init(business(), 's-one');
    store.selectSlot(slot);
    store.step.set('review');
    const v = store.slotsVersion();
    store.slotConflict();
    expect(store.step()).toBe('time');
    expect(store.slot()).toBeNull();
    expect(store.slotsVersion()).toBe(v + 1);
  });

  it('builds the create request with intake answers and the honeypot', () => {
    store.init(business(), 's-any');
    store.selectStaff(null);
    store.selectSlot(slot);
    store.details.setValue({ name: ' Riya ', phone: '+91 98200 11001', email: '', notes: '', website: '' });
    store.intake.patchValue({ petName: 'Bruno', species: 'Dog', weightKg: 32 });
    expect(store.canLeave('details')).toBe(true);
    expect(store.request()).toEqual({
      serviceId: 's-any',
      staffId: null,
      startAt: slot.startAt,
      client: { name: 'Riya', phone: '+91 98200 11001', email: null },
      intake: { petName: 'Bruno', species: 'Dog', weightKg: 32 },
      notes: null,
      website: null,
      payment: null,
    });
  });

  it('adds a payment step only when there is a payment choice', () => {
    store.init(withOnline());
    store.selectService('s-any');
    expect(store.steps()).toEqual(['service', 'staff', 'time', 'details', 'payment', 'review']);
    expect(store.paymentMethod()).toBe('cash');
    expect(store.payNow()).toBe(0);
  });

  it('sends the payment choice (deposit vs full) with the booking', () => {
    store.init(withOnline());
    store.selectService('s-any');
    store.selectStaff(null);
    store.selectSlot(slot);
    store.details.setValue({ name: 'Riya', phone: '+919876543210', email: '', notes: '', website: '' });
    expect(store.request().payment).toBeNull();
    store.paymentMethod.set('upi');
    expect(store.payNow()).toBe(200);
    expect(store.request().payment).toEqual({ method: 'upi', option: 'deposit' });
    store.paymentOption.set('full');
    expect(store.payNow()).toBe(799);
    expect(store.request().payment).toEqual({ method: 'upi', option: 'full' });
  });

  it('defaults to an online method when the deposit is required', () => {
    store.init(withOnline(true));
    store.selectService('s-any');
    expect(store.paymentChoices()?.payAtVenue).toBe(false);
    expect(store.paymentMethod()).toBe('upi');
  });
});
