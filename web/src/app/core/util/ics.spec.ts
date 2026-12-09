import { describe, expect, it } from 'vitest';
import { buildIcs, icsEscape, icsFold, icsUtc } from './ics';

describe('ics', () => {
  it('formats instants as UTC basic format', () => {
    expect(icsUtc('2026-12-10T11:30:00+05:30')).toBe('20261210T060000Z');
    expect(icsUtc(new Date(Date.UTC(2027, 0, 2, 3, 4, 5)))).toBe('20270102T030405Z');
  });

  it('escapes commas, semicolons, backslashes and newlines', () => {
    expect(icsEscape('14 Hill Road, Bandra; Mumbai\\West\nNear station')).toBe('14 Hill Road\\, Bandra\; Mumbai\\\\West\\nNear station');
  });

  it('builds a CRLF calendar with one event', () => {
    const ics = buildIcs({
      uid: 'BE-7K3Q9X@bookease',
      start: '2026-12-10T11:30:00+05:30',
      end: '2026-12-10T13:00:00+05:30',
      summary: 'Hair colour, gloss at Glow Studio',
      location: '14 Hill Road, Bandra West',
      description: 'Ref BE-7K3Q9X\nManage: https://x.test/booking/BE-7K3Q9X',
      stamp: new Date('2026-12-09T00:00:00Z'),
    });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).toContain('\r\nUID:BE-7K3Q9X@bookease\r\n');
    expect(ics).toContain('\r\nDTSTART:20261210T060000Z\r\n');
    expect(ics).toContain('\r\nDTEND:20261210T073000Z\r\n');
    expect(ics).toContain('SUMMARY:Hair colour\\, gloss at Glow Studio');
    expect(ics).toContain('LOCATION:14 Hill Road\\, Bandra West');
    expect(ics).toContain('DESCRIPTION:Ref BE-7K3Q9X\\nManage: https://x.test/booking/BE-7K3Q9X');
  });

  it('folds long lines at 75 characters', () => {
    const folded = icsFold('DESCRIPTION:' + 'x'.repeat(200));
    const lines = folded.split('\r\n');
    expect(lines[0].length).toBe(75);
    expect(lines.slice(1).every((l) => l.startsWith(' ') && l.length <= 75)).toBe(true);
    expect(lines.map((l, i) => (i ? l.slice(1) : l)).join('')).toBe('DESCRIPTION:' + 'x'.repeat(200));
  });
});
