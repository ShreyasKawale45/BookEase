import { normaliseTime, summariseHours, uniformHours, validateRanges } from './hours';

describe('hours helpers', () => {
  it('normalises times', () => {
    expect(normaliseTime('9:5')).toBe('09:05');
    expect(normaliseTime('10:00:00')).toBe('10:00');
  });

  it('summarises uniform contiguous hours', () => {
    expect(summariseHours(uniformHours([1, 2, 3, 4, 5, 6], '10:00', '19:00'))).toBe('Mon–Sat · 10:00–19:00');
    expect(summariseHours([])).toBe('No hours set');
  });

  it('detects end-before-start and overlaps', () => {
    const errors = validateRanges([
      { weekday: 1, start: '10:00', end: '09:00' },
      { weekday: 2, start: '10:00', end: '13:00' },
      { weekday: 2, start: '12:00', end: '18:00' },
      { weekday: 3, start: '10:00', end: '13:00' },
      { weekday: 3, start: '14:00', end: '18:00' },
    ]);
    expect(errors.has(1)).toBe(true);
    expect(errors.has(2)).toBe(true);
    expect(errors.has(3)).toBe(false);
  });
});
