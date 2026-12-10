import { formatMoney } from '../../core/tenant/tenant.service';

/**
 * BookEase SaaS plans (SPEC.md §12). Change prices and plan features here only:
 * the landing teaser and the pricing page both read from this file.
 */

export type BillingCycle = 'monthly' | 'yearly';
export type PlanId = 'free' | 'pro';

export interface PlanHighlight {
  text: string;
  soon?: boolean;
}

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  /** INR per billing period. */
  price: Record<BillingCycle, number>;
  /** Short bullet list on the plan card; `soon` = not built yet. */
  highlights: PlanHighlight[];
  cta: { label: string; link: string };
  featured?: boolean;
}

/** A row in the comparison table: true/false, or a short value such as "50 / month". */
export interface PlanFeature {
  label: string;
  hint?: string;
  free: boolean | string;
  pro: boolean | string;
  /** Not built yet: shown with a "Coming soon" chip. */
  soon?: boolean;
}

export const PLANS: readonly Plan[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'For a solo professional getting started.',
    price: { monthly: 0, yearly: 0 },
    highlights: [
      { text: '1 staff member' },
      { text: '50 bookings a month' },
      { text: 'Branded booking page and QR code' },
      { text: 'Pay at venue, UPI and cards' },
      { text: '"Powered by BookEase" badge on your page' },
    ],
    cta: { label: 'Start for free', link: '/auth/register' },
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For busy teams that want every booking.',
    price: { monthly: 499, yearly: 4990 },
    highlights: [
      { text: 'Unlimited bookings' },
      { text: 'Multiple staff members' },
      { text: 'Email and WhatsApp reminders' },
      { text: 'Prepaid packages of sessions' },
      { text: 'Remove the BookEase badge' },
      { text: 'Your own domain', soon: true },
    ],
    cta: { label: 'Start free, upgrade anytime', link: '/auth/register' },
    featured: true,
  },
];

export const PLAN_FEATURES: readonly PlanFeature[] = [
  { label: 'Bookings', free: '50 / month', pro: 'Unlimited' },
  { label: 'Staff members', free: '1', pro: 'Multiple' },
  { label: 'Branded booking page and QR code', free: true, pro: true },
  { label: 'Trade theme, wording and intake form', free: true, pro: true },
  { label: 'Calendar, bookings and client profiles', free: true, pro: true },
  { label: 'Pay at venue, UPI and cards (Razorpay)', hint: 'Deposits, holds and refunds included', free: true, pro: true },
  { label: 'Email and WhatsApp reminders', free: false, pro: true },
  { label: 'Prepaid packages', hint: 'Sell bundles of sessions, used up as they are booked', free: false, pro: true },
  { label: 'Remove "Powered by BookEase" badge', free: false, pro: true },
  { label: 'Custom domain', free: false, pro: true, soon: true },
];

export function getPlan(id: PlanId): Plan {
  return PLANS.find((p) => p.id === id)!;
}

/** Price for the chosen billing period. */
export function priceFor(plan: Plan, cycle: BillingCycle): number {
  return plan.price[cycle];
}

/** What paying yearly saves compared with 12 monthly payments (never negative). */
export function yearlySavings(plan: Plan): number {
  return Math.max(0, plan.price.monthly * 12 - plan.price.yearly);
}

/** Whole months free when paying yearly, e.g. ₹4,990 vs 12 × ₹499 → 2. */
export function freeMonths(plan: Plan): number {
  return plan.price.monthly > 0 ? Math.floor(yearlySavings(plan) / plan.price.monthly) : 0;
}

/** Yearly price spread over 12 months, rounded to the rupee. */
export function monthlyEquivalent(plan: Plan): number {
  return Math.round(plan.price.yearly / 12);
}

/** "₹499", "₹4,990", "₹0". */
export function planPrice(amount: number): string {
  return formatMoney(amount);
}

export function periodLabel(cycle: BillingCycle): string {
  return cycle === 'monthly' ? '/month' : '/year';
}
