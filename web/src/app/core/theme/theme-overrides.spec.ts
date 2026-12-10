import { describe, expect, it } from 'vitest';
import { parseThemeOverrides } from './theme-overrides';

describe('parseThemeOverrides', () => {
  it('keeps known hex colour keys', () => {
    expect(parseThemeOverrides('{"primary":"#0E7490","accent":" #fde68a ","logo":"x.png"}')).toEqual({ primary: '#0E7490', accent: '#FDE68A' });
  });

  it('rejects anything that is not a hex colour', () => {
    expect(parseThemeOverrides('{"primary":"red; background:url(x)"}')).toBeNull();
    expect(parseThemeOverrides('not json')).toBeNull();
    expect(parseThemeOverrides('[1,2]')).toBeNull();
    expect(parseThemeOverrides(null)).toBeNull();
    expect(parseThemeOverrides('{}')).toBeNull();
  });

  it('keeps the appearance keyword and normalises short colours', () => {
    expect(parseThemeOverrides('{"primary":"#abc","appearance":"dark"}')).toEqual({ primary: '#AABBCC', appearance: 'dark' });
    expect(parseThemeOverrides('{"appearance":"auto"}')).toBeNull();
    expect(parseThemeOverrides('{"appearance":"neon"}')).toBeNull();
  });
});
