import { TradeTheme } from './types';

/** Driving school — bold, high-contrast, road/signage motifs. */
export const drivingTheme: TradeTheme = {
  id: 'driving',
  label: 'Driving School',
  tokens: {
    primary: '#F97316',
    primaryFg: '#FFFFFF',
    accent: '#111827',
    surface: '#FFFBF5',
    surfaceAlt: '#FFFFFF',
    text: '#111827',
    muted: '#6B6358',
    border: '#F1E6D6',
    radius: '10px',
    shadow: '0 1px 2px rgb(17 24 39 / 0.06), 0 10px 24px -14px rgb(17 24 39 / 0.3)',
    dark: false,
  },
  fonts: { display: 'Montserrat', body: 'Inter' },
  layout: { heroStyle: 'split', cardStyle: 'sharp', density: 'compact' },
  vocab: {
    staff: 'Instructor',
    staffPlural: 'Instructors',
    client: 'Learner',
    clientPlural: 'Learners',
    service: 'Lesson',
    servicePlural: 'Lessons',
    booking: 'Lesson booking',
    bookingPlural: 'Lesson bookings',
  },
  icon: 'car',
  intakeFields: [
    { key: 'licenceNumber', label: 'Licence / learner no.', type: 'text', placeholder: 'e.g. MH02 20240012345' },
    { key: 'carType', label: 'Car type', type: 'select', required: true, options: ['Manual', 'Automatic'] },
    { key: 'testDate', label: 'Driving test date', type: 'date' },
    { key: 'pickupAddress', label: 'Pickup address', type: 'textarea', required: true },
  ],
  servicePresets: [
    { name: 'Single Lesson', duration: 60, price: 700, category: 'Lessons' },
    { name: '10-Lesson Pack', duration: 60, price: 6000, category: 'Packs' },
    { name: 'Mock Driving Test', duration: 45, price: 900, category: 'Test prep' },
  ],
  copy: {
    heroTagline: 'Confident on the road — pick a slot and we pick you up.',
    ctaLabel: 'Book a lesson',
    reminderTemplate:
      'Hi {client_name}, your {service} with {business} is on {date} at {time}. Please carry your learner licence. Manage: {link}',
  },
};
