import { TradeTheme } from './types';

/** Pet groomer — playful, warm, rounded, illustrated paw motifs. */
export const petTheme: TradeTheme = {
  id: 'pet',
  label: 'Pet Grooming',
  tokens: {
    primary: '#16A34A',
    primaryFg: '#FFFFFF',
    accent: '#FDBA74',
    surface: '#FFFBEB',
    surfaceAlt: '#FFFFFF',
    text: '#1F2A1E',
    muted: '#76705E',
    border: '#F2EAD3',
    radius: '22px',
    shadow: '0 1px 2px rgb(22 101 52 / 0.05), 0 12px 28px -16px rgb(120 80 20 / 0.25)',
    dark: false,
  },
  fonts: { display: 'Nunito', body: 'Inter' },
  layout: { heroStyle: 'cardstack', cardStyle: 'soft', density: 'airy' },
  vocab: {
    staff: 'Groomer',
    staffPlural: 'Groomers',
    client: 'Pet Parent',
    clientPlural: 'Pet Parents',
    service: 'Grooming',
    servicePlural: 'Grooming services',
    booking: 'Appointment',
    bookingPlural: 'Appointments',
  },
  icon: 'paw-print',
  intakeFields: [
    { key: 'petName', label: "Pet's name", type: 'text', required: true },
    { key: 'species', label: 'Species', type: 'select', required: true, options: ['Dog', 'Cat', 'Rabbit', 'Other'] },
    { key: 'breed', label: 'Breed', type: 'text', placeholder: 'e.g. Golden Retriever' },
    { key: 'weightKg', label: 'Weight (kg)', type: 'number', min: 0, max: 120 },
    { key: 'ageYears', label: 'Age (years)', type: 'number', min: 0, max: 30 },
    { key: 'vaccinationDate', label: 'Last vaccination date', type: 'date' },
    { key: 'temperament', label: 'Temperament', type: 'select', options: ['Calm', 'Playful', 'Anxious', 'Nippy'] },
    { key: 'allergies', label: 'Allergies', type: 'textarea' },
  ],
  servicePresets: [
    { name: 'Bath & Brush', duration: 60, price: 799, category: 'Bath' },
    { name: 'Full Groom', duration: 120, price: 1200, category: 'Groom' },
    { name: 'Nail Trim', duration: 20, price: 299, category: 'Add-ons' },
    { name: 'De-shedding Treatment', duration: 90, price: 1499, category: 'Groom' },
  ],
  copy: {
    heroTagline: 'Happy pets, fresh coats. Book a pamper session in a tap.',
    ctaLabel: 'Book grooming',
    reminderTemplate:
      'Hi {client_name}! A reminder of {service} at {business} on {date} at {time}. Please bring the vaccination card. Manage: {link}',
  },
};
