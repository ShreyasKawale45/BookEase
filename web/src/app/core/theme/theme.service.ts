import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { BRAND_THEME, getTheme } from '../../themes/registry';
import { AppTheme, ThemeOverrides, TradeId, VocabKey } from '../../themes/types';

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
   * Apply a theme (or trade id) to `el` (defaults to <html>). Overrides (owner's brand colour)
   * win over the theme's own tokens.
   */
  apply(themeOrTrade: AppTheme | TradeId | 'brand', el?: HTMLElement, overrides?: ThemeOverrides | null): AppTheme {
    const theme = typeof themeOrTrade === 'string' ? getTheme(themeOrTrade) : themeOrTrade;
    const target = el ?? this.document.documentElement;
    const t = { ...theme.tokens, ...stripEmpty(overrides) };

    const vars: Record<string, string> = {
      '--primary': t.primary,
      '--primary-fg': t.primaryFg,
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

    if (target === this.document.documentElement) {
      this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.dark ? t.surface : t.primary);
    }

    this.loadFonts(theme);
    this._theme.set(theme);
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

function stripEmpty(o: ThemeOverrides | null | undefined): Partial<ThemeOverrides> {
  if (!o) return {};
  return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string' && v.trim() !== ''));
}
