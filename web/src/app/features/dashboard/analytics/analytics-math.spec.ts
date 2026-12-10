import {
  addDays,
  analyticsRange,
  axisScale,
  busiestSlot,
  compactMoney,
  rangeLabel,
  dailyChart,
  dayCount,
  formatRate,
  heatLevel,
  heatmapHours,
  hourLabel,
  hourRangeLabel,
  isPreset,
  kpiDelta,
  labelEvery,
  niceStep,
  normaliseRange,
  rateDelta,
  sharePct,
  topSlices,
} from './analytics-math';

const emptyWeek = () => Array.from({ length: 7 }, () => Array<number>(24).fill(0));

describe('analytics ranges', () => {
  it('computes rolling presets ending today', () => {
    expect(analyticsRange('last7', '2026-12-10')).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    expect(analyticsRange('last30', '2026-12-10')).toEqual({ from: '2026-11-11', to: '2026-12-10' });
    expect(analyticsRange('last90', '2026-12-10')).toEqual({ from: '2026-09-12', to: '2026-12-10' });
    expect(dayCount('2026-09-12', '2026-12-10')).toBe(90);
  });

  it('computes calendar months', () => {
    expect(analyticsRange('thisMonth', '2026-12-10')).toEqual({ from: '2026-12-01', to: '2026-12-10' });
    expect(analyticsRange('lastMonth', '2026-12-10')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(analyticsRange('lastMonth', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(analyticsRange('lastMonth', '2028-03-01')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('does calendar arithmetic across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayCount('2026-12-10', '2026-12-10')).toBe(1);
  });

  it('recognises presets', () => {
    expect(isPreset('last90')).toBe(true);
    expect(isPreset('custom')).toBe(false);
    expect(isPreset(null)).toBe(false);
  });

  it('normalises custom ranges for the API', () => {
    expect(normaliseRange('2026-12-10', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-10' });
    expect(normaliseRange('2024-01-01', '2026-12-10')).toEqual({ from: '2025-12-10', to: '2026-12-10' });
    expect(dayCount('2025-12-10', '2026-12-10')).toBe(366);
    expect(normaliseRange('', '2026-12-10')).toBeNull();
    expect(normaliseRange('10/12/2026', '2026-12-10')).toBeNull();
  });
});

describe('change vs previous period', () => {
  it('uses percent change for counts and money', () => {
    expect(kpiDelta('count', 120, 100)).toMatchObject({ label: '+20%', direction: 'up', tone: 'good' });
    expect(kpiDelta('money', 80, 100)).toMatchObject({ label: '−20%', direction: 'down', tone: 'bad' });
    expect(kpiDelta('count', 5, 0)).toMatchObject({ label: 'New', tone: 'good' });
  });

  it('uses percentage points for rates, coloured by whether up is good', () => {
    expect(rateDelta(7.6, 9.5, false)).toEqual({ pct: -1.9, direction: 'down', label: '−1.9 pts', tone: 'good' });
    expect(kpiDelta('rate', 6, 2.6, false)).toMatchObject({ label: '+3.4 pts', direction: 'up', tone: 'bad' });
    expect(rateDelta(66.2, 59.2)).toMatchObject({ label: '+7 pts', tone: 'good' });
    expect(rateDelta(5, 5)).toMatchObject({ direction: 'flat', tone: 'neutral' });
  });

  it('formats rates', () => {
    expect(formatRate(7.64)).toBe('7.6%');
    expect(formatRate(0)).toBe('0%');
  });
});

describe('chart scaling', () => {
  it('picks nice steps', () => {
    expect(niceStep(0.7)).toBe(1);
    expect(niceStep(2.3)).toBe(2.5);
    expect(niceStep(2.3, true)).toBe(5);
    expect(niceStep(13_000)).toBe(20_000);
    expect(niceStep(0)).toBe(1);
  });

  it('builds axes with a fixed number of intervals', () => {
    expect(axisScale(16, 4, true)).toEqual({ step: 5, max: 20, ticks: [0, 5, 10, 15, 20] });
    expect(axisScale(3, 4, true)).toEqual({ step: 1, max: 4, ticks: [0, 1, 2, 3, 4] });
    expect(axisScale(51_500)).toEqual({ step: 20_000, max: 80_000, ticks: [0, 20_000, 40_000, 60_000, 80_000] });
    expect(axisScale(0, 4, true).max).toBe(4);
  });

  it('thins x labels to fit', () => {
    expect(labelEvery(7, 600)).toBe(1);
    expect(labelEvery(30, 300)).toBe(5);
    expect(labelEvery(90, 300)).toBe(15);
    expect(labelEvery(0, 300)).toBe(1);
  });

  it('lays out bars and the collected line inside the plot', () => {
    const days = [
      { date: '2026-12-01', bookings: 4, collected: 0 },
      { date: '2026-12-02', bookings: 2, collected: 500 },
      { date: '2026-12-03', bookings: 0, collected: 1000 },
      { date: '2026-12-04', bookings: 1, collected: 250 },
    ];
    const g = dailyChart(days, 440, 200, { top: 10, right: 20, bottom: 30, left: 20 });
    expect(g.plot).toEqual({ x: 20, y: 10, width: 400, height: 160 });
    expect(g.bookingsAxis.max).toBe(4);
    expect(g.moneyAxis.max).toBe(1000);
    expect(g.gridY).toEqual([170, 130, 90, 50, 10]);
    expect(g.bars.map((b) => b.cx)).toEqual([70, 170, 270, 370]);
    expect(g.bars[0]).toMatchObject({ y: 10, height: 160 });
    expect(g.bars[2].height).toBe(0);
    expect(g.bars.map((b) => b.lineY)).toEqual([170, 90, 10, 130]);
    expect(g.linePath).toBe('M70 170 L170 90 L270 10 L370 130');
    expect(g.areaPath.endsWith('L370 170 L70 170 Z')).toBe(true);
    for (const b of g.bars) {
      expect(b.x).toBeGreaterThanOrEqual(g.plot.x);
      expect(b.x + b.width).toBeLessThanOrEqual(g.plot.x + g.plot.width);
    }
  });

  it('always labels the latest day and has no line without money', () => {
    const days = Array.from({ length: 30 }, (_, i) => ({ date: addDays('2026-11-11', i), bookings: i % 5, collected: 0 }));
    const g = dailyChart(days, 335, 220, { top: 12, right: 8, bottom: 28, left: 28 });
    expect(g.bars[29].showLabel).toBe(true);
    expect(g.bars.filter((b) => b.showLabel).length).toBeLessThanOrEqual(7);
    expect(g.linePath).toBe('');
    expect(g.areaPath).toBe('');
  });
});

describe('slices', () => {
  it('ranks by booked value and scales to the leader', () => {
    const rows = [
      { id: 'a', name: 'Cut', bookings: 84, bookedValue: 50_400, color: null },
      { id: 'b', name: 'Bridal', bookings: 45, bookedValue: 675_000, color: null },
      { id: 'c', name: 'Facial', bookings: 15, bookedValue: 0, color: null },
    ];
    const top = topSlices(rows, 2);
    expect(top.map((r) => r.name)).toEqual(['Bridal', 'Cut']);
    expect(top.map((r) => r.pct)).toEqual([100, 7]);
    expect(topSlices([{ ...rows[2] }])[0].pct).toBe(0);
  });

  it('computes shares', () => {
    expect(sharePct(186, 281)).toBe(66);
    expect(sharePct(0, 0)).toBe(0);
  });
});

describe('heatmap', () => {
  it('trims to the active hours', () => {
    const h = emptyWeek();
    h[1][10] = 3;
    h[6][19] = 1;
    expect(heatmapHours(h)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it('widens a narrow range and defaults when empty', () => {
    const h = emptyWeek();
    h[2][12] = 1;
    expect(heatmapHours(h)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
    const early = emptyWeek();
    early[0][1] = 2;
    expect(heatmapHours(early)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(heatmapHours(emptyWeek())).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
  });

  it('buckets intensity and finds the busiest slot', () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(1, 10)).toBe(1);
    expect(heatLevel(6, 10)).toBe(3);
    expect(heatLevel(10, 10)).toBe(4);
    const h = emptyWeek();
    h[3][14] = 9;
    h[6][16] = 10;
    expect(busiestSlot(h)).toEqual({ weekday: 6, hour: 16, count: 10 });
    expect(busiestSlot(emptyWeek())).toBeNull();
  });

  it('labels hours', () => {
    expect(hourLabel(0)).toBe('12am');
    expect(hourLabel(9)).toBe('9am');
    expect(hourLabel(12)).toBe('12pm');
    expect(hourLabel(15)).toBe('3pm');
    expect(hourRangeLabel(23)).toBe('11pm–12am');
  });
});

describe('formatting', () => {
  it('labels date ranges', () => {
    expect(rangeLabel('2026-11-11', '2026-12-10')).toBe('11 Nov – 10 Dec 2026');
    expect(rangeLabel('2026-12-03', '2026-12-03')).toBe('3 Dec 2026');
    expect(rangeLabel('2026-12-28', '2027-01-03')).toBe('28 Dec 2026 – 3 Jan 2027');
  });

  it('keeps small money exact and compacts large amounts', () => {
    expect(compactMoney(3270.46)).toBe('₹3,270');
    expect(compactMoney(0)).toBe('₹0');
    expect(compactMoney(86_400)).toMatch(/^₹86\.4\s?K$/);
  });
});
