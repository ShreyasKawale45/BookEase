import { ThemeOverrides } from '../../themes/types';

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const KEYS: (keyof ThemeOverrides)[] = ['primary', 'primaryFg', 'accent'];

/**
 * Businesses.ThemeOverrides arrives as a JSON string. Keep only known colour keys with hex values,
 * so a malformed or hostile value can never inject arbitrary CSS.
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
  const out: ThemeOverrides = {};
  for (const key of KEYS) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v === 'string' && COLOR.test(v.trim())) out[key] = v.trim();
  }
  return Object.keys(out).length ? out : null;
}
