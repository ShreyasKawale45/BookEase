import { TradeTheme } from './types';

/** Tutor / coaching — energetic, structured, batch-oriented. */
export const tutorTheme: TradeTheme = {
  id: 'tutor',
  label: 'Tutor & Coaching',
  tokens: {
    primary: '#4F46E5',
    primaryFg: '#FFFFFF',
    accent: '#F59E0B',
    surface: '#F8F8FF',
    surfaceAlt: '#FFFFFF',
    text: '#1E1B4B',
    muted: '#6B6B8D',
    border: '#E4E4F7',
    radius: '16px',
    shadow: '0 1px 2px rgb(79 70 229 / 0.06), 0 12px 28px -16px rgb(49 46 129 / 0.25)',
    dark: false,
  },
  fonts: { display: 'Poppins', body: 'Inter' },
  layout: { heroStyle: 'cardstack', cardStyle: 'soft', density: 'compact' },
  vocab: {
    staff: 'Teacher',
    staffPlural: 'Teachers',
    client: 'Student',
    clientPlural: 'Students',
    service: 'Class',
    servicePlural: 'Classes',
    booking: 'Enrolment',
    bookingPlural: 'Enrolments',
  },
  icon: 'graduation-cap',
  intakeFields: [
    {
      key: 'grade',
      label: 'Grade / class',
      type: 'select',
      required: true,
      options: ['Class 1–5', 'Class 6–8', 'Class 9', 'Class 10', 'Class 11', 'Class 12', 'College', 'Adult learner'],
    },
    { key: 'subject', label: 'Subject', type: 'text', required: true, placeholder: 'e.g. Mathematics' },
    { key: 'parentName', label: "Parent's name", type: 'text' },
    { key: 'parentPhone', label: "Parent's phone", type: 'phone' },
    { key: 'school', label: 'School', type: 'text' },
    { key: 'goals', label: 'Learning goals', type: 'textarea', placeholder: 'Board exams, olympiad, concepts…' },
  ],
  servicePresets: [
    { name: 'Trial Class', duration: 45, price: 0, category: 'Trial' },
    { name: 'Monthly Batch', duration: 60, price: 3500, category: 'Batches' },
    { name: 'Doubt Session', duration: 30, price: 400, category: 'One-to-one' },
  ],
  copy: {
    heroTagline: 'Learn with focus — pick a batch or book a one-to-one class.',
    ctaLabel: 'Book a class',
    reminderTemplate:
      'Hi {client_name}, your {service} at {business} is on {date} at {time}. Bring your notebook and doubts! Manage: {link}',
  },
};
