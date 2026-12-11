import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { BRAND_THEME, getTheme } from '../../themes/registry';
import { AppTheme, ThemeOverrides, ThemeTokens, TradeId, VocabKey } from '../../themes/types';
import { HEX_COLOR, inkFor, mix, readableOn } from './color';

/** Google Fonts weights loaded per family. */
const FONT_WEIGHTS = 'wght@400;500;600;700;800';

/**
 * Applies a trade theme as CSS variables (no rebuild needed to switch trade) and exposes the
 * active theme as a signal so pipes/components (e.g. `vocab`) react to changes.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly loadedFonts = new Set<string>();

  private readonly _theme = signal<AppTheme>(BRAND_THEME);
  /** The currently applied theme. */
  readonly theme = this._theme.asReadonly();
  readonly vocab = computed(() => this._theme().vocab);
  readonly isDark = computed(() => this._theme().tokens.dark);

  /**
   * Apply a theme (or trade id) to `el` (defaults to <html>). Overrides (owner's brand colour, appearance)
   * win over the theme's own tokens. Only applying to <html> changes the active theme signal (vocabulary).
   */
  apply(themeOrTrade: AppTheme | TradeId | 'brand', el?: HTMLElement, overrides?: ThemeOverrides | null): AppTheme {
    const theme = typeof themeOrTrade === 'string' ? getTheme(themeOrTrade) : themeOrTrade;
    const target = el ?? this.document.documentElement;
    const t = resolveTokens(theme.tokens, overrides);

    const vars: Record<string, string> = {
      '--primary': t.primary,
      '--primary-fg': t.primaryFg,
      '--primary-ink': t.primaryInk,
      '--primary-deep': t.primaryDeep,
      '--accent': t.accent,
      '--surface': t.surface,
      '--surface-alt': t.surfaceAlt,
      '--text': t.text,
      '--muted': t.muted,
      '--border': t.border,
      '--radius': t.radius,
      '--shadow': t.shadow,
      '--font-display': fontStack(theme.fonts.display),
      '--font-body': fontStack(theme.fonts.body),
    };
    for (const [name, value] of Object.entries(vars)) {
      target.style.setProperty(name, value);
    }
    target.classList.toggle('dark', t.dark);
    target.dataset['theme'] = theme.id;

    this.loadFonts(theme);
    // Scoped to an element (e.g. a settings preview): only that element changes, not the page's vocabulary.
    if (target === this.document.documentElement) {
      this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.dark ? t.surface : t.primary);
      this._theme.set(theme);
    }
    return theme;
  }

  /** Back to the neutral BookEase brand theme. */
  reset(el?: HTMLElement): void {
    this.apply(BRAND_THEME, el);
  }

  /** Lazily inject Google Fonts <link>s for a theme's families (each family only once). */
  loadFonts(theme: Pick<AppTheme, 'fonts'>): void {
    const head = this.document.head;
    if (!head) return;
    for (const family of new Set([theme.fonts.display, theme.fonts.body])) {
      if (!family || this.loadedFonts.has(family)) continue;
      this.loadedFonts.add(family);
      const link = this.document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:${FONT_WEIGHTS}&display=swap`;
      link.dataset['font'] = family;
      head.appendChild(link);
    }
  }

  /** Vocabulary lookup, e.g. word('staff', true) → "Stylists". */
  word(key: VocabKey, plural = false): string {
    const v = this._theme().vocab;
    switch (key) {
      case 'staff':
        return plural ? v.staffPlural : v.staff;
      case 'client':
        return plural ? v.clientPlural : v.client;
      case 'service':
        return plural ? v.servicePlural : v.service;
      case 'booking':
        return plural ? v.bookingPlural : v.booking;
    }
  }
}

function fontStack(family: string): string {
  return `"${family}", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif`;
}

/** Theme tokens with the owner's overrides applied, plus derived, always-readable colours. */
export function resolveTokens(
  base: ThemeTokens,
  overrides?: ThemeOverrides | null,
): ThemeTokens & { primaryInk: string; primaryDeep: string } {
  const o = overrides ?? {};
  // Appearance first: the brand colour's foreground and ink depend on the final surfaces.
  if (o.appearance === 'dark' && !base.dark) base = darkVariant(base);
  else if (o.appearance === 'light' && base.dark) base = lightVariant(base);
  const t: ThemeTokens = { ...base };
  if (isHex(o.primary) && o.primary.toUpperCase() !== base.primary.toUpperCase()) {
    t.primary = o.primary;
    // A new brand colour gets the foreground that reads on it, unless the owner chose one that also does.
    t.primaryFg = isHex(o.primaryFg) ? o.primaryFg : readableOn(o.primary, ['#FFFFFF', base.dark ? base.surface : base.text]);
  } else if (isHex(o.primaryFg)) {
    t.primaryFg = o.primaryFg;
  }
  if (isHex(o.accent)) t.accent = o.accent;
  return {
    ...t,
    // Readable on plain surfaces and on the light brand tints used behind chips and pills (bg-primary/10–15).
    primaryInk: inkFor(t.primary, [t.surface, t.surfaceAlt, mix(t.surface, t.primary, 0.15), mix(t.surfaceAlt, t.primary, 0.15)], t.text),
    // Brand colour dark enough for white text on top (hero washes), e.g. cyan → deep teal.
    primaryDeep: inkFor(t.primary, ['#FFFFFF'], '#000000'),
  };
}

/** A dark version of a light trade theme: near-black surfaces tinted with the brand colour. */
export function darkVariant(t: ThemeTokens): ThemeTokens {
  const surface = mix('#0B0F14', t.primary, 0.05);
  return {
    ...t,
    surface,
    surfaceAlt: mix('#141A22', t.primary, 0.07),
    text: '#E8EDF2',
    muted: '#9BA7B4',
    border: mix('#232C37', t.primary, 0.12),
    shadow: '0 0 0 1px rgb(255 255 255 / 0.03), 0 16px 40px -20px rgb(0 0 0 / 0.8)',
    primaryFg: readableOn(t.primary, ['#FFFFFF', surface]),
    dark: true,
  };
}

/** A light version of a dark trade theme (car detailing). */
export function lightVariant(t: ThemeTokens): ThemeTokens {
  return {
    ...t,
    surface: '#F5F7FA',
    surfaceAlt: '#FFFFFF',
    text: '#0B1220',
    muted: '#526070',
    border: '#DDE3EA',
    shadow: '0 1px 2px rgb(15 23 42 / 0.06), 0 12px 28px -16px rgb(15 23 42 / 0.25)',
    primaryFg: readableOn(t.primary, ['#FFFFFF', '#0B1220']),
    dark: false,
  };
}

function isHex(v: unknown): v is string {
  return typeof v === 'string' && HEX_COLOR.test(v.trim());
}
