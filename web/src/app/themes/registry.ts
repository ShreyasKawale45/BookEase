import { detailingTheme } from './detailing';
import { drivingTheme } from './driving';
import { petTheme } from './pet';
import { physioTheme } from './physio';
import { salonTheme } from './salon';
import { tutorTheme } from './tutor';
import { AppTheme, TRADE_IDS, TradeId, TradeTheme } from './types';

export * from './types';

/** All trade themes, keyed by trade id. Single source of truth for trade colours, fonts and wording. */
export const THEME_REGISTRY: Readonly<Record<TradeId, TradeTheme>> = {
  salon: salonTheme,
  physio: physioTheme,
  tutor: tutorTheme,
  driving: drivingTheme,
  detailing: detailingTheme,
  pet: petTheme,
};

export const ALL_THEMES: readonly TradeTheme[] = TRADE_IDS.map((id) => THEME_REGISTRY[id]);

export function isTradeId(value: unknown): value is TradeId {
  return typeof value === 'string' && (TRADE_IDS as readonly string[]).includes(value);
}

export function getTheme(trade: TradeId | string | null | undefined): AppTheme {
  return isTradeId(trade) ? THEME_REGISTRY[trade] : BRAND_THEME;
}

/**
 * Neutral BookEase brand theme for marketing, auth and onboarding before a trade is chosen.
 * Not a trade: its vocab is generic.
 */
export const BRAND_THEME: AppTheme = {
  id: 'brand',
  label: 'BookEase',
  tokens: {
    primary: '#4F46E5',
    primaryFg: '#FFFFFF',
    accent: '#F59E0B',
    surface: '#F7F7FB',
    surfaceAlt: '#FFFFFF',
    text: '#0F172A',
    muted: '#64748B',
    border: '#E6E8F0',
    radius: '16px',
    shadow: '0 1px 2px rgb(15 23 42 / 0.04), 0 8px 24px -12px rgb(15 23 42 / 0.12)',
    dark: false,
  },
  fonts: { display: 'Plus Jakarta Sans', body: 'Inter' },
  layout: { heroStyle: 'split', cardStyle: 'soft', density: 'airy' },
  vocab: {
    staff: 'Staff member',
    staffPlural: 'Staff',
    client: 'Client',
    clientPlural: 'Clients',
    service: 'Service',
    servicePlural: 'Services',
    booking: 'Booking',
    bookingPlural: 'Bookings',
  },
  icon: 'calendar',
  intakeFields: [],
  servicePresets: [],
  copy: {
    heroTagline: 'Booking pages and a calm dashboard for every trade.',
    ctaLabel: 'Book now',
    reminderTemplate: 'Hi {client_name}, a reminder of your {service} at {business} on {date} at {time}. {link}',
  },
};
