/** Max slug length; keep in sync with the API's slug validator. */
export const SLUG_MAX = 60;

/** Slugs: lowercase a–z, 0–9 and single hyphens, no leading/trailing hyphen. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * "Glow Studio — Bandra (West)!" → "glow-studio-bandra-west".
 * Strips accents, turns "&" into "and", collapses separators and trims to SLUG_MAX.
 */
export function slugify(input: string): string {
  return (input ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '');
}
