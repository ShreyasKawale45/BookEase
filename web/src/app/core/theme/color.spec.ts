import { contrast, inkFor, mix, readableOn } from './color';

describe('theme colour helpers', () => {
  it('computes WCAG contrast', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrast('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    expect(contrast('#C2185B', '#FFFFFF')).toBeGreaterThan(4.5);
  });

  it('mixes colours', () => {
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(mix('#F97316', '#111827', 0)).toBe('#F97316');
  });

  it('picks a readable foreground', () => {
    expect(readableOn('#4F46E5')).toBe('#FFFFFF');
    expect(readableOn('#F97316')).toBe('#0B0F14');
    expect(readableOn('#22D3EE')).toBe('#0B0F14');
  });

  it('keeps brand ink readable on its surfaces', () => {
    const ink = inkFor('#F97316', ['#FFFBF5', '#FFFFFF'], '#111827');
    expect(ink).not.toBe('#F97316');
    expect(contrast(ink, '#FFFBF5')).toBeGreaterThanOrEqual(4.5);
    expect(inkFor('#4F46E5', ['#F8F8FF', '#FFFFFF'], '#1E1B4B')).toBe('#4F46E5');
  });
});
