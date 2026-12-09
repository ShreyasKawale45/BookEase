import { describe, expect, it } from 'vitest';
import { addDays, bookingDays, formatDuration, formatInZone, groupSlots, hoursForWeekday, isoDateInZone, todayInZone } from './booking-time';

const slot = (time: string) => ({ time, startAt: `2026-12-10T${time}:00+05:30`, staffIds: ['a'] });

describe('booking-time', () => {
  it('uses the business time zone for "today" (IST is ahead of UTC)', () => {
    // 20:00 UTC on 9 Dec = 01:30 IST on 10 Dec
    const now = new Date('2026-12-09T20:00:00Z');
    expect(todayInZone('Asia/Kolkata', now)).toBe('2026-12-10');
    expect(todayInZone('UTC', now)).toBe('2026-12-09');
    expect(todayInZone('America/New_York', now)).toBe('2026-12-09');
  });

  it('builds the selectable day list from the business-local today', () => {
    const now = new Date('2026-12-09T20:00:00Z'); // Thu 10 Dec in IST
    const days = bookingDays('Asia/Kolkata', 3, [{ weekday: 4, start: '10:00', end: '19:00' }, { weekday: 6, start: '10:00', end: '14:00' }], now);
    expect(days.map((d) => d.iso)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(days[0]).toMatchObject({ weekday: 4, weekdayShort: 'Thu', dayOfMonth: 10, monthShort: 'Dec', isToday: true, open: true });
    expect(days.map((d) => d.open)).toEqual([true, false, true, false]);
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('groups slots into morning, afternoon and evening and drops empty groups', () => {
    const groups = groupSlots([slot('09:00'), slot('11:45'), slot('12:00'), slot('16:59'), slot('17:00'), slot('19:30')]);
    expect(groups.map((g) => [g.label, g.slots.map((s) => s.time)])).toEqual([
      ['Morning', ['09:00', '11:45']],
      ['Afternoon', ['12:00', '16:59']],
      ['Evening', ['17:00', '19:30']],
    ]);
    expect(groupSlots([slot('18:00')]).map((g) => g.period)).toEqual(['evening']);
    expect(groupSlots([])).toEqual([]);
  });

  it('formats instants in the business zone', () => {
    expect(formatInZone('2026-12-10T06:00:00Z', 'Asia/Kolkata')).toBe('Thu 10 Dec, 11:30');
    expect(isoDateInZone('2026-12-09T20:00:00Z', 'Asia/Kolkata')).toBe('2026-12-10');
  });

  it('formats durations and hours', () => {
    expect([formatDuration(45), formatDuration(60), formatDuration(90)]).toEqual(['45 min', '1 h', '1 h 30 min']);
    const ranges = [{ weekday: 1, start: '14:00', end: '18:00' }, { weekday: 1, start: '09:00', end: '13:00' }];
    expect(hoursForWeekday(ranges, 1)).toBe('09:00–13:00, 14:00–18:00');
    expect(hoursForWeekday(ranges, 0)).toBe('Closed');
  });
});
