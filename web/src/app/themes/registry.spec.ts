import { ALL_THEMES, BRAND_THEME, THEME_REGISTRY, getTheme, isTradeId } from './registry';
import { TRADE_IDS, ThemeVocab } from './types';

const HEX = /^#[0-9a-f]{6}$/i;

describe('theme registry', () => {
  it('has exactly the six trades from SPEC §6', () => {
    expect(Object.keys(THEME_REGISTRY).sort()).toEqual(['detailing', 'driving', 'pet', 'physio', 'salon', 'tutor']);
    expect(ALL_THEMES.map((t) => t.id)).toEqual([...TRADE_IDS]);
  });

  it.each(TRADE_IDS.map((id) => [id]))('%s theme is complete', (id) => {
    const t = THEME_REGISTRY[id];
    expect(t.id).toBe(id);
    expect(t.label.trim()).not.toBe('');

    for (const key of Object.keys(t.vocab) as (keyof ThemeVocab)[]) {
      expect(t.vocab[key].trim(), `vocab.${key}`).not.toBe('');
    }
    for (const key of ['primary', 'primaryFg', 'accent', 'surface', 'surfaceAlt', 'text', 'muted', 'border'] as const) {
      expect(t.tokens[key], `tokens.${key}`).toMatch(HEX);
    }
    expect(t.fonts.display).toBeTruthy();
    expect(t.fonts.body).toBe('Inter');

    expect(t.intakeFields.length).toBeGreaterThanOrEqual(1);
    const keys = t.intakeFields.map((f) => f.key);
    expect(new Set(keys).size, 'intake field keys unique').toBe(keys.length);
    for (const f of t.intakeFields) {
      if (f.type === 'select') expect(f.options?.length, `${f.key} options`).toBeGreaterThan(0);
    }

    expect(t.servicePresets.length).toBeGreaterThanOrEqual(3);
    for (const p of t.servicePresets) {
      expect(p.duration).toBeGreaterThan(0);
      expect(p.price).toBeGreaterThanOrEqual(0);
    }

    expect(t.copy.reminderTemplate).toContain('{client_name}');
    expect(t.copy.reminderTemplate).toContain('{link}');
  });

  it('uses the SPEC palettes and fonts', () => {
    expect(THEME_REGISTRY.salon.tokens.primary).toBe('#C2185B');
    expect(THEME_REGISTRY.salon.fonts.display).toBe('Playfair Display');
    expect(THEME_REGISTRY.physio.tokens.primary).toBe('#0E7C86');
    expect(THEME_REGISTRY.tutor.tokens.primary).toBe('#4F46E5');
    expect(THEME_REGISTRY.driving.tokens.primary).toBe('#F97316');
    expect(THEME_REGISTRY.detailing.tokens.primary).toBe('#22D3EE');
    expect(THEME_REGISTRY.pet.tokens.primary).toBe('#16A34A');
    expect(THEME_REGISTRY.pet.fonts.display).toBe('Nunito');
  });

  it('defaults car detailing (only) to dark mode', () => {
    expect(THEME_REGISTRY.detailing.tokens.dark).toBe(true);
    expect(THEME_REGISTRY.detailing.tokens.surface).toBe('#0B0F14');
    expect(ALL_THEMES.filter((t) => t.tokens.dark).map((t) => t.id)).toEqual(['detailing']);
  });

  it('getTheme falls back to the brand theme for unknown trades', () => {
    expect(getTheme('physio').id).toBe('physio');
    expect(getTheme('plumber')).toBe(BRAND_THEME);
    expect(getTheme(null)).toBe(BRAND_THEME);
    expect(isTradeId('pet')).toBe(true);
    expect(isTradeId('brand')).toBe(false);
  });
});
