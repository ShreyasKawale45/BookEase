import { TradeTheme } from './types';

/** Physiotherapy — calm, clinical, trustworthy, generous whitespace. */
export const physioTheme: TradeTheme = {
  id: 'physio',
  label: 'Physiotherapy',
  tokens: {
    primary: '#0E7C86',
    primaryFg: '#FFFFFF',
    accent: '#7DD3C0',
    surface: '#F4FAFB',
    surfaceAlt: '#FFFFFF',
    text: '#0F2A2E',
    muted: '#53716F',
    border: '#DCEBED',
    radius: '14px',
    shadow: '0 1px 2px rgb(14 124 134 / 0.05), 0 10px 28px -16px rgb(14 60 70 / 0.22)',
    dark: false,
  },
  fonts: { display: 'DM Sans', body: 'Inter' },
  layout: { heroStyle: 'split', cardStyle: 'soft', density: 'airy' },
  vocab: {
    staff: 'Therapist',
    staffPlural: 'Therapists',
    client: 'Patient',
    clientPlural: 'Patients',
    service: 'Session',
    servicePlural: 'Sessions',
    booking: 'Appointment',
    bookingPlural: 'Appointments',
  },
  icon: 'activity',
  intakeFields: [
    { key: 'chiefComplaint', label: 'Chief complaint', type: 'textarea', required: true, placeholder: 'What brings you in?' },
    {
      key: 'bodyArea',
      label: 'Body area',
      type: 'select',
      options: ['Neck', 'Shoulder', 'Upper back', 'Lower back', 'Hip', 'Knee', 'Ankle / foot', 'Elbow / wrist', 'Other'],
    },
    { key: 'painLevel', label: 'Pain level (1–10)', type: 'scale', min: 1, max: 10 },
    { key: 'referral', label: 'Referred by', type: 'text', placeholder: 'Doctor or clinic (optional)' },
    { key: 'medicalNotes', label: 'Medical notes', type: 'textarea', placeholder: 'Surgeries, conditions, medication' },
  ],
  servicePresets: [
    { name: 'Initial Assessment', duration: 60, price: 1200, category: 'Assessment' },
    { name: 'Follow-up Session', duration: 45, price: 900, category: 'Treatment' },
    { name: 'Sports Rehab', duration: 60, price: 1500, category: 'Treatment' },
    { name: '6-Session Pack', duration: 45, price: 4800, category: 'Packages' },
  ],
  copy: {
    heroTagline: 'Move better, feel better — expert care, booked in a minute.',
    ctaLabel: 'Book a session',
    reminderTemplate:
      'Hello {client_name}, this is a reminder of your {service} at {business} on {date} at {time}. Please wear comfortable clothing. Manage: {link}',
  },
};
