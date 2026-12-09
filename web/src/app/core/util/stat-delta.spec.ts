import { describe, expect, it } from 'vitest';
import { statDelta } from './stat-delta';

describe('statDelta', () => {
  it('shows percentage change with direction and tone', () => {
    expect(statDelta(12, 10)).toEqual({ pct: 20, direction: 'up', label: '+20%', tone: 'good' });
    expect(statDelta(8, 10)).toEqual({ pct: -20, direction: 'down', label: '−20%', tone: 'bad' });
  });

  it('inverts the tone when lower is better (no-shows)', () => {
    expect(statDelta(2, 4, false).tone).toBe('good');
    expect(statDelta(4, 2, false).tone).toBe('bad');
  });

  it('handles zero previous values and no change', () => {
    expect(statDelta(0, 0)).toMatchObject({ label: '0%', direction: 'flat', tone: 'neutral' });
    expect(statDelta(5, 0)).toMatchObject({ pct: null, label: 'New', tone: 'good' });
    expect(statDelta(7, 7)).toMatchObject({ pct: 0, label: '0%', tone: 'neutral' });
    expect(statDelta(1001, 1000).label).toBe('0%');
  });
});
