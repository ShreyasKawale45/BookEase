import { ALL_THEMES, THEME_REGISTRY } from '../../../themes/registry';
import { auditMeta, auditSummary, formatDate, hasNextPage, humanize, pageRange, relativeDay, tradeBreakdown, tradeMeta } from './admin-format';

describe('admin audit labels', () => {
  it('labels known actions', () => {
    expect(auditMeta('business_suspended').label).toBe('Business suspended');
    expect(auditMeta('business_suspended').tone).toBe('danger');
    expect(auditMeta('plan_changed_by_admin').label).toBe('Plan changed by admin');
    expect(auditMeta('subscription_cancel_requested').label).toBe('Cancellation requested');
  });

  it('humanizes unknown actions', () => {
    expect(auditMeta('some_new_thing').label).toBe('Some new thing');
    expect(auditMeta('some_new_thing').icon).toBe('activity');
    expect(auditMeta('').label).toBe('Action');
    expect(humanize('planBefore')).toBe('Plan before');
  });
});

describe('admin audit data summary', () => {
  it('summarises a plan change with its reason', () => {
    expect(auditSummary('plan_changed_by_admin', '{"from":"Free","to":"Pro","reason":"Trial extension"}')).toBe('Free → Pro · Reason: Trial extension');
    expect(auditSummary('plan_changed_by_admin', '{"from":"Pro","to":"Free","reason":null}')).toBe('Pro → Free');
  });

  it('shows only the reason for suspend / reactivate', () => {
    expect(auditSummary('business_suspended', '{"reason":"Spam bookings"}')).toBe('Reason: Spam bookings');
    expect(auditSummary('business_reactivated', '{"reason":null}')).toBe('');
  });

  it('summarises subscription webhooks', () => {
    expect(auditSummary('subscription_updated', '{"source":"webhook","from":"Created","to":"Active","plan":"Pro","planBefore":"Free"}')).toBe(
      'Created → Active · plan Free → Pro · via webhook',
    );
    expect(auditSummary('subscription_updated', '{"from":"Active","to":"Halted","plan":"Pro","planBefore":"Pro"}')).toBe('Active → Halted · plan Pro');
    expect(auditSummary('subscription_started', '{"interval":"Yearly","amount":4990}')).toBe('Yearly');
  });

  it('falls back to simple key/value pairs, capped', () => {
    expect(auditSummary('reminder_settings_updated', '{"EmailReminders":true,"ReminderHours":[24,2],"Nested":{"a":1}}')).toBe(
      'Email reminders: yes · Reminder hours: 24, 2',
    );
    expect(auditSummary('x', '{"a":1,"b":2,"c":3,"d":4,"e":5}').split(' · ')).toHaveLength(4);
  });

  it('ignores empty or invalid data', () => {
    expect(auditSummary('plan_downgraded', null)).toBe('');
    expect(auditSummary('plan_downgraded', '{}')).toBe('');
    expect(auditSummary('plan_downgraded', 'not json')).toBe('');
    expect(auditSummary('plan_downgraded', '[1,2]')).toBe('');
  });
});

describe('admin trade helpers', () => {
  it('takes labels and icons from the theme registry', () => {
    const m = tradeMeta('salon');
    expect(m.label).toBe(THEME_REGISTRY.salon.label);
    expect(m.icon).toBe(THEME_REGISTRY.salon.icon);
    expect(m.color).toBe(THEME_REGISTRY.salon.tokens.primary);
    expect(tradeMeta('nope').icon).toBe('store');
    expect(tradeMeta(null).label).toBe('Unknown');
  });

  it('lists every trade, busiest first, with shares', () => {
    const rows = tradeBreakdown([
      { trade: 'pet', businesses: 1 },
      { trade: 'salon', businesses: 3 },
    ]);
    expect(rows).toHaveLength(ALL_THEMES.length);
    expect(rows[0]).toMatchObject({ id: 'salon', count: 3, share: 75, bar: 100 });
    expect(rows[1]).toMatchObject({ id: 'pet', count: 1, share: 25 });
    expect(rows[1].bar).toBeCloseTo(33.33, 1);
    // Zero-count trades keep registry order.
    expect(rows.slice(2).map((r) => r.id)).toEqual(ALL_THEMES.map((t) => t.id).filter((id) => id !== 'salon' && id !== 'pet'));
    expect(tradeBreakdown([]).every((r) => r.count === 0 && r.share === 0 && r.bar === 0)).toBe(true);
  });
});

describe('admin dates and paging', () => {
  it('formats dates in a time zone', () => {
    expect(formatDate('2026-12-09T20:00:00Z', false, 'UTC')).toBe('9 Dec 2026');
    expect(formatDate('2026-12-09T20:00:00Z', false, 'Asia/Kolkata')).toBe('10 Dec 2026');
    expect(formatDate(null)).toBe('—');
    expect(formatDate('garbage')).toBe('—');
  });

  it('describes recent days relatively', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    expect(relativeDay('2026-12-10T01:00:00Z', now, 'UTC')).toBe('Today');
    expect(relativeDay('2026-12-09T23:00:00Z', now, 'UTC')).toBe('Yesterday');
    expect(relativeDay('2026-12-07T12:00:00Z', now, 'UTC')).toBe('3 days ago');
    expect(relativeDay('2026-11-01T12:00:00Z', now, 'UTC')).toBe('1 Nov 2026');
    expect(relativeDay(null, now)).toBe('—');
  });

  it('labels the page range', () => {
    expect(pageRange({ page: 2, pageSize: 25, total: 60, items: new Array(25) })).toBe('26–50 of 60');
    expect(pageRange({ page: 3, pageSize: 25, total: 60, items: new Array(10) })).toBe('51–60 of 60');
    expect(pageRange({ page: 1, pageSize: 25, total: 0, items: [] })).toBe('');
    expect(pageRange(null)).toBe('');
    expect(hasNextPage({ page: 2, pageSize: 25, total: 60 })).toBe(true);
    expect(hasNextPage({ page: 3, pageSize: 25, total: 60 })).toBe(false);
  });
});
