import { describe, expect, it } from 'vitest';
import { assignLanes, axisBounds, columnAt, minutesToPx, offIntervals, pxToMinutes, readableText, snapMinutes, workingIntervals } from './staff-layout';

describe('staff view layout', () => {
  it('maps minutes to pixels and back', () => {
    expect(minutesToPx(9 * 60 + 30, 8 * 60, 1.5)).toBe(135);
    expect(pxToMinutes(135, 8 * 60, 1.5)).toBe(570);
  });

  it('snaps to 15 minutes', () => {
    expect(snapMinutes(607)).toBe(600);
    expect(snapMinutes(608)).toBe(615);
    expect(snapMinutes(52, 30)).toBe(60);
  });

  it('puts overlapping bookings in side-by-side lanes, back-to-back in one lane', () => {
    const lanes = assignLanes([
      { id: 'a', start: 600, end: 660 },
      { id: 'b', start: 630, end: 690 },
      { id: 'c', start: 660, end: 720 }, // overlaps b only
      { id: 'd', start: 720, end: 750 }, // new cluster
    ]);
    expect(lanes.get('a')).toEqual({ lane: 0, lanes: 2 });
    expect(lanes.get('b')).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get('c')).toEqual({ lane: 0, lanes: 2 });
    expect(lanes.get('d')).toEqual({ lane: 0, lanes: 1 });
  });

  it('shades non-working time and computes the axis', () => {
    const hours = [
      { weekday: 4, start: '14:00', end: '19:00' },
      { weekday: 4, start: '09:00', end: '13:00' },
      { weekday: 5, start: '10:00', end: '12:00' },
    ];
    const work = workingIntervals(hours, 4);
    expect(work).toEqual([
      { start: 540, end: 780 },
      { start: 840, end: 1140 },
    ]);
    expect(offIntervals(work, 480, 1200)).toEqual([
      { start: 480, end: 540 },
      { start: 780, end: 840 },
      { start: 1140, end: 1200 },
    ]);
    expect(axisBounds([...work, { start: 1145, end: 1190 }])).toEqual({ start: 540, end: 1200 });
    expect(axisBounds([])).toEqual({ start: 480, end: 1200 });
  });

  it('finds the column under the pointer', () => {
    expect(columnAt(250, 200, 3)).toBe(1);
    expect(columnAt(-5, 200, 3)).toBe(0);
    expect(columnAt(999, 200, 3)).toBe(2);
  });
});

describe('readableText', () => {
  it('uses dark text on bright colours and white on deep ones', () => {
    expect(readableText('#22d3ee')).toBe('#0b1220'); // cyan
    expect(readableText('#a3e635')).toBe('#0b1220'); // lime
    expect(readableText('#1e3a8a')).toBe('#ffffff'); // navy
    expect(readableText('#7c3aed')).toBe('#ffffff'); // violet
    expect(readableText('#fff')).toBe('#0b1220');
  });

  it('falls back to white for non-hex input', () => {
    expect(readableText('var(--primary)')).toBe('#ffffff');
    expect(readableText(null)).toBe('#ffffff');
  });
});
