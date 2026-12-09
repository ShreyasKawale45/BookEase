import { SLUG_MAX, SLUG_PATTERN, slugify } from './slugify';

describe('slugify', () => {
  it('lower-cases and hyphenates', () => {
    expect(slugify('Glow Studio')).toBe('glow-studio');
  });

  it('strips punctuation, accents and collapses separators', () => {
    expect(slugify('  Café Crème — Bandra (West)!! ')).toBe('cafe-creme-bandra-west');
    expect(slugify("Dr. Shah's  Physio")).toBe('dr-shahs-physio');
  });

  it('turns & into "and"', () => {
    expect(slugify('Bath & Brush')).toBe('bath-and-brush');
  });

  it('caps length without a trailing hyphen', () => {
    const s = slugify('a'.repeat(SLUG_MAX - 1) + ' bbbbbb');
    expect(s.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(s.endsWith('-')).toBe(false);
  });

  it('always produces a valid slug or empty string', () => {
    for (const input of ['Aqua Armour Studio', '123 Go!', '---', '', 'RoadReady Driving School']) {
      const s = slugify(input);
      expect(s === '' || SLUG_PATTERN.test(s)).toBe(true);
    }
  });
});
