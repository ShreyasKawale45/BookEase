import { describe, expect, it } from 'vitest';
import { filenameFromContentDisposition } from './content-disposition';

describe('filenameFromContentDisposition', () => {
  it('reads quoted, unquoted and RFC 5987 names', () => {
    expect(filenameFromContentDisposition('attachment; filename="clients-2026-12-09.csv"', 'x.csv')).toBe('clients-2026-12-09.csv');
    expect(filenameFromContentDisposition('attachment; filename=clients.csv', 'x.csv')).toBe('clients.csv');
    expect(
      filenameFromContentDisposition(`attachment; filename=clients.csv; filename*=UTF-8''Glow%20Studio%20clients.csv`, 'x.csv'),
    ).toBe('Glow Studio clients.csv');
  });

  it('falls back and strips path characters', () => {
    expect(filenameFromContentDisposition(null, 'clients.csv')).toBe('clients.csv');
    expect(filenameFromContentDisposition('attachment', 'clients.csv')).toBe('clients.csv');
    expect(filenameFromContentDisposition('attachment; filename="../evil/name.csv"', 'c.csv')).toBe('.._evil_name.csv');
  });
});
