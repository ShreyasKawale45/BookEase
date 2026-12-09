import { describe, expect, it } from 'vitest';
import { hhmmToMinutes, minutesToHhmm, parseWallOrInstant, shiftInstant, toOffsetIso, tzOffsetMinutes, zonedParts, zonedToInstant } from './zoned-time';

describe('zoned time', () => {
  it('reads local wall time in the business zone, not the browser zone', () => {
    const z = zonedParts('2026-12-09T20:00:00Z', 'Asia/Kolkata');
    expect(z).toEqual({ date: '2026-12-10', time: '01:30', minutes: 90, weekday: 4 });
  });

  it('converts wall time to the instant and back', () => {
    const i = zonedToInstant('2026-12-10', 11 * 60 + 30, 'Asia/Kolkata');
    expect(i.toISOString()).toBe('2026-12-10T06:00:00.000Z');
    expect(toOffsetIso(i, 'Asia/Kolkata')).toBe('2026-12-10T11:30:00+05:30');
    expect(tzOffsetMinutes(i, 'Asia/Kolkata')).toBe(330);
  });

  it('handles DST zones', () => {
    // 8 Mar 2026 New York: 03:00 local is EDT (−4).
    expect(zonedToInstant('2026-03-08', 3 * 60, 'America/New_York').toISOString()).toBe('2026-03-08T07:00:00.000Z');
    expect(zonedToInstant('2026-03-07', 3 * 60, 'America/New_York').toISOString()).toBe('2026-03-07T08:00:00.000Z');
  });

  it('parses FullCalendar strings with or without an offset', () => {
    expect(parseWallOrInstant('2026-12-10T11:30:00+05:30', 'Asia/Kolkata').toISOString()).toBe('2026-12-10T06:00:00.000Z');
    expect(parseWallOrInstant('2026-12-10T11:30:00', 'Asia/Kolkata').toISOString()).toBe('2026-12-10T06:00:00.000Z');
    expect(parseWallOrInstant('2026-12-10T06:00:00Z', 'Asia/Kolkata').toISOString()).toBe('2026-12-10T06:00:00.000Z');
  });

  it('shifts by local days and milliseconds', () => {
    const moved = shiftInstant('2026-12-10T11:30:00+05:30', 2, 45 * 60000, 'Asia/Kolkata');
    expect(toOffsetIso(moved, 'Asia/Kolkata')).toBe('2026-12-12T12:15:00+05:30');
  });

  it('formats minutes', () => {
    expect(hhmmToMinutes('09:45')).toBe(585);
    expect(minutesToHhmm(585)).toBe('09:45');
    expect(minutesToHhmm(1440 + 30)).toBe('00:30');
  });
});
