import { TradeTheme } from './types';

/** Car detailing — dark, premium, glassy, sharp edges, neon accent. Dark mode by default. */
export const detailingTheme: TradeTheme = {
  id: 'detailing',
  label: 'Car Detailing',
  tokens: {
    primary: '#22D3EE',
    primaryFg: '#04121A',
    accent: '#A3E635',
    surface: '#0B0F14',
    surfaceAlt: '#121922',
    text: '#E6EDF3',
    muted: '#8B98A7',
    border: '#1F2A36',
    radius: '8px',
    shadow: '0 0 0 1px rgb(34 211 238 / 0.04), 0 16px 40px -20px rgb(0 0 0 / 0.8)',
    dark: true,
  },
  fonts: { display: 'Sora', body: 'Inter' },
  layout: { heroStyle: 'fullbleed', cardStyle: 'glass', density: 'compact' },
  vocab: {
    staff: 'Detailer',
    staffPlural: 'Detailers',
    client: 'Customer',
    clientPlural: 'Customers',
    service: 'Package',
    servicePlural: 'Packages',
    booking: 'Booking',
    bookingPlural: 'Bookings',
  },
  icon: 'sparkles',
  intakeFields: [
    { key: 'vehicleReg', label: 'Vehicle registration', type: 'text', required: true, placeholder: 'MH 02 AB 1234' },
    { key: 'makeModel', label: 'Make & model', type: 'text', required: true, placeholder: 'e.g. Hyundai Creta' },
    { key: 'colour', label: 'Colour', type: 'text' },
    { key: 'pickupDrop', label: 'Pickup & drop needed', type: 'boolean' },
    {
      key: 'addOns',
      label: 'Add-ons',
      type: 'select',
      options: ['None', 'Engine bay clean', 'Headlight restoration', 'Odour removal', 'Pet hair removal'],
    },
  ],
  servicePresets: [
    { name: 'Exterior Wash', duration: 45, price: 799, category: 'Wash' },
    { name: 'Interior Detail', duration: 120, price: 1499, category: 'Detailing' },
    { name: 'Ceramic Coating', duration: 960, price: 14999, category: 'Protection' },
    { name: 'Paint Protection Film (PPF)', duration: 1440, price: 59999, category: 'Protection' },
  ],
  copy: {
    heroTagline: 'Showroom shine, every time. Pick a package and a slot.',
    ctaLabel: 'Pick a slot',
    reminderTemplate:
      'Hi {client_name}, your {service} at {business} is booked for {date} at {time}. Please remove valuables from the car. Manage: {link}',
  },
};
