import { describe, expect, it } from 'vitest';
import { isPublicApi, isPublicPage } from './public-routes';

describe('public routes', () => {
  it('recognises customer pages', () => {
    expect(isPublicPage('/b/glow-studio')).toBe(true);
    expect(isPublicPage('/b/glow-studio/book')).toBe(true);
    expect(isPublicPage('/booking/BE-7K3Q9X')).toBe(true);
    expect(isPublicPage('/app/bookings')).toBe(false);
    expect(isPublicPage('/bookings')).toBe(false);
    expect(isPublicPage('/')).toBe(false);
  });

  it('recognises public API calls', () => {
    expect(isPublicApi('/api/public/b/glow-studio')).toBe(true);
    expect(isPublicApi('https://api.x.test/api/public/bookings/BE-1/cancel')).toBe(true);
    expect(isPublicApi('/api/services')).toBe(false);
  });
});
