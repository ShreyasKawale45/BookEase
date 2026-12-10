import { describe, expect, it } from 'vitest';
import { PLANS, PLAN_FEATURES, freeMonths, getPlan, monthlyEquivalent, periodLabel, planPrice, priceFor, yearlySavings } from './plans';

describe('plans', () => {
  const free = getPlan('free');
  const pro = getPlan('pro');

  it('prices Pro at ₹499/month or ₹4,990/year and Free at ₹0', () => {
    expect(priceFor(pro, 'monthly')).toBe(499);
    expect(priceFor(pro, 'yearly')).toBe(4990);
    expect(priceFor(free, 'monthly')).toBe(0);
    expect(priceFor(free, 'yearly')).toBe(0);
  });

  it('works out the yearly saving as two months free', () => {
    expect(yearlySavings(pro)).toBe(998);
    expect(freeMonths(pro)).toBe(2);
    expect(monthlyEquivalent(pro)).toBe(416);
  });

  it('never reports savings or free months for the free plan', () => {
    expect(yearlySavings(free)).toBe(0);
    expect(freeMonths(free)).toBe(0);
  });

  it('formats prices in INR with en-IN grouping', () => {
    expect(planPrice(4990)).toBe('₹4,990');
    expect(planPrice(0)).toBe('₹0');
    expect(planPrice(150000)).toBe('₹1,50,000');
    expect(periodLabel('monthly')).toBe('/month');
    expect(periodLabel('yearly')).toBe('/year');
  });

  it('marks unbuilt features as coming soon, consistently in cards and table', () => {
    expect(PLAN_FEATURES.filter((f) => f.soon).map((f) => f.label)).toEqual(['Custom domain']);
    const soonHighlights = PLANS.flatMap((p) => p.highlights.filter((h) => h.soon).map((h) => h.text));
    expect(soonHighlights).toEqual(['Your own domain']);
  });

  it('lists packages as a live Pro feature', () => {
    const packages = PLAN_FEATURES.find((f) => f.label === 'Prepaid packages');
    expect(packages).toMatchObject({ free: false, pro: true });
    expect(packages?.soon).toBeFalsy();
    expect(getPlan('pro').highlights.some((h) => h.text.startsWith('Prepaid packages') && !h.soon)).toBe(true);
  });

  it('has exactly one featured plan and every CTA goes to registration', () => {
    expect(PLANS.filter((p) => p.featured).map((p) => p.id)).toEqual(['pro']);
    expect(PLANS.every((p) => p.cta.link === '/auth/register')).toBe(true);
  });
});
