import { ThemeAppearance, ThemeOverrides } from '../../themes/types';

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const KEYS = ['primary', 'primaryFg', 'accent'] as const;
const APPEARANCES: ThemeAppearance[] = ['auto', 'light', 'dark'];

/**
 * Businesses.ThemeOverrides arrives as a JSON string. Keep only known keys with safe values (hex colours,
 * normalised to #RRGGBB, and the appearance keyword), so a malformed or hostile value can never inject CSS.
 */
export function parseThemeOverrides(json: string | null | undefined): ThemeOverrides | null {
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: ThemeOverrides = {};
  for (const key of KEYS) {
    const v = r[key];
    if (typeof v === 'string' && COLOR.test(v.trim())) out[key] = toHex6(v.trim());
  }
  const a = typeof r['appearance'] === 'string' ? (r['appearance'] as string).toLowerCase() : '';
  if (APPEARANCES.includes(a as ThemeAppearance) && a !== 'auto') out.appearance = a as ThemeAppearance;
  return Object.keys(out).length ? out : null;
}

/** #abc → #AABBCC, #rrggbbaa → #RRGGBB (alpha dropped). */
function toHex6(v: string): string {
  const h = v.slice(1);
  const six = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6);
  return '#' + six.toUpperCase();
}
