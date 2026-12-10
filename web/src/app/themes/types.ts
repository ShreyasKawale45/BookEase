/** Trades supported by BookEase (SPEC.md §6). Values match the API's lowercase enum strings. */
export type TradeId = 'salon' | 'physio' | 'tutor' | 'driving' | 'detailing' | 'pet';

export const TRADE_IDS: readonly TradeId[] = ['salon', 'physio', 'tutor', 'driving', 'detailing', 'pet'];

export interface ThemeTokens {
  primary: string;
  primaryFg: string;
  accent: string;
  /** Page background. */
  surface: string;
  /** Raised surfaces: cards, sidebar, inputs. */
  surfaceAlt: string;
  text: string;
  muted: string;
  border: string;
  radius: string;
  shadow: string;
  /** Dark colour scheme (car detailing defaults to dark). */
  dark: boolean;
}

export interface ThemeFonts {
  display: string;
  body: string;
}

export interface ThemeLayout {
  heroStyle: 'split' | 'fullbleed' | 'cardstack';
  cardStyle: 'soft' | 'sharp' | 'glass';
  density: 'airy' | 'compact';
}

export interface ThemeVocab {
  staff: string;
  staffPlural: string;
  client: string;
  clientPlural: string;
  service: string;
  servicePlural: string;
  booking: string;
  bookingPlural: string;
}

export type VocabKey = 'staff' | 'client' | 'service' | 'booking';

export type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'date' | 'boolean' | 'phone' | 'scale';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  min?: number;
  max?: number;
  placeholder?: string;
}

export interface ServicePreset {
  name: string;
  /** Minutes. */
  duration: number;
  /** In the business currency (INR by default). */
  price: number;
  category?: string;
}

export interface ThemeCopy {
  heroTagline: string;
  ctaLabel: string;
  /** Variables: {client_name} {service} {date} {time} {business} {link} */
  reminderTemplate: string;
}

export interface TradeTheme {
  id: TradeId;
  /** Human name of the trade, e.g. "Salon". */
  label: string;
  tokens: ThemeTokens;
  fonts: ThemeFonts;
  layout: ThemeLayout;
  vocab: ThemeVocab;
  /** lucide icon name. */
  icon: string;
  intakeFields: FieldDef[];
  servicePresets: ServicePreset[];
  copy: ThemeCopy;
}

/** Owner overrides stored in Businesses.ThemeOverrides (primary colour, logo, cover). */
export interface ThemeOverrides {
  primary?: string;
  primaryFg?: string;
  accent?: string;
  /** Light/dark choice; absent or 'auto' keeps the trade default (car detailing is dark). */
  appearance?: ThemeAppearance;
}

export type ThemeAppearance = 'auto' | 'light' | 'dark';

/** Any theme ThemeService can apply: one of the six trades, or the neutral BookEase brand theme. */
export type ThemeId = TradeId | 'brand';

export interface AppTheme extends Omit<TradeTheme, 'id'> {
  id: ThemeId;
}
