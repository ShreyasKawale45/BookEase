import { describe, expect, it } from 'vitest';
import { phoneDigits, telLink, whatsappLink } from './whatsapp';

describe('whatsapp links', () => {
  it('keeps digits only', () => {
    expect(phoneDigits('+91 98200-11001')).toBe('919820011001');
    expect(phoneDigits('98200 11001', '91')).toBe('919820011001');
    expect(phoneDigits('(212) 555-0100')).toBe('2125550100');
  });

  it('builds wa.me links with encoded text', () => {
    expect(whatsappLink('+91 98200 11001')).toBe('https://wa.me/919820011001');
    expect(whatsappLink(null, 'Booked: Haircut & style at 11:30?')).toBe('https://wa.me/?text=Booked%3A%20Haircut%20%26%20style%20at%2011%3A30%3F');
    expect(whatsappLink('9820011001', 'Hi', '91')).toBe('https://wa.me/919820011001?text=Hi');
  });

  it('builds tel links', () => {
    expect(telLink('+91 98200 11001')).toBe('tel:+919820011001');
    expect(telLink('022 2640 1234')).toBe('tel:02226401234');
  });
});
