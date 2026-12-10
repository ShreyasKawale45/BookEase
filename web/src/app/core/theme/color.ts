/** Small colour helpers for theme tokens (hex #RRGGBB), used to keep text WCAG AA readable. */

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

export function rgbToHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1–21. */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Linear mix of two colours: t = 0 → a, t = 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => ra[i] + (rb[i] - ra[i]) * t) as Rgb);
}

/** Of the candidates, the colour that reads best on `bg` (first one that reaches 4.5:1 wins ties). */
export function readableOn(bg: string, candidates: readonly string[] = ['#FFFFFF', '#0B0F14']): string {
  const ok = candidates.find((c) => contrast(c, bg) >= 4.5);
  return ok ?? [...candidates].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0];
}

/**
 * The brand colour as used for text and focus rings ("ink"): the colour itself when it already reads at
 * 4.5:1 on every background, otherwise moved step by step towards `toward` (the theme's text colour)
 * until it does. Keeps the hue recognisable, e.g. orange #F97316 → a deeper burnt orange on cream.
 */
export function inkFor(color: string, backgrounds: readonly string[], toward: string): string {
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const c = mix(color, toward, t);
    if (backgrounds.every((bg) => contrast(c, bg) >= 4.5)) return c;
  }
  return toward;
}
