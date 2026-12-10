import { barLayout, labelIndices, niceTicks, shortDay, tickPositions } from './chart-scale';

describe('admin chart scaling', () => {
  it('picks nice ticks', () => {
    expect(niceTicks(58)).toEqual([0, 20, 40, 60]);
    expect(niceTicks(58, 3)).toEqual([0, 20, 40, 60]);
    expect(niceTicks(8)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(100)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(1)).toEqual([0, 1]);
    expect(niceTicks(3, 4)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(-5)).toEqual([0, 1]);
    expect(niceTicks(Number.NaN)).toEqual([0, 1]);
  });

  it('allows fractional steps when asked', () => {
    expect(niceTicks(1, 4, false)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it('always reaches the maximum', () => {
    for (const max of [1, 7, 13, 49, 51, 99, 101, 999, 1234]) {
      const ticks = niceTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)!).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });

  it('lays out bars in the box', () => {
    const bars = barLayout([0, 30, 60], 60, { width: 300, height: 100, gap: 0.5 });
    expect(bars).toHaveLength(3);
    expect(bars[0]).toEqual({ x: 25, y: 100, width: 50, height: 0, value: 0 });
    expect(bars[1]).toEqual({ x: 125, y: 50, width: 50, height: 50, value: 30 });
    expect(bars[2]).toEqual({ x: 225, y: 0, width: 50, height: 100, value: 60 });
  });

  it('gives tiny values a visible minimum, clamps and sanitises', () => {
    const [tiny, over, bad] = barLayout([1, 500, Number.NaN], 1000, { width: 30, height: 100, minHeight: 2 });
    expect(tiny.height).toBe(2);
    expect(over.height).toBe(50);
    expect(bad).toMatchObject({ value: 0, height: 0 });
    expect(barLayout([], 10, { width: 100, height: 100 })).toEqual([]);
    expect(barLayout([5], 0, { width: 10, height: 10 })[0].height).toBe(10);
  });

  it('positions ticks as percentages', () => {
    expect(tickPositions([0, 20, 40, 60])).toEqual([
      { value: 0, pct: 0 },
      { value: 20, pct: 33.33 },
      { value: 40, pct: 66.67 },
      { value: 60, pct: 100 },
    ]);
  });

  it('chooses x-axis label positions', () => {
    expect(labelIndices(30, 4)).toEqual([0, 10, 19, 29]);
    expect(labelIndices(3, 4)).toEqual([0, 1, 2]);
    expect(labelIndices(0)).toEqual([]);
  });

  it('formats calendar days without time-zone drift', () => {
    expect(shortDay('2026-11-09')).toBe('9 Nov');
    expect(shortDay('2026-12-31')).toBe('31 Dec');
    expect(shortDay('nope')).toBe('nope');
  });
});
