import { describe, expect, it } from 'vitest';
import { historyDetail, nextStatuses } from './booking-status';

describe('historyDetail', () => {
  it('describes a status change with its reason', () => {
    expect(historyDetail('{"from":"confirmed","to":"cancelled","reason":"Flu"}')).toBe('Confirmed → Cancelled · Flu');
    expect(historyDetail('{"from":"Confirmed","to":"NoShow","reason":null}')).toBe('Confirmed → No-show');
  });

  it('returns the reason alone, or null for nothing useful', () => {
    expect(historyDetail('{"reason":"  Running late "}')).toBe('Running late');
    expect(historyDetail('{"startAt":"2026-12-10T10:00:00+05:30"}')).toBeNull();
    expect(historyDetail('not json')).toBeNull();
    expect(historyDetail(null)).toBeNull();
  });
});

describe('nextStatuses', () => {
  it('never offers the current status', () => {
    for (const s of ['pending', 'confirmed', 'completed', 'noShow', 'cancelled'] as const) {
      expect(nextStatuses(s)).not.toContain(s);
    }
  });
});
