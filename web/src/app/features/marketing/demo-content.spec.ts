import { describe, expect, it } from 'vitest';
import { ALL_THEMES, THEME_REGISTRY } from '../../themes/registry';
import { TRADE_IDS } from '../../themes/types';
import {
  presetPrice,
  sampleBusinessName,
  sampleDay,
  sampleDays,
  sampleReminder,
  sampleStart,
  themeStyle,
  tradeFromParam,
  withArticle,
} from './demo-content';
import { demoTitleFor } from './demo-route';

// 10 Dec 2026, 20:00 IST.
const NOW = new Date('2026-12-10T14:30:00Z');

describe('trade param fallback', () => {
  it('accepts every known trade', () => {
    for (const id of TRADE_IDS) expect(tradeFromParam(id)).toBe(id);
  });

  it('falls back to salon for unknown, empty or wrong-case values', () => {
    for (const v of ['nope', '', null, undefined, 'SALON', 'brand', 42]) expect(tradeFromParam(v)).toBe('salon');
  });

  it('titles demo pages from the theme label', () => {
    expect(demoTitleFor('detailing')).toBe(`${THEME_REGISTRY.detailing.label} demo · BookEase`);
    expect(demoTitleFor('???')).toBe(`${THEME_REGISTRY.salon.label} demo · BookEase`);
  });
});

describe('copy helpers', () => {
  it('picks a/an by the first letter', () => {
    expect(withArticle('Stylist')).toBe('a Stylist');
    expect(withArticle('Instructor')).toBe('an Instructor');
    expect(withArticle('treatment')).toBe('a treatment');
  });

  it('shows free presets as "Free" and others in INR', () => {
    expect(presetPrice(0)).toBe('Free');
    expect(presetPrice(59999)).toBe('₹59,999');
  });

  it('uses the live demo name, else a generic one', () => {
    expect(sampleBusinessName('Glow Studio')).toBe('Glow Studio');
    expect(sampleBusinessName('  ')).toBe('Your business');
    expect(sampleBusinessName(null)).toBe('Your business');
  });
});

describe('reminder sample', () => {
  it('starts tomorrow at 10:30 India time', () => {
    expect(sampleStart(NOW).toISOString()).toBe('2026-12-11T05:00:00.000Z');
  });

  it.each(TRADE_IDS)('fills every variable in the %s template', (id) => {
    const theme = THEME_REGISTRY[id];
    const text = sampleReminder(theme, 'Demo Biz', 'https://x.test/booking/BE-1', NOW);
    expect(text).not.toMatch(/\{[a-z_]+\}/);
    expect(text).toContain('Asha');
    expect(text).toContain(theme.servicePresets[0].name);
    expect(text).toContain('Demo Biz');
    expect(text).toContain('Fri, 11 Dec 2026');
    expect(text).toContain('10:30 AM');
    expect(text).toContain('https://x.test/booking/BE-1');
  });
});

describe('preview samples', () => {
  it('builds a short day from the trade presets', () => {
    for (const t of ALL_THEMES) {
      const day = sampleDay(t);
      expect(day).toHaveLength(3);
      for (const b of day) expect(t.servicePresets.map((p) => p.name)).toContain(b.service);
    }
  });

  it('lists upcoming days starting today', () => {
    const days = sampleDays(3, NOW);
    expect(days.map((d) => d.iso)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    expect(days[0].weekday).toBe('Today');
    expect(days[1].weekday).toBe('Fri');
  });

  it('scopes theme variables, including a readable ink and the dark scheme', () => {
    const dark = themeStyle(THEME_REGISTRY.detailing);
    expect(dark['--primary']).toBe(THEME_REGISTRY.detailing.tokens.primary);
    expect(dark['--primary-ink']).toBeTruthy();
    expect(dark['color-scheme']).toBe('dark');
    expect(dark['--font-display']).toContain(THEME_REGISTRY.detailing.fonts.display);
    expect(themeStyle(THEME_REGISTRY.salon)['color-scheme']).toBe('light');
  });
});
