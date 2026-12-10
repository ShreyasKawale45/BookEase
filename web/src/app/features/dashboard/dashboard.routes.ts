import { Routes } from '@angular/router';
import { DashboardShell } from './shell';

export const DASHBOARD_ROUTES: Routes = [
  {
    path: '',
    component: DashboardShell,
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./overview/overview').then((m) => m.Overview), title: 'Dashboard · BookEase' },
      { path: 'services', loadComponent: () => import('./services/services').then((m) => m.ServicesPage), title: 'Services · BookEase' },
      { path: 'staff', loadComponent: () => import('./staff/staff').then((m) => m.StaffPage), title: 'Team · BookEase' },
      {
        path: 'settings',
        loadComponent: () => import('./settings/settings').then((m) => m.SettingsLayout),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'profile' },
          { path: 'profile', loadComponent: () => import('./settings/profile').then((m) => m.ProfileSettings), title: 'Business profile · BookEase' },
          { path: 'theme', loadComponent: () => import('./settings/theme').then((m) => m.ThemeSettingsPage), title: 'Theme & branding · BookEase' },
          { path: 'hours', loadComponent: () => import('./settings/hours').then((m) => m.HoursSettings), title: 'Opening hours · BookEase' },
          { path: 'payments', loadComponent: () => import('./settings/payments').then((m) => m.PaymentSettingsPage), title: 'Payments & policies · BookEase' },
          { path: 'billing', loadComponent: () => import('./settings/billing').then((m) => m.BillingSettingsPage), title: 'Plan & billing · BookEase' },
        ],
      },
      { path: 'calendar', loadComponent: () => import('./calendar/calendar-page').then((m) => m.CalendarPage), title: 'Calendar · BookEase' },
      { path: 'bookings', loadComponent: () => import('./bookings/bookings-page').then((m) => m.BookingsPage), title: 'Bookings · BookEase' },
      { path: 'clients', loadComponent: () => import('./clients/clients-page').then((m) => m.ClientsPage), title: 'Clients · BookEase' },
      { path: 'clients/:id', loadComponent: () => import('./clients/client-profile').then((m) => m.ClientProfile), title: 'Client · BookEase' },
      { path: 'payments', loadComponent: () => import('./payments/payments-page').then((m) => m.PaymentsPage), title: 'Payments · BookEase' },
      { path: 'packages', loadComponent: () => import('./packages/packages-page').then((m) => m.PackagesPage), title: 'Packages · BookEase' },
      { path: 'reviews', loadComponent: () => import('./reviews/reviews-page').then((m) => m.ReviewsPage), title: 'Reviews · BookEase' },
      { path: 'analytics', loadComponent: () => import('./analytics/analytics-page').then((m) => m.AnalyticsPage), title: 'Analytics · BookEase' },
      { path: 'reminders', loadComponent: () => import('./reminders/reminders-page').then((m) => m.RemindersPage), title: 'Reminders · BookEase' },
    ],
  },
];
