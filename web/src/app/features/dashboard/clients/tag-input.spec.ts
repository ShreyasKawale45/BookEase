import { describe, expect, it } from 'vitest';
import { normaliseTag } from './tag-input';

describe('normaliseTag', () => {
  it('lower-cases, trims and hyphenates', () => {
    expect(normaliseTag('  VIP ')).toBe('vip');
    expect(normaliseTag('Sports  Injury')).toBe('sports-injury');
    expect(normaliseTag('a,b')).toBe('a-b');
  });

  it('caps the length and returns empty for blanks', () => {
    expect(normaliseTag('x'.repeat(50))).toHaveLength(30);
    expect(normaliseTag('   ')).toBe('');
  });
});
