import { TradeTheme } from './types';

/** Salon — elegant, editorial, large photography, soft rounded cards. */
export const salonTheme: TradeTheme = {
  id: 'salon',
  label: 'Salon',
  tokens: {
    primary: '#C2185B',
    primaryFg: '#FFFFFF',
    accent: '#F5C26B',
    surface: '#FFF8F6',
    surfaceAlt: '#FFFFFF',
    text: '#2A1520',
    muted: '#7D626B',
    border: '#F3E1E1',
    radius: '18px',
    shadow: '0 1px 2px rgb(120 20 60 / 0.05), 0 12px 32px -16px rgb(120 20 60 / 0.25)',
    dark: false,
  },
  fonts: { display: 'Playfair Display', body: 'Inter' },
  layout: { heroStyle: 'fullbleed', cardStyle: 'soft', density: 'airy' },
  vocab: {
    staff: 'Stylist',
    staffPlural: 'Stylists',
    client: 'Guest',
    clientPlural: 'Guests',
    service: 'Treatment',
    servicePlural: 'Treatments',
    booking: 'Appointment',
    bookingPlural: 'Appointments',
  },
  icon: 'scissors',
  intakeFields: [
    { key: 'hairType', label: 'Hair type', type: 'select', options: ['Straight', 'Wavy', 'Curly', 'Coily', 'Not sure'] },
    { key: 'allergies', label: 'Allergies or sensitivities', type: 'textarea', placeholder: 'e.g. PPD, fragrance' },
    { key: 'preferredStylist', label: 'Preferred stylist', type: 'text', placeholder: 'Any' },
    { key: 'patchTestDone', label: 'Patch test done in the last 48 hours', type: 'boolean' },
  ],
  servicePresets: [
    { name: 'Haircut & Style', duration: 45, price: 800, category: 'Hair' },
    { name: 'Hair Colour & Gloss', duration: 90, price: 2400, category: 'Hair' },
    { name: 'Signature Facial', duration: 60, price: 1800, category: 'Skin' },
    { name: 'Bridal Makeup', duration: 180, price: 15000, category: 'Bridal' },
  ],
  copy: {
    heroTagline: 'Look and feel your best — book your visit in seconds.',
    ctaLabel: 'Book your visit',
    reminderTemplate:
      'Hi {client_name}, a reminder of your {service} at {business} on {date} at {time}. See you soon! Manage: {link}',
  },
};
